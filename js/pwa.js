/* Install prompt + service worker registration for the SHOT Show map PWA. */
(function () {
  "use strict";

  // Register immediately: installed iOS apps have separate storage and must save their own copy.
  var offlineState = "saving";
  function setOfflineState(state) {
    offlineState = state;
    var text = state === "ready" ? "Ready offline ✓" :
      state === "incomplete" ? (navigator.onLine ? "Saving map for offline… Keep this page open." : "Map not fully saved. Connect to the internet and reopen the app.") :
      "Saving map for offline…";
    if (state === "unsupported") text = "Offline saving is unavailable in this browser.";
    document.querySelectorAll("[data-offline-status]").forEach(function (el) {
      if (el.textContent !== text) el.textContent = text;
      el.dataset.offlineStatus = state;
    });
    var installed = document.getElementById("installed-note");
    if (installed && state !== "ready") installed.textContent = "Installed · Saving offline";
    else if (installed) installed.textContent = "Installed ✓ Works offline";
    window.shotMapOfflineStatus = text;
  }
  window.shotMapOfflineStatus = "Saving map for offline…";
  window.syncShotMapOfflineStatus = function () {
    document.querySelectorAll("[data-offline-status]").forEach(function (el) {
      el.textContent = window.shotMapOfflineStatus;
      el.dataset.offlineStatus = offlineState;
    });
  };

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    var swReg = null, timer = null, checking = false, lastRepair = 0;
    var startTime = Date.now();
    function receive(data) {
      if (!data || data.type !== "OFFLINE_STATUS") return;
      if (data.complete) {
        setOfflineState("ready");
        if (timer) { clearInterval(timer); timer = null; }
        try {
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
        } catch (_) {}
      } else {
        setOfflineState(!navigator.onLine || Date.now() - startTime > 12000 ? "incomplete" : "saving");
      }
    }
    function checkOffline(forceRepair) {
      if (checking) return;
      checking = true;
      navigator.serviceWorker.getRegistration("./").then(function (reg) {
        swReg = reg || swReg;
        var worker = navigator.serviceWorker.controller || (swReg && swReg.active);
        if (!worker) return;
        var repair = navigator.onLine && (forceRepair || Date.now() - lastRepair > 15000);
        var channel = new MessageChannel();
        channel.port1.onmessage = function (e) { receive(e.data); channel.port1.close(); };
        if (repair) lastRepair = Date.now();
        worker.postMessage(repair ? "REPAIR_OFFLINE" : "GET_OFFLINE_STATUS", [channel.port2]);
      }).catch(function () {}).then(function () { checking = false; });
    }
    function poll() {
      if (!timer) timer = setInterval(function () { checkOffline(false); }, 1000);
    }
    navigator.serviceWorker.addEventListener("message", function (e) { receive(e.data); });
    navigator.serviceWorker.addEventListener("controllerchange", function () { poll(); checkOffline(true); });
    function register() {
      navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }).then(function (reg) {
        swReg = reg;
        reg.addEventListener("updatefound", function () { poll(); });
        checkOffline(true);
      }).catch(function (err) {
        console.warn("Service worker registration failed", err);
        setOfflineState("incomplete");
      });
      navigator.serviceWorker.ready.then(function () { checkOffline(false); });
    }
    window.addEventListener("online", function () { poll(); register(); });
    window.addEventListener("offline", function () { checkOffline(false); });
    window.addEventListener("pageshow", function () { poll(); checkOffline(true); });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") { poll(); checkOffline(true); }
    });
    document.addEventListener("DOMContentLoaded", function () { setOfflineState(offlineState); });
    poll();
    register();
  } else {
    document.addEventListener("DOMContentLoaded", function () { setOfflineState("unsupported"); });
  }

  var banner = document.getElementById("install-banner");
  if (!banner) return;
  var msg = document.getElementById("install-msg");
  var btn = document.getElementById("install-btn");
  var closeBtn = document.getElementById("install-close");
  var footerBtn = document.getElementById("install-open");
  var DISMISS_KEY = "cyelee-ggw-install-dismissed";
  var deferredPrompt = null;

  function isStandalone() {
    return (window.matchMedia && (window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches || window.matchMedia("(display-mode: minimal-ui)").matches)) || window.navigator.standalone === true;
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function dismissed() { try { return localStorage.getItem(DISMISS_KEY) === "1"; } catch (e) { return false; } }
  function setDismissed() { try { localStorage.setItem(DISMISS_KEY, "1"); } catch (e) {} }

  function show(kind) {
    if (isStandalone()) return;
    banner.dataset.kind = kind;
    if (kind === "ios") {
      msg.innerHTML = `Tap the menu icon <svg class="share-ico safari-menu-ico" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 12h12M4 18h8"/></svg> at the left of Safari's address bar (bottom of the screen), then <strong>Share</strong>, then <strong>Add to Home Screen</strong>. On older iPhones, tap the <strong>Share</strong> icon at the bottom.`;
      btn.hidden = true;
    } else if (kind === "prompt") {
      msg.textContent = "Add it to your home screen. It works offline at the show.";
      btn.hidden = false;
      btn.textContent = "Install";
    } else {
      msg.textContent = "Open your browser menu and choose \u201cInstall app\u201d or \u201cAdd to Home screen\u201d. It works offline at the show.";
      btn.hidden = true;
    }
    banner.hidden = false;
  }
  function hide() { banner.hidden = true; }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    if (!dismissed()) show("prompt");
    if (footerBtn) footerBtn.hidden = false;
  });
  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    hide();
    setDismissed();
    if (footerBtn) footerBtn.hidden = true;
  });

  btn.addEventListener("click", function () {
    if (!deferredPrompt) return;
    var p = deferredPrompt;
    deferredPrompt = null;
    p.prompt();
    p.userChoice.then(function (choice) {
      hide();
      if (choice && choice.outcome === "dismissed") setDismissed();
    }).catch(function () { hide(); });
  });
  closeBtn.addEventListener("click", function () { hide(); setDismissed(); });

  if (footerBtn) {
    footerBtn.addEventListener("click", function () {
      if (isStandalone()) { msg.textContent = "This map is already installed on your home screen."; btn.hidden = true; banner.dataset.kind = "installed"; banner.hidden = false; return; }
      if (deferredPrompt) { show("prompt"); return; }
      if (isIOS()) { show("ios"); return; }
      show("manual");
    });
  }

  function init() {
    if (isStandalone()) { hide(); if (footerBtn) footerBtn.hidden = true; return; }
    if (dismissed()) return;
    if (isIOS()) {
      // One-time hint on iOS, where there is no install prompt event.
      setTimeout(function () {
        if (dismissed() || isStandalone()) return;
        show("ios");
        setDismissed(); // one-time hint; the footer "Install This Map" button can show it again
      }, 1500);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
