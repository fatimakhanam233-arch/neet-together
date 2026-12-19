
/* =========================================
   NEET TOGETHER ♡
   COMPLETE APPLICATION
========================================= */

const $ = (id) => document.getElementById(id);
const db = () => window.sb;
window.testSalahPush = async function () {
  try {
    const { data: sessionData, error: sessionError } =
      await db().auth.getSession();

    if (sessionError) throw sessionError;

    if (!sessionData.session) {
      alert("Please sign in first.");
      return;
    }

    const { data, error } = await db().functions.invoke(
      "send-salah-push",
      {
        body: {
          title: "NEET Together 🌙",
          body: "Your Salah push notification test was successful!"
        }
      }
    );

    if (error) throw error;

    alert(JSON.stringify(data));
    } catch (error) {
    let detail = error?.message || String(error);

    try {
      const response = error?.context;

      if (response && typeof response.clone === "function") {
        const responseText = await response.clone().text();

        if (responseText) {
          let responseDetail = responseText;

          try {
            const parsed = JSON.parse(responseText);
            responseDetail =
              parsed.error ||
              parsed.message ||
              parsed.details ||
              JSON.stringify(parsed);
          } catch (_) {}

          detail += " (server: " + response.status + " " +
            responseDetail.slice(0, 600) + ")";
        }
      }
    } catch (_) {}

    alert("Push test failed: " + detail);
  }
};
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
  announcements: [],
  announcementReads: [],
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
  mockExam: null,
  mockExamQuestions: [],
  mockExamAnswers: {},
  mockExamTimer: null,
  mockExamLoading: false,
  streakCalendarMonth: new Date().getMonth(),
  streakCalendarYear: new Date().getFullYear()

};

const S = window.STATE;
let realtimeChannel = null;
let presenceInterval = null;
let typingChannel = null;
let typingStopTimer = null;
let partnerIsTyping = false;
let dashboardChatUnlocked = false;
function esc(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  })[c]);
}

function getPresenceLabel(profile) {
  if (!profile?.last_active) return 'Offline · last seen unavailable';
  const timestamp = new Date(profile.last_active).getTime();
  if (!Number.isFinite(timestamp)) return 'Offline · last seen unavailable';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds <= 75) return '🟢 Online';

  const lastSeen = new Date(timestamp);
  const now = new Date();
  const sameDay = lastSeen.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const timeText = lastSeen.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `⚪ Offline · last seen today at ${timeText}`;
  if (lastSeen.toDateString() === yesterday.toDateString()) {
    return `⚪ Offline · last seen yesterday at ${timeText}`;
  }
  const dateText = lastSeen.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  return `⚪ Offline · last seen ${dateText} at ${timeText}`;
}

function presenceLine(profile, label = '') {
  return `<p class="muted-text" style="margin:3px 0">${label ? `<strong>${esc(label)}</strong> · ` : ''}${esc(getPresenceLabel(profile))}</p>`;
}

async function updateMyPresence() {
  if (!S.user?.id || !S.room?.id || document.visibilityState === 'hidden') return;
  const now = new Date().toISOString();
  const { error } = await db().from('profiles').update({
    study_status: 'Online',
    last_active: now
  }).eq('id', S.user.id);
  if (error) console.warn('Presence update failed:', error.message);
  else if (S.me) {
    S.me.last_active = now;
    S.me.study_status = 'Online';
  }
}

