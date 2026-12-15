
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
  timerInterval: null
};

window.showToast = function (msg) {
  const el = document.getElementById('toast');
  if (!el) return;

  el.textContent = msg;
  el.classList.remove('hidden');

  clearTimeout(window._t);
  window._t = setTimeout(() => {
    el.classList.add('hidden');
  }, 3500);
};

// Saudi Arabia and India clocks
setInterval(() => {
  const el = document.getElementById('live-clocks');
  if (!el) return;

  const now = new Date();

  const saudi = now.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Riyadh',
    hour: '2-digit',
    minute: '2-digit'
  });

  const india = now.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit'
  });

  el.textContent = `🇸🇦 ${saudi} • 🇮🇳 ${india}`;
}, 1000);


// Check existing login session
window.addEventListener('DOMContentLoaded', async () => {
  try {
    await ensureSupabase();

    const { data, error } = await sb.auth.getSession();

    if (error) throw error;

    if (data.session?.user) {
      STATE.user = data.session.user;
      await bootStudyRoom();
    }
  } catch (error) {
    showToast(error.message);
  }
});


// LOGIN
window.handleLogin = async function (e) {
  e.preventDefault();

  try {
    showToast('Entering study room... ♡');

    await ensureSupabase();

    const { data, error } = await sb.auth.signInWithPassword({
      email: document.getElementById('login-email').value.trim(),
      password: document.getElementById('login-password').value
    });

    if (error) throw error;

    STATE.user = data.user;

    await bootStudyRoom();

  } catch (error) {
    showToast(error.message);
  }
};


// REGISTER
window.handleRegister = async function (e) {
  e.preventDefault();

  try {
    showToast('Creating private space... ✦');

    await ensureSupabase();

    const role = document.getElementById('reg-role').value;

    const { data, error } = await sb.auth.signUp({
      email: document.getElementById('reg-email').value.trim(),
      password: document.getElementById('reg-password').value
    });

    if (error) throw error;

    if (!data.user) {
      showToast('Please check your email to confirm registration.');
      return;
    }

    STATE.user = data.user;

    if (!data.session) {
      showToast('Check your email to confirm your account first.');
      return;
    }

    const { error: joinErr } = await sb.rpc('join_private_room', {
      p_invite_code: document.getElementById('reg-invite').value.trim(),
      p_display_name: document.getElementById('reg-name').value.trim(),
      p_timezone: role === 'ksa' ? 'Asia/Riyadh' : 'Asia/Kolkata',
      p_role: role
    });

    if (joinErr) throw joinErr;

    await bootStudyRoom();
    await loadDefaultScheduleForMe(true);

  } catch (error) {
    showToast(error.message);
  }
};


// PASSWORD RESET
window.handlePasswordReset = async function (e) {
  e.preventDefault();

  try {
    await ensureSupabase();

    const { error } = await sb.auth.resetPasswordForEmail(
      document.getElementById('reset-email').value.trim()
    );

    if (error) throw error;

    showToast('Password reset email sent ♡');

  } catch (error) {
    showToast(error.message);
  }
};


// LOGOUT
window.handleLogout = async function () {
  try {
    if (STATE.me) {
      await sb.from('profiles')
        .update({ study_status: 'Offline' })
        .eq('id', STATE.me.id);
    }

    await sb.auth.signOut();
    location.reload();

  } catch (error) {
    showToast(error.message);
  }
};


// OPEN STUDY ROOM
async function bootStudyRoom() {
  const { data: member, error } = await sb
    .from('room_members')
    .select('room_id')
    .eq('user_id', STATE.user.id)
    .maybeSingle();

  if (error) {
    showToast(error.message);
    return;
  }

  if (!member) {
    showToast('Account not linked to room.');
    await sb.auth.signOut();
    return;
  }

  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  await sb.from('profiles')
    .update({
      study_status: 'Studying ♡',
      last_active: new Date().toISOString()
    })
    .eq('id', STATE.user.id);

  await refreshAllData();

  sb.channel('neet-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public' },
      () => refreshAllData()
    )
    .subscribe();
}


