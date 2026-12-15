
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
          <p class="muted-text">${esc(p.status || 'Not Started')} · ${Number(
