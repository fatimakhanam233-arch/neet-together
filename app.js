
/* =========================================
   NEET TOGETHER ♡
   COMPLETE APPLICATION
========================================= */

const $ = (id) => document.getElementById(id);
const db = () => window.sb;

window.STATE = {
  route: 'dashboard',
  user: null,
  me: null,
  partner: null,
  room: null,
  schedules: [],
  attendance: [],
  tasks: [],
  chapters: [],
  progress: [],
  tests: [],
  focus: [],
  messages: [],
  wellness: [],
  viewTz: null,
  selectedDay: new Date().getDay(),
  activeSubject: 'Biology',
  timerSeconds: 1500,
  timerDurationMins: 25,
  timerLabel: 'Focus Session',
  timerInterval: null,
  studyDays: [],
  liveLocations: [],
  streakStats: null,
  partnerStreakStats: null,
  streakCalendarMonth: new Date().getMonth(),
  streakCalendarYear: new Date().getFullYear()

};

const S = window.STATE;
let realtimeChannel = null;

function esc(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  })[c]);
}

function todayISO() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function showToast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(
    () => el.classList.add('hidden'), 3500
  );
}
window.showToast = showToast;

function errorMessage(error) {
  console.error(error);
  showToast(error?.message || 'Something went wrong. Please try again.');
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value + 'T00:00:00').toLocaleDateString(
    'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }
  );
}

function timeValue(value) {
  return String(value || '').slice(0, 5);
}

function profileName(profile) {
  return profile?.display_name || profile?.email || 'Study Partner';
}

function emptyState(message) {
  return `<div class="sub-card muted-text">${esc(message)}</div>`;
}

function card(title, content, extra = '') {
  return `<section class="card">
    <div class="flex-between">
      <h2 class="serif-subtitle">${title}</h2>${extra}
    </div>
    ${content}
  </section>`;
}

function progressBar(percent) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  return `<div class="progress-track">
    <div class="progress-fill" style="width:${p}%"></div>
  </div>`;
}

/* CLOCKS */
function updateClocks() {
  const el = $('live-clocks');
  if (!el) return;

  const now = new Date();
  const ksa = now.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit'
  });
  const india = now.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit'
  });
  el.textContent = `🇸🇦 ${ksa} • 🇮🇳 ${india}`;
}
setInterval(updateClocks, 1000);
updateClocks();

/* AUTH INITIALIZATION */
window.addEventListener('DOMContentLoaded', async () => {
  try {
    await window.ensureSupabase();

    const { data, error } = await db().auth.getSession();
    if (error) throw error;

    if (data.session?.user) {
      S.user = data.session.user;
      await bootStudyRoom();
    }
  } catch (error) {
    errorMessage(error);
  }
});

/* LOGIN */
window.handleLogin = async function (event) {
  event.preventDefault();

  try {
    await window.ensureSupabase();

    const { data, error } = await db().auth.signInWithPassword({
      email: $('login-email').value.trim(),
      password: $('login-password').value
    });

    if (error) throw error;

    S.user = data.user;
    await bootStudyRoom();
  } catch (error) {
    errorMessage(error);
  }
};

/* REGISTRATION */
window.handleRegister = async function (event) {
  event.preventDefault();

  try {
    await window.ensureSupabase();

    const role = $('reg-role').value;

    const { data, error } = await db().auth.signUp({
      email: $('reg-email').value.trim(),
      password: $('reg-password').value
    });

    if (error) throw error;

    if (!data.user) {
      showToast('Please check your email to confirm registration.');
      return;
    }

    if (!data.session) {
      showToast('Confirm your email, then sign in. Room joining may need to be completed after confirmation.');
      return;
    }

    S.user = data.user;

    const { error: joinError } = await db().rpc('join_private_room', {
      p_invite_code: $('reg-invite').value.trim(),
      p_display_name: $('reg-name').value.trim(),
      p_timezone: role === 'ksa' ? 'Asia/Riyadh' : 'Asia/Kolkata',
      p_role: role
    });

    if (joinError) throw joinError;

    await bootStudyRoom();

    if (S.me && S.room) {
      await window.loadDefaultScheduleForMe(true);
    }
  } catch (error) {
    errorMessage(error);
  }
};

/* PASSWORD RESET */
window.handlePasswordReset = async function (event) {
  event.preventDefault();

  try {
    const { error } = await db().auth.resetPasswordForEmail(
      $('reset-email').value.trim()
    );
    if (error) throw error;
    showToast('Password reset email sent ♡');
  } catch (error) {
    errorMessage(error);
  }
};

/* LOGOUT */
window.handleLogout = async function () {
  try {
    if (S.me) {
      await db().from('profiles')
        .update({
          study_status: 'Offline',
          last_active: new Date().toISOString()
        })
        .eq('id', S.user.id);
    }

    if (realtimeChannel) {
      await db().removeChannel(realtimeChannel);
      realtimeChannel = null;
    }

    await db().auth.signOut();
    location.reload();
  } catch (error) {
    errorMessage(error);
  }
};

/* OPEN STUDY ROOM */
async function bootStudyRoom() {
  const { data: membership, error } = await db()
    .from('room_members')
    .select('room_id')
    .eq('user_id', S.user.id)
    .maybeSingle();

  if (error) throw error;

  if (!membership) {
    showToast('Your account is not linked to a study room.');
    await db().auth.signOut();
    return;
  }

  const { data: room, error: roomError } = await db()
    .from('rooms')
    .select('*')
    .eq('id', membership.room_id)
    .maybeSingle();

  if (roomError) throw roomError;
  if (!room) throw new Error('Study room not found.');

  S.room = room;

  $('auth-view')?.classList.add('hidden');
  $('app-shell')?.classList.remove('hidden');

  await db().from('profiles').update({
    study_status: 'Studying ♡',
    last_active: new Date().toISOString()
  }).eq('id', S.user.id);

  await refreshAllData();

  if (realtimeChannel) {
    await db().removeChannel(realtimeChannel);
  }

  realtimeChannel = db()
    .channel('neet-together-room')
    .on('postgres_changes', {
      event: '*', schema: 'public'
    }, () => refreshAllData().catch(console.error))
    .subscribe();
}

/* LOAD ALL ROOM DATA */