function startPresenceHeartbeat() {
  if (presenceInterval) clearInterval(presenceInterval);
  updateMyPresence().catch(error => console.warn('Presence update failed:', error));
  presenceInterval = setInterval(() => {
    updateMyPresence().catch(error => console.warn('Presence update failed:', error));
  }, 30000);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    updateMyPresence().catch(error => console.warn('Presence update failed:', error));
    refreshAllData().catch(error => console.warn('Presence refresh failed:', error));
  }
});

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
    if (presenceInterval) {
      clearInterval(presenceInterval);
      presenceInterval = null;
    }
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
    study_status: 'Online',
    last_active: new Date().toISOString()
  }).eq('id', S.user.id);

  await refreshAllData();
  startPresenceHeartbeat();

  if (realtimeChannel) {
    await db().removeChannel(realtimeChannel);
  }

  realtimeChannel = db()
    .channel('neet-together-room')
    .on('postgres_changes', {
      event: '*', schema: 'public'
    }, () => refreshAllData().catch(console.error))
    .subscribe();
     typingChannel = db().channel(`neet-chat-typing-${S.room.id}`)
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (!payload || payload.user_id === S.me.id) return;

      partnerIsTyping = payload.typing === true;

      document.querySelectorAll('[data-partner-typing]').forEach(el => {
        el.textContent = partnerIsTyping
          ? `${profileName(S.partner)} is typing…`
          : '';
      });
    })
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
      .eq('room_id', roomId).eq('log_date', todayISO()),
    db().from('announcements').select('*')
      .eq('room_id', roomId).order('created_at', { ascending: false }),
    db().from('announcement_reads').select('*')
  ]);

  const [
    profiles, schedules, attendance, tasks, chapters,
    progress, tests, focus, messages, wellness, announcements,
    announcementReads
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
  'daily_wellness',
  'announcements',
  'announcement_reads'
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
  S.announcements = announcements.data || [];
  S.announcementReads = announcementReads.data || [];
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

    // Keep Salah mounted during background refreshes to prevent scroll jumping.
  if (S.route !== 'salah') {
    renderCurrentRoute();
  }
}
window.markAnnouncementsAsRead = async function () {
  if (!S.user || !S.announcements.length) return;

  const unread = S.announcements.filter(a =>
    !S.announcementReads.some(r =>
      r.announcement_id === a.id &&
      r.user_id === S.user.id
    )
  );
 
  if (!unread.length) return;

  const rows = unread.map(a => ({
    announcement_id: a.id,
    user_id: S.user.id
  }));

  const { error } = await db()
    .from('announcement_reads')
    .upsert(rows, {
      onConflict: 'announcement_id,user_id',
      ignoreDuplicates: true
    });

  if (error) {
    console.error('Could not mark announcements as read:', error);
    return;
  }

  await refreshAllData();
};
/* NAVIGATION */
/* NAVIGATION */
window.navigateTo = async function (route) {
  S.route = route;

  document.querySelectorAll('.nav-item, .bnav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.route === route);
  });
  if (route === 'announcements' && S.me && S.room) {
  await window.markAnnouncementsAsRead();
}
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
    planner: renderPlanner,
    partner: renderPartnerOverview,
    chapters: renderChapters,
    settings: renderSettings,
    salah: () => window.renderSalahPage(),
    announcements: renderAnnouncements
  };

  main.innerHTML = (pages[S.route] || renderDashboard)();
  if (S.route === 'tests' && S.room && !S.mockExam && !S.mockExamLoading) {
    window.loadMockExamForRoom();
  }
  window.applyPrivateChatVisibility();
   if (S.route === 'salah' && typeof window.startSalahCompanion === 'function') {
  window.startSalahCompanion();
   }
  if (S.route === 'dashboard') {
  window.loadDashboardFeatures().catch(console.error);
   }

  if (S.route === 'chat') {
    const box = $('chat-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }
}

/* DASHBOARD PRIVATE CHAT */

function renderDashboardChat() {
  if (localStorage.getItem('dashboardChatHidden') === 'true') {
    return '';
  }

  if (!dashboardChatUnlocked) {
    return card('Our Private Chat 💌', `
      <p class="muted-text">
        Unlock your private messages with your PIN.
      </p>
      <button class="btn-primary"
        onclick="unlockDashboardChat()">
        🔒 Unlock Chat
      </button>
    `);
  }

  const recent = S.messages.slice(-30);

  return card('Our Private Chat 💌', `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      ${presenceLine(S.partner, profileName(S.partner))}
      <button class="btn-secondary"
        onclick="hideDashboardChat()">
        Hide Chat
      </button>
    </div>

    <div id="dashboard-chat-messages"
      class="chat-box"
      style="max-height:320px;overflow-y:auto">
      ${recent.length ? recent.map(m => `
        <div class="sub-card" style="margin:8px 0">
          <strong>${m.sender_id === S.me.id ? 'You' : esc(profileName(S.partner))}</strong>
          <p>${esc(m.content)}</p>
          <p class="muted-text">${new Date(m.created_at).toLocaleString()}${m.sender_id === S.me.id ? (m.is_read ? ' · ✓✓ Seen' : ' · ✓ Sent') : ''}</p>
        </div>
      `).join('') : emptyState('Send your first message ♡')}
    </div>
    
    <p class="muted-text" data-partner-typing></p>
   
    <form onsubmit="sendDashboardMessage(event)"
      class="flex-row" style="margin-top:12px">
      <input id="dashboard-chat-input"
       required maxlength="4000"
       placeholder="Write a message..."
       oninput="handleChatTyping(this)"
       onblur="stopChatTyping()"
       style="flex:1">
      <button class="btn-primary">Send</button>
    </form>
  `);
}

window.hideDashboardChat = function () {
  localStorage.setItem('dashboardChatHidden', 'true');
  dashboardChatUnlocked = false;
  renderCurrentRoute();
};


window.unlockDashboardChat = async function () {
  if (dashboardChatUnlocked) return;

  const isAatif = S.me?.id === '1ce36cc7-f544-4792-86ad-98a450215d37';

  if (isAatif &&
      (!localStorage.getItem('neetChatPinSalt') ||
       !localStorage.getItem('neetChatPinHash'))) {

    const pin = window.prompt('Create your Private Chat PIN (4–8 digits):');
    if (!pin) return;

    if (!/^\d{4,8}$/.test(pin)) {
      showToast('PIN must be 4–8 digits.');
      return;
    }

    const confirmPin = window.prompt('Confirm your new PIN:');
    if (pin !== confirmPin) {
      showToast('PINs do not match.');
      return;
    }

    const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map(b => b.toString(16).padStart(2, '0')).join('');

    const hash = await hashChatPin(pin, salt);
    localStorage.setItem('neetChatPinSalt', salt);
    localStorage.setItem('neetChatPinHash', hash);

    showToast('Your Private Chat PIN is saved 🔒');
  } else {
    const allowed = await window.verifyPrivateChatPin();
    if (!allowed) return;
  }

  dashboardChatUnlocked = true;

  try {
    const { error } = await db().from('messages')
      .update({ is_read: true })
      .eq('room_id', S.room.id)
      .neq('sender_id', S.me.id)
      .eq('is_read', false);

    if (error) throw error;
    await refreshAllData();
  } catch (error) {
    errorMessage(error);
  }
};

window.sendDashboardMessage = async function (event) {
  event.preventDefault();

  try {
    const input = $('dashboard-chat-input');
    const content = input?.value.trim();

    if (!content) return;

    const { error } = await db().from('messages').insert({
      room_id: S.room.id,
      sender_id: S.me.id,
      content,
      msg_type: 'text',
      is_read: false
    });

    if (error) throw error;

    await refreshAllData();

  } catch (error) {
    errorMessage(error);
  }
};

/* NEET COUNTDOWN + DAILY REMINDER */
(function () {
  const examDate = new Date(2027, 4, 2);

  function updateNeetCountdown() {
    const el = document.getElementById("neet-countdown-days");
    if (el) {
      const today = new Date();
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      el.textContent = Math.max(0, Math.ceil((examDate - start) / 86400000));
    }

    const enabled = localStorage.getItem("neetReminderEnabled") === "true";
    const time = localStorage.getItem("neetReminderTime") || "19:00";

    const status = document.getElementById("neet-reminder-status");
    if (status) status.textContent =
      enabled ? "Daily reminder enabled at " + time : "Reminder is off.";

    const input = document.getElementById("neet-reminder-time");
    if (input && input.value !== time) input.value = time;

    if (!enabled || Notification.permission !== "granted") return;

    const now = new Date();
    const current = String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0");

    if (current === time &&
        localStorage.getItem("neetReminderSentDate") !== now.toDateString()) {
      new Notification("NEET Together 🎯", {
        body: "Your daily NEET study reminder is here. Keep going! ♡"
      });
      localStorage.setItem("neetReminderSentDate", now.toDateString());
    }
  }

  window.toggleNeetReminder = async function () {
    const time = document.getElementById("neet-reminder-time")?.value || "19:00";

    if (Notification.permission !== "granted") {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return;
    }

    localStorage.setItem("neetReminderTime", time);
    localStorage.setItem("neetReminderEnabled", "true");
    updateNeetCountdown();
  };

  setInterval(updateNeetCountdown, 1000);
  window.addEventListener("load", updateNeetCountdown);
})();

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
  const newAnnouncements = S.announcements.filter(a =>
  a.author_id !== S.me.id &&
  !S.announcementReads.some(r =>
    r.announcement_id === a.id &&
    r.user_id === S.me.id
  )
);
const unreadMessages = S.messages.filter(m =>
  m.sender_id !== S.me.id && !m.is_read
);
const quranVerses = [
  {
   arabic: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا',
   meaning: 'For indeed, with hardship comes ease.',
   reference: 'Surah Ash-Sharh 94:5'
},
{
   arabic: 'إِنَّ اللَّهَ مَعَ الصَّابِرِينَ',
   meaning: 'Indeed, Allah is with the patient.',
   reference: 'Surah Al-Baqarah 2:153'
},
{
   arabic: 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ',
   meaning: 'Surely in the remembrance of Allah do hearts find comfort.',
   reference: 'Surah Ar-Ra’d 13:28'
},
{
   arabic: 'لَا تَقْنَطُوا مِنْ رَحْمَةِ اللَّهِ',
   meaning: 'Do not despair of the mercy of Allah.',
   reference: 'Surah Az-Zumar 39:53'
},
{
   arabic: 'وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ',
   meaning: 'Whoever relies upon Allah, He is sufficient for them.',
   reference: 'Surah At-Talaq 65:3'
},
{
   arabic: 'وَلَا تَهِنُوا وَلَا تَحْزَنُوا',
   meaning: 'Do not lose heart and do not grieve.',
   reference: 'Surah Aal-e-Imran 3:139'
},
{
   arabic: 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا',
   meaning: 'Allah does not burden a soul beyond what it can bear.',
   reference: 'Surah Al-Baqarah 2:286'
},
{
   arabic: 'ادْعُونِي أَسْتَجِبْ لَكُمْ',
   meaning: 'Call upon Me; I will respond to you.',
   reference: 'Surah Ghafir 40:60'
},
{
   arabic: 'فَٱصْبِرْ صَبْرًا جَمِيلًا',
   meaning: 'So be patient with gracious patience.',
   reference: 'Surah Al-Ma’arij 70:5'
}
];
const today = new Date();
const utcDay = Math.floor(Date.UTC(
today.getUTCFullYear(),
today.getUTCMonth(),
today.getUTCDate()
) / 86400000);
const quranVerse =
quranVerses[((utcDay % quranVerses.length) + quranVerses.length) % quranVerses.length];
  return `

<h1 class="serif-title">Welcome, ${esc(profileName(S.me))} ♡</h1>

   ${('Notification' in window && Notification.permission !== 'granted') ? `
    <section class="card" style="border:2px solid #b58abf;margin:16px 0">
    <h2>🔔 Turn on notifications</h2>
    <p>Enable notifications to receive new announcements from your study partner, even when NEET Together is closed.</p>
    <button class="btn-primary full-width"
      onclick="enablePushNotifications()">
      Enable Notifications
    </button>
    ${Notification.permission === 'denied'
      ? '<p class="muted-text">Notifications are blocked. Please allow them in your iPhone settings.</p>'
      : ''}
  </section>
` : ''}
    ${newAnnouncements.length ? `
  <div class="card" style="border:2px solid #b58abf;margin:16px 0;padding:18px">
    <h2>📢 New Announcement!</h2>
    <p>You have a new announcement from your study partner.</p>
    ${newAnnouncements.map(a => `
      <div class="sub-card" style="margin:10px 0">
        <strong>${esc(a.title)}</strong>
        <p>${esc(a.content)}</p>
        <small class="muted-text">
          ${new Date(a.created_at).toLocaleString()}
        </small>
      </div>
    `).join('')}
    <button class="btn-primary full-width"
      onclick="navigateTo('announcements')">
      View Announcement
    </button>
  </div>
` : ''}
${unreadMessages.length ? `
  <div class="card" style="border:2px solid #b58abf;margin:16px 0;padding:18px">
    <h2>💌 New Message!</h2>
    <p>You have ${unreadMessages.length} unread message${unreadMessages.length === 1 ? '' : 's'} from your study partner.</p>
    <button class="btn-primary full-width" onclick="navigateTo('chat')">
      Open Private Chat
    </button>
  </div>
` : ''}
    ${card('Daily Motivation ♡', `
     <p style="font-size:1.08rem;line-height:1.7;margin:8px 0">${esc(quote)}</p>
     <p class="muted-text">One small step today brings you closer to your white coat. ✨</p>
`)}
${card('Quranic Verse of the Day 🌙', `
  <p dir="rtl" style="font-size:1.65rem;line-height:2;text-align:center;margin:12px 0">
    ${esc(quranVerse.arabic)}
  </p>
  <p style="font-size:1.05rem;line-height:1.7;text-align:center">
    ${esc(quranVerse.meaning)}
  </p>
  <p class="muted-text" style="text-align:center;margin-top:10px">
    ${esc(quranVerse.reference)}
  </p>
`)}
<div class="card" style="margin:16px 0;padding:18px;text-align:center">
  <h2>🎯 NEET UG 2027</h2>
  <div id="neet-countdown-days" style="font-size:3rem;font-weight:bold">—</div>
  <p>Days remaining</p>
  <p class="muted-text">Target date: 2 May 2027 (tentative)</p>
  <hr>
  <strong>Daily NEET reminder</strong>
  <p class="muted-text">Choose your reminder time</p>
  <input id="neet-reminder-time" type="time" value="19:00">
  <button class="btn-primary" onclick="toggleNeetReminder()">Enable reminder</button>
  <p id="neet-reminder-status" class="muted-text">Reminder is off.</p>
  <small class="muted-text">The exam date is not yet officially confirmed by NTA.</small>
</div>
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
    <div>
      <strong>${esc(profileName(S.me))}</strong>
      ${presenceLine(S.me)}
    </div>
  </div>

  <div id="partner-study-card"
    style="${localStorage.getItem('hidePartnerStudy') === 'true' ? 'display:none' : ''}">
    <div class="flex-row" style="margin-top:12px">
      <div class="avatar">${esc(profileName(S.partner).charAt(0).toUpperCase())}</div>
      <div>
        <strong>${esc(profileName(S.partner))}</strong>
        ${presenceLine(S.partner)}
      </div>
    </div>
  </div>

  <button class="btn-secondary full-width"
    onclick="togglePartnerCard('hidePartnerStudy')">
    ${localStorage.getItem('hidePartnerStudy') === 'true' ? 'Show Partner' : 'Hide Partner'}
  </button>
`)}
    ${renderDashboardChat()}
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
    ${card('⏰ Study Reminder Schedule', `
     <h3>⚙️ Reminder Controls</h3>
    <p class="muted-text">Turn individual reminders on or off.</p>

    <h3>🌅 Monday–Saturday</h3>
  ${[
    ['08:15', 'Get ready for class'],
    ['08:35', 'Join NEET class'],
    ['08:45', 'Attend NEET classes'],
    ['16:00', 'Gym'],
    ['17:15', 'Self-study'],
    ['19:30', 'Revision'],
    ['21:00', 'Study progress check']
  ].map((r, i) => `
    <div class="flex-between sub-card" style="margin:8px 0">
      <span><b>${r[0]}</b> — ${r[1]}</span>
      <input type="checkbox"
        ${localStorage.getItem('studyReminder' + i) !== 'false' ? 'checked' : ''}
        onchange="localStorage.setItem('studyReminder${i}', this.checked)">
    </div>
  `).join('')}

  <hr>
  <h3>📝 Sunday Test Schedule</h3>
  <p>8:00 AM — Test preparation</p>
  <p>9:00 AM — Check PW test timing</p>
  <p>Saturday 8:00 PM — Revise test syllabus</p>

  <hr>
  <h3>📚 NEET-7 Syllabus Checklist</h3>
  ${[
    ['Physics', ['Thermal Properties of Matter', 'Kinetic Theory', 'Thermodynamics', 'Oscillations', 'Waves', 'Electric Charges and Fields']],
    ['Chemistry', ['IUPAC Naming', 'Isomerism']],
    ['Botany', ['Photosynthesis in Higher Plants', 'Plant Growth and Development', 'Sexual Reproduction in Flowering Plants']],
    ['Zoology', ['Animal Kingdom', 'Biomolecules']]
  ].map(([subject, topics]) => `
    <h4>${subject}</h4>
    ${topics.map(topic => `
      <label style="display:block;margin:9px 0">
        <input type="checkbox"
          ${localStorage.getItem('neet7_' + topic) === 'true' ? 'checked' : ''}
          onchange="localStorage.setItem('neet7_${topic}', this.checked)">
        ${topic}
      </label>
    `).join('')}
  `).join('')}

  <p class="muted-text">Progress is currently saved on this device only.</p>
`)}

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

  return tasks.map(task => {
    const completed = Array.isArray(task.completed_by_users)
      ? task.completed_by_users
      : (task.completed_by ? [task.completed_by] : []);

    const meDone = completed.includes(S.me.id);
    const partnerDone = !!S.partner && completed.includes(S.partner.id);

    const meName = S.me.display_name || 'Partner 1';
    const partnerName = S.partner?.display_name || 'Partner 2';

    return `
      <div class="sub-card" style="margin:8px 0">
        <div class="flex-between">
          <strong>${esc(task.title)}</strong>
          <span class="pill">${esc(task.priority || 'Normal')}</span>
        </div>
        <p class="muted-text">${esc(task.subject || 'General')} · Due: ${formatDate(task.due_date)}</p>
        <p class="muted-text">Assigned to: ${esc(task.assigned_to || 'Both')}</p>
        <p class="muted-text">✓ ${esc(meName)}: ${meDone ? 'Completed' : 'Not completed'}</p>
        <p class="muted-text">✓ ${esc(partnerName)}: ${partnerDone ? 'Completed' : 'Not completed'}</p>
        <div class="flex-row" style="margin-top:8px">
          <button class="btn-success" onclick="toggleTask('${task.id}')">
            ${meDone ? 'Undo my completion' : 'I completed this'}
          </button>
          <button class="btn-danger-ghost" onclick="deleteTask('${task.id}')">Delete</button>
        </div>
      </div>
    `;
  }).join('');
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
    ${card('All Tasks', renderTaskList(S.tasks))}
    ${card('Completed by me', renderTaskList(S.tasks.filter(t => (t.completed_by_users || (t.completed_by ? [t.completed_by] : [])).includes(S.me.id))))}
    ${card('Completed by partner', renderTaskList(S.tasks.filter(t => S.partner && (t.completed_by_users || (t.completed_by ? [t.completed_by] : [])).includes(S.partner.id))))}
  `;
}
function renderAnnouncements() {
  const members = [S.me, S.partner].filter(Boolean);

  return `
    <h1 class="serif-title">Announcements 📢</h1>

    ${card('Post an Announcement', `
      <form onsubmit="addAnnouncement(event)">
        <label>Title
          <input id="announcement-title" required maxlength="160"
            placeholder="Announcement title">
        </label>
        <label>Message
          <textarea id="announcement-content" required maxlength="5000"
            placeholder="Write your announcement..."></textarea>
        </label>
        <button class="btn-primary full-width">Post Announcement</button>
      </form>
    `)}

    ${card('Room Announcements', S.announcements.length
      ? S.announcements.map(a => {
        const reads = S.announcementReads.filter(
          r => r.announcement_id === a.id
        );

        const readIds = new Set(reads.map(r => r.user_id));
        const readMembers = members.filter(m => readIds.has(m.id));
        const unreadMembers = members.filter(m => !readIds.has(m.id));

        return `
          <div class="sub-card" style="margin:10px 0">
            <h3>${esc(a.title)}</h3>
            <p>${esc(a.content)}</p>

            <p class="muted-text">
              By ${a.author_id === S.me.id
                ? 'You'
                : esc(profileName(S.partner))}
              · ${new Date(a.created_at).toLocaleString()}
            </p>

            <div style="margin-top:12px">
              <strong>👀 Read by ${readMembers.length}/${members.length}</strong>

              ${readMembers.length
                ? `<p class="muted-text">✓ ${readMembers.map(m =>
                    esc(profileName(m))
                  ).join(', ')}</p>`
                : '<p class="muted-text">Not read yet.</p>'}

              ${unreadMembers.length
                ? `<p class="muted-text">⏳ Not read: ${unreadMembers.map(m =>
                    esc(profileName(m))
                  ).join(', ')}</p>`
                : ''}
            </div>

            ${a.author_id === S.me.id
              ? `<button class="btn-danger-ghost"
                  onclick="deleteAnnouncement('${a.id}')">Delete</button>`
              : ''}
          </div>
        `;
      }).join('')
      : emptyState('No announcements yet. Be the first to post!'))}
  `;
}
window.addAnnouncement = async function(event) {
  event.preventDefault();

  try {
    const title = $('announcement-title').value.trim();
    const content = $('announcement-content').value.trim();

    const { data, error } = await db()
      .from('announcements')
      .insert({
        room_id: S.room.id,
        author_id: S.me.id,
        title,
        content
      })
      .select('id')
      .single();

    if (error) throw error;

    const { data: pushResult, error: pushError } =
      await db().functions.invoke('send-announcement-push', {
        body: { announcement_id: data.id }
      });

    if (pushError) {
      console.error('Announcement push error:', pushError);
      showToast('Announcement posted, but notification failed.');
    } else if (pushResult?.success) {
      showToast('Announcement posted and partner notified! 📢');
    } else {
      showToast('Announcement posted. Notification not delivered.');
    }

    await refreshAllData();

  } catch (error) {
    errorMessage(error);
  }
};
window.deleteAnnouncement = async function(id) {
  if (!confirm('Delete this announcement?')) return;

  try {
    const { error } = await db().from('announcements')
      .delete()
      .eq('id', id)
      .eq('author_id', S.me.id);

    if (error) throw error;

    showToast('Announcement deleted');
    await refreshAllData();
  } catch (error) {
    errorMessage(error);
  }
};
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
    ${renderMockExamSetup()}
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

/* NEET TOGETHER MOCK EXAMS */
function renderMockExamSetup() {
  const chapters = Array.isArray(S.chapters) ? S.chapters : [];
  const chapterOptions = chapters.map(ch => `
    <option value="${esc(JSON.stringify({ subject: ch.subject, chapter: ch.chapter_name }))}">
      ${esc(ch.subject)} — ${esc(ch.chapter_name)}
    </option>
  `).join('');
  const active = S.mockExam;
  return card('Together Mock Exams ♡', `
    <p class="muted-text">Create a shared NEET-style exam for your study room. Both partners must give consent and mark themselves ready before the host starts it.</p>
    <form onsubmit="createTogetherMockExam(event)">
      <label>Test type
        <select id="mock-exam-type" required>
          <option value="combined">Combined test (selected chapters)</option>
          <option value="chapter">Chapter test</option>
        </select>
      </label>
      <label>Select chapters (you can select more than one)
        <select id="mock-exam-chapters" multiple required size="6">${chapterOptions}</select>
      </label>
      <label>Duration
        <select id="mock-exam-duration">
          <option value="30">30 minutes</option>
          <option value="60" selected>1 hour</option>
          <option value="90">1 hour 30 minutes</option>
          <option value="180">3 hours</option>
        </select>
      </label>
      <button class="btn-primary full-width" type="submit" ${chapters.length ? '' : 'disabled'}>Create Together Exam</button>
      ${chapters.length ? '' : '<p class="muted-text">Add chapters in the Chapters page first; they will appear here.</p>'}
    </form>
    ${active ? `
      <div class="sub-card" style="margin-top:12px">
        <strong>Current exam: ${esc(active.room_code || 'Created')}</strong>
        <p class="muted-text">Status: ${esc(active.status || 'waiting')} · ${esc(active.exam_type || '')}</p>
        <p class="muted-text">Share the room code with your partner. Both partners must consent before becoming ready.</p>
        <label><input id="mock-exam-consent" type="checkbox"> I understand this exam uses a shared timer and transparent focus/tab-switch event logging.</label>
        <label><input id="mock-exam-ready" type="checkbox"> I am ready to take this exam.</label>
        <button class="btn-secondary full-width" type="button" onclick="saveMockExamReadiness()">Save consent & readiness</button>
        <button class="btn-secondary full-width" type="button" onclick="refreshMockExamStatus()">Refresh partner status</button>
        <div id="mock-exam-status" class="muted-text" style="margin-top:8px"></div>
      </div>
    ` : ''}
    <p class="muted-text" style="margin-top:10px">Question bank setup is the next step. The exam will not start until verified questions and answer keys have been loaded.</p>
  `);
}

window.createTogetherMockExam = async function (event) {
  event.preventDefault();
  try {
    if (!S.me || !S.room) throw new Error('Your study room is not ready yet.');
    const selected = Array.from($('mock-exam-chapters')?.selectedOptions || []).map(option => JSON.parse(option.value));
    if (!selected.length) throw new Error('Select at least one chapter.');
    const duration = Number($('mock-exam-duration')?.value || 60) * 60;
    const { data, error } = await db().rpc('create_mock_exam', {
      p_exam_type: $('mock-exam-type').value,
      p_selected_chapters: selected,
      p_duration_seconds: duration
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.new_exam_id) throw new Error('Exam was created but its ID was not returned.');
    const { data: exam, error: examError } = await db().from('mock_exams')
      .select('id,room_code,exam_type,status,duration_seconds,selected_chapters')
      .eq('id', row.new_exam_id).single();
    if (examError) throw examError;
    S.mockExam = exam;
    showToast(`Together exam created. Room code: ${exam.room_code}`);
    renderCurrentRoute();
  } catch (error) { errorMessage(error); }
};

window.saveMockExamReadiness = async function () {
  try {
    if (!S.mockExam?.id) throw new Error('Create or open a mock exam first.');
    const consent = $('mock-exam-consent')?.checked === true;
    const ready = $('mock-exam-ready')?.checked === true;
    if (ready && !consent) throw new Error('Please give consent before marking yourself ready.');
    const { error } = await db().rpc('set_mock_exam_readiness', {
      p_exam_id: S.mockExam.id, p_consent: consent, p_ready: ready
    });
    if (error) throw error;
    showToast('Your consent and readiness were saved.');
    await window.refreshMockExamStatus();
  } catch (error) { errorMessage(error); }
};

window.loadMockExamForRoom = async function () {
  if (S.mockExamLoading || S.mockExam || !S.room) return;
  S.mockExamLoading = true;
  try {
    const { data, error } = await db().from('mock_exams')
      .select('id,room_code,exam_type,status,duration_seconds,selected_chapters,created_at')
      .eq('room_id', S.room.id).order('created_at', { ascending: false }).limit(1);
    if (error) throw error;
    if (data?.length) { S.mockExam = data[0]; renderCurrentRoute(); }
  } catch (error) { console.warn('Could not load current mock exam:', error); }
  finally { S.mockExamLoading = false; }
};

window.refreshMockExamStatus = async function () {
  try {
    if (!S.mockExam?.id) throw new Error('No current exam selected.');
    const { data, error } = await db().rpc('get_mock_exam_status', { p_exam_id: S.mockExam.id });
    if (error) throw error;
    const rows = Array.isArray(data) ? data : (data ? [data] : []);
    const status = rows[0];
    const target = $('mock-exam-status');
    if (target) {
      target.textContent = rows.length
        ? rows.map(p => `${p.user_id === S.me.id ? 'You' : 'Partner'}: ${p.consent_given ? 'consented' : 'not consented'}, ${p.ready ? 'ready' : 'not ready'}, ${p.submitted_at ? 'submitted' : 'not submitted'}`).join(' · ')
        : 'Status refreshed. Ask your partner to open Tests and consent to the exam.';
    }
    if (status?.status) S.mockExam.status = status.status;
  } catch (error) { errorMessage(error); }
};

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
    ${card('Partner status', presenceLine(S.partner, profileName(S.partner)))}
    ${card('Messages', `
      <div id="chat-messages" class="chat-box" style="max-height:55vh;overflow-y:auto">
        ${S.messages.length ? S.messages.map(m => `
          <div class="sub-card" style="margin:8px 0;${m.sender_id === S.me.id ? 'margin-left:12%;' : 'margin-right:12%;'}">
            <strong>${m.sender_id === S.me.id ? 'You' : esc(profileName(S.partner))}</strong>
            <p>${esc(m.content)}</p>
${m.edited_at ? '<span class="muted-text">Edited</span>' : ''}
${m.sender_id === S.me.id ? `
  <div class="flex-row" style="gap:8px">
    <button class="btn-secondary" type="button"
      onclick="editChatMessage('${m.id}')">✏️ Edit</button>
    <button class="btn-danger-ghost" type="button"
      onclick="deleteChatMessage('${m.id}')">🗑️ Delete</button>
  </div>
` : ''}
            <p class="muted-text">${new Date(m.created_at).toLocaleString()}${m.sender_id === S.me.id ? (m.is_read ? ' · ✓✓ Seen' : ' · ✓ Sent') : ''}</p>
          </div>
        `).join('') : emptyState('Send your first message ♡')}
      </div>
           <p class="muted-text" data-partner-typing></p>
      <form onsubmit="sendMessage(event)" class="flex-row" style="margin-top:12px">
        <input id="chat-input"
         required
         placeholder="Write a message..."
         oninput="handleChatTyping(this)"
         onblur="stopChatTyping()"
         style="flex:1">
        <button class="btn-primary">Send</button>
      </form>
    `)}
  `;
}
window.editChatMessage = async function (id) {
  const message = S.messages.find(m => m.id === id);
  if (!message || message.sender_id !== S.me.id) return;

  const updated = prompt('Edit your message:', message.content);
  if (updated === null) return;

  const content = updated.trim();
  if (!content) {
    showToast('Message cannot be empty.');
    return;
  }

  try {
    const { error } = await db().from('messages')
      .update({ content })
      .eq('id', id)
      .eq('sender_id', S.me.id)
      .eq('room_id', S.room.id);

    if (error) throw error;
    showToast('Message updated ♡');
    await refreshAllData();
  } catch (error) {
    errorMessage(error);
  }
};

