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
  function signedUp() { return storeGet(SIGNUP_KEY) === "1"; }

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

  function profileBody(entry) {
    var attrs = {
      email: entry.email,
      first_name: entry.first_name,
      last_name: entry.last_name,
      properties: {
        attendee_type: entry.attendee_type,
        attendee_type_other: entry.attendee_type_other || "",
        source: "SHOT Show 2027 Map",
        signup_page: entry.signup_page
      }
    };
    if (entry.phone_number) attrs.phone_number = entry.phone_number;
    if (entry.organization) attrs.organization = entry.organization;
    if (entry.booth_start) attrs.properties.booth_start = entry.booth_start;
    return { data: { type: "profile", attributes: attrs } };
  }

  function headers() {
    return {
      "accept": "application/vnd.api+json",
      "content-type": "application/vnd.api+json",
      "revision": REVISION
    };
  }

  async function postKlaviyo(path, body) {
    var res = await fetch("https://a.klaviyo.com/client/" + path + "/?company_id=" + encodeURIComponent(COMPANY), {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body)
    });
    if (!res.ok && res.status !== 202) {
      var text = "";
      try { text = await res.text(); } catch (e) {}
      var err = new Error("Klaviyo " + path + " " + res.status + " " + text.slice(0, 180));
      err.status = res.status;
      throw err;
    }
    return res.status;
  }

  async function sendEntry(entry) {
    await postKlaviyo("profiles", profileBody(entry));
    if (entry.consent) {
      await postKlaviyo("subscriptions", {
        data: {
          type: "subscription",
          attributes: {
            custom_source: "SHOT Show 2027 Map",
            profile: {
              data: {
                type: "profile",
                attributes: {
                  email: entry.email,
                  subscriptions: { email: { marketing: { consent: "SUBSCRIBED" } } }
                }
              }
            }
          },
          relationships: { list: { data: { type: "list", id: LIST_ID } } }
        }
      });
    } else {
      // Add to the list without marketing consent when the client API allows an empty subscriptions object.
      try {
        await postKlaviyo("subscriptions", {
          data: {
            type: "subscription",
            attributes: {
              custom_source: "SHOT Show 2027 Map",
              profile: {
                data: {
                  type: "profile",
                  attributes: { email: entry.email, subscriptions: {} }
                }
              }
            },
            relationships: { list: { data: { type: "list", id: LIST_ID } } }
          }
        });
      } catch (e) {
        // Profile-only record is enough if list membership without consent is rejected.
      }
    }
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
        '<li><span class="step-num">1</span><span>Tap the Share button ' + shareIcon() + '</span></li>' +
        '<li><span class="step-num">2</span><span>Scroll and tap <strong>Add to Home Screen</strong></span></li>' +
        '<li><span class="step-num">3</span><span>Tap <strong>Add</strong></span></li>' +
        '</ol><p class="offline-line">Works without signal on the show floor</p>';
      arrow.hidden = false;
      arrow.classList.add(pad ? "ipad" : "phone");
      arrow.innerHTML = pad ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7"/><path d="M9 7h8v8"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="M6 14l6 6 6-6"/></svg>';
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

  function finishSignup() {
    storeSet(SIGNUP_KEY, "1");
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
    flushQueue();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.shotMapSignup = { openInstallSheet: openInstallSheet, flushQueue: flushQueue };
})();
