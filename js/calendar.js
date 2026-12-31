/* Calendar helpers for the Cyelee & GGW SHOT Show Map.
   Builds .ics files and Google Calendar links entirely in the browser.
   No sign-in, no network calls, nothing stored. Show times are America/Los_Angeles. */

export const MAP_PAGE = "https://www.cyeleeoptics.com/pages/cyelee-ggw-map";

/* Exhibit hall hours from the official schedule (events.json hoursOverview). January is PST (UTC-8). */
export const SHOW_HOURS = [
  { date: "2027-01-19", open: 8 * 60 + 30, close: 17 * 60 + 30 },
  { date: "2027-01-20", open: 8 * 60 + 30, close: 17 * 60 + 30 },
  { date: "2027-01-21", open: 8 * 60 + 30, close: 17 * 60 + 30 },
  { date: "2027-01-22", open: 8 * 60 + 30, close: 16 * 60 }
];

const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:America/Los_Angeles",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:-0800",
  "TZOFFSETTO:-0700",
  "TZNAME:PDT",
  "DTSTART:19700308T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:-0700",
  "TZOFFSETTO:-0800",
  "TZNAME:PST",
  "DTSTART:19701101T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
  "END:STANDARD",
  "END:VTIMEZONE"
];

export function parseClock(s) {
  const m = String(s || "").trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return h * 60 + Number(m[2] || 0);
}

const pad = n => String(n).padStart(2, "0");

function localStamp(date, minutes) {
  return date.replace(/-/g, "") + "T" + pad(Math.floor(minutes / 60)) + pad(minutes % 60) + "00";
}

/* January dates at SHOT Show are Pacific Standard Time, UTC-8. */
function utcStamp(date, minutes) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, 0, minutes + 8 * 60));
  return t.getUTCFullYear() + pad(t.getUTCMonth() + 1) + pad(t.getUTCDate()) + "T" + pad(t.getUTCHours()) + pad(t.getUTCMinutes()) + "00Z";
}

function nowStamp() {
  const t = new Date();
  return t.getUTCFullYear() + pad(t.getUTCMonth() + 1) + pad(t.getUTCDate()) + "T" + pad(t.getUTCHours()) + pad(t.getUTCMinutes()) + pad(t.getUTCSeconds()) + "Z";
}

export function icsEscape(v) {
  return String(v == null ? "" : v).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/* Fold content lines at 75 octets (RFC 5545), never splitting a UTF-8 character. */
export function foldLine(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = "", bytes = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) {
      out.push(cur);
      cur = " " + ch;
      bytes = 1 + n;
    } else {
      cur += ch;
      bytes += n;
    }
  }
  out.push(cur);
  return out.join("\r\n");
}

export function buildIcs(ev) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cyelee Optics//Cyelee & GGW Interactive SHOT Show Map//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...VTIMEZONE,
    "BEGIN:VEVENT",
    "UID:" + ev.uid,
    "DTSTAMP:" + nowStamp(),
    "DTSTART;TZID=America/Los_Angeles:" + localStamp(ev.date, ev.startMin),
    "DTEND;TZID=America/Los_Angeles:" + localStamp(ev.date, ev.endMin),
    "SUMMARY:" + icsEscape(ev.title),
    "LOCATION:" + icsEscape(ev.location),
    "DESCRIPTION:" + icsEscape(ev.description),
    "URL:" + ev.url,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:" + icsEscape(ev.title),
    "TRIGGER:-PT30M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export function googleUrl(ev) {
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.title,
    dates: utcStamp(ev.date, ev.startMin) + "/" + utcStamp(ev.date, ev.endMin),
    details: ev.description,
    location: ev.location,
    ctz: "America/Los_Angeles"
  });
  return "https://calendar.google.com/calendar/render?" + q.toString();
}