window.deleteChatMessage = async function (id) {
  const message = S.messages.find(m => m.id === id);
  if (!message || message.sender_id !== S.me.id) return;

  if (!confirm('Delete this message for both of you?')) return;

  try {
    const { error } = await db().from('messages')
      .delete()
      .eq('id', id)
      .eq('sender_id', S.me.id)
      .eq('room_id', S.room.id);

    if (error) throw error;
    showToast('Message deleted ♡');
    await refreshAllData();
  } catch (error) {
    errorMessage(error);
  }
};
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
window.togglePartnerCard = function (storageKey) {
  const isHidden = localStorage.getItem(storageKey) === 'true';

  localStorage.setItem(storageKey, String(!isHidden));

  renderCurrentRoute();
};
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

window.toggleTask = async id => {
  try {
    const task = S.tasks.find(item => item.id === id);
    if (!task) throw new Error('Task not found.');

    const completed = Array.isArray(task.completed_by_users)
      ? [...task.completed_by_users]
      : (task.completed_by ? [task.completed_by] : []);

    const index = completed.indexOf(S.me.id);

    if (index >= 0) {
      completed.splice(index, 1);
    } else {
      completed.push(S.me.id);
    }

    const { error } = await db().from('tasks').update({
      completed_by_users: completed,
      is_completed: completed.length > 0,
      completed_by: completed.length ? completed[completed.length - 1] : null,
      completed_at: completed.length ? new Date().toISOString() : null
    }).eq('id', id);

    if (error) throw error;

    await refreshAllData();
  } catch (error) {
    errorMessage(error);
  }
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
window.handleChatTyping = function (input) {
  if (!S.me?.id || !typingChannel) return;

  const typing = Boolean(input?.value?.trim());

  typingChannel.send({
    type: 'broadcast',
    event: 'typing',
    payload: { user_id: S.me.id, typing }
  });

  clearTimeout(typingStopTimer);

  if (typing) {
    typingStopTimer = setTimeout(window.stopChatTyping, 1800);
  }
};

window.stopChatTyping = function () {
  clearTimeout(typingStopTimer);

  if (typingChannel && S.me?.id) {
    typingChannel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { user_id: S.me.id, typing: false }
    });
  }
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
/* =========================================
   NEET TOGETHER ♡
   STUDY STREAK + LIVE LOCATION
   Replace app.js from line 1135 to the end
========================================= */