async function refreshAllData() {
  if (!S.room || !S.user) return;

  // Verify Supabase login session
  const { data: sessionData, error: sessionError } =
    await db().auth.getSession();

  if (sessionError) throw sessionError;

  if (!sessionData.session) {
    throw new Error(
      'Supabase session is missing. Please login again.'
    );
  }

  if (sessionData.session.user.id !== S.user.id) {
    throw new Error(
      'Login session does not match the current user.'
    );
  }

  console.log('Supabase session verified.');

  const roomId = S.room.id;
   

  const requests = await Promise.all([
    db().from('profiles').select('*'),
    db().from('schedules').select('*')
      .eq('room_id', roomId).order('start_time'),
    db().from('attendance').select('*')
      .eq('room_id', roomId).order('log_date', { ascending: false }),
    db().from('tasks').select('*')
      .eq('room_id', roomId).order('created_at', { ascending: false }),
    db().from('chapters').select('*')
      .eq('room_id', roomId).order('order_index'),
    db().from('chapter_progress').select('*')
      .eq('room_id', roomId),
    db().from('test_results').select('*')
      .eq('room_id', roomId).order('test_date', { ascending: false }),
    db().from('focus_sessions').select('*')
      .eq('room_id', roomId).order('created_at', { ascending: false }),
    db().from('messages').select('*')
      .eq('room_id', roomId).order('created_at', { ascending: true }).limit(100),
    db().from('daily_wellness').select('*')
      .eq('room_id', roomId).eq('log_date', todayISO())
  ]);

  const [
    profiles, schedules, attendance, tasks, chapters,
    progress, tests, focus, messages, wellness
  ] = requests;

  const tableNames = [
  'profiles',
  'schedules',
  'attendance',
  'tasks',
  'chapters',
  'chapter_progress',
  'test_results',
  'focus_sessions',
  'messages',
  'daily_wellness'
];

for (let i = 0; i < requests.length; i++) {
  if (requests[i].error) {
    const message =
      tableNames[i] + ': ' + requests[i].error.message;

    console.error(message);

    const main = document.getElementById('main-content');

    if (main) {
      main.innerHTML =
        '<div class="card"><h2>Database error</h2><p>' +
        message +
        '</p></div>';
    }

    throw new Error(message);
  }
}

  S.me = profiles.data?.find(p => p.id === S.user.id) || null;
  S.partner = profiles.data?.find(p => p.id !== S.user.id) || null;

  S.schedules = schedules.data || [];
  S.attendance = attendance.data || [];
  S.tasks = tasks.data || [];
  S.chapters = chapters.data || [];
  S.progress = progress.data || [];
  S.tests = tests.data || [];
  S.focus = focus.data || [];
  S.messages = messages.data || [];
  S.wellness = wellness.data || [];

  if (!S.me) {
    throw new Error('Your profile was not found. Check the profiles table and access policies.');
  }

  if (!S.viewTz) S.viewTz = S.me.timezone || 'Asia/Riyadh';

  const unread = S.messages.filter(
    m => m.sender_id !== S.me.id && !m.is_read
  ).length;

  const badge = $('unread-badge');
  if (badge) {
    badge.textContent = unread;
    badge.classList.toggle('hidden', unread === 0);
  }

  renderCurrentRoute();
}

/* NAVIGATION */
window.navigateTo = async function (route) {
  S.route = route;

  document.querySelectorAll('.nav-item, .bnav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.route === route);
  });

  if (route === 'chat' && S.me && S.room) {
    const { error } = await db().from('messages')
      .update({ is_read: true })
      .eq('room_id', S.room.id)
      .neq('sender_id', S.me.id)
      .eq('is_read', false);

    if (error) errorMessage(error);
    await refreshAllData();
    return;
  }

  renderCurrentRoute();
};

window.toggleMoreMenu = () => {
  $('more-drawer')?.classList.toggle('hidden');
};