export function eventCalendar(ev, pageUrl = MAP_PAGE) {
  const startMin = parseClock(ev.startTime);
  let endMin = parseClock(ev.endTime);
  if (startMin == null) return null;
  if (endMin == null || endMin <= startMin) endMin = startMin + 60;
  const url = pageUrl + "?event=" + encodeURIComponent(ev.id);
  const location = [ev.location, ev.venue].filter(Boolean).join(", ");
  const description = [
    ev.title,
    ev.day + " · " + ev.time,
    location,
    ev.note || "",
    "",
    "Open this event on the Cyelee & GGW Interactive SHOT Show Map:",
    url
  ].filter((x, i, arr) => x !== "" || arr[i - 1] !== "").join("\n");
  return {
    uid: ev.id + "@cyeleeoptics.com",
    date: ev.date,
    startMin,
    endMin,
    title: ev.title,
    location,
    description,
    url,
    filename: "shot-show-2027-" + ev.id + ".ics"
  };
}

function laNow(now) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(now);
  const get = t => parts.find(p => p.type === t).value;
  return { date: get("year") + "-" + get("month") + "-" + get("day"), minutes: (Number(get("hour")) % 24) * 60 + Number(get("minute")) };
}

/* Next 30-minute booth-visit slot inside exhibit hall hours. */
export function nextBoothSlot(now = new Date()) {
  const cur = laNow(now);
  for (const day of SHOW_HOURS) {
    if (day.date < cur.date) continue;
    if (day.date > cur.date) return { date: day.date, startMin: day.open, endMin: day.open + 30 };
    let start = Math.max(day.open, Math.ceil(cur.minutes / 15) * 15);
    if (start + 30 <= day.close) return { date: day.date, startMin: start, endMin: start + 30 };
  }
  const first = SHOW_HOURS[0];
  return { date: first.date, startMin: first.open, endMin: first.open + 30 };
}

export function boothCalendar(place, opts = {}) {
  const slot = opts.slot || nextBoothSlot(opts.now);
  const pageUrl = opts.pageUrl || MAP_PAGE;
  const booth = place.booth ? String(place.booth) : "";
  const name = place.name || (booth ? "Booth " + booth : "Selected location");
  const key = booth || place.id || "";
  const url = pageUrl + (booth && place.category === "booth" ? "?booth=" + encodeURIComponent(booth) : key ? "?to=" + encodeURIComponent(key) : "");
  const hall = place.hall || "";
  const title = "Booth visit: " + name + (booth && !name.includes(booth) ? " (Booth " + booth + ")" : "");
  const location = (booth ? "Booth " + booth + (hall ? ", " : "") : "") + hall + (hall ? ", " : "") + "SHOT Show 2027, Las Vegas";
  const description = [
    "30-minute visit. Adjust the time in your calendar app if you like.",
    "",
    "Open this booth on the Cyelee & GGW Interactive SHOT Show Map:",
    url
  ].join("\n");
  return {
    uid: "booth-" + String(key).replace(/[^a-z0-9-]/gi, "") + "-" + slot.date.replace(/-/g, "") + "T" + localStamp("", slot.startMin).slice(1) + "@cyeleeoptics.com",
    date: slot.date,
    startMin: slot.startMin,
    endMin: slot.endMin,
    title,
    location,
    description,
    url,
    filename: "shot-show-2027-booth-" + (String(key).replace(/[^a-z0-9-]/gi, "") || "visit") + ".ics"
  };
}

export function slotLabel(slot) {
  const d = new Date(slot.date + "T12:00:00Z");
  const day = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const clock = m => {
    const h = Math.floor(m / 60), mm = m % 60;
    return ((h + 11) % 12 + 1) + ":" + pad(mm) + " " + (h >= 12 ? "PM" : "AM");
  };
  return day + ", " + clock(slot.startMin) + "–" + clock(slot.endMin) + " PT";
}

function isIOS() {
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/* iOS Safari opens a text/calendar response in Calendar; a Blob works when served
   from a user gesture via an anchor without the download attribute forcing a file save.
   We use a Blob URL on iOS (Safari hands text/calendar to Calendar) and a download elsewhere. */
export function openIcs(text, filename) {
  const blob = new Blob([text], { type: "text/calendar;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.rel = "noopener";
  if (!isIOS()) a.download = filename;
  else a.target = "_blank";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
  return href;
}
