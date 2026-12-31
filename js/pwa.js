/* Install prompt + service worker registration for the SHOT Show map PWA. */
(function () {
  "use strict";

  // Register the service worker (HTTPS or localhost only).
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).then(function (reg) {
        window.__shotMapSW = reg;
      }).catch(function (err) { console.warn("Service worker registration failed", err); });
    });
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
      msg.innerHTML = "In Safari, open <strong>Share</strong> (under <strong>•••</strong> in the compact layout), then <strong>Add to Home Screen</strong>.";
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
        setDismissed(); // one-time hint; the footer "Install this map" button can show it again
      }, 1500);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
