
const CELL = 12;

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function cleanName(value) {
  return String(value || "").replace(/<br\s*\/?>/gi, " / ").replace(/<[^>]*>/g, "");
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
        const p = { x: (x + .5) * CELL, y: (y + .5) * CELL };
        const score = place.rect ? pointToBooth(p, place.rect) + distance(p, place) * .15 : distance(p, place);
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
    raw.push({ x: (c % cols + .5) * CELL, y: (Math.floor(c / cols) + .5) * CELL });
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