// REFRESH DATABASE DATA
async function refreshAllData() {
  const [
    r1, r2, r3, r4, r5, r6,
    r7, r8, r9, r10, r11
  ] = await Promise.all([
    sb.from('rooms').select('*').single(),
    sb.from('profiles').select('*'),
    sb.from('schedules').select('*').order('start_time'),
    sb.from('attendance').select('*'),
    sb.from('tasks').select('*').order('created_at', { ascending: false }),
    sb.from('chapters').select('*').order('order_index'),
    sb.from('chapter_progress').select('*'),
    sb.from('test_results').select('*').order('test_date', { ascending: false }),
    sb.from('focus_sessions').select('*').order('created_at', { ascending: false }),
    sb.from('messages').select('*').order('created_at', { ascending: true }).limit(100),
    sb.from('daily_wellness').select('*')
  ]);

  STATE.room = r1.data;
  STATE.me = r2.data?.find(p => p.id === STATE.user.id);
  STATE.partner = r2.data?.find(p => p.id !== STATE.user.id) || null;

  STATE.schedules = r3.data || [];
  STATE.attendance = r4.data || [];
  STATE.tasks = r5.data || [];
  STATE.chapters = r6.data || [];
  STATE.progress = r7.data || [];
  STATE.tests = r8.data || [];
  STATE.focus = r9.data || [];
  STATE.messages = r10.data || [];
  STATE.wellness = r11.data || [];

  if (!STATE.viewTz && STATE.me) {
    STATE.viewTz = STATE.me.timezone;
  }

  const unread = STATE.messages.filter(
    m => m.sender_id !== STATE.me?.id && !m.is_read
  ).length;

  const badge = document.getElementById('unread-badge');

  if (badge) {
    badge.textContent = unread;
    badge.classList.toggle('hidden', unread === 0);
  }

  renderCurrentRoute();
}


// NAVIGATION
window.navigateTo = async function (route) {
  STATE.route = route;

  document.querySelectorAll('.nav-item, .bnav-item')
    .forEach(el => {
      el.classList.toggle('active', el.dataset.route === route);
    });

  if (route === 'chat' && STATE.me && STATE.room) {
    await sb.from('messages')
      .update({ is_read: true })
      .eq('room_id', STATE.room.id)
      .neq('sender_id', STATE.me.id)
      .eq('is_read', false);

    await refreshAllData();
    return;
  }

  renderCurrentRoute();
};


window.toggleMoreMenu = () => {
  document.getElementById('more-drawer')?.classList.toggle('hidden');
};