const STUDY_GOAL_MINUTES = 60;

window.studyLocationWatch = null;
window.studyLocationChannel = null;

function studyDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftStudyDate(key, amount) {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return studyDateKey(date);
}

function calculateStudyStats(rows) {
  const completed = [...new Set(
    (rows || [])
      .filter(row => Number(row.study_minutes) >= STUDY_GOAL_MINUTES)
      .map(row => row.study_date)
  )].sort();

  const today = todayISO();
  const yesterday = shiftStudyDate(today, -1);
  let current = 0;
  let cursor = completed.includes(today)
    ? today
    : completed.includes(yesterday) ? yesterday : null;

  while (cursor && completed.includes(cursor)) {
    current++;
    cursor = shiftStudyDate(cursor, -1);
  }

  let longest = 0;
  let run = 0;
  let previous = null;

  for (const date of completed) {
    run = previous && shiftStudyDate(previous, 1) === date ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }

  const todayRow = (rows || []).find(row => row.study_date === today);
  return {
    current,
    longest,
    completed,
    todayMinutes: Number(todayRow?.study_minutes || 0),
    totalDays: completed.length
  };
}

/* Save completed focus-session minutes to study_days.
   Called by the existing focus timer when a session finishes. */
window.recordStudyMinutes = async function (minutes) {
  if (!S.user || !S.room) return;

  const amount = Math.floor(Number(minutes));
  if (!Number.isFinite(amount) || amount <= 0) return;

  const today = todayISO();
  const { data, error } = await db()
    .from('study_days')
    .select('study_minutes')
    .eq('room_id', S.room.id)
    .eq('user_id', S.user.id)
    .eq('study_date', today)
    .maybeSingle();

  if (error) throw error;

  const total = Number(data?.study_minutes || 0) + amount;
  const { error: saveError } = await db()
    .from('study_days')
    .upsert({
      room_id: S.room.id,
      user_id: S.user.id,
      study_date: today,
      study_minutes: total
    }, { onConflict: 'room_id,user_id,study_date' });

  if (saveError) throw saveError;
  await window.loadStudyStats();
};

