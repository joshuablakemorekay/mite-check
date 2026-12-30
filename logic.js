// The sums behind the app. No page or AI code in here, so it can be tested by itself.
export const LONG_SIDE = 6016;   // the size the model expects a board photo to be
export const TILE = 1024;
export const OVERLAP = 128;
export const MIN_SCORE = 0.03;   // deliberately low: a person checks every suggestion

export function tileStarts(length) {
  if (length <= TILE) return [0];
  const starts = [];
  for (let s = 0; s < length - TILE; s += TILE - OVERLAP) starts.push(s);
  starts.push(length - TILE);
  return starts;
}

export function planTiles(width, height) {
  const scale = LONG_SIDE / Math.max(width, height);
  const w = Math.round(width * scale), h = Math.round(height * scale);
  const tiles = [];
  for (const y of tileStarts(h)) for (const x of tileStarts(w)) tiles.push({ x, y });
  return { scale, w, h, tiles };
}

// Turns the model's raw numbers for one tile into boxes on the whole (scaled) photo.
export function readTile(data, count, tile, w, h) {
  const boxes = [];
  for (let i = 0; i < count; i++) {
    const score = data[4 * count + i];
    if (score <= MIN_SCORE) continue;
    const cx = data[i], cy = data[count + i], bw = data[2 * count + i], bh = data[3 * count + i];
    const l = cx - bw / 2, t = cy - bh / 2, r = cx + bw / 2, b = cy + bh / 2;
    // Cut off by a tile edge? Skip it: the overlapping tile next door sees the whole mite.
    if ((l < 3 && tile.x > 0) || (t < 3 && tile.y > 0) ||
        (r > TILE - 3 && tile.x + TILE < w) || (b > TILE - 3 && tile.y + TILE < h)) continue;
    boxes.push({ l: l + tile.x, t: t + tile.y, r: r + tile.x, b: b + tile.y, score });
  }
  return boxes;
}

const area = (b) => (b.r - b.l) * (b.b - b.t);
export function mergeBoxes(boxes) {
  const kept = [];
  for (const b of [...boxes].sort((p, q) => q.score - p.score)) {
    const same = kept.some((k) => {
      const overlap = Math.max(Math.min(b.r, k.r) - Math.max(b.l, k.l), 0) * Math.max(Math.min(b.b, k.b) - Math.max(b.t, k.t), 0);
      return overlap > 0.5 * Math.min(area(b), area(k));
    });
    if (!same) kept.push(b);
  }
  return kept;
}

export const perDay = (mites, days) => Math.round((mites / days) * 10) / 10;

export function toCsv(checks) {
  // A leading apostrophe stops a spreadsheet treating a note as a formula.
  const cell = (v) => { let s = String(v); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };
  const rows = checks.map((c) => [c.date, c.days, c.mites, perDay(c.mites, c.days), c.method === "eye" ? "by eye" : "photos", c.method === "eye" ? "" : c.suggested, c.method === "eye" ? "" : c.added, c.lookedOver ? "yes" : "no", cell(c.note)]);
  return [["date", "days_on_hive", "mites", "mites_per_day", "counted", "ai_suggested", "added_by_hand", "whole_board_checked", "note"], ...rows].map((r) => r.join(",")).join("\r\n");
}
