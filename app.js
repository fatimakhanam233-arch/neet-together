window.STATE = {
  route: 'dashboard', user: null, me: null, partner: null, room: null,
  schedules: [], attendance: [], tasks: [], chapters: [], progress: [],
  tests: [], focus: [], messages: [], wellness: [], viewTz: null,
  selectedDay: new Date().getDay(), activeSubject: 'Biology',
  timerSeconds: 1500, timerDurationMins: 25, timerLabel: 'Focus Session',
  timerInterval: null, deferredInstallPrompt: null
};

window.showToast = function (msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
};

setInterval(() => {
  const el = document.getElementById('live-clocks');
  if (!el) return;
  const now = new Date();
  const ksa = now.toLocaleTimeString('en-US', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' });
  const ind = now.toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  el.textContent = 🇸🇦 ${ksa} • 🇮🇳 ${ind};
}, 1000);

window.addEventListener('DOMContentLoaded', async () => {
  try {
    await ensureSupabase();
    const { data: { session } } = await sb.auth.getSession();
    if (session?.user) {
      STATE.user = session.user;
      await bootStudyRoom();
    }
  } catch (err) {
    showToast('Connecting error: ' + err.message);
  }
});

window.switchAuthTab = function (tab) {
  ['login', 'register', 'reset'].forEach((t) => {
    document.getElementById(tab-${t}).classList.toggle('active', t === tab);
    document.getElementById(${t}-form).classList.toggle('hidden', t !== tab);
  });
};

window.handleLogin = async function (e) {
  e.preventDefault();
  showToast('Entering study room... ♡');
  await ensureSupabase();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return showToast(error.message);
  STATE.user = data.user;
  await bootStudyRoom();
};

window.handleRegister = async function (e) {
  e.preventDefault();
  showToast('Creating your private space... ✦');
  await ensureSupabase();
  const invite = document.getElementById('reg-invite').value.trim();
  const name = document.getElementById('reg-name').value.trim();
  const role = document.getElementById('reg-role').value;
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const tz = role === 'ksa' ? 'Asia/Riyadh' : 'Asia/Kolkata';

  const { data, error } = await sb.auth.signUp({ email, password });
  if (error) return showToast(error.message);
  if (!data.session) return showToast('Sign up done! Now Sign In.');

  STATE.user = data.user;
  const { error: joinErr } = await sb.rpc('join_private_room', {
    p_invite_code: invite, p_display_name: name, p_timezone: tz, p_role: role
  });
  if (joinErr) {
    await sb.auth.signOut();
    return showToast(joinErr.message);
  }
  await bootStudyRoom();
  await loadDefaultScheduleForMe(true);
};

window.handlePasswordReset = async function (e) {
  e.preventDefault();
  await ensureSupabase();
  const email = document.getElementById('reset-email').value.trim();
  const { error } = await sb.auth.resetPasswordForEmail(email);
  if (error) return showToast(error.message);
  showToast('Password reset email sent ♡');
};

window.handleLogout = async function () {
  if (STATE.me) {
    await sb.from('profiles').update({ study_status: 'Offline', last_active: new Date().toISOString() }).eq('id', STATE.me.id);
  }
  await sb.auth.signOut();
  location.reload();
};

async function bootStudyRoom() {
  const { data: member } = await sb.from('room_members').select('room_id').eq('user_id', STATE.user.id).maybeSingle();

if (!member) {
    showToast('Account not linked to room yet. Use Invite Join.');
    await sb.auth.signOut();
    return;
  }
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  await sb.from('profiles').update({ study_status: 'Studying ♡', last_active: new Date().toISOString() }).eq('id', STATE.user.id);
  await refreshAllData();
  subscribeRealtime();
}

async function refreshAllData() {
  const [
    { data: room }, { data: profiles }, { data: schedules }, { data: attendance },
    { data: tasks }, { data: chapters }, { data: progress }, { data: tests },
    { data: focus }, { data: messages }, { data: wellness }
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

  STATE.room = room;
  STATE.me = profiles?.find((p) => p.id === STATE.user.id);
  STATE.partner = profiles?.find((p) => p.id !== STATE.user.id) || null;
  STATE.schedules = schedules || [];
  STATE.attendance = attendance || [];
  STATE.tasks = tasks || [];
  STATE.chapters = chapters || [];
  STATE.progress = progress || [];
  STATE.tests = tests || [];
  STATE.focus = focus || [];
  STATE.messages = messages || [];
  STATE.wellness = wellness || [];
  if (!STATE.viewTz && STATE.me) STATE.viewTz = STATE.me.timezone;

  updateUnreadBadge();
  renderCurrentRoute();
}

function subscribeRealtime() {
  sb.channel('neet-room-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => refreshAllData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => refreshAllData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => refreshAllData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chapter_progress' }, () => refreshAllData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'focus_sessions' }, () => refreshAllData())
    .subscribe();
}

