/* Sign-up gate and install directions for the hosted offline map. */
(function () {
  "use strict";

  var SIGNUP_KEY = "cyelee-ggw-map-signup-v1";
  var QUEUE_KEY = "cyelee-ggw-map-signup-queue";
  var COMPANY = "VJVWw5";
  var LIST_ID = "WHKPr5";
  var REVISION = "2026-10-15";
  var deferredPrompt = null;

  function $(id) { return document.getElementById(id); }
  function storeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function storeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var transferredSignup = false;
  try {
    if (new URLSearchParams(location.search).get("signed") === "1") {
      transferredSignup = true;
      storeSet(SIGNUP_KEY, "1");
    }
  } catch (e) {}
  function signedUp() { return transferredSignup || isStandalone() || storeGet(SIGNUP_KEY) === "1"; }

  function isStandalone() {
    return (window.matchMedia && (window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches || window.matchMedia("(display-mode: minimal-ui)").matches)) || window.navigator.standalone === true;
  }
  function ua() { return navigator.userAgent || ""; }
  function isIOS() {
    return /iPad|iPhone|iPod/.test(ua()) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function isIPad() {
    if (/iPad/.test(ua())) return true;
    if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return Math.min(screen.width, screen.height) >= 768;
    return false;
  }
  function isAndroid() { return /Android/i.test(ua()); }
  function isIOSInApp() {
    if (!isIOS()) return false;
    var s = ua();
    if (/CriOS|FxiOS|EdgiOS|OPiOS|Instagram|FBAN|FBAV|FB_IAB|GSA\/|Line\/|Twitter|LinkedInApp|Snapchat|MicroMessenger/i.test(s)) return true;
    // Safari includes "Safari" and not the Chrome/Firefox tokens above.
    if (/Safari/i.test(s) && !/CriOS|FxiOS|EdgiOS/.test(s)) return false;
    return true;
  }

  function validEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  }
  function toE164(raw) {
    var d = String(raw || "").replace(/\D/g, "");
    if (!d) return "";
    if (d.length === 10) return "+1" + d;
    if (d.length === 11 && d.charAt(0) === "1") return "+" + d;
    if (String(raw).trim().charAt(0) === "+" && d.length >= 10 && d.length <= 15) return "+" + d;
    return null;
  }

  function boothStart() {
    try {
      var h = new URLSearchParams(location.search).get("here");
      return h ? String(h) : "";
    } catch (e) { return ""; }
  }

  function encodePayload(obj) {
    return btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
  }

  async function identifyProfile(entry) {
    var props = {
      $email: entry.email,
      $first_name: entry.first_name,
      $last_name: entry.last_name,
      shot_map_signup: "yes",
      attendee_type: entry.attendee_type,
      attendee_type_other: entry.attendee_type_other || "",
      source: "SHOT Show 2027 Map",
      signup_page: entry.signup_page,
      marketing_consent: entry.consent ? "yes" : "no"
    };
    if (entry.phone_number) props.$phone_number = entry.phone_number;
    if (entry.organization) props.$organization = entry.organization;
    if (entry.booth_start) props.booth_start = entry.booth_start;
    // The newer /client/* endpoints answer browser preflight with Access-Control-Allow-Methods: OPTIONS,
    // so Chrome blocks the POST. The legacy identify endpoint accepts a GET from this origin.
    var res = await fetch("https://a.klaviyo.com/api/identify?data=" + encodeURIComponent(encodePayload({ token: COMPANY, properties: props })), { method: "GET" });
    var text = "";
    try { text = await res.text(); } catch (e) {}
    if (!res.ok || String(text).trim() !== "1") {
      var err = new Error("Klaviyo identify " + res.status + " " + String(text).slice(0, 120));
      err.status = res.status;
      throw err;
    }
  }

  async function subscribeToList(entry) {
    var body = new URLSearchParams();
    body.set("g", LIST_ID);
    body.set("email", entry.email);
    body.set("$fields", "$first_name,$last_name");
    body.set("$first_name", entry.first_name);
    body.set("$last_name", entry.last_name);
    if (entry.organization) {
      body.set("$fields", "$first_name,$last_name,$organization");
      body.set("$organization", entry.organization);
    }
    var res = await fetch("https://manage.kmail-lists.com/ajax/subscriptions/subscribe", { method: "POST", body: body });
    var json = null;
    try { json = await res.json(); } catch (e) {}
    if (!res.ok || !json || json.success !== true) {
      var err = new Error("Klaviyo subscribe " + res.status);
      err.status = res.status;
      throw err;
    }
  }

  async function sendEntry(entry) {
    await identifyProfile(entry);
    if (entry.consent) await subscribeToList(entry);
  }

  function readQueue() {
    try { return JSON.parse(storeGet(QUEUE_KEY) || "[]"); } catch (e) { return []; }
  }
  function writeQueue(q) { storeSet(QUEUE_KEY, JSON.stringify(q)); }

  async function flushQueue() {
    if (!navigator.onLine) return;
    var q = readQueue();
    if (!q.length) return;
    var left = [];
    for (var i = 0; i < q.length; i++) {
      try { await sendEntry(q[i]); }
      catch (e) { left.push(q[i]); }
    }
    writeQueue(left);
  }

  function setError(id, msg) {
    var input = $(id);
    var err = $(id + "-error");
    if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
    if (err) err.textContent = msg || "";
  }

  function validate() {
    var first = $("su-first").value.trim();
    var last = $("su-last").value.trim();
    var email = $("su-email").value.trim();
    var phone = $("su-phone").value.trim();
    var biz = $("su-business").value.trim();
    var type = $("su-type").value;
    var other = $("su-other").value.trim();
    var ok = true;
    setError("su-first", first ? "" : "Enter your first name.");
    setError("su-last", last ? "" : "Enter your last name.");
    setError("su-email", !email ? "Enter your email." : (validEmail(email) ? "" : "Enter a valid email address."));
    var e164 = "";
    if (phone) {
      var conv = toE164(phone);
      if (!conv) { setError("su-phone", "Enter a US phone number, like (702) 555-0148."); ok = false; }
      else { setError("su-phone", ""); e164 = conv; }
    } else setError("su-phone", "");
    setError("su-type", type ? "" : "Choose one.");
    if (type === "Other") setError("su-other", other ? "" : "Please specify.");
    else setError("su-other", "");
    if (!first || !last || !email || !validEmail(email) || !type || (type === "Other" && !other)) ok = false;
    var box = $("signup-errors");
    if (!ok) {
      box.hidden = false;
      box.textContent = "Please fix the highlighted fields.";
    } else box.hidden = true;
    if (!ok) return null;
    var entry = {
      first_name: first,
      last_name: last,
      email: email,
      phone_number: e164,
      organization: biz,
      attendee_type: type,
      attendee_type_other: type === "Other" ? other : "",
      consent: $("su-consent").checked,
      signup_page: location.href.split("#")[0],
      booth_start: boothStart()
    };
    return entry;
  }

  function openInstallSheet() {
    var sheet = $("install-sheet");
    if (!sheet) return;
    renderInstallSheet();
    if (!sheet.open) sheet.showModal();
    var close = $("install-sheet-close");
    if (close) close.focus();
  }

  function shareIcon() {
    return '<svg class="share-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  }

  function renderInstallSheet() {
    var body = $("install-sheet-body");
    var arrow = $("install-arrow");
    arrow.hidden = true;
    arrow.className = "install-arrow";
    var html = "";
    if (isStandalone()) {
      html = '<p class="offline-line">Installed ✓ Works offline</p><p>Works without signal on the show floor.</p>';
    } else if (isIOS() && isIOSInApp()) {
      html = '<p>Open this map in <strong>Safari</strong> to add it to your Home Screen.</p>' +
        '<button type="button" class="copy-link" id="copy-map-link">Copy link</button>' +
        '<p class="offline-line">Works without signal on the show floor</p>';
    } else if (isIOS()) {
      var pad = isIPad();
      html = '<ol class="install-steps">' +
        '<li><span class="step-num">1</span><span>' + (pad ? 'Tap the <strong>Share</strong> icon ' + shareIcon() + ' in Safari\'s toolbar at the top.' : 'In Safari, tap the <strong>•••</strong> button next to the address bar, then <strong>Share</strong>. If you see the Share icon ' + shareIcon() + ', tap that instead.') + '</span></li>' +
        '<li><span class="step-num">2</span><span>Scroll and tap <strong>Add to Home Screen</strong>. If you don\'t see it, tap <strong>View More</strong> or <strong>Edit Actions</strong>.</span></li>' +
        '<li><span class="step-num">3</span><span>Tap <strong>Add</strong>. Leave <strong>Open as Web App</strong> on if it is shown.</span></li>' +
        '</ol><p class="offline-line">Works without signal on the show floor</p>';
      arrow.hidden = false;
      arrow.classList.add(pad ? "ipad" : "phone");
      arrow.innerHTML = pad ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7"/><path d="M9 7h8v8"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="M6 14l6 6 6-6"/></svg>';
      arrow.innerHTML += '<span class="install-arrow-label">Safari controls</span>';
      arrow.setAttribute("aria-hidden", "true");
    } else if (isAndroid()) {
      if (deferredPrompt) {
        html = '<button type="button" class="big-install" id="android-install">Install app</button>' +
          '<p class="offline-line">Works without signal on the show floor</p>';
      } else {
        html = '<ol class="install-steps">' +
          '<li><span class="step-num">1</span><span>Tap the <strong>⋮</strong> menu</span></li>' +
          '<li><span class="step-num">2</span><span>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong></span></li>' +
          '</ol><p class="offline-line">Works without signal on the show floor</p>';
      }
    } else {
      html = '<ol class="install-steps">' +
        '<li><span class="step-num">1</span><span>Click the <strong>install icon</strong> in the address bar</span></li>' +
        '<li><span class="step-num">2</span><span>Confirm <strong>Install</strong></span></li>' +
        '</ol>';
      if (deferredPrompt) html = '<button type="button" class="big-install" id="android-install">Install app</button>' + html;
      html += '<p class="offline-line">Works without signal on the show floor</p>';
    }
    if (!isStandalone()) {
      html += '<p class="offline-install-note"><strong>Open it once from your home screen with signal so it saves for offline.</strong> Wait until it says Ready offline ✓.</p>';
    } else {
      html += '<p class="offline-status" data-offline-status="saving">' + (window.shotMapOfflineStatus || "Saving map for offline…") + '</p>';
    }
    body.innerHTML = html;
    var copy = $("copy-map-link");
    if (copy) copy.onclick = async function () {
      try { await navigator.clipboard.writeText(location.href); copy.textContent = "Link copied"; }
      catch (e) { copy.textContent = location.href; }
    };
    var inst = $("android-install");
    if (inst) inst.onclick = async function () {
      if (!deferredPrompt) return;
      var p = deferredPrompt;
      deferredPrompt = null;
      p.prompt();
      try { await p.userChoice; } catch (e) {}
      renderInstallSheet();
    };
  }

  function syncInstallButton() {
    var btn = $("install-save");
    var note = $("installed-note");
    if (!btn) return;
    if (isStandalone()) {
      btn.hidden = true;
      if (note) { note.hidden = false; note.textContent = "Installed ✓ Works offline"; }
    } else {
      btn.hidden = false;
      if (isIOS()) {
        btn.textContent = "Save offline";
        var title = $("install-sheet-title");
        if (title) title.textContent = "Save offline";
      }
      if (note) note.hidden = true;
    }
  }

  function showSignup() {
    var dlg = $("signup-dialog");
    if (!dlg || signedUp()) return;
    if (!dlg.open) dlg.showModal();
    var first = $("su-first");
    if (first) first.focus();
  }

  function carrySignupInUrl() {
    try {
      var url = new URL(location.href);
      if (url.searchParams.get("signed") !== "1") {
        url.searchParams.set("signed", "1");
        history.replaceState(history.state, "", url.href);
      }
    } catch (e) {}
  }

  function finishSignup() {
    storeSet(SIGNUP_KEY, "1");
    carrySignupInUrl();
    var dlg = $("signup-dialog");
    if (dlg && dlg.open) dlg.close();
    openInstallSheet();
  }

  async function onSubmit(e) {
    e.preventDefault();
    var entry = validate();
    if (!entry) {
      var bad = document.querySelector("#signup-form [aria-invalid='true']");
      if (bad) bad.focus();
      return;
    }
    var btn = $("su-submit");
    btn.disabled = true;
    try {
      if (!navigator.onLine) {
        var q = readQueue();
        q.push(entry);
        writeQueue(q);
      } else {
        try { await sendEntry(entry); }
        catch (err) {
          var q2 = readQueue();
          q2.push(entry);
          writeQueue(q2);
        }
      }
      finishSignup();
    } finally {
      btn.disabled = false;
    }
  }

  function syncOther() {
    var wrap = $("su-other-wrap");
    var other = $("su-type").value === "Other";
    wrap.hidden = !other;
    $("su-other").required = other;
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
  });
  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    syncInstallButton();
  });
  window.addEventListener("online", function () { flushQueue(); });

  function init() {
    var form = $("signup-form");
    if (!form) return;
    $("signup-dialog").addEventListener("cancel", function (e) { e.preventDefault(); });
    $("su-type").addEventListener("change", syncOther);
    form.addEventListener("submit", onSubmit);
    syncOther();

    var installBtn = $("install-save");
    if (installBtn) installBtn.addEventListener("click", openInstallSheet);
    var footer = $("install-open");
    if (footer) footer.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openInstallSheet();
    }, true);
    $("install-sheet-close").addEventListener("click", function () { $("install-sheet").close(); });
    $("install-sheet").addEventListener("close", function () { $("install-arrow").hidden = true; });

    // Hide the older small install banner; the sheet replaces it.
    var banner = $("install-banner");
    if (banner) banner.hidden = true;

    syncInstallButton();
    if (!signedUp()) showSignup();
    else if (!isStandalone()) carrySignupInUrl();
    flushQueue();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.shotMapSignup = { openInstallSheet: openInstallSheet, flushQueue: flushQueue };
})();
