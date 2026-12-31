
const CELL = 12;

export const areaLevel = { 1: 1, 2: 2, 3: 1, 4: 5, 7: 5 };
export const areaBuilding = { 1: "venetian", 2: "venetian", 3: "caesars", 4: "venetian", 7: "venetian" };

export const shortNames = {
  1: "Venetian Level 1",
  2: "Venetian Level 2",
  3: "Caesars Forum",
  4: "Venetian Level 5",
  7: "Level 5 Reloaded"
};

export const gate = {
  1: { id: "entrance-1", areaId: 1, name: "Main Entrance / Exit", x: 1968, y: 2420 },
  2: { id: "entrance-2", areaId: 2, name: "Level 2 Escalator Entrance", x: 1450, y: 2460 },
  3: { id: "entrance-3", areaId: 3, name: "Caesars Forum Registration / Lobby", x: 1760, y: 520 },
  4: { id: "entrance-4", areaId: 4, name: "Level 5 Elevators", x: 1800, y: 2000 },
  7: { id: "entrance-7", areaId: 7, name: "Level 5 Reloaded Elevators", x: 1620, y: 1620 }
};

export const esc1 = { id: "esc-1", areaId: 1, name: "Level 1 Escalators", x: 1968, y: 2460 };
export const esc2 = { id: "esc-2", areaId: 2, name: "Level 2 Escalators", x: 1450, y: 2460 };
export const bridge2 = { id: "bridge-2", areaId: 2, name: "SHOT Bridge", x: 820, y: 1680 };
export const bridge3 = { id: "bridge-3", areaId: 3, name: "SHOT Bridge", x: 2100, y: 2140 };

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function cleanName(value) {
  return String(value || "").replace(/<br\s*\/?>/gi, " / ").replace(/<[^>]*>/g, "");
}

export function feetText(f) {
  if (f < 10) return "a few feet";
  return (f < 100 ? Math.round(f / 5) * 5 : Math.round(f / 10) * 10).toLocaleString() + " ft";
}

export function nearest(areas, areaId, p, exclude) {
  const area = areas.get(areaId);
  if (!area) return null;
  let best = null, bd = Infinity;
  for (const b of area.booths) {
    if (!b.booth || b === exclude) continue;
    const dx = Math.max(b.x - p.x, 0, p.x - b.x - b.w);
    const dy = Math.max(b.y - p.y, 0, p.y - b.y - b.h);
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

export function buildGrid(area) {
  if (area.grid) return area.grid;
  const cols = Math.ceil(area.width / CELL);
  const rows = Math.ceil(area.height / CELL);
  const blocked = new Uint8Array(cols * rows);
  for (const b of area.booths) {
    const x0 = Math.max(0, Math.floor(b.x / CELL));
    const y0 = Math.max(0, Math.floor(b.y / CELL));
    const x1 = Math.min(cols - 1, Math.floor((b.x + b.w - 0.01) / CELL));
    const y1 = Math.min(rows - 1, Math.floor((b.y + b.h - 0.01) / CELL));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const cx = (x + 0.5) * CELL, cy = (y + 0.5) * CELL;
        if (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) blocked[y * cols + x] = 1;
      }
    }
  }
  const component = new Int32Array(cols * rows).fill(-1);
  const sizes = [];
  const queue = new Int32Array(cols * rows);
  for (let i = 0; i < blocked.length; i++) {
    if (blocked[i] || component[i] !== -1) continue;
    const id = sizes.length;
    let head = 0, tail = 0;
    queue[tail++] = i;
    component[i] = id;
    while (head < tail) {
      const c = queue[head++];
      const x = c % cols, y = Math.floor(c / cols);
      const neighbors = [];
      if (x > 0) neighbors.push(c - 1);
      if (x < cols - 1) neighbors.push(c + 1);
      if (y > 0) neighbors.push(c - cols);
      if (y < rows - 1) neighbors.push(c + cols);
      for (const n of neighbors) {
        if (!blocked[n] && component[n] === -1) {
          component[n] = id;
          queue[tail++] = n;
        }
      }
    }
    sizes.push(tail);
  }
  let main = 0;
  for (let i = 1; i < sizes.length; i++) if (sizes[i] > sizes[main]) main = i;
  area.grid = { cols, rows, blocked, component, main };
  return area.grid;
}

