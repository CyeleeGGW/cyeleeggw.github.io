/* Native shell glue for the Capacitor app. Safe to load in a plain browser too. */
(function () {
  "use strict";
  var C = window.Capacitor;
  var isNative = !!(C && typeof C.isNativePlatform === "function" && C.isNativePlatform());
  var P = (C && C.Plugins) || {};
  document.documentElement.classList.toggle("is-native", isNative);
  if (isNative) document.documentElement.classList.add("platform-" + C.getPlatform());

  function openExternal(url) {
    if (isNative && P.Browser) {
      P.Browser.open({ url: url, presentationStyle: "fullscreen" }).catch(function () {});
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }
  window.ShotMapNative = { openExternal: openExternal, isNative: isNative };

  // External links (websites, Instagram, exhibitor pages, deals) open in the system browser.
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (a.id === "about-privacy") {
      e.preventDefault();
      var ab = document.getElementById("about-dialog");
      if (ab && ab.open) ab.close();
      document.getElementById("privacy-dialog").showModal();
      return;
    }
    if (/^(https?:|mailto:|tel:|instagram:)/i.test(href)) {
      var u;
      try { u = new URL(href, location.href); } catch (err) { return; }
      if (u.origin === location.origin && /^https?:/.test(href)) return;
      e.preventDefault();
      e.stopPropagation();
      openExternal(u.href);
    }
  }, true);

  // Share: use the native share sheet when running as an app.
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("#share") : null;
    if (!b || !isNative || !P.Share) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var dest = "";
    try {
      var st = window.cyeleeMap && window.cyeleeMap.state;
      if (st && st.destination && st.destination.booth) dest = "?booth=" + encodeURIComponent(st.destination.booth);
    } catch (err) {}
    P.Share.share({
      title: "Cyelee & GGW Interactive SHOT Show Map",
      text: "Find any booth at SHOT Show 2027 with the free Cyelee & GGW interactive map.",
      url: "https://www.cyeleeoptics.com/pages/cyelee-ggw-map" + dest,
      dialogTitle: "Share the SHOT Show map"
    }).catch(function () {});
  }, true);

  // Light haptic tap on primary actions.
  document.addEventListener("click", function (e) {
    if (!isNative || !P.Haptics) return;
    var b = e.target && e.target.closest ? e.target.closest("button") : null;
    if (b) { try { P.Haptics.impact({ style: "LIGHT" }); } catch (err) {} }
  }, false);

  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  ready(function () {
    var about = document.getElementById("about-dialog");
    var priv = document.getElementById("privacy-dialog");
    var info = document.getElementById("info-dialog");
    var openBtn = document.getElementById("about-open");
    if (openBtn) openBtn.addEventListener("click", function () { about.showModal(); });
    document.getElementById("about-close").addEventListener("click", function () { about.close(); });
    document.getElementById("privacy-close").addEventListener("click", function () { priv.close(); });
    [about, priv].forEach(function (d) {
      d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    });

    if (!isNative) return;

    // Status bar: dark background, light icons.
    try {
      if (P.StatusBar) {
        P.StatusBar.setStyle({ style: "DARK" }).catch(function () {});
        if (C.getPlatform() === "android") {
          P.StatusBar.setBackgroundColor({ color: "#0b0c0e" }).catch(function () {});
          P.StatusBar.setOverlaysWebView({ overlay: false }).catch(function () {});
        }
      }
    } catch (err) {}

    // Hide the splash once the floor plans are ready (or after a timeout).
    var hidden = false;
    function hideSplash() {
      if (hidden) return;
      hidden = true;
      try { if (P.SplashScreen) P.SplashScreen.hide({ fadeOutDuration: 250 }); } catch (err) {}
    }
    var obs = new MutationObserver(function () {
      if (document.body.dataset.ready === "true") { hideSplash(); obs.disconnect(); }
    });
    obs.observe(document.body, { attributes: true, attributeFilter: ["data-ready"] });
    if (document.body.dataset.ready === "true") hideSplash();
    setTimeout(hideSplash, 4000);

    // Android hardware back: close dialogs / panels first, then leave the app.
    try {
      if (P.App && C.getPlatform() === "android") {
        P.App.addListener("backButton", function () {
          var dialogs = [priv, about, info];
          for (var i = 0; i < dialogs.length; i++) {
            if (dialogs[i] && dialogs[i].open) { dialogs[i].close(); return; }
          }
          var results = document.querySelectorAll(".results:not([hidden])");
          if (results.length) {
            results.forEach(function (r) { r.hidden = true; });
            if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
            return;
          }
          var sel = document.getElementById("selected");
          if (sel && !sel.hidden) { sel.querySelector(".selected-close").click(); return; }
          var dirs = document.getElementById("directions");
          if (dirs && !dirs.hidden) { document.getElementById("clear").click(); return; }
          P.App.exitApp();
        });
      }
    } catch (err) {}
  });
})();