/* Load both partners' study totals and calculate streaks. */
window.loadStudyStats = async function () {
  if (!S.user || !S.room) return;

  const { data, error } = await db()
    .from('study_days')
    .select('user_id,study_date,study_minutes')
    .eq('room_id', S.room.id)
    .order('study_date', { ascending: true });

  if (error) {
    console.error('Study streaks:', error);
    const el = $('streak-widget');
    if (el) el.innerHTML = `<p class="muted-text">Streak data unavailable: ${esc(error.message)}</p>`;
    return;
  }

  S.studyDays = data || [];
  S.streakStats = calculateStudyStats(
    S.studyDays.filter(row => row.user_id === S.user.id)
  );
  S.partnerStreakStats = calculateStudyStats(
    S.studyDays.filter(row => row.user_id === S.partner?.id)
  );

  if (S.route === 'dashboard') window.renderStreakWidget();
};

window.changeStreakMonth = function (amount) {
  const date = new Date(S.streakCalendarYear, S.streakCalendarMonth + amount, 1);
  S.streakCalendarMonth = date.getMonth();
  S.streakCalendarYear = date.getFullYear();
  window.renderStreakWidget();
};


function buildStreakCalendar() {
  const year = S.streakCalendarYear;
  const month = S.streakCalendarMonth;
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const completed = new Set(S.streakStats?.completed || []);

  let html = `
    <div class="flex-between" style="margin-bottom:12px">
      <button class="btn-secondary" onclick="changeStreakMonth(-1)">‹</button>
      <strong>${new Date(year, month, 1).toLocaleDateString('en-IN', {month:'long',year:'numeric'})}</strong>
      <button class="btn-secondary" onclick="changeStreakMonth(1)">›</button>
    </div>
    <div class="grid-7" style="text-align:center">
      ${['S','M','T','W','T','F','S'].map(day => `<strong class="muted-text">${day}</strong>`).join('')}
  `;

  for (let i = 0; i < firstDay; i++) {
    html += '<span></span>';
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const key = studyDateKey(new Date(year, month, day));
    const done = completed.has(key);

    html += `<div style="padding:8px 2px;border-radius:10px;text-align:center;background:${done ? '#16845b' : '#e9e2ee'};color:${done ? '#fff' : '#342b3b'}">${done ? '✓' : day}</div>`;
  }

  return html + '</div>';
}