function pointToBooth(p, b) {
  if (!b) return 0;
  const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w));
  const dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

export function snap(area, place) {
  const g = buildGrid(area);
  const cx = Math.max(0, Math.min(g.cols - 1, Math.floor(place.x / CELL)));
  const cy = Math.max(0, Math.min(g.rows - 1, Math.floor(place.y / CELL)));
  if (!place.rect && g.component[cy * g.cols + cx] === g.main) return cy * g.cols + cx;
  let best = -1, bestScore = Infinity;
  const radius = place.rect ? Math.ceil(Math.max(place.rect.w, place.rect.h) / CELL) + 5 : 100;
  for (let r = 0; r <= Math.max(radius, 5) + 300; r++) {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
        if (x < 0 || y < 0 || x >= g.cols || y >= g.rows) continue;
        const i = y * g.cols + x;
        if (g.component[i] !== g.main) continue;
        const p = { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL };
        const score = place.rect ? pointToBooth(p, place.rect) + distance(p, place) * 0.15 : distance(p, place);
        if (score < bestScore) { best = i; bestScore = score; }
      }
    }
    if (best >= 0 && r * CELL > bestScore + Math.max(radius * CELL, CELL * 2)) break;
  }
  if (best < 0) throw new Error("No walkable aisle was found near " + place.name);
  return best;
}

class Heap {
  constructor() { this.a = []; }
  push(v) {
    const a = this.a;
    a.push(v);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= v.f) break;
      a[i] = a[p]; i = p;
    }
    a[i] = v;
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      let i = 0;
      while (true) {
        let c = i * 2 + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1].f < a[c].f) c++;
        if (a[c].f >= last.f) break;
        a[i] = a[c]; i = c;
      }
      a[i] = last;
    }
    return top;
  }
}

export function walk(area, from, to) {
  const g = buildGrid(area);
  const start = snap(area, from), end = snap(area, to);
  const { cols, rows } = g;
  const size = cols * rows;
  const costs = new Float32Array(size).fill(Infinity);
  const previous = new Int32Array(size).fill(-1);
  const directions = new Int8Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const heap = new Heap();
  const ex = end % cols, ey = Math.floor(end / cols);
  const h = i => Math.abs(i % cols - ex) + Math.abs(Math.floor(i / cols) - ey);
  costs[start] = 0;
  heap.push({ i: start, f: h(start) });
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  while (heap.a.length) {
    const { i } = heap.pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (i === end) break;
    const x = i % cols, y = Math.floor(i / cols);
    for (let d = 0; d < 4; d++) {
      const nx = x + dirs[d][0], ny = y + dirs[d][1];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const n = ny * cols + nx;
      if (g.component[n] !== g.main || closed[n]) continue;
      const turn = directions[i] !== -1 && directions[i] !== d ? 2.4 : 0;
      const cost = costs[i] + 1 + turn;
      if (cost < costs[n]) {
        costs[n] = cost;
        previous[n] = i;
        directions[n] = d;
        heap.push({ i: n, f: cost + h(n) });
      }
    }
  }
  if (!Number.isFinite(costs[end])) throw new Error("Could not find a walking route in " + area.name + ".");
  const raw = [];
  for (let c = end; c !== -1; c = previous[c]) {
    raw.push({ x: (c % cols + 0.5) * CELL, y: (Math.floor(c / cols) + 0.5) * CELL });
    if (c === start) break;
  }
  raw.reverse();
  const points = [raw[0]];
  for (let i = 1; i < raw.length - 1; i++) {
    const a = points[points.length - 1], b = raw[i], c = raw[i + 1];
    if ((b.x - a.x) * (c.y - b.y) !== (b.y - a.y) * (c.x - b.x)) points.push(b);
  }
  if (raw.length > 1) points.push(raw[raw.length - 1]);
  let len = 0;
  for (let i = 1; i < points.length; i++) len += distance(points[i - 1], points[i]);
  return { areaId: area.id, points, feet: len / area.pxPerFt };
}