/* ROUTE RENDERING */
function renderCurrentRoute() {
  const main = $('main-content');
  if (!main || !S.me) return;

  const pages = {
    dashboard: renderDashboard,
    timetable: renderTimetable,
    planner: renderPlanner,
    chapters: renderChapters,
    tests: renderTests,
    focus: renderFocus,
    chat: renderChat,
    wellness: renderWellness,
    settings: renderSettings
  };

  main.innerHTML = (pages[S.route] || renderDashboard)();
  if (S.route === 'dashboard') {
  window.loadDashboardFeatures().catch(console.error);
   }

  if (S.route === 'chat') {
    const box = $('chat-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }
}

/* DASHBOARD */
function renderDashboard() {
  const pending = S.tasks.filter(t => !t.is_completed).length;
  const completed = S.tasks.filter(t => t.is_completed).length;
  const totalChapters = S.chapters.length;
  const revised = S.progress.filter(p =>
    p.status === 'Revised' || p.status === 'Completed'
  ).length;

  const quoteList = window.MOTIVATIONAL_QUOTES || [
    'Small steps every day bring you closer to your dream ♡'
  ];
  const quote = quoteList[new Date().getDate() % quoteList.length];

  return `
    <h1 class="serif-title">Welcome, ${esc(profileName(S.me))} ♡</h1>
    <p class="muted-text">${esc(quote)}</p>

    <div class="grid-2" style="margin-top:16px">
      <div class="card">
        <p class="muted-text">Pending Tasks</p>
        <h2 class="serif-title">${pending}</h2>
      </div>
      <div class="card">
        <p class="muted-text">Completed Tasks</p>
        <h2 class="serif-title">${completed}</h2>
      </div>
      <div class="card">
        <p class="muted-text">Total Chapters</p>
        <h2 class="serif-title">${totalChapters}</h2>
      </div>
      <div class="card">
        <p class="muted-text">Completed / Revised</p>
        <h2 class="serif-title">${revised}</h2>
      </div>
    </div>

    ${card('Our Study Room ♡', `
      <div class="flex-row">
        <div class="avatar">${esc(profileName(S.me).charAt(0).toUpperCase())}</div>
        <div><strong>${esc(profileName(S.me))}</strong><p class="muted-text">${esc(S.me.study_status || 'Online')}</p></div>
      </div>
      <div class="flex-row" style="margin-top:12px">
        <div class="avatar">${esc(profileName(S.partner).charAt(0).toUpperCase())}</div>
        <div><strong>${esc(profileName(S.partner))}</strong><p class="muted-text">${esc(S.partner?.study_status || 'Waiting for partner')}</p></div>
      </div>
    `)}

    ${card('Upcoming Study Tasks', renderTaskList(S.tasks.filter(t => !t.is_completed).slice(0, 5)))}
    ${card('Quick Actions', `
      <div class="flex-row">
        <button class="btn-primary" onclick="navigateTo('focus')">Start Focus ♡</button>
        <button class="btn-secondary" onclick="navigateTo('planner')">Open Planner</button>
        <button class="btn-secondary" onclick="navigateTo('chapters')">Study Syllabus</button>
      </div>
    `)}${card('🔥 Our Study Streaks', `
  <div id="streak-widget">
    <p class="muted-text">Loading streaks...</p>
  </div>
`)}

${card('📍 Live Study Location', `
  <div id="location-widget">
    <p class="muted-text">Loading location...</p>
  </div>
`)}
  `;
}
/* TIMETABLE */
function renderTimetable() {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const slots = S.schedules
    .filter(x => x.day_of_week === S.selectedDay)
    .sort((a, b) => timeValue(a.start_time).localeCompare(timeValue(b.start_time)));

  return `
    <h1 class="serif-title">Our Timetable ♡</h1>
    <p class="muted-text">Times are shown in ${esc(S.viewTz)}.</p>

    ${card('Choose Day', `
      <div class="flex-row">
        ${days.map((d, i) => `
          <button class="${i === S.selectedDay ? 'btn-primary' : 'btn-secondary'}"
            onclick="selectScheduleDay(${i})">${d.slice(0, 3)}</button>
        `).join('')}
      </div>
    `)}

    ${card(days[S.selectedDay], slots.length ? slots.map(slot => `
      <div class="sub-card" style="margin-bottom:10px">
        <div class="flex-between">
          <strong>${esc(slot.title)}</strong>
          <button class="btn-danger-ghost" onclick="deleteSchedule('${slot.id}')">Delete</button>
        </div>
        <p class="muted-text">${esc(timeValue(slot.start_time))} – ${esc(timeValue(slot.end_time))}</p>
        <span class="pill">${esc(slot.class_type)}</span>
        <div class="flex-row" style="margin-top:10px">
          <button class="btn-success" onclick="markAttendance('${slot.id}','Present')">Present</button>
          <button class="btn-secondary" onclick="markAttendance('${slot.id}','Absent')">Absent</button>
        </div>
      </div>
    `).join('') : emptyState('No classes added for this day.'))}

    ${card('Add Class', `
      <form onsubmit="addScheduleSlot(event)">
        <label>Class name<input id="sch-title" required></label>
        <label>Class type
          <select id="sch-type"><option>Online</option><option>Offline</option><option>Self Study</option></select>
        </label>
        <label>Day
          <select id="sch-day">${days.map((d, i) => `<option value="${i}" ${i === S.selectedDay ? 'selected' : ''}>${d}</option>`).join('')}</select>
        </label>
        <label>Start time<input id="sch-start" type="time" required></label>
        <label>End time<input id="sch-end" type="time" required></label>
        <button class="btn-primary full-width">Save Class</button>
      </form>
      <button class="btn-secondary" style="margin-top:10px" onclick="loadDefaultScheduleForMe(false)">Load Default Schedule</button>
      <button class="btn-secondary" style="margin-top:10px" onclick="toggleViewTimezone()">Switch KSA / India view</button>
    `)}
  `;
}

/* PLANNER */
function renderTaskList(tasks) {
  if (!tasks.length) return emptyState('No tasks here yet. Add your first task ✨');

  return tasks.map(task => `
    <div class="sub-card" style="margin:8px 0">
      <div class="flex-between">
        <strong>${esc(task.title)}</strong>
        <span class="pill ${task.priority === 'High' ? 'pink' : ''}">${esc(task.priority || 'Normal')}</span>
      </div>
      <p class="muted-text">${esc(task.subject || 'General')} · Due: ${formatDate(task.due_date)}</p>
      <p class="muted-text">Assigned to: ${esc(task.assigned_to || 'Both')}</p>
      <div class="flex-row" style="margin-top:8px">
        <button class="btn-success" onclick="toggleTask('${task.id}',${!task.is_completed})">${task.is_completed ? 'Undo' : 'Complete'}</button>
        <button class="btn-danger-ghost" onclick="deleteTask('${task.id}')">Delete</button>
      </div>
    </div>
  `).join('');
}

function renderPlanner() {
  return `
    <h1 class="serif-title">Study Planner ✨</h1>
    ${card('Add a Task', `
      <form onsubmit="addTask(event)">
        <label>Task title<input id="task-title" required placeholder="e.g. Revise Human Physiology"></label>
        <label>Subject
          <select id="task-subject">
            <option>Biology</option><option>Physics</option><option>Chemistry</option><option>Other</option>
          </select>
        </label>
        <label>Assign to
          <select id="task-assign">
            <option value="Both">Both</option>
            <option value="${esc(S.me.id)}">Me</option>
            <option value="${esc(S.partner?.id || '')}">Partner</option>
          </select>
        </label>
        <label>Priority
          <select id="task-priority"><option>Normal</option><option>High</option><option>Low</option></select>
        </label>
        <label>Due date<input id="task-due" type="date"></label>
        <button class="btn-primary full-width">Add Task ✦</button>
      </form>
    `)}
    ${card('Pending Tasks', renderTaskList(S.tasks.filter(t => !t.is_completed)))}
    ${card('Completed Tasks', renderTaskList(S.tasks.filter(t => t.is_completed)))}
  `;
}

/* SYLLABUS */
function renderChapters() {
  const subjects = ['Biology', 'Physics', 'Chemistry'];
  const chapters = S.chapters.filter(c => c.subject === S.activeSubject);

  return `
    <h1 class="serif-title">NEET Syllabus 📚</h1>
    ${card('Subjects', `
      <div class="flex-row">
        ${subjects.map(s => `<button class="${S.activeSubject === s ? 'btn-primary' : 'btn-secondary'}" onclick="selectChapterSubject('${s}')">${s}</button>`).join('')}
      </div>
    `)}
    ${card('Add Chapter', `
      <form onsubmit="addChapter(event)">
        <label>Unit<input id="ch-unit" placeholder="Unit name"></label>
        <label>Chapter name<input id="ch-name" required placeholder="Chapter name"></label>
        <button class="btn-primary full-width">Add Chapter</button>
      </form>
    `)}
    ${card(`${S.activeSubject} Chapters`, chapters.length ? chapters.map(ch => {
      const p = S.progress.find(x => x.chapter_id === ch.id && x.user_id === S.me.id) || {};
      return `
        <div class="sub-card" style="margin:8px 0">
          <div class="flex-between">
            <strong>${esc(ch.chapter_name)}</strong>
            <button class="btn-danger-ghost" onclick="deleteChapter('${ch.id}')">Delete</button>
          </div>
          <p class="muted-text">${esc(ch.unit_name || '')}</p>
          <p class="muted-text">${esc(p.status || 'Not Started')} · ${Number(p.progress_pct || 0)}%</p>
          ${progressBar(p.progress_pct)}
          <label style="margin-top:10px">Status
            <select onchange="updateChapterProgress('${ch.id}',this.value,null,null,null)">
              ${['Not Started','Studying','Completed','Revised'].map(v => `<option ${p.status === v ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
          </label>
          <label>Progress %
            <input type="number" min="0" max="100" value="${Number(p.progress_pct || 0)}"
              onchange="updateChapterProgress('${ch.id}',null,this.value,null,null)">
          </label>
          <label>Revision date
            <input type="date" value="${esc(p.revision_date || '')}"
              onchange="updateChapterProgress('${ch.id}',null,null,this.value,null)">
          </label>
          <label>Notes
            <textarea onchange="updateChapterProgress('${ch.id}',null,null,null,this.value)">${esc(p.notes || '')}</textarea>
          </label>
        </div>
      `;
    }).join('') : emptyState('No chapters added yet.'))}
  `;
}

/* TESTS */
function renderTests() {
  const total = S.tests.length;
  const average = total
    ? Math.round(S.tests.reduce((sum, t) => sum + Number(t.total_score || 0), 0) / total)
    : 0;

  return `
    <h1 class="serif-title">NEET Tests & Analytics 📊</h1>
    <div class="grid-2">
      <div class="card"><p class="muted-text">Tests taken</p><h2 class="serif-title">${total}</h2></div>
      <div class="card"><p class="muted-text">Average score</p><h2 class="serif-title">${average}</h2></div>
    </div>
    ${card('Add Test Result', `
      <form onsubmit="addTestResult(event)">
        <label>Test name<input id="test-name" required></label>
        <label>Test date<input id="test-date" type="date" value="${todayISO()}" required></label>
        ${['phy','chem','bio'].map((s, i) => `
          <h3>${['Physics','Chemistry','Biology'][i]}</h3>
          <div class="grid-3">
            <label>Correct<input type="number" min="0" id="${s}-correct" value="0"></label>
            <label>Incorrect<input type="number" min="0" id="${s}-incorrect" value="0"></label>
            <label>Unattempted<input type="number" min="0" id="${s}-unattempted" value="0"></label>
          </div>
        `).join('')}
        <label>Total score<input id="test-score" type="number" min="0" required></label>
        <label>Maximum marks<input id="test-max" type="number" min="1" value="720" required></label>
        <label>Notes<textarea id="test-notes"></textarea></label>
        <button class="btn-primary full-width">Save Test</button>
      </form>
    `)}
    ${card('Test History', total ? S.tests.map(t => `
      <div class="sub-card" style="margin:8px 0">
        <strong>${esc(t.test_name)}</strong>
        <p class="muted-text">${formatDate(t.test_date)} · ${t.total_score}/${t.max_marks}</p>
        <p class="muted-text">Physics: ${t.phy_correct}/${t.phy_incorrect} incorrect · Chemistry: ${t.chem_correct}/${t.chem_incorrect} incorrect · Biology: ${t.bio_correct}/${t.bio_incorrect} incorrect</p>
        <p>${esc(t.notes || '')}</p>
        <button class="btn-danger-ghost" onclick="deleteTest('${t.id}')">Delete</button>
      </div>
    `).join('') : emptyState('Your test results will appear here.'))}
  `;
}

/* FOCUS ROOM */
function renderFocus() {
  const mins = Math.floor(S.timerSeconds / 60);
  const secs = S.timerSeconds % 60;

  return `
    <h1 class="serif-title">Focus Room ⏳</h1>
    ${card('Pomodoro Timer', `
      <div class="timer-ring">
        <div class="timer-digits" id="timer-display">${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}</div>
        <p id="timer-label">${esc(S.timerLabel)}</p>
      </div>
      <div class="flex-row" style="justify-content:center">
        <button class="btn-primary" onclick="startFocusTimer()">Start</button>
        <button class="btn-secondary" onclick="pauseFocusTimer()">Pause</button>
        <button class="btn-secondary" onclick="resetFocusTimer()">Reset</button>
      </div>
      <div class="flex-row" style="justify-content:center;margin-top:12px">
        <button class="btn-secondary" onclick="setFocusDuration(25)">25 min</button>
        <button class="btn-secondary" onclick="setFocusDuration(50)">50 min</button>
        <button class="btn-secondary" onclick="setFocusDuration(5)">5 min break</button>
      </div>
      <label style="margin-top:14px">Subject
        <select id="focus-subject">
          ${['Biology','Physics','Chemistry','Revision','Break'].map(s => `<option>${s}</option>`).join('')}
        </select>
      </label>
    `)}
    ${card('Recent Focus Sessions', S.focus.length ? S.focus.slice(0, 10).map(f => `
      <div class="sub-card" style="margin:8px 0">
        <strong>${esc(f.subject)}</strong>
        <p class="muted-text">${f.duration_mins} minutes · ${formatDate(f.session_date)}</p>
      </div>
    `).join('') : emptyState('Your focus sessions will appear here.'))}
  `;
}

/* CHAT */
function renderChat() {
  return `
    <h1 class="serif-title">Our Private Chat 💌</h1>
    ${card('Messages', `
      <div id="chat-messages" class="chat-box" style="max-height:55vh;overflow-y:auto">
        ${S.messages.length ? S.messages.map(m => `
          <div class="sub-card" style="margin:8px 0;${m.sender_id === S.me.id ? 'margin-left:12%;' : 'margin-right:12%;'}">
            <strong>${m.sender_id === S.me.id ? 'You' : esc(profileName(S.partner))}</strong>
            <p>${esc(m.content)}</p>
            <p class="muted-text">${new Date(m.created_at).toLocaleString()}</p>
          </div>
        `).join('') : emptyState('Send your first message ♡')}
      </div>
      <form onsubmit="sendMessage(event)" class="flex-row" style="margin-top:12px">
        <input id="chat-input" required placeholder="Write a message..." style="flex:1">
        <button class="btn-primary">Send</button>
      </form>
    `)}
  `;
}

/* WELLNESS */
function renderWellness() {
  const w = S.wellness[0] || {};
  return `
    <h1 class="serif-title">Care & Meals 🍵</h1>
    ${card('Daily Wellness Tracker', `
      <form onsubmit="saveWellness(event)">
        ${['breakfast','lunch','snacks','dinner'].map(meal => `
          <label>${meal[0].toUpperCase() + meal.slice(1)}
            <input id="well-${meal}" value="${esc(w[meal] || '')}" placeholder="What did you eat?">
          </label>
          <label><input type="checkbox" id="done-${meal}" ${w[meal + '_done'] ? 'checked' : ''} style="width:auto"> Completed</label>
        `).join('')}
        <label>Water glasses<input id="well-water" type="number" min="0" value="${w.water_glasses || 0}"></label>
        <label>Study screen minutes<input id="well-study-screen" type="number" min="0" value="${w.study_screen_mins || 0}"></label>
        <label>Distraction screen minutes<input id="well-distraction" type="number" min="0" value="${w.distraction_screen_mins || 0}"></label>
        <label>Notes<textarea id="well-notes">${esc(w.meal_notes || '')}</textarea></label>
        <button class="btn-primary full-width">Save Today's Tracker</button>
      </form>
    `)}
  `;
}

/* SETTINGS */
function renderSettings() {
  return `
    <h1 class="serif-title">Settings ⚙️</h1>
    ${card('My Profile', `
      <p><strong>${esc(profileName(S.me))}</strong></p>
      <p class="muted-text">${esc(S.me.email)}</p>
      <p class="muted-text">Timezone: ${esc(S.me.timezone)}</p>
      <p class="muted-text">Location: ${esc(S.me.partner_role || 'Not set')}</p>
    `)}
    ${card('Study Targets', `
      <form onsubmit="saveSettings(event)">
        <label>Daily focus target (minutes)
          <input id="setting-focus" type="number" min="1" value="${S.me.daily_focus_target_mins || 180}">
        </label>
        <label>Daily water target (glasses)
          <input id="setting-water" type="number" min="1" value="${S.me.daily_water_target_glasses || 8}">
        </label>
        <button class="btn-primary full-width">Save Settings</button>
      </form>
    `)}
    ${card('Account', `
      <button class="btn-danger-ghost" onclick="handleLogout()">Sign Out</button>
    `)}
  `;
}

/* DATABASE ACTIONS */
window.selectScheduleDay = day => {
  S.selectedDay = Number(day);
  renderCurrentRoute();
};

window.toggleViewTimezone = () => {
  S.viewTz = S.viewTz === 'Asia/Riyadh' ? 'Asia/Kolkata' : 'Asia/Riyadh';
  renderCurrentRoute();
};

window.selectChapterSubject = subject => {
  S.activeSubject = subject;
  renderCurrentRoute();
};

window.loadDefaultScheduleForMe = async function (silent = false) {
  try {
    if (!S.me || !S.room) throw new Error('Profile or room not loaded.');

    const { error: deleteError } = await db().from('schedules')
      .delete().eq('user_id', S.me.id).eq('room_id', S.room.id);
    if (deleteError) throw deleteError;

    const defaults = window.DEFAULT_SCHEDULES[
      S.me.partner_role === 'india' ? 'india' : 'ksa'
    ];

    const { error } = await db().from('schedules').insert(
      defaults.map(item => ({
        ...item,
        room_id: S.room.id,
        user_id: S.me.id
      }))
    );
    if (error) throw error;

    if (!silent) showToast('Default schedule loaded ♡');
    await refreshAllData();
  } catch (error) {
    errorMessage(error);
  }
};

window.addScheduleSlot = async function (event) {
  event.preventDefault();
  try {
    const start = $('sch-start').value;
    const end = $('sch-end').value;
    if (end <= start) throw new Error('End time must be after start time.');

    const { error } = await db().from('schedules').insert({
      room_id: S.room.id,
      user_id: S.me.id,
      day_of_week: Number($('sch-day').value),
      title: $('sch-title').value.trim(),
      class_type: $('sch-type').value,
      start_time: start,
      end_time: end,
      source_timezone: S.me.timezone
    });
    if (error) throw error;
    showToast('Class added ✦');
    await refreshAllData();
  } catch (error) {
    errorMessage(error);
  }
};

window.deleteSchedule = async id => {
  try {
    const { error } = await db().from('schedules').delete().eq('id', id);
    if (error) throw error;
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.markAttendance = async (id, status) => {
  try {
    const { error } = await db().from('attendance').upsert({
      room_id: S.room.id,
      user_id: S.me.id,
      schedule_id: id,
      log_date: todayISO(),
      status
    }, { onConflict: 'user_id,schedule_id,log_date' });

    if (error) throw error;
    showToast(`Marked ${status} ♡`);
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.addTask = async event => {
  event.preventDefault();
  try {
    const { error } = await db().from('tasks').insert({
      room_id: S.room.id,
      created_by: S.me.id,
      title: $('task-title').value.trim(),
      subject: $('task-subject').value,
      assigned_to: $('task-assign').value,
      priority: $('task-priority').value,
      due_date: $('task-due').value || null
    });
    if (error) throw error;
    showToast('Task added ✨');
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.toggleTask = async (id, done) => {
  try {
    const { error } = await db().from('tasks').update({
      is_completed: done,
      completed_by: done ? S.me.id : null,
      completed_at: done ? new Date().toISOString() : null
    }).eq('id', id);
    if (error) throw error;
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.deleteTask = async id => {
  try {
    const { error } = await db().from('tasks').delete().eq('id', id);
    if (error) throw error;
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.addChapter = async event => {
  event.preventDefault();
  try {
    const { error } = await db().from('chapters').insert({
      room_id: S.room.id,
      subject: S.activeSubject,
      unit_name: $('ch-unit').value.trim(),
      chapter_name: $('ch-name').value.trim()
    });
    if (error) throw error;
    showToast('Chapter added 📚');
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.deleteChapter = async id => {
  try {
    const { error } = await db().from('chapters').delete().eq('id', id);
    if (error) throw error;
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.updateChapterProgress = async (id, status, percent, revision, notes) => {
  try {
    const existing = S.progress.find(p =>
      p.chapter_id === id && p.user_id === S.me.id
    ) || {};

    let pct = percent !== null && percent !== undefined
      ? Number(percent) : Number(existing.progress_pct || 0);

    const st = status || existing.status || 'Studying';
    if (st === 'Revised') pct = 100;
    if (st === 'Not Started') pct = 0;
    if (st === 'Completed' && pct < 80) pct = 85;

    const { error } = await db().from('chapter_progress').upsert({
      room_id: S.room.id,
      chapter_id: id,
      user_id: S.me.id,
      status: st,
      progress_pct: Math.max(0, Math.min(100, pct)),
      revision_date: revision !== null && revision !== undefined
        ? (revision || null) : (existing.revision_date || null),
      notes: notes !== null && notes !== undefined
        ? notes : (existing.notes || '')
    }, { onConflict: 'chapter_id,user_id' });

    if (error) throw error;
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.addTestResult = async event => {
  event.preventDefault();
  try {
    const getNum = id => Number($(id).value || 0);
    const { error } = await db().from('test_results').insert({
      room_id: S.room.id,
      user_id: S.me.id,
      test_name: $('test-name').value.trim(),
      test_date: $('test-date').value,
      phy_correct: getNum('phy-correct'),
      phy_incorrect: getNum('phy-incorrect'),
      phy_unattempted: getNum('phy-unattempted'),
      chem_correct: getNum('chem-correct'),
      chem_incorrect: getNum('chem-incorrect'),
      chem_unattempted: getNum('chem-unattempted'),
      bio_correct: getNum('bio-correct'),
      bio_incorrect: getNum('bio-incorrect'),
      bio_unattempted: getNum('bio-unattempted'),
      total_score: getNum('test-score'),
      max_marks: getNum('test-max'),
      notes: $('test-notes').value.trim()
    });
    if (error) throw error;
    showToast('Test result saved 📊');
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

window.deleteTest = async id => {
  try {
    const { error } = await db().from('test_results').delete().eq('id', id);
    if (error) throw error;
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

/* FOCUS TIMER */
function updateTimerDisplay() {
  const display = $('timer-display');
  if (!display) return;
  const m = Math.floor(S.timerSeconds / 60);
  const s = S.timerSeconds % 60;
  display.textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

window.setFocusDuration = mins => {
  pauseFocusTimer();
  S.timerDurationMins = Number(mins);
  S.timerSeconds = Number(mins) * 60;
  S.timerLabel = mins === 5 ? 'Short Break' : 'Focus Session';
  if ($('timer-label')) $('timer-label').textContent = S.timerLabel;
  updateTimerDisplay();
};

window.startFocusTimer = () => {
  if (S.timerInterval) return;

  S.timerInterval = setInterval(async () => {
    S.timerSeconds--;
    updateTimerDisplay();

    if (S.timerSeconds <= 0) {
      window.pauseFocusTimer();
      showToast('Session complete! Well done ♡');

      try {
        const subject = $('focus-subject')?.value || 'Study';
        const { error } = await db().from('focus_sessions').insert({
          room_id: S.room.id,
          user_id: S.me.id,
          subject,
          duration_mins: S.timerDurationMins,
          session_type: S.timerLabel,
          session_date: todayISO()
        });
        if (error) throw error;
        if (S.timerLabel === 'Focus Session') {
          await window.recordStudyMinutes(S.timerDurationMins);
        }
        await refreshAllData();
      } catch (error) { errorMessage(error); }

      S.timerSeconds = S.timerDurationMins * 60;
      updateTimerDisplay();
    }
  }, 1000);
};

window.pauseFocusTimer = () => {
  clearInterval(S.timerInterval);
  S.timerInterval = null;
};

window.resetFocusTimer = () => {
  window.pauseFocusTimer();
  S.timerSeconds = S.timerDurationMins * 60;
  updateTimerDisplay();
};

/* CHAT */
window.sendMessage = async event => {
  event.preventDefault();
  try {
    const input = $('chat-input');
    const content = input.value.trim();
    if (!content) return;

    const { error } = await db().from('messages').insert({
      room_id: S.room.id,
      sender_id: S.me.id,
      content,
      msg_type: 'text',
      is_read: false
    });
    if (error) throw error;
    input.value = '';
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

/* WELLNESS */
window.saveWellness = async event => {
  event.preventDefault();
  try {
    const record = {
      room_id: S.room.id,
      user_id: S.me.id,
      log_date: todayISO(),
      breakfast: $('well-breakfast').value,
      breakfast_done: $('done-breakfast').checked,
      lunch: $('well-lunch').value,
      lunch_done: $('done-lunch').checked,
      snacks: $('well-snacks').value,
      snacks_done: $('done-snacks').checked,
      dinner: $('well-dinner').value,
      dinner_done: $('done-dinner').checked,
      water_glasses: Number($('well-water').value || 0),
      study_screen_mins: Number($('well-study-screen').value || 0),
      distraction_screen_mins: Number($('well-distraction').value || 0),
      meal_notes: $('well-notes').value
    };

    const { error } = await db().from('daily_wellness').upsert(record, {
      onConflict: 'user_id,log_date'
    });
    if (error) throw error;
    showToast('Wellness tracker saved ♡');
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

/* SETTINGS */
window.saveSettings = async event => {
  event.preventDefault();
  try {
    const { error } = await db().from('profiles').update({
      daily_focus_target_mins: Number($('setting-focus').value),
      daily_water_target_glasses: Number($('setting-water').value)
    }).eq('id', S.me.id);
    if (error) throw error;
    showToast('Settings saved ♡');
    await refreshAllData();
  } catch (error) { errorMessage(error); }
};

/* GLOBAL ERROR REPORTING */
window.addEventListener('unhandledrejection', event => {
  console.error('Unhandled promise rejection:', event.reason);
});

console.log('NEET Together app.js loaded successfully ♡');
/* =====================================
   NEET TOGETHER ♡
   STUDY STREAK + LIVE LOCATION
===================================== */

window.studyLocationWatch = null;
window.studyLocationChannel = null;

const studyDB = () => window.sb;

function studyToday() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

// =====================================
// STUDY STREAKS
// =====================================

window.recordStudyMinutes = async function (minutes) {
  const user = STATE.user;
  const room = STATE.room;
  const db = studyDB();

  if (!user || !room || !db) return;

  const today = studyToday();

  const { data, error } = await db
    .from("study_days")
    .select("study_minutes")
    .eq("room_id", room.id)
    .eq("user_id", user.id)
    .eq("study_date", today)
    .maybeSingle();

  if (error) {
    console.error("Study streak:", error);
    return;
  }

  const total = (data?.study_minutes || 0) + minutes;

  const { error: saveError } = await db
    .from("study_days")
    .upsert({
      room_id: room.id,
      user_id: user.id,
      study_date: today,
      study_minutes: total
    }, {
      onConflict: "room_id,user_id,study_date"
    });

  if (saveError) console.error(saveError);
  await window.loadStudyStreak();
};

window.loadStudyStreak = async function () {
  const user = STATE.user;
  const room = STATE.room;
  const db = studyDB();

  if (!user || !room || !db) return null;

  const { data, error } = await db
    .from("study_days")
    .select("study_date,study_minutes")
    .eq("room_id", room.id)
    .eq("user_id", user.id)
    .order("study_date", { ascending: false });

  if (error) {
    console.error(error);
    return null;
  }

  const completed = (data || [])
    .filter(x => x.study_minutes >= 60)
    .map(x => x.study_date);

  const today = studyToday();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  const yesterdayKey = [
    yesterday.getFullYear(),
    String(yesterday.getMonth() + 1).padStart(2, "0"),
    String(yesterday.getDate()).padStart(2, "0")
  ].join("-");

  let streak = 0;
  let cursor = completed.includes(today)
    ? new Date(today + "T12:00:00")
    : completed.includes(yesterdayKey)
      ? new Date(yesterdayKey + "T12:00:00")
      : null;

  while (cursor) {
    const key = [
      cursor.getFullYear(),
      String(cursor.getMonth() + 1).padStart(2, "0"),
      String(cursor.getDate()).padStart(2, "0")
    ].join("-");

    if (!completed.includes(key)) break;

    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    currentStreak: streak,
    completedDays: completed,
    totalDays: completed.length
  };
};

// =====================================
// LIVE LOCATION SHARING
// =====================================

window.startLiveLocation = async function () {
  if (!navigator.geolocation) {
    alert("Location is not supported by this browser.");
    return;
  }

  if (!STATE.user || !STATE.room) {
    alert("Please join your study room first.");
    return;
  }

  if (!window.isSecureContext) {
    alert("Live location requires HTTPS.");
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async () => {
      if (window.studyLocationWatch !== null) {
        navigator.geolocation.clearWatch(
          window.studyLocationWatch
        );
      }

      window.studyLocationWatch =
        navigator.geolocation.watchPosition(
          async position => {
            const { latitude, longitude } = position.coords;

            const { error } = await studyDB()
              .from("live_locations")
              .upsert({
                room_id: STATE.room.id,
                user_id: STATE.user.id,
                latitude,
                longitude,
                sharing: true,
                updated_at: new Date().toISOString()
              }, {
                onConflict: "room_id,user_id"
              });

            if (error) console.error(error);
          },
          error => {
            console.error("Location error:", error);
            alert("Location update failed. Check permissions.");
          },
          {
            enableHighAccuracy: true,
            maximumAge: 5000,
            timeout: 15000
          }
        );

      await window.loadPartnerLiveLocation();
    },
    error => {
      alert("Please allow location permission to continue.");
      console.error(error);
    },
    { enableHighAccuracy: true, timeout: 15000 }
  );
};

window.stopLiveLocation = async function () {
  if (window.studyLocationWatch !== null) {
    navigator.geolocation.clearWatch(
      window.studyLocationWatch
    );
    window.studyLocationWatch = null;
  }

  if (!STATE.user || !STATE.room) return;

  const { error } = await studyDB()
    .from("live_locations")
    .update({
      sharing: false,
      latitude: null,
      longitude: null,
      updated_at: new Date().toISOString()
    })
    .eq("room_id", STATE.room.id)
    .eq("user_id", STATE.user.id);

  if (error) console.error(error);
};

window.loadPartnerLiveLocation = async function () {
  if (!STATE.user || !STATE.room) return [];

  const { data, error } = await studyDB()
    .from("live_locations")
    .select("*")
    .eq("room_id", STATE.room.id)
    .eq("sharing", true)
    .neq("user_id", STATE.user.id);

  if (error) {
    console.error(error);
    return [];
  }

  return data || [];
};

// =====================================
// REALTIME PARTNER LOCATION
// =====================================

window.subscribeLiveLocation = function () {
  if (!STATE.room || !STATE.user) return;

  if (window.studyLocationChannel) {
    studyDB().removeChannel(window.studyLocationChannel);
  }

  window.studyLocationChannel = studyDB()
    .channel("live-location-" + STATE.room.id)
    .on(
      "postgres_changes",

/* =========================================
   NEET TOGETHER ♡
   COMPLETE STREAK + LIVE LOCATION MODULE
========================================= */

window.studyLocationWatch = null;
window.studyLocationChannel = null;

const STUDY_GOAL_MINUTES = 60;

// DATE HELPERS
function studyDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftStudyDate(key, amount) {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() + amount);
  return studyDateKey(d);
}

// CALCULATE STREAK
function calculateStudyStats(rows) {
  const completed = [...new Set(
    (rows || [])
      .filter(x => Number(x.study_minutes) >= STUDY_GOAL_MINUTES)
      .map(x => x.study_date)
  )].sort();

  const today = todayISO();
  const yesterday = shiftStudyDate(today, -1);

  let current = 0;
  let cursor = completed.includes(today)
    ? today
    : completed.includes(yesterday)
      ? yesterday
      : null;

  while (cursor && completed.includes(cursor)) {
    current++;
    cursor = shiftStudyDate(cursor, -1);
  }

  let longest = 0;
  let run = 0;
  let previous = null;

  for (const date of completed) {
    run = previous && shiftStudyDate(previous, 1) === date
      ? run + 1
      : 1;

    longest = Math.max(longest, run);
    previous = date;
  }

  const todayRow = (rows || []).find(x => x.study_date === today);

  return {
    current,
    longest,
    completed,
    todayMinutes: Number(todayRow?.study_minutes || 0),
    totalDays: completed.length
  };
}

// LOAD BOTH PARTNERS' STUDY DAYS
window.loadStudyStats = async function () {
  if (!S.room || !S.user) return;

  const { data, error } = await db()
    .from('study_days')
    .select('user_id,study_date,study_minutes')
    .eq('room_id', S.room.id)
    .order('study_date', { ascending: true });

  if (error) {
    console.error('Study stats:', error);
    return;
  }

  S.studyDays = data || [];

  S.streakStats = calculateStudyStats(
    S.studyDays.filter(x => x.user_id === S.user.id)
  );

  S.partnerStreakStats = calculateStudyStats(
    S.studyDays.filter(x =>
      x.user_id === S.partner?.id
    )
  );

  if (S.route === 'dashboard') {
    renderStreakWidget();
  }
};

// RECORD COMPLETED STUDY MINUTES
window.recordStudyMinutes = async function (minutes) {
  if (!S.user || !S.room) return;

  minutes = Math.floor(Number(minutes));

  if (!Number.isFinite(minutes) || minutes <= 0) return;

  const today = todayISO();

  const { data, error } = await db()
    .from('study_days')
    .select('study_minutes')
    .eq('room_id', S.room.id)
    .eq('user_id', S.user.id)
    .eq('study_date', today)
    .maybeSingle();

  if (error) throw error;

  const total = Number(data?.study_minutes || 0) + minutes;

  const { error: saveError } = await db()
    .from('study_days')
    .upsert({
      room_id: S.room.id,
      user_id: S.user.id,
      study_date: today,
      study_minutes: total
    }, {
      onConflict: 'room_id,user_id,study_date'
    });

  if (saveError) throw saveError;

  await window.loadStudyStats();
};

// MONTHLY CALENDAR
window.changeStreakMonth = function (amount) {
  const d = new Date(
    S.streakCalendarYear,
    S.streakCalendarMonth + amount,
    1
  );

  S.streakCalendarMonth = d.getMonth();
  S.streakCalendarYear = d.getFullYear();

  renderStreakWidget();
};

function buildStreakCalendar() {
  const year = S.streakCalendarYear;
  const month = S.streakCalendarMonth;

  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();

  const completed = new Set(
    S.streakStats?.completed || []
  );

  let html = `
    <div class="flex-between" style="margin-bottom:12px">
      <button class="btn-secondary"
        onclick="changeStreakMonth(-1)">‹</button>
      <strong>${new Date(year, month).toLocaleDateString(
        'en-IN', { month: 'long', year: 'numeric' }
      )}</strong>
      <button class="btn-secondary"
        onclick="changeStreakMonth(1)">›</button>
    </div>
    <div class="grid-7" style="text-align:center">
      ${['S','M','T','W','T','F','S'].map(d =>
        `<strong class="muted-text">${d}</strong>`
      ).join('')}
  `;

  for (let i = 0; i < first; i++) {
    html += '<span></span>';
  }

  for (let day = 1; day <= days; day++) {
    const key = studyDateKey(new Date(year, month, day));
    const done = completed.has(key);

    html += `
      <div style="
        padding:8px 2px;
        border-radius:10px;
        text-align:center;
        background:${done ? '#16845b' : 'var(--surface-secondary, #eee)'};
        color:${done ? '#fff' : 'inherit'};
      ">
        ${done ? '✓' : day}
      </div>
    `;
  }

  html += '</div>';
  return html;
}

// RENDER STREAK WIDGET
window.renderStreakWidget = function () {
  const el = $('streak-widget');
  if (!el) return;

  const me = S.streakStats || {
    current: 0, longest: 0, todayMinutes: 0
  };

  const partner = S.partnerStreakStats || {
    current: 0, longest: 0
  };

  el.innerHTML = `
    <div class="grid-2">
      <div class="sub-card">
        <p class="muted-text">Your Current Streak</p>
        <h2 class="serif-title">🔥 ${me.current} days</h2>
      </div>
      <div class="sub-card">
        <p class="muted-text">Longest Streak</p>
        <h2 class="serif-title">${me.longest} days</h2>
      </div>
      <div class="sub-card">
        <p class="muted-text">Today's Study</p>
        <h2>${me.todayMinutes} min</h2>
      </div>
      <div class="sub-card">
        <p class="muted-text">Partner's Streak</p>
        <h2 class="serif-subtitle">🔥 ${partner.current} days</h2>
      </div>
    </div>

    <p class="muted-text" style="margin-top:12px">
      Daily streak goal: ${STUDY_GOAL_MINUTES} minutes
    </p>

    ${progressBar(
      Math.min(100, me.todayMinutes / STUDY_GOAL_MINUTES * 100)
    )}

    <div style="margin-top:18px">
      <h3>Monthly Study Calendar 📅</h3>
      ${buildStreakCalendar()}
    </div>
  `;
};

// LOCATION: LOAD
window.loadLiveLocations = async function () {
  if (!S.user || !S.room) return [];

  const { data, error } = await db()
    .from('live_locations')
    .select('*')
    .eq('room_id', S.room.id)
    .eq('sharing', true)
    .neq('user_id', S.user.id);

  if (error) {
    console.error(error);
    return [];
  }

  S.liveLocations = data || [];
  renderLiveLocationWidget();

  return S.liveLocations;
};

// LOCATION: RENDER
window.renderLiveLocationWidget = function () {
  const el = $('location-widget');
  if (!el) return;

  const partner = S.liveLocations?.[0];

  const mySharing = S.myLocationSharing === true;

  let partnerHTML = `
    <p class="muted-text">Your partner is not sharing their location.</p>
  `;

  if (partner) {
    const lat = Number(partner.latitude);
    const lng = Number(partner.longitude);

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      partnerHTML = `
        <p class="pill">Partner is sharing 📍</p>
        <p class="muted-text">
          Updated: ${new Date(partner.updated_at).toLocaleTimeString()}
        </p>
        <button class="btn-secondary full-width"
          onclick="openPartnerMap(${lat},${lng})">
          Open Partner Location in Maps
        </button>
      `;
    }
  }

  el.innerHTML = `
    <div class="sub-card">
      <p><strong>Your Location Sharing</strong></p>
      <p class="muted-text">
        ${mySharing ? 'Your location is being shared.' : 'Location sharing is OFF.'}
      </p>
      <button class="${mySharing ? 'btn-danger-ghost' : 'btn-primary'} full-width"
        onclick="${mySharing ? 'stopLiveLocation()' : 'startLiveLocation()'}">
        ${mySharing ? 'Stop Sharing' : 'Start Sharing 📍'}
      </button>
    </div>

    <div class="sub-card" style="margin-top:12px">
      <strong>Partner's Location</strong>
      ${partnerHTML}
    </div>
  `;
};

// LOCATION: START
window.startLiveLocation = async function () {
  if (!navigator.geolocation) {
    showToast('Location is not supported by this browser.');
    return;
  }

  if (!window.isSecureContext) {
    showToast('Live location requires a secure HTTPS page.');
    return;
  }

  if (!S.user || !S.room) return;

  if (!confirm('Share your live location with your study partner?')) {
    return;
  }

  try {
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        reject,
        { enableHighAccuracy: true, timeout: 15000 }
      );
    });

    const savePosition = async pos => {
      const { latitude, longitude } = pos.coords;

      const { error } = await db()
        .from('live_locations')
        .upsert({
          room_id: S.room.id,
          user_id: S.user.id,
          latitude,
          longitude,
          sharing: true,
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'room_id,user_id'
        });

      if (error) throw error;
    };

    await savePosition(position);

    if (window.studyLocationWatch !== null) {
      navigator.geolocation.clearWatch(
        window.studyLocationWatch
      );
    }

    S.myLocationSharing = true;

    window.studyLocationWatch =
      navigator.geolocation.watchPosition(
        pos => savePosition(pos).catch(error => {
          console.error('Location update failed:', error);
        }),
        error => {
          console.error(error);
          showToast('Location update failed. Check permissions.');
        },
        {
          enableHighAccuracy: true,
          maximumAge: 5000,
          timeout: 15000
        }
      );

    showToast('Live location sharing started ♡');
    renderLiveLocationWidget();

  } catch (error) {
    console.error(error);
    showToast('Unable to access location. Please check permission.');
  }
};

// LOCATION: STOP
window.stopLiveLocation = async function () {
  if (window.studyLocationWatch !== null) {
    navigator.geolocation.clearWatch(
      window.studyLocationWatch
    );
    window.studyLocationWatch = null;
  }

  if (!S.user || !S.room) return;

  try {
    const { error } = await db()
      .from('live_locations')
      .update({
        sharing: false,
        latitude: null,
        longitude: null,
        updated_at: new Date().toISOString()
      })
      .eq('room_id', S.room.id)
      .eq('user_id', S.user.id);

    if (error) throw error;

    S.myLocationSharing = false;
    showToast('Live location sharing stopped.');
    renderLiveLocationWidget();

  } catch (error) {
    errorMessage(error);
  }
};

// OPEN MAP
window.openPartnerMap = function (lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  window.open(
    `https://www.google.com/maps?q=${lat},${lng}`,
    '_blank',
    'noopener'
  );
};