window.renderStreakWidget = function () {
  const el = $('streak-widget');
  if (!el) return;

  const mine = S.streakStats || {current:0,longest:0,todayMinutes:0};
  const partner = S.partnerStreakStats || {current:0,longest:0};

  el.innerHTML = `
    <div class="grid-2">
      <div class="sub-card">
        <p class="muted-text">Your Current Streak</p>
        <h2 class="serif-title">🔥 ${mine.current} days</h2>
      </div>
      <div class="sub-card">
        <p class="muted-text">Your Longest Streak</p>
        <h2 class="serif-title">${mine.longest} days</h2>
      </div>
      <div class="sub-card">
        <p class="muted-text">Today's Focus Time</p>
        <h2>${mine.todayMinutes} min</h2>
      </div>
      <div class="sub-card">
        <p class="muted-text">Partner's Current Streak</p>
        <h2 class="serif-subtitle">🔥 ${partner.current} days</h2>
      </div>
    </div>
    <p class="muted-text" style="margin-top:12px">Daily streak goal: ${STUDY_GOAL_MINUTES} focused minutes</p>
    ${progressBar(Math.min(100, mine.todayMinutes / STUDY_GOAL_MINUTES * 100))}
    <div style="margin-top:18px">
      <h3>Monthly Study Calendar 📅</h3>
      ${buildStreakCalendar()}
    </div>
  `;
};

