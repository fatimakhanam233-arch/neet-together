// ==========================================
// NEET TOGETHER ♡ — CONFIGURATION & SCHEDULES
// ==========================================

const SUPABASE_URL = 'https://hyhccpsdiivsfdczyfvl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_kY_lbfA5_lk0bOu7L6l22g_hjLe-GNr';

window.isConfigured =
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('YOUR_SUPABASE_URL') &&
  SUPABASE_ANON_KEY.length > 20;

window.sb = window.isConfigured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

window.DEFAULT_SCHEDULES = {
  ksa: [
    ...[1, 2, 3, 4, 5, 6].map((day) => ({
      day_of_week: day,
      title: 'Online NEET Classes',
      class_type: 'Online',
      start_time: '09:00',
      end_time: '15:30',
      source_timezone: 'Asia/Riyadh'
    })),
    ...[0, 2, 4].map((day) => ({
      day_of_week: day,
      title: 'Offline Coaching Institute',
      class_type: 'Offline',
      start_time: '16:15',
      end_time: '20:00',
      source_timezone: 'Asia/Riyadh'
    })),
    {
      day_of_week: 6,
      title: 'Saturday Offline Coaching',
      class_type: 'Offline',
      start_time: '15:30',
      end_time: '19:30',
      source_timezone: 'Asia/Riyadh'
    }
  ],
  india: [
    ...[1, 2, 3, 4, 5, 6].map((day) => ({
      day_of_week: day,
      title: 'NEET Batch Classes',
      class_type: 'Online',
      start_time: '08:45',
      end_time: '14:45',
      source_timezone: 'Asia/Kolkata'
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
