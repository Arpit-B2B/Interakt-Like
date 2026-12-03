(function () {
  try {
    window.__pwaDeferredPrompt = null;
    window.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      window.__pwaDeferredPrompt = event;
    });
  } catch (e) {
    // Ignore environments without window event support
  }
})();