/* Location is shared only after the user presses Start and grants
   the browser's location permission. Sharing stops when Stop is pressed. */
window.loadLiveLocations = async function () {
  if (!S.user || !S.room) return [];

  const { data, error } = await db()
    .from('live_locations')
    .select('user_id,latitude,longitude,sharing,updated_at')
    .eq('room_id', S.room.id)
    .eq('sharing', true)
    .neq('user_id', S.user.id);

  if (error) {
    console.error('Live locations:', error);
    const el = $('location-widget');
    if (el) el.innerHTML = `<p class="muted-text">Location data unavailable: ${esc(error.message)}</p>`;
    return [];
  }

  S.liveLocations = data || [];
  window.renderLiveLocationWidget();
  return S.liveLocations;
};

window.renderLiveLocationWidget = function () {
  const el = $('location-widget');
  if (!el) return;
 
  el.style.display = 'none';
  return;
 
  const partner = S.liveLocations?.[0];
  const sharing = S.myLocationSharing === true;
  let partnerContent = '<p class="muted-text">Your partner is not sharing their location.</p>';

  if (partner && Number.isFinite(Number(partner.latitude)) && Number.isFinite(Number(partner.longitude))) {
    const lat = Number(partner.latitude);
    const lng = Number(partner.longitude);
    partnerContent = `
      <p class="pill">Partner is sharing 📍</p>
      <p class="muted-text">Last updated: ${new Date(partner.updated_at).toLocaleString()}</p>
      <button class="btn-secondary full-width" onclick="openPartnerMap(${lat},${lng})">Open Partner Location in Maps</button>
    `;
  }

  el.innerHTML = `
    <div class="sub-card">
      <strong>Your Location Sharing</strong>
      <p class="muted-text">${sharing ? 'ON — your partner can see your latest shared location.' : 'OFF — your location is private.'}</p>
      <button class="${sharing ? 'btn-danger-ghost' : 'btn-primary'} full-width" onclick="${sharing ? 'stopLiveLocation()' : 'startLiveLocation()'}">
        ${sharing ? 'Stop Sharing' : 'Start Sharing 📍'}
      </button>
    </div>
    <div class="sub-card" style="margin-top:12px">
      <strong>Partner's Location</strong>
      ${partnerContent}
    </div>
    <p class="muted-text" style="margin-top:8px">Location is shared only with your joined study-room partner. Keep sharing on only when you both agree.</p>
  `;
};

window.startLiveLocation = async function () {
  if (!navigator.geolocation) {
    showToast('This browser does not support location sharing.');
    return;
  }
  if (!window.isSecureContext) {
    showToast('Location sharing requires HTTPS.');
    return;
  }
  if (!S.user || !S.room) {
    showToast('Please sign in to your study room first.');
    return;
  }
  if (!confirm('Share your live location with your study-room partner until you press Stop Sharing?')) return;

  try {
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0
      });
    });

    const savePosition = async pos => {
      const {latitude, longitude} = pos.coords;
      const {error} = await db().from('live_locations').upsert({
        room_id: S.room.id,
        user_id: S.user.id,
        latitude,
        longitude,
        sharing: true,
        updated_at: new Date().toISOString()
      }, {onConflict:'room_id,user_id'});
      if (error) throw error;
    };

    await savePosition(position);

    if (window.studyLocationWatch !== null) {
      navigator.geolocation.clearWatch(window.studyLocationWatch);
    }

    S.myLocationSharing = true;
    window.renderLiveLocationWidget();

    window.studyLocationWatch = navigator.geolocation.watchPosition(
      pos => savePosition(pos).catch(error => {
        console.error('Location update failed:', error);
        showToast('Could not update location. Check your connection.');
      }),
      error => {
        console.error('Location permission/update error:', error);
        showToast('Location update stopped. Check browser location permission.');
      },
      {enableHighAccuracy:true, maximumAge:5000, timeout:20000}
    );

    await window.loadLiveLocations();
    showToast('Live location sharing is ON ♡');
  } catch (error) {
    console.error(error);
    showToast(error.code === 1 ? 'Location permission was denied.' : 'Could not get your location. Try again.');
  }
};

window.stopLiveLocation = async function () {
  if (window.studyLocationWatch !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(window.studyLocationWatch);
    window.studyLocationWatch = null;
  }

  if (!S.user || !S.room) return;

  try {
    const {error} = await db().from('live_locations').upsert({
      room_id: S.room.id,
      user_id: S.user.id,
      latitude: null,
      longitude: null,
      sharing: false,
      updated_at: new Date().toISOString()
    }, {onConflict:'room_id,user_id'});

    if (error) throw error;
    S.myLocationSharing = false;
    window.renderLiveLocationWidget();
    showToast('Location sharing stopped.');
  } catch (error) {
    errorMessage(error);
  }
};

window.openPartnerMap = function (latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  window.open(`https://www.google.com/maps?q=${lat},${lng}`, '_blank', 'noopener,noreferrer');
};

