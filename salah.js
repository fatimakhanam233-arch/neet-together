
/* NEET TOGETHER ♡ — SALAH COMPANION */

(function () {
  const prayers = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];

  const verse = {
    arabic: "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا",
    meaning: "So, surely with hardship comes ease.",
    surah: "Surah Ash-Sharh",
    reference: "94:5",
    nextArabic: "إِنَّ مَعَ الْعُسْرِ يُسْرًا",
    nextMeaning: "Surely with hardship comes ease.",
    nextReference: "94:6"
  };

  const defaults = {
    enabled: false,
    Fajr: true,
    Dhuhr: true,
    Asr: true,
    Maghrib: true,
    Isha: true
  };

  let timings = null;
  let locationName = "Location not detected";
  let timer = null;
  let nextVerseVisible = false;
  const adhanAudio = new Audio("https://raw.githubusercontent.com/fatimakhanam233-arch/neet-together/main/azan_short.mp3");
  adhanAudio.preload = "auto";
  adhanAudio.volume = 1;

  function prepareAdhanAudio() {
    adhanAudio.muted = true;
    const attempt = adhanAudio.play();
    if (attempt && typeof attempt.then === "function") {
      attempt.then(() => {
        adhanAudio.pause();
        adhanAudio.currentTime = 0;
        adhanAudio.muted = false;
      }).catch(() => {
        adhanAudio.muted = false;
      });
    }
  }

  function playAdhan() {
    adhanAudio.pause();
    adhanAudio.currentTime = 0;
    adhanAudio.muted = false;
    adhanAudio.play().catch(error => {
      console.warn("Adhan audio could not autoplay:", error);
    });
  }
  function getSettings() {
    try {
      return {
        ...defaults,
        ...JSON.parse(localStorage.getItem("neetSalahSettings") || "{}")
      };
    } catch {
      return { ...defaults };
    }
  }

  function saveSettings(settings) {
  localStorage.setItem("neetSalahSettings", JSON.stringify(settings));

  (async () => {
    try {
      const sb = await window.ensureSupabase();
      const { data: sessionData } = await sb.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) return;

      const { error } = await sb.from("profiles").update({
        prayer_reminders_enabled: !!settings.enabled,
        prayer_preferences: {
          Fajr: !!settings.Fajr,
          Dhuhr: !!settings.Dhuhr,
          Asr: !!settings.Asr,
          Maghrib: !!settings.Maghrib,
          Isha: !!settings.Isha
        }
      }).eq("id", user.id);

      if (error) console.error("Could not sync Salah preferences:", error);
    } catch (error) {
      console.error("Could not sync Salah preferences:", error);
    }
  })();
}

  function getTime(name) {
    return timings?.[name]?.slice(0, 5) || "--:--";
  }

  function timeToDate(value) {
    const [hours, minutes] = value.split(":").map(Number);
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return date;
  }

  function getNextPrayer() {
    if (!timings) return null;

    const now = new Date();

    for (const name of prayers) {
      const date = timeToDate(getTime(name));
      if (date > now) return { name, date };
    }

    const tomorrow = timeToDate(getTime("Fajr"));
    tomorrow.setDate(tomorrow.getDate() + 1);
    return { name: "Fajr", date: tomorrow };
  }

  function updateCountdown() {
    const el = document.getElementById("salah-countdown");
    if (!el || !timings) return;

    const next = getNextPrayer();
    if (!next) return;

    const seconds = Math.max(0, Math.floor((next.date - new Date()) / 1000));
    const hours = String(Math.floor(seconds / 3600)).padStart(2, "0");
    const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    const secs = String(seconds % 60).padStart(2, "0");

    el.textContent = `${next.name} in ${hours}:${minutes}:${secs}`;
  }

  async function loadPrayerTimes() {
    const status = document.getElementById("salah-status");
    if (!navigator.geolocation) {
      if (status) status.textContent = "Location is not supported by this browser.";
      return;
    }

    if (status) status.textContent = "Requesting your location permission…";

    navigator.geolocation.getCurrentPosition(async position => {
      try {
        const { latitude, longitude } = position.coords;
        const timestamp = Math.floor(Date.now() / 1000);

        const url = `https://api.aladhan.com/v1/timings/${timestamp}?latitude=${latitude}&longitude=${longitude}&method=4`;

        const response = await fetch(url);
        if (!response.ok) throw new Error("Prayer-time service unavailable.");

        const result = await response.json();
        if (result.code !== 200) throw new Error("Could not calculate prayer times.");

        timings = result.data.timings;
const city = result.data.meta?.timezone || "Asia/Riyadh";
locationName = city;

// Save location only to the signed-in user's profile.
try {
  const sb = await window.ensureSupabase();
  const { data: sessionData } = await sb.auth.getSession();
  const user = sessionData.session?.user;

  if (user) {
    const { error: locationError } = await sb.from("profiles").update({
      location_consent: true,
      last_lat: latitude,
      last_lng: longitude,
      last_location_label: city,
      timezone: city
    }).eq("id", user.id);

    if (locationError) {
      console.error("Could not save Salah location:", locationError);
    }
  }
} catch (locationError) {
  console.error("Could not save Salah location:", locationError);
}

        const statusEl = document.getElementById("salah-status");
        if (statusEl) statusEl.textContent = `Prayer times detected automatically • ${city}`;

        renderPrayerTimes();
        updateCountdown();
      } catch (error) {
        if (status) status.textContent = error.message;
      }
    }, error => {
      if (status) {
        status.textContent =
          error.code === 1
            ? "Location permission was denied. Allow location access and try again."
            : "Unable to detect your location. Please try again.";
      }
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  }

  function renderPrayerTimes() {
    const el = document.getElementById("salah-times");
    if (!el || !timings) return;

    el.innerHTML = prayers.map(name => `
      <div class="sub-card" style="margin-bottom:9px">
        <div class="flex-between">
          <strong>${name}</strong>
          <strong class="pink">${getTime(name)}</strong>
        </div>
      </div>
    `).join("");
  }

  function checkReminders() {
    const settings = getSettings();
    if (!settings.enabled || Notification.permission !== "granted" || !timings) return;

    const now = new Date();
    const current = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const today = now.toISOString().slice(0, 10);

    prayers.forEach(name => {
      if (!settings[name] || getTime(name) !== current) return;

      const key = `neetSalahSent_${today}_${name}`;
      if (localStorage.getItem(key)) return;
      const audioKey = `neetSalahAdhanPlayed_${today}_${name}`;
      if (!localStorage.getItem(audioKey)) {
        playAdhan();
        localStorage.setItem(audioKey, "yes");
      }
      if (!("serviceWorker" in navigator)) return;

navigator.serviceWorker.ready
  .then(registration => {
    return registration.showNotification(`Time for ${name} 🌙`, {
      body: "Take a peaceful break for Salah. May your day be blessed.",
      icon: "./icon-192.png",
      badge: "./icon-192.png"
    });
  })
  .then(() => {
    localStorage.setItem(key, "yes");
  })
  .catch(error => {
    console.error("Salah notification error:", error);
  });
    });
  }

  window.toggleSalahReminder = async function (name, checked) {
    const settings = getSettings();
    settings[name] = checked;
    saveSettings(settings);
  };

  window.enableSalahNotifications = async function () {
    prepareAdhanAudio();
    if (!("Notification" in window)) {
      alert("Notifications are not supported in this browser.");
      return;
    }

    const permission = await Notification.requestPermission();
    const settings = getSettings();

    if (permission === "granted") {
      settings.enabled = true;
      saveSettings(settings);
      alert("Salah reminders enabled on this device. 🌙");
    } else {
      settings.enabled = false;
      saveSettings(settings);
      alert("Notification permission was not granted.");
    }

    renderSalahPage();
  };

  window.toggleNextQuranVerse = function () {
    nextVerseVisible = !nextVerseVisible;
    renderSalahPage();
  };

  window.renderSalahPage = function () {
    const settings = getSettings();

    return `
      <h1 class="serif-title">Salah & Spirituality 🌙</h1>
      <p class="muted-text">A peaceful pause in your NEET journey.</p>

      <section class="card">
        <h2 class="serif-subtitle">﷽ Quranic Verse of the Day</h2>
        <p class="muted-text">${verse.surah} • ${verse.reference}</p>
        <h2 dir="rtl" style="font-size:2rem;line-height:2;margin:18px 0;text-align:center">
          ${verse.arabic}
        </h2>
        <p style="text-align:center">${verse.meaning}</p>
        <hr>
        ${nextVerseVisible ? `
          <p class="muted-text">${verse.surah} • ${verse.nextReference}</p>
          <h2 dir="rtl" style="font-size:1.8rem;line-height:2;margin:14px 0;text-align:center">
            ${verse.nextArabic}
          </h2>
          <p style="text-align:center">${verse.nextMeaning}</p>
        ` : ""}
        <button class="btn-secondary full-width" style="margin-top:14px"
          onclick="toggleNextQuranVerse()">
          ${nextVerseVisible ? "Hide next verse" : "Read next verse →"}
        </button>
      </section>

      <section class="card">
        <h2 class="serif-subtitle">My Prayer Times 🕌</h2>
        <p id="salah-status" class="muted-text">${locationName}</p>
        <button class="btn-secondary" style="margin:12px 0"
          onclick="loadSalahPrayerTimes()">
          Detect my location / Refresh times
        </button>
        <div id="salah-times">
          <p class="muted-text">Allow location access to calculate prayer times.</p>
        </div>
        <div class="sub-card" style="margin-top:12px;text-align:center">
          <p class="muted-text">Next prayer countdown</p>
          <h2 id="salah-countdown" class="serif-title">--:--:--</h2>
        </div>
      </section>

      <section class="card">
        <h2 class="serif-subtitle">Gentle Salah Reminders ♡</h2>
        <p class="muted-text">Choose which prayers should remind you on this device.</p>
        ${prayers.map(name => `
          <label style="display:flex;align-items:center;justify-content:space-between;padding:10px 0">
            <span>${name}</span>
            <input type="checkbox" ${settings[name] ? "checked" : ""}
              onchange="toggleSalahReminder('${name}', this.checked)">
          </label>
        `).join("")}
        <button class="btn-primary full-width" style="margin-top:12px"
          onclick="enableSalahNotifications()">
          ${settings.enabled ? "Update notification permission" : "Enable Salah notifications"}
        </button>
        <p class="muted-text" style="margin-top:10px">
          Reminders currently work while the app is open. Closed-app notifications need push setup.
        </p>
        <button class="btn-secondary full-width"
          style="margin-top:12px"
          onclick="testSalahPush()">
         🧪 Test Push Notification
        </button>
      </section>
    `;
  };

  window.loadSalahPrayerTimes = loadPrayerTimes;

    window.startSalahCompanion = function () {
    if (!timings) {
      loadPrayerTimes();
    } else {
      renderPrayerTimes();
      updateCountdown();
    }

    if (!timer) {
      timer = setInterval(() => {
        updateCountdown();
        checkReminders();
      }, 15000);
    }
  };
})();