export function transitions(areas, a, b) {
  if (a === b) return [];
  const legs = [];
  let current = a;

  function venetianTo(target) {
    if (current === target) return;
    // Never emit elevator/escalator steps between areas on the same building & level (e.g. Level 5 Showcase area 4 <-> Level 5 Reloaded area 7).
    if (areaBuilding[current] === areaBuilding[target] && areaLevel[current] === areaLevel[target]) {
      const fromArea = areas.get(current);
      const toArea = areas.get(target);
      legs.push({
        from: current,
        to: target,
        exit: gate[current],
        entry: gate[target],
        text: "Walk across the Level 5 Palazzo Ballroom corridor from " + fromArea.name + " to " + toArea.name + " (same floor).",
        minutes: 2,
        sameLevel: true
      });
      current = target;
      return;
    }

    const exit = current === 1 ? esc1 : current === 2 ? esc2 : gate[current];
    const entry = target === 1 ? esc1 : target === 2 ? esc2 : gate[target];
    let text, minutes;
    if (current === 1 && target === 2) {
      text = "Take the Venetian escalators up from Level 1 to Level 2.";
      minutes = 3;
    } else if (current === 2 && target === 1) {
      text = "Take the Venetian escalators down from Level 2 to Level 1.";
      minutes = 3;
    } else if (target === 4 || target === 7) {
      const fromLevel = current === 1 ? "Level 1" : "Level 2";
      text = "Take the Venetian / Palazzo elevators up from " + fromLevel + " to Level 5 (" + areas.get(target).name + ").";
      minutes = current === 1 ? 6 : 5;
    } else {
      const toLevel = target === 1 ? "Level 1" : "Level 2";
      text = "Take the Venetian / Palazzo elevators down from Level 5 to " + toLevel + ".";
      minutes = target === 1 ? 6 : 5;
    }
    legs.push({ from: current, to: target, exit, entry, text, minutes });
    current = target;
  }

  if (a === 3) {
    legs.push({
      from: 3,
      to: 2,
      exit: bridge3,
      entry: bridge2,
      text: "Cross the SHOT Bridge from Caesars Forum to Venetian Expo Level 2.",
      minutes: 12
    });
    current = 2;
    venetianTo(b);
  } else if (b === 3) {
    venetianTo(2);
    legs.push({
      from: 2,
      to: 3,
      exit: bridge2,
      entry: bridge3,
      text: "Cross the SHOT Bridge from Venetian Expo Level 2 to Caesars Forum.",
      minutes: 12
    });
  } else {
    venetianTo(b);
  }
  return legs;
}