window.subscribeLiveLocation = function () {
  if (!S.room || !S.user) return;

  if (window.studyLocationChannel) {
    db().removeChannel(window.studyLocationChannel);
  }

  window.studyLocationChannel = db()
    .channel(`neet-live-location-${S.room.id}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'live_locations',
      filter: `room_id=eq.${S.room.id}`
    }, () => window.loadLiveLocations().catch(console.error))
    .subscribe();
};

window.loadMyLocationStatus = async function () {
  if (!S.user || !S.room) return;

  const {data, error} = await db()
    .from('live_locations')
    .select('sharing')
    .eq('room_id', S.room.id)
    .eq('user_id', S.user.id)
    .maybeSingle();

  if (error) {
    console.error('My location status:', error);
    S.myLocationSharing = false;
    window.renderLiveLocationWidget();
    return;
  }

  // A browser watch cannot survive a reload. Clear stale "sharing" status
  // rather than showing a false live status.
  if (window.studyLocationWatch === null && data?.sharing === true) {
    const {error: stopError} = await db()
      .from('live_locations')
      .update({
        sharing: false,
        latitude: null,
        longitude: null,
        updated_at: new Date().toISOString()
      })
      .eq('room_id', S.room.id)
      .eq('user_id', S.user.id);

    if (stopError) console.error(stopError);
  }

  S.myLocationSharing = window.studyLocationWatch !== null;
  window.renderLiveLocationWidget();
};

window.loadDashboardFeatures = async function () {
  await Promise.all([
    window.loadStudyStats(),
    window.loadMyLocationStatus(),
    window.loadLiveLocations()
  ]);
  window.subscribeLiveLocation();
};

console.log('NEET Together streak and live location module loaded ♡');
/* PRIVATE CHAT HIDE / SHOW */
window.togglePrivateChatVisibility = function () {
  const hidden = localStorage.getItem('neetChatHidden') !== 'true';
  localStorage.setItem('neetChatHidden', String(hidden));
  window.applyPrivateChatVisibility();
  showToast(hidden ? 'Private Chat hidden 🔒' : 'Private Chat visible 💌');
};

window.applyPrivateChatVisibility = function () {
  const hidden = localStorage.getItem('neetChatHidden') === 'true';

  const sidebar = document.getElementById('chat-sidebar-link');
  const more = document.getElementById('chat-more-link');

  if (sidebar) sidebar.style.display = hidden ? 'none' : '';
  if (more) more.style.display = hidden ? 'none' : '';
};
/* PRIVATE CHAT PIN */
async function hashChatPin(pin, salt) {
  const data = new TextEncoder().encode(salt + pin);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}

window.setPrivateChatPin = async function () {
  const pin = document.getElementById('new-chat-pin')?.value || '';
  const confirm = document.getElementById('confirm-chat-pin')?.value || '';

  if (!/^\d{4,8}$/.test(pin)) {
    showToast('PIN must be 4–8 digits.');
    return;
  }
  if (pin !== confirm) {
    showToast('PINs do not match.');
    return;
  }

  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0')).join('');

  const hash = await hashChatPin(pin, salt);
  localStorage.setItem('neetChatPinSalt', salt);
  localStorage.setItem('neetChatPinHash', hash);

  showToast('Private Chat PIN saved 🔒');
  renderCurrentRoute();
};

  let secretChatUnlocked = false;


window.verifyPrivateChatPin = async function () {
  if (secretChatUnlocked) {
    secretChatUnlocked = false;
    return true;
  }

  const salt = localStorage.getItem('neetChatPinSalt');
  const savedHash = localStorage.getItem('neetChatPinHash');

  if (!salt || !savedHash) {
    showToast('Create your secret PIN using the Search bar first.');
    return false;
  }

  const entered = window.prompt('Enter your Private Chat PIN 🔒');
  if (!entered) return false;

  const hash = await hashChatPin(entered, salt);

  if (hash !== savedHash) {
    showToast('Incorrect PIN.');
    return false;
  }

  return true;
};

window.unlockSecretChat = async function () {
  const input = document.getElementById('secret-chat-search');
  const entered = input?.value || '';

  if (!/^\d{4,8}$/.test(entered)) {
    showToast('Enter a 4–8 digit PIN.');
    return;
  }

  let salt = localStorage.getItem('neetChatPinSalt');
  let savedHash = localStorage.getItem('neetChatPinHash');

  if (!salt || !savedHash) {
    const confirmPin = window.prompt('Confirm your new 4–8 digit PIN:');

    if (entered !== confirmPin) {
      showToast('PINs do not match.');
      input.value = '';
      return;
    }

    salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map(b => b.toString(16).padStart(2, '0')).join('');

    savedHash = await hashChatPin(entered, salt);
    localStorage.setItem('neetChatPinSalt', salt);
    localStorage.setItem('neetChatPinHash', savedHash);

    showToast('Secret PIN created! Opening Private Chat...');
  } else {
    const hash = await hashChatPin(entered, salt);

    if (hash !== savedHash) {
      showToast('Incorrect secret code.');
      input.value = '';
      return;
    }
  }

secretChatUnlocked = true;

localStorage.removeItem('dashboardChatHidden');
dashboardChatUnlocked = true;

input.value = '';
await window.navigateTo('chat');
   };

/* PARTNER OVERVIEW — READ-ONLY SHARED CHAT */
let partnerOverviewChatUnlocked = false;

function renderPartnerOverview() {
  const partner = S.partner;
  const messages = [...(S.messages || [])].sort(
    (a, b) => new Date(a.created_at) - new Date(b.created_at)
  );

  const latest = messages[messages.length - 1];
  const unread = messages.filter(
    m => m.sender_id !== S.me.id && !m.is_read
  ).length;

  const chatContent = partnerOverviewChatUnlocked
    ? `
      <p class="muted-text">
        Read-only shared chat. Viewing this page does not mark messages as read.
      </p>
      <div class="chat-box" style="max-height:420px;overflow-y:auto">
        ${messages.length ? messages.slice(-100).map(m => `
          <div class="sub-card" style="margin:8px 0">
            <strong>${m.sender_id === S.me.id ? 'You' : esc(profileName(partner))}</strong>
            <p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.content)}</p>
            <p class="muted-text">
              ${new Date(m.created_at).toLocaleString()}
              ${m.sender_id === S.me.id
                ? (m.is_read ? ' · ✓✓ Seen' : ' · ✓ Sent')
                : ' · Received in shared chat'}
            </p>
          </div>
        `).join('') : emptyState('No messages yet.')}
      </div>
      <button class="btn-secondary"
        onclick="lockPartnerOverviewChat()">
        Lock chat overview 🔒
      </button>
    `
    : `
      <p class="muted-text">
        Your shared chat history is protected by your existing Private Chat PIN.
      </p>
      <button class="btn-primary"
        onclick="unlockPartnerOverviewChat()">
        Unlock shared chat overview 🔒
      </button>
    `;

  return `
    <h1 class="serif-title">Partner Overview ♡</h1>

    ${card('Partner status',
      presenceLine(partner, profileName(partner)))}

    ${card('Shared chat activity', `
      <div class="sub-card">
        <p><strong>Last message:</strong>
          ${latest ? new Date(latest.created_at).toLocaleString() : 'No messages yet'}
        </p>
        <p><strong>From:</strong>
          ${latest ? (latest.sender_id === S.me.id ? 'You' : esc(profileName(partner))) : '—'}
        </p>
        <p><strong>Unread from partner:</strong> ${unread}</p>
        <p class="muted-text">
          ${partnerIsTyping
            ? esc(profileName(partner)) + ' is typing…'
            : 'No typing activity right now.'}
        </p>
      </div>
      ${chatContent}
    `)}
  `;
}

window.unlockPartnerOverviewChat = async function () {
  const allowed = await window.verifyPrivateChatPin();
  if (!allowed) return;

  partnerOverviewChatUnlocked = true;
  renderCurrentRoute();
};

window.lockPartnerOverviewChat = function () {
  partnerOverviewChatUnlocked = false;
  renderCurrentRoute();
};