// NEET TOGETHER — CLOSED-APP PUSH SUBSCRIPTION

(function () {
  const VAPID_PUBLIC_KEY =
        "BFbqtEcQ84Mq68R8SxEyqAZ04jqWO04KbrwXkmIbFWROO048j_jkdXECJJ83ubAjxzAKcztdqRLyopOtizzAphI";

  function decodeVapidKey(key) {
    const padding = "=".repeat((4 - key.length % 4) % 4);
    const base64 = (key + padding)
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    return Uint8Array.from(
      atob(base64),
      character => character.charCodeAt(0)
    );
  }

  async function subscribeForPush() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      throw new Error("Push notifications are not supported here.");
    }

    const sb = await window.ensureSupabase();
    const { data: sessionData, error: sessionError } =
      await sb.auth.getSession();

    if (sessionError) throw sessionError;

    const user = sessionData.session?.user;
    if (!user) throw new Error("Please log in first.");

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      throw new Error("Notification permission was not granted.");
    }

    const registration =
      await navigator.serviceWorker.register("./sw.js");

    let subscription =
  await registration.pushManager.getSubscription();

if (subscription) {
  await subscription.unsubscribe();
}

subscription = await registration.pushManager.subscribe({
  userVisibleOnly: true,
  applicationServerKey: decodeVapidKey(VAPID_PUBLIC_KEY)
});

const details = subscription.toJSON();

if (
  !details.endpoint ||
  !details.keys?.p256dh ||
  !details.keys?.auth
) {
  throw new Error("Push subscription is incomplete.");
}

    const { error } = await sb
      .from("push_subscriptions")
      .upsert({
        user_id: user.id,
        endpoint: details.endpoint,
        p256dh_key: details.keys.p256dh,
        auth_key: details.keys.auth
      }, { onConflict: "endpoint" });

    if (error) throw error;

    return true;
  }
  window.enablePushNotifications = async function () {
  try {
    await subscribeForPush();
    alert("Notifications are enabled on this device! 📢");
    location.reload();
  } catch (error) {
    console.error("Push setup error:", error);
    alert("Could not enable notifications: " + error.message);
  }
};
  const previousEnable = window.enableSalahNotifications;

  window.enableSalahNotifications = async function () {
    await previousEnable();

    if (Notification.permission !== "granted") return;

    try {
      await subscribeForPush();
      alert("Push notifications are now registered on this device! 🌙");
    } catch (error) {
      console.error("Push setup error:", error);
      alert("Push setup needs attention: " + error.message);
    }
  };
})();
