const SUPABASE_URL = 'https://eygkywncvohfawfokgww.' + 'supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_b3t02eK0N6yVqj4N31P-Tw_xC-qL99s';

window.isConfigured = true;
window.sb = null;

window.ensureSupabase = async function () {
  if (window.sb) return window.sb;
  if (!window.supabase) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.' + 'jsdelivr.net/npm/@supabase/supabase-js@2';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  window.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return window.sb;
};

window.DEFAULT_SCHEDULES = {
  ksa: [
    ...[1, 2, 3, 4, 5, 6].map((day) => ({
      day_of_week: day, title: 'Online NEET Classes', class_type: 'Online',
      start_time: '09:00', end_time: '15:30', source_timezone: 'Asia/Riyadh'
    })),
    ...[0, 2, 4].map((day) => ({
      day_of_week: day, title: 'Offline Coaching Institute', class_type: 'Offline',
      start_time: '16:15', end_time: '20:00', source_timezone: 'Asia/Riyadh'
    })),
    {
      day_of_week: 6, title: 'Saturday Offline Coaching', class_type: 'Offline',
      start_time: '15:30', end_time: '19:30', source_timezone: 'Asia/Riyadh'
    }
  ],
  india: [
    ...[1, 2, 3, 4, 5, 6].map((day) => ({
      day_of_week: day, title: 'NEET Batch Classes', class_type: 'Online',
      start_time: '08:45', end_time: '14:45', source_timezone: 'Asia/Kolkata'
    }))
  ]
};

window.MOTIVATIONAL_QUOTES = [
  "Two hearts, one dream — White Coats in 2027 ♡",
  "Every NCERT line you revise today brings you closer to your stethoscope ✦",
  "Consistent small steps beat last-minute marathons. Keep going together 🌸",
  "Future Doctors in the making — stay hydrated, stay focused ♡",
  "Physics builds patience, Chemistry builds precision, Biology builds life ✧"
];
