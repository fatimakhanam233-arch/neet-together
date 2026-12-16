// NEET Together PWA setup
(() => {
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { scope: "./" })
      .then(registration => {
        console.log("NEET Together service worker ready:", registration.scope);
      })
      .catch(error => {
        console.error("NEET Together service worker registration failed:", error);
      });
  });

  let installPrompt = null;

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;

    const button = document.getElementById("install-pwa-btn");
    if (button) button.classList.remove("hidden");
  });

  window.promptInstallPWA = async function () {
    if (!installPrompt) {
      alert('To install NEET Together, open Chrome menu (⋮) and choose "Install app" when available.');
      return;
    }

    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;

    const button = document.getElementById("install-pwa-btn");
    if (button) button.classList.add("hidden");
  };

  window.addEventListener("appinstalled", () => {
    const button = document.getElementById("install-pwa-btn");
    if (button) button.classList.add("hidden");
    installPrompt = null;
  });
})();