function updateUnreadBadge() {
  const unread = STATE.messages.filter((m) => m.sender_id !== STATE.me?.id && !m.is_read).length;
  const badge = document.getElementById('unread-badge');
  if (!badge) return;
  badge.textContent = unread;
  badge.classList.toggle('hidden', unread === 0);
}

window.navigateTo = async function (route) {
  STATE.route = route;
  document.querySelectorAll('.nav-item, .bnav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.route === route);
  });
  if (route === 'chat' && STATE.me) {
    await sb.from('messages').update({ is_read: true }).eq('room_id', STATE.room.id).neq('sender_id', STATE.me.id).eq('is_read', false);
    await refreshAllData();
    return;
  }
  renderCurrentRoute();
};

window.toggleMoreMenu = function () {
  document.getElementById('more-drawer')?.classList.toggle('hidden');
};

function renderCurrentRoute() {
  const main = document.getElementById('main-content');
  if (!main || !STATE.me) return;
  const views = {
    dashboard: renderDashboard, timetable: renderTimetable, planner: renderPlanner,
    chapters: renderChapters, tests: renderTests, focus: renderFocus,
    chat: renderChat, wellness: renderWellness, settings: renderSettings
  };
  main.innerHTML = (views[STATE.route] || renderDashboard)(STATE);
  if (STATE.route === 'chat') {
    const box = document.getElementById('chat-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }
}

window.toggleViewTimezone = function () {
  STATE.viewTz = STATE.viewTz === 'Asia/Riyadh' ? 'Asia/Kolkata' : 'Asia/Riyadh';
  renderCurrentRoute();
};
window.selectScheduleDay = function (day) { STATE.selectedDay = day; renderCurrentRoute(); };
window.loadDefaultScheduleForMe = async function (silent = false) {
  const role = STATE.me.partner_role === 'india' ? 'india' : 'ksa';
  await sb.from('schedules').delete().eq('user_id', STATE.me.id);
  const rows = DEFAULT_SCHEDULES[role].map((item) => ({ ...item, room_id: STATE.room.id, user_id: STATE.me.id }));
  await sb.from('schedules').insert(rows);
  if (!silent) showToast('Default schedule loaded ♡');
  await refreshAllData();
};
window.addScheduleSlot = async function (e) {
  e.preventDefault();
  await sb.from('schedules').insert({
    room_id: STATE.room.id, user_id: STATE.me.id,
    day_of_week: Number(document.getElementById('sch-day').value),
    title: document.getElementById('sch-title').value.trim(),
    class_type: document.getElementById('sch-type').value,
    start_time: document.getElementById('sch-start').value,
    end_time: document.getElementById('sch-end').value,
    source_timezone: STATE.me.timezone
  });
  showToast('Class added ✦');
  await refreshAllData();
};
window.deleteSchedule = async function (id) { await sb.from('schedules').delete().eq('id', id); await refreshAllData(); };
window.markAttendance = async function (scheduleId, status) {
  await sb.from('attendance').upsert({
    room_id: STATE.room.id, user_id: STATE.me.id, schedule_id: scheduleId, log_date: todayISO(), status
  }, { onConflict: 'user_id,schedule_id,log_date' });
  showToast(Marked ${status} ♡);
  await refreshAllData();
};
window.addTask = async function (e) {
  e.preventDefault();
  await sb.from('tasks').insert({
    room_id: STATE.room.id, created_by: STATE.me.id,
    title: document.getElementById('task-title').value.trim(),
    subject: document.getElementById('task-subject').value,
    assigned_to: document.getElementById('task-assign').value,