// REALTIME LOCATION
window.subscribeLiveLocation = function () {
  if (!S.room || !S.user) return;

  if (window.studyLocationChannel) {
    db().removeChannel(window.studyLocationChannel);
  }

  window.studyLocationChannel = db()
    .channel('neet-live-location-' + S.room.id)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'live_locations',
      filter: 'room_id=eq.' + S.room.id
    }, () => {
      window.loadLiveLocations();
    })
    .subscribe();
};

// LOAD MY SHARING STATUS
window.loadMyLocationStatus = async function () {
  if (!S.user || !S.room) return;

  const { data, error } = await db()
    .from('live_locations')
    .select('sharing')
    .eq('room_id', S.room.id)
    .eq('user_id', S.user.id)
    .maybeSingle();

  if (error) {
    console.error(error);
    return;
  }

  if (window.studyLocationWatch !== null) {
    S.myLocationSharing = true;
  } else {
    S.myLocationSharing = false;

    if (data?.sharing === true) {
      const { error: stopError } = await db()
        .from('live_locations')
        .update({
          sharing: false,
          latitude: null,
          longitude: null
        })
        .eq('room_id', S.room.id)
        .eq('user_id', S.user.id);

      if (stopError) console.error(stopError);
    }
  }

  renderLiveLocationWidget();
};

// INITIALIZE DASHBOARD FEATURES
window.loadDashboardFeatures = async function () {
  await Promise.all([
    window.loadStudyStats(),
    window.loadMyLocationStatus(),
    window.loadLiveLocations()
  ]);

  window.subscribeLiveLocation();
};

console.log('NEET Together streak and location module loaded ♡');
