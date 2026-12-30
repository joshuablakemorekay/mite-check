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

export function toCsv(checks, treatments = []) {
  // A leading apostrophe stops a spreadsheet treating a note as a formula.
  const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };
  const rows = checks.map((c) => {
    const eye = c.method === "eye";
    return ["count", c.date, c.days, c.mites, perDay(c.mites, c.days), eye ? "by eye" : "photos", eye ? "" : c.suggested, eye ? "" : c.added, c.lookedOver ? "yes" : "no", "", "", cell(c.note)];
  }).concat(treatments.map((t) => ["treatment", t.date, "", "", "", "", "", "", "", cell(t.name), t.end, cell(t.note)]));
  rows.sort((a, b) => a[1].localeCompare(b[1]));
  return [["type", "date", "days_on_hive", "mites", "mites_per_day", "counted", "ai_suggested", "added_by_hand", "whole_board_checked", "treatment", "treatment_out", "note"], ...rows].map((r) => r.join(",")).join("\r\n");
}

// ---------- backups ----------
const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const whole = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
const text = (s, max) => (typeof s === "string" ? s.slice(0, max) : "");

// A backup file could be damaged or edited, so only known, sensible values are let in.
function cleanCheck(c) {
  if (!c || typeof c.id !== "string" || !c.id || !isDate(c.date) || !whole(c.days, 1, 60) || !whole(c.mites, 0, 20000)) return null;
  return { id: c.id.slice(0, 80), date: c.date, days: c.days, mites: c.mites, note: text(c.note, 120), method: c.method === "eye" ? "eye" : "photos",
    suggested: whole(c.suggested, 0, 20000) ? c.suggested : 0, added: whole(c.added, 0, 20000) ? c.added : 0, lookedOver: c.lookedOver !== false, corrected: c.corrected === true };
}
function cleanTreatment(t) {
  const name = text(t?.name, 40).trim();
  if (!t || typeof t.id !== "string" || !t.id || !isDate(t.date) || !name) return null;
  return { id: t.id.slice(0, 80), date: t.date, end: isDate(t.end) && t.end >= t.date ? t.end : "", name, note: text(t.note, 120) };
}
export const makeBackup = (checks, treatments) => JSON.stringify({ app: "mite-check", format: 1, checks, treatments }, null, 1);
export function readBackup(file) {
  let b; try { b = JSON.parse(file.replace(/^\ufeff/, "")); } catch { return null; }
  if (b?.app !== "mite-check" || !Array.isArray(b.checks) || !Array.isArray(b.treatments)) return null;
  const checks = b.checks.map(cleanCheck).filter(Boolean), treatments = b.treatments.map(cleanTreatment).filter(Boolean);
  return { checks, treatments, skipped: b.checks.length + b.treatments.length - checks.length - treatments.length };
}
// Only adds what's missing. Records already on the phone are never changed or removed.
export function addMissing(here, incoming) {
  const seen = new Set(here.map((r) => r.id)), extra = [];
  for (const r of incoming) if (!seen.has(r.id)) { seen.add(r.id); extra.push(r); }
  return { list: [...here, ...extra], added: extra.length };
}
