/* My Plan: per-device show-day planner for the Cyelee & GGW SHOT Show Map. */
import { buildIcs, googleUrl, openIcs } from "./calendar.js";

const DAYS = [
  { date: "2027-01-19", label: "Jan 19" },
  { date: "2027-01-20", label: "Jan 20" },
  { date: "2027-01-21", label: "Jan 21" },
  { date: "2027-01-22", label: "Jan 22" }
];
const KEY = "cyelee-ggw-map-plan-v1";
const EMPTY = "Plan your show days. Add booths, events and meetings, then get directions between them.";

export function installPlan(ctx) {
  const { $, esc } = ctx;
  let day = DAYS[0].date;
  let plan = load();
  let editing = null;
  let legs = [];
  let routedDay = "";
  let pendingImport = null;
  let formOpen = false;
  let searchText = "";

  function blank() {
    const days = {};
    for (const d of DAYS) days[d.date] = [];
    return { days };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      const data = JSON.parse(raw);
      const out = blank();
      for (const d of DAYS) {
        const list = data && data.days && Array.isArray(data.days[d.date]) ? data.days[d.date] : [];
        out.days[d.date] = list.filter(s => s && typeof s === "object" && s.title).map(normalize);
      }
      return out;
    } catch (_) { return blank(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch (_) {}
  }
  function normalize(s) {
    return {
      id: String(s.id || uid()),
      title: String(s.title || "").slice(0, 160),
      place: String(s.place || ""),
      location: String(s.location || "").slice(0, 160),
      start: validTime(s.start) ? s.start : "",
      end: validTime(s.end) ? s.end : "",
      notes: String(s.notes || "").slice(0, 500),
      kind: String(s.kind || "custom")
    };
  }
  function uid() {
    return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function validTime(t) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || "")); }
  function minutes(t) {
    if (!validTime(t)) return null;
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  }
  function clock(t) {
    const m = minutes(t);
    if (m == null) return "";
    const h = Math.floor(m / 60), mm = m % 60;
    return ((h + 11) % 12 + 1) + ":" + String(mm).padStart(2, "0") + " " + (h >= 12 ? "PM" : "AM");
  }
  function dayLabel(date) {
    const d = DAYS.find(x => x.date === date);
    return d ? d.label : date;
  }
  function stops(date) { return plan.days[date] || []; }
  function split(date) {
    const list = stops(date);
    const timed = list.filter(s => s.start).sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
    const untimed = list.filter(s => !s.start);
    return { timed, untimed, ordered: timed.concat(untimed) };
  }
  function overlaps(date) {
    const timed = split(date).timed;
    const flags = new Map();
    for (let i = 0; i < timed.length; i++) {
      const a = timed[i];
      const as = minutes(a.start);
      const ae = minutes(a.end) != null && minutes(a.end) > as ? minutes(a.end) : as + 30;
      for (let j = i + 1; j < timed.length; j++) {
        const b = timed[j];
        const bs = minutes(b.start);
        const be = minutes(b.end) != null && minutes(b.end) > bs ? minutes(b.end) : bs + 30;
        if (as < be && bs < ae) {
          if (!flags.has(a.id)) flags.set(a.id, []);
          if (!flags.has(b.id)) flags.set(b.id, []);
          flags.get(a.id).push(b.title);
          flags.get(b.id).push(a.title);
        }
      }
    }
    return flags;
  }
  function placeOf(stop) {
    if (!stop || !stop.place) return null;
    return ctx.resolvePlace(stop.place);
  }
  function timeText(s) {
    if (!s.start) return "No time";
    return clock(s.start) + (s.end ? " – " + clock(s.end) : "");
  }

  function addStop(date, stop) {
    if (!plan.days[date]) plan.days[date] = [];
    plan.days[date].push(normalize(stop));
    save();
  }
  function chooseDayFor(date) {
    return DAYS.some(d => d.date === date) ? date : day;
  }

  function addPlace(p, date) {
    if (!p) return;
    const target = chooseDayFor(date || day);
    addStop(target, {
      title: p.name,
      place: ctx.encodePlace(p),
      location: ctx.subtitle(p),
      kind: p.category || "booth"
    });
    day = target;
    ctx.toast("Added to My Plan · " + dayLabel(target));
    if (ctx.category() === "plan") render();
  }
  function addEvent(ev) {
    if (!ev) return;
    const target = chooseDayFor(ev.date);
    const place = ctx.resolveEventPlace(ev.placeId);
    const startMin = ctx.parseClock(ev.startTime);
    const endMin = ctx.parseClock(ev.endTime);
    const toTime = m => m == null ? "" : String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    addStop(target, {
      title: ev.title,
      place: place ? ctx.encodePlace(place) : "",
      location: [ev.location, ev.venue].filter(Boolean).join(" · "),
      start: toTime(startMin),
      end: endMin != null && startMin != null && endMin > startMin ? toTime(endMin) : "",
      notes: ev.note || "",
      kind: "event"
    });
    day = target;
    ctx.toast("Added to My Plan · " + dayLabel(target));
    if (ctx.category() === "plan") render();
  }

  function stopHtml(s, index, list, flags, untimed) {
    const flag = flags.get(s.id);
    const move = untimed ? '<div class="plan-move">' +
      '<button type="button" data-plan-up="' + esc(s.id) + '" aria-label="Move ' + esc(s.title) + ' up"' + (index === 0 ? " disabled" : "") + '>Move Up</button>' +
      '<button type="button" data-plan-down="' + esc(s.id) + '" aria-label="Move ' + esc(s.title) + ' down"' + (index === list.length - 1 ? " disabled" : "") + '>Move Down</button>' +
      '</div>' : "";
    const cal = calendarLinks(s, day);
    return '<article class="plan-stop" data-stop-id="' + esc(s.id) + '">' +
      '<p class="plan-time">' + esc(timeText(s)) + '</p>' +
      '<strong>' + esc(s.title) + '</strong>' +
      (s.location ? '<span class="plan-loc">' + esc(s.location) + '</span>' : "") +
      (s.notes ? '<span class="plan-notes">' + esc(s.notes) + '</span>' : "") +
      (flag ? '<p class="plan-overlap">Overlaps with ' + esc(flag.join(", ")) + '</p>' : "") +
      '<div class="plan-stop-actions">' +
        '<button type="button" data-plan-edit="' + esc(s.id) + '">Edit</button>' +
        '<button type="button" data-plan-delete="' + esc(s.id) + '">Delete</button>' +
        move +
      '</div>' +
      (cal ? '<div class="cal-actions">' + cal + '</div>' : "") +
    '</article>';
  }

  function calendarEvent(s, date) {
    const startMin = minutes(s.start);
    if (startMin == null) return null;
    let endMin = minutes(s.end);
    if (endMin == null || endMin <= startMin) endMin = startMin + 30;
    const url = ctx.pageUrl();
    return {
      uid: "plan-" + s.id + "@cyeleeoptics.com",
      date,
      startMin,
      endMin,
      title: s.title,
      location: s.location || "",
      description: [s.title, s.notes || "", "", "From My Plan on the Cyelee & GGW Interactive SHOT Show Map:", url].filter((x, i, arr) => x !== "" || arr[i - 1] !== "").join("\n"),
      url,
      filename: "shot-show-2027-plan-" + date + ".ics"
    };
  }
  function calendarLinks(s, date) {
    const cal = calendarEvent(s, date);
    if (!cal) return "";
    const g = googleUrl(cal);
    return '<button type="button" class="cal-ics" data-plan-ics="' + esc(s.id) + '">Add To Calendar</button>' +
      (/^https:\/\/calendar\.google\.com\//.test(g) ? '<a class="cal-google" href="' + esc(g) + '" target="_blank" rel="noopener noreferrer">Google Calendar</a>' : "");
  }
  function buildPlanIcs(items) {
    const blocks = [];
    for (const item of items) {
      const text = buildIcs(item.cal);
      const m = text.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/);
      if (m) blocks.push(m[0]);
    }
    if (!blocks.length) return "";
    const sample = buildIcs(items[0].cal);
    const head = sample.slice(0, sample.indexOf("BEGIN:VEVENT"));
    return head + blocks.join("\r\n") + "\r\nEND:VCALENDAR\r\n";
  }
  function timedItems(dates) {
    const items = [];
    for (const date of dates) {
      for (const s of split(date).timed) {
        const cal = calendarEvent(s, date);
        if (cal) items.push({ cal, stop: s, date });
      }
    }
    return items;
  }
  function exportDates(dates, filename) {
    const items = timedItems(dates);
    if (!items.length) { ctx.toast("Add a start time to a stop before exporting the calendar."); return; }
    openIcs(buildPlanIcs(items), filename);
  }

  function encodeShare(data) {
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    let bin = "";
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  function decodeShare(text) {
    const pad = text.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(pad + "===".slice((pad.length + 3) % 4));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function shareUrl() {
    const payload = { v: 1, days: {} };
    for (const d of DAYS) payload.days[d.date] = stops(d.date).map(s => ({
      title: s.title, place: s.place, location: s.location, start: s.start, end: s.end, notes: s.notes, kind: s.kind
    }));
    const u = new URL(ctx.pageUrl());
    u.search = "";
    u.hash = "";
    u.searchParams.set("plan", encodeShare(payload));
    return u.href;
  }
  async function sharePlan() {
    const url = shareUrl();
    try {
      if (navigator.share) await navigator.share({ title: "My SHOT Show plan", url });
      else { await navigator.clipboard.writeText(url); ctx.toast("Plan link copied."); }
    } catch (e) {
      if (!e || e.name !== "AbortError") ctx.toast("Could not open sharing. The plan link is " + url);
    }
  }

  function readImport() {
    try {
      const raw = new URLSearchParams(location.search).get("plan");
      if (!raw) return null;
      const data = decodeShare(raw);
      const out = blank();
      let count = 0;
      for (const d of DAYS) {
        const list = data && data.days && Array.isArray(data.days[d.date]) ? data.days[d.date] : [];
        out.days[d.date] = list.filter(s => s && s.title).map(normalize);
        count += out.days[d.date].length;
      }
      return count ? out : null;
    } catch (_) { return null; }
  }
  function importPlan(mode) {
    if (!pendingImport) return;
    if (mode === "replace") plan = pendingImport;
    else {
      for (const d of DAYS) {
        for (const s of pendingImport.days[d.date]) {
          const exists = stops(d.date).some(x => x.title === s.title && x.start === s.start && x.place === s.place && x.location === s.location);
          if (!exists) plan.days[d.date].push({ ...s, id: uid() });
        }
      }
    }
    save();
    pendingImport = null;
    try {
      const u = new URL(location.href);
      u.searchParams.delete("plan");
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (_) {}
    ctx.toast("Plan imported.");
    render();
  }

  function formHtml(s) {
    const v = s || { title: "", location: "", start: "", end: "", notes: "", place: "" };
    return '<form class="plan-form" id="plan-form">' +
      '<label>Title<input name="title" required maxlength="160" value="' + esc(v.title) + '"></label>' +
      '<label>Booth Or Location<input name="location" maxlength="160" value="' + esc(v.location) + '" placeholder="Optional"></label>' +
      '<div class="plan-times"><label>Start Time<input name="start" type="time" value="' + esc(v.start) + '"></label>' +
      '<label>End Time<input name="end" type="time" value="' + esc(v.end) + '"></label></div>' +
      '<label>Notes<textarea name="notes" maxlength="500" rows="3">' + esc(v.notes) + '</textarea></label>' +
      '<div class="plan-form-actions"><button type="submit" class="primary">' + (s ? "Save Stop" : "Add Stop") + '</button>' +
      '<button type="button" data-plan-cancel>Cancel</button></div>' +
    '</form>';
  }

  function legsHtml() {
    if (routedDay !== day || !legs.length) return "";
    return '<div class="plan-legs" id="plan-legs"><h3>Walking Between Stops</h3>' +
      legs.map((leg, i) => '<button type="button" class="plan-leg" data-plan-leg="' + i + '">' +
        '<strong>' + esc(leg.fromTitle) + ' to ' + esc(leg.toTitle) + '</strong>' +
        '<span>' + esc(leg.detail) + '</span></button>').join("") +
      '</div>';
  }

  function render() {
    if (ctx.category() !== "plan") return;
    const { timed, untimed } = split(day);
    const flags = overlaps(day);
    const total = timed.length + untimed.length;
    $("browse-title").textContent = "My Plan";
    $("browse-note").textContent = "";
    let html = '<div class="my-plan" id="my-plan">';
    if (pendingImport) {
      const n = DAYS.reduce((sum, d) => sum + pendingImport.days[d.date].length, 0);
      html += '<div class="plan-import" id="plan-import"><p>A shared plan with ' + n + (n === 1 ? " stop" : " stops") + ' is ready to import.</p>' +
        '<div class="plan-actions"><button type="button" class="primary" data-plan-import="add">Add To My Plan</button>' +
        '<button type="button" data-plan-import="replace">Replace My Plan</button>' +
        '<button type="button" data-plan-import="dismiss">Not Now</button></div></div>';
    }
    html += '<div class="plan-days" role="group" aria-label="Choose a show day">' +
      DAYS.map(d => '<button type="button" data-plan-day="' + d.date + '" aria-pressed="' + (day === d.date) + '" class="' + (day === d.date ? "active" : "") + '">' + d.label + '</button>').join("") +
      '</div>';
    html += '<div class="plan-actions">' +
      '<button type="button" id="plan-add-cyelee">Add Cyelee Optics · Booth 41935</button>' +
      '<button type="button" id="plan-custom-open">Add A Custom Stop</button>' +
      '</div>';
    html += '<div class="plan-search"><label for="plan-search">Add A Booth, Exhibitor, Food, Or Amenity</label>' +
      '<input id="plan-search" type="search" autocomplete="off" placeholder="Search booths, food, or amenities" value="' + esc(searchText) + '">' +
      '<div id="plan-search-results" class="plan-search-results"></div></div>';
    if (formOpen || editing) {
      const current = editing ? stops(day).find(s => s.id === editing) : null;
      html += formHtml(current);
    }
    if (!total) {
      html += '<p class="plan-empty">' + EMPTY + '</p>';
    } else {
      if (timed.length) {
        html += '<h3 class="plan-section">Timed Stops</h3><div class="plan-list" id="plan-timed">' +
          timed.map((s, i) => stopHtml(s, i, timed, flags, false)).join("") + '</div>';
      }
      if (untimed.length) {
        html += '<h3 class="plan-section">Stops Without A Time</h3><div class="plan-list" id="plan-untimed">' +
          untimed.map((s, i) => stopHtml(s, i, untimed, flags, true)).join("") + '</div>';
      }
    }
    html += legsHtml();
    html += '<div class="plan-actions plan-footer-actions">' +
      '<button type="button" class="primary" id="plan-route">Route My Day</button>' +
      '<button type="button" id="plan-export-day">Export This Day</button>' +
      '<button type="button" id="plan-export-all">Export Whole Plan</button>' +
      '<button type="button" id="plan-share">Share My Plan</button>' +
      '</div>';
    html += '</div>';
    $("browse-list").innerHTML = html;
    if (searchText) renderSearch();
  }

  function renderSearch() {
    const box = $("plan-search-results");
    if (!box) return;
    const q = searchText.trim();
    if (!q) { box.innerHTML = ""; return; }
    const hits = ctx.search(q).filter(p => p.category !== "hall").slice(0, 8);
    box.innerHTML = hits.length ? hits.map(p => '<button type="button" class="plan-search-hit" data-plan-place="' + esc(p.id) + '"><strong>' + esc(p.name) + '</strong><span>' + esc(ctx.subtitle(p)) + '</span><span>Add To Plan</span></button>').join("") : '<p class="empty">No matching locations.</p>';
  }

  function moveUntimed(id, dir) {
    const list = stops(day);
    const untimedIds = list.filter(s => !s.start).map(s => s.id);
    const i = untimedIds.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= untimedIds.length) return;
    const a = list.findIndex(s => s.id === untimedIds[i]);
    const b = list.findIndex(s => s.id === untimedIds[j]);
    const tmp = list[a]; list[a] = list[b]; list[b] = tmp;
    save();
    render();
    const btn = document.querySelector('[data-plan-' + (dir < 0 ? "up" : "down") + '="' + CSS.escape(id) + '"]');
    if (btn && !btn.disabled) btn.focus();
  }

  function routeDay() {
    const ordered = split(day).ordered;
    legs = [];
    routedDay = day;
    for (let i = 0; i < ordered.length - 1; i++) {
      const from = ordered[i], to = ordered[i + 1];
      const a = placeOf(from), b = placeOf(to);
      if (!a || !b) {
        legs.push({ from, to, fromTitle: from.title, toTitle: to.title, detail: "No mapped location for one of these stops.", route: null });
        continue;
      }
      try {
        const r = ctx.planRoute(a, b);
        const mins = r.minutes;
        const detail = (mins ? "About " + mins + (mins === 1 ? " min" : " mins") : "Here") + " · " + ctx.feetText(r.feet);
        legs.push({ from, to, fromTitle: from.title, toTitle: to.title, detail, route: r, a, b });
      } catch (err) {
        legs.push({ from, to, fromTitle: from.title, toTitle: to.title, detail: "A walking route could not be drawn between these stops.", route: null });
      }
    }
    if (ordered.length < 2) ctx.toast("Add at least two stops to route your day.");
    render();
  }

  function showLeg(i) {
    const leg = legs[i];
    if (!leg || !leg.a || !leg.b) return;
    ctx.showRoute(leg.a, leg.b);
    ctx.browse("plan", true);
    const map = $("map");
    if (map && window.innerWidth <= 980) map.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function onClick(e) {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const dayBtn = t.closest("[data-plan-day]");
    if (dayBtn) { day = dayBtn.dataset.planDay; editing = null; formOpen = false; render(); return; }
    if (t.closest("#plan-add-cyelee")) {
      const p = ctx.resolvePlace("41935");
      if (p) addPlace(p, day);
      render();
      return;
    }
    if (t.closest("#plan-custom-open")) { editing = null; formOpen = true; render(); $("plan-form")?.querySelector("[name=title]")?.focus(); return; }
    if (t.closest("[data-plan-cancel]")) { editing = null; formOpen = false; render(); return; }
    const hit = t.closest("[data-plan-place]");
    if (hit && hit.closest("#my-plan")) {
      const p = ctx.placeById(hit.dataset.planPlace);
      if (p) addPlace(p, day);
      searchText = "";
      render();
      return;
    }
    const edit = t.closest("[data-plan-edit]");
    if (edit) { editing = edit.dataset.planEdit; formOpen = true; render(); return; }
    const del = t.closest("[data-plan-delete]");
    if (del) {
      plan.days[day] = stops(day).filter(s => s.id !== del.dataset.planDelete);
      save();
      if (editing === del.dataset.planDelete) editing = null;
      render();
      return;
    }
    const up = t.closest("[data-plan-up]");
    if (up) { moveUntimed(up.dataset.planUp, -1); return; }
    const down = t.closest("[data-plan-down]");
    if (down) { moveUntimed(down.dataset.planDown, 1); return; }
    if (t.closest("#plan-route")) { routeDay(); return; }
    const leg = t.closest("[data-plan-leg]");
    if (leg) { showLeg(Number(leg.dataset.planLeg)); return; }
    if (t.closest("#plan-export-day")) { exportDates([day], "shot-show-2027-plan-" + day + ".ics"); return; }
    if (t.closest("#plan-export-all")) { exportDates(DAYS.map(d => d.date), "shot-show-2027-my-plan.ics"); return; }
    if (t.closest("#plan-share")) { sharePlan(); return; }
    const ics = t.closest("[data-plan-ics]");
    if (ics) {
      const s = stops(day).find(x => x.id === ics.dataset.planIcs);
      const cal = s && calendarEvent(s, day);
      if (cal) openIcs(buildIcs(cal), "shot-show-2027-plan-" + day + ".ics");
      return;
    }
    const imp = t.closest("[data-plan-import]");
    if (imp) {
      const mode = imp.dataset.planImport;
      if (mode === "dismiss") { pendingImport = null; render(); }
      else importPlan(mode);
    }
  }

  function onSubmit(e) {
    if (!e.target || e.target.id !== "plan-form") return;
    e.preventDefault();
    const fd = new FormData(e.target);
    const title = String(fd.get("title") || "").trim();
    if (!title) return;
    const location = String(fd.get("location") || "").trim();
    const start = String(fd.get("start") || "");
    const end = String(fd.get("end") || "");
    const notes = String(fd.get("notes") || "").trim();
    let place = "";
    const booth = location.match(/\b(\d{4,6})\b/);
    if (booth && ctx.resolvePlace(booth[1])) place = booth[1];
    else if (editing) {
      const prev = stops(day).find(s => s.id === editing);
      if (prev) place = prev.place;
    }
    if (editing) {
      const s = stops(day).find(x => x.id === editing);
      if (s) {
        s.title = title; s.location = location; s.start = validTime(start) ? start : ""; s.end = validTime(end) ? end : ""; s.notes = notes;
        if (place) s.place = place;
      }
    } else {
      addStop(day, { title, location, start, end, notes, place, kind: "custom" });
    }
    editing = null; formOpen = false;
    save();
    render();
  }

  function bindGlobalAdds() {
    document.addEventListener("click", e => {
      const add = e.target.closest && e.target.closest("[data-plan-add]");
      if (!add) return;
      e.preventDefault();
      e.stopPropagation();
      const p = ctx.placeById(add.dataset.planAdd);
      if (p) addPlace(p);
    }, true);
    document.addEventListener("click", e => {
      const add = e.target.closest && e.target.closest("[data-plan-event]");
      if (!add) return;
      e.preventDefault();
      const ev = ctx.findEvent(add.dataset.planEvent);
      if (ev) addEvent(ev);
    });
  }

  $("browse-list").addEventListener("click", onClick);
  $("browse-list").addEventListener("submit", onSubmit);
  $("browse-list").addEventListener("input", e => {
    if (e.target && e.target.id === "plan-search") {
      searchText = e.target.value;
      renderSearch();
    }
  });
  bindGlobalAdds();
  pendingImport = readImport();

  window.cyeleePlan = {
    render,
    open() { ctx.browse("plan"); },
    get day() { return day; },
    data() { return JSON.parse(JSON.stringify(plan)); },
    shareUrl,
    pending() { return !!pendingImport; }
  };

  return {
    render,
    hasImport() { return !!pendingImport; },
    showImport() {
      if (!pendingImport) return false;
      ctx.browse("plan");
      return true;
    },
    decorateSelected(box, place) {
      if (!box || !place || box.querySelector("[data-plan-add]")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "plan-add";
      b.dataset.planAdd = place.id;
      b.textContent = "Add To Plan";
      const row = box.querySelector("div");
      (row || box).appendChild(b);
    }
  };
}