export function walkingSteps(areas, seg) {
  const a = areas.get(seg.areaId), pts = seg.points;
  const out = [];
  const merged = [];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], len = distance(p, q);
    if (!len) continue;
    const dir = [Math.sign(q.x - p.x), Math.sign(q.y - p.y)];
    const prev = merged[merged.length - 1];
    if (prev && prev.dir[0] === dir[0] && prev.dir[1] === dir[1]) {
      prev.len += len;
      prev.total += len;
      prev.end = q;
    } else {
      merged.push({ dir, len, total: len, start: p, end: q });
    }
  }

  // Iteratively absorb tiny aisle jags (<12 ft) and merge consecutive same-direction chunks.
  let changed = true;
  while (changed && merged.length > 1) {
    changed = false;
    // 1. Merge consecutive same-direction chunks
    for (let i = 1; i < merged.length; i++) {
      if (merged[i].dir[0] === merged[i - 1].dir[0] && merged[i].dir[1] === merged[i - 1].dir[1]) {
        merged[i - 1].len += merged[i].len;
        merged[i - 1].total += merged[i].total;
        merged[i - 1].end = merged[i].end;
        merged.splice(i, 1);
        changed = true;
        break;
      }
    }
    if (changed) continue;
    // 2. Absorb tiny jags (<12 ft)
    for (let i = 0; i < merged.length; i++) {
      if (merged.length > 1 && merged[i].len / a.pxPerFt < 12) {
        const j = i === 0 ? 1 : i - 1;
        const target = merged[j], c = merged[i];
        if (i === 0) target.start = c.start; else target.end = c.end;
        target.total += c.total;
        merged.splice(i, 1);
        changed = true;
        break;
      }
    }
    if (changed) continue;
    // 3. Fold short opposite-direction reversals (<30 ft) that could occur after absorbing a jag
    for (let i = 1; i < merged.length; i++) {
      const p = merged[i - 1].dir, c = merged[i].dir;
      if (p[0] === -c[0] && p[1] === -c[1]) {
        const drop = merged[i].total < merged[i - 1].total ? i : i - 1;
        const keep = drop === i ? i - 1 : i;
        if (drop === i) merged[keep].end = merged[drop].end; else merged[keep].start = merged[drop].start;
        merged[keep].total += merged[drop].total;
        merged.splice(drop, 1);
        changed = true;
        break;
      }
    }
  }

  for (let i = 0; i < merged.length; i++) {
    const c = merged[i];
    const direction = c.dir[0] > 0 ? "right" : c.dir[0] < 0 ? "left" : c.dir[1] > 0 ? "bottom" : "top";
    const near = nearest(areas, seg.areaId, c.end);
    let text;
    if (i === 0) {
      text = "Walk " + feetText(c.total / a.pxPerFt) + " toward the " + direction + " of the map";
    } else {
      const p = merged[i - 1].dir;
      const cross = p[0] * c.dir[1] - p[1] * c.dir[0];
      if (cross === 0) {
        text = "Continue " + feetText(c.total / a.pxPerFt) + " toward the " + direction + " of the map";
      } else {
        text = "Turn " + (cross > 0 ? "right" : "left") + " and walk " + feetText(c.total / a.pxPerFt);
      }
    }
    if (near) text += ", near booth " + near.booth;
    out.push({ text: text + ".", leg: seg.index });
  }
  return out;
}

export function placeLabel(p) {
  if (!p) return "";
  return p.booth && p.category === "booth" && !p.name.startsWith("Booth ") ? p.name + " (" + p.booth + ")" : p.name;
}

export function planRoute(areas, start, destination) {
  const changes = transitions(areas, start.areaId, destination.areaId);
  const segments = [];
  let current = start;
  for (const t of changes) {
    segments.push({ ...walk(areas.get(current.areaId), current, t.exit), transition: t });
    current = t.entry;
  }
  segments.push(walk(areas.get(current.areaId), current, destination));
  const steps = [{ text: "Start at " + placeLabel(start) + " — " + shortNames[start.areaId] + ".", leg: 0 }];
  segments.forEach((s, i) => {
    s.index = i;
    steps.push(...walkingSteps(areas, s));
    if (s.transition) {
      steps.push({ text: s.transition.text + " Then view " + shortNames[s.transition.to] + ".", leg: i + 1, transition: true });
    }
  });
  steps.push({ text: "Arrive at " + placeLabel(destination) + " in " + shortNames[destination.areaId] + ".", leg: segments.length - 1 });
  if (destination.note) steps.push({ text: destination.note, leg: segments.length - 1 });
  const feet = segments.reduce((sum, x) => sum + x.feet, 0);
  const minutes = Math.max(0, Math.ceil(feet / 220 + changes.reduce((sum, t) => sum + t.minutes, 0)));
  return { segments, steps, feet, minutes, changes };
}