// RENDER CURRENT PAGE
function renderCurrentRoute() {
  const main = document.getElementById('main-content');

  if (!main || !STATE.me) return;

  const views = {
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

  main.innerHTML = (views[STATE.route] || renderDashboard)(STATE);

  if (STATE.route === 'chat') {
    const box = document.getElementById('chat-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }
}


// TIMEZONE
window.toggleViewTimezone = () => {
  STATE.viewTz =
    STATE.viewTz === 'Asia/Riyadh'
      ? 'Asia/Kolkata'
      : 'Asia/Riyadh';

  renderCurrentRoute();
};


// SCHEDULE DAY
window.selectScheduleDay = (d) => {
  STATE.selectedDay = d;
  renderCurrentRoute();
};


// DEFAULT SCHEDULE
window.loadDefaultScheduleForMe = async (silent) => {
  await sb.from('schedules')
    .delete()
    .eq('user_id', STATE.me.id);

  await sb.from('schedules').insert(
    DEFAULT_SCHEDULES[
      STATE.me.partner_role === 'india' ? 'india' : 'ksa'
    ].map(i => ({
      ...i,
      room_id: STATE.room.id,
      user_id: STATE.me.id
    }))
  );

  if (!silent) showToast('Default schedule loaded ♡');

  await refreshAllData();
};


// ADD SCHEDULE
window.addScheduleSlot = async (e) => {
  e.preventDefault();

  await sb.from('schedules').insert({
    room_id: STATE.room.id,
    user_id: STATE.me.id,
    day_of_week: +document.getElementById('sch-day').value,
    title: document.getElementById('sch-title').value,
    class_type: document.getElementById('sch-type').value,
    start_time: document.getElementById('sch-start').value,
    end_time: document.getElementById('sch-end').value,
    source_timezone: STATE.me.timezone
  });

  showToast('Class added ✦');
  await refreshAllData();
};


// DELETE SCHEDULE
window.deleteSchedule = async (id) => {
  await sb.from('schedules').delete().eq('id', id);
  await refreshAllData();
};


// ATTENDANCE
window.markAttendance = async (id, status) => {
  await sb.from('attendance').upsert({
    room_id: STATE.room.id,
    user_id: STATE.me.id,
    schedule_id: id,
    log_date: todayISO(),
    status
  }, {
    onConflict: 'user_id,schedule_id,log_date'
  });

  showToast(`Marked ${status} ♡`);
  await refreshAllData();
};


// ADD TASK
window.addTask = async (e) => {
  e.preventDefault();

  await sb.from('tasks').insert({
    room_id: STATE.room.id,
    created_by: STATE.me.id,
    title: document.getElementById('task-title').value,
    subject: document.getElementById('task-subject').value,
    assigned_to: document.getElementById('task-assign').value,
    priority: document.getElementById('task-priority').value,
    due_date: document.getElementById('task-due').value
  });

  showToast('Task added ✨');
  await refreshAllData();
};


// TASK CONTROLS
window.toggleTask = async (id, done) => {
  await sb.from('tasks')
    .update({
      is_completed: done,
      completed_by: done ? STATE.me.id : null
    })
    .eq('id', id);

  await refreshAllData();
};

window.deleteTask = async (id) => {
  await sb.from('tasks').delete().eq('id', id);
  await refreshAllData();
};


// CHAPTER SUBJECT
window.selectChapterSubject = (s) => {
  STATE.activeSubject = s;
  renderCurrentRoute();
};


// ADD CHAPTER
window.addChapter = async (e) => {
  e.preventDefault();

  await sb.from('chapters').insert({
    room_id: STATE.room.id,
    subject: STATE.activeSubject,
    unit_name: document.getElementById('ch-unit').value,
    chapter_name: document.getElementById('ch-name').value
  });

  showToast('Chapter added 📚');
  await refreshAllData();
};


// DELETE CHAPTER
window.deleteChapter = async (id) => {
  await sb.from('chapters').delete().eq('id', id);
  await refreshAllData();
};


// UPDATE CHAPTER PROGRESS
window.updateChapterProgress = async (id, st, pct, rev, notes) => {
  const ex = STATE.progress.find(
    p => p.chapter_id === id && p.user_id === STATE.me.id
  ) || {};

  let np = pct != null ? +pct : (ex.progress_pct ?? 0);

  if (st === 'Revised') {
    np = 100;
  } else if (st === 'Not Started') {
    np = 0;
  } else if (st === 'Completed' && np < 80) {
    np = 85;
  }

  await sb.from('chapter_progress').upsert({
    room_id: STATE.room.id,
    chapter_id: id,
    user_id: STATE.me.id,
    status: st ?? ex.status ?? 'Studying',
    progress_pct: Math.min(100, Math.max(0, np)),
    revision_date: rev !== null
      ? (rev ?? null)
      : (ex.revision_date ?? null),
    notes: notes !== null ? notes : (ex.notes || '')
  }, {
    onConflict: 'chapter_id,user_id'
  });

  await refreshAllData();
};
