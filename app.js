import { TILE, planTiles, mergeBoxes, perDay, toCsv } from "./logic.js";

const $ = (id) => document.getElementById(id);
const KEY = "mite-check.v1";
const PARTS_X = 3, PARTS_Y = 4;
let run = null;      // the photo count in progress
let byEye = true;    // which kind of count the form is for
let worker = null, nextId = 0;
const waiting = new Map();

// ---------- saved checks ----------
function load() { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; } }
function save(checks) { try { localStorage.setItem(KEY, JSON.stringify(checks)); return true; } catch { return false; } }

function show(id) {
  for (const s of document.querySelectorAll("main > section")) s.hidden = s.id !== id;
  window.scrollTo(0, 0);
  document.querySelector(`#${id} h1[tabindex]`)?.focus({ preventScroll: true });
}

function toast(text, undo) {
  const t = $("toast"); t.firstElementChild.textContent = text; t.hidden = false;
  t.lastElementChild.hidden = !undo;
  t.lastElementChild.onclick = () => { t.hidden = true; undo?.(); };
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, 7000);
}

const niceDate = (d) => new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function home() {
  endRun(); show("home");
  const checks = load().sort((a, b) => a.date.localeCompare(b.date));
  $("history").hidden = !checks.length;
  $("checks").replaceChildren(...[...checks].reverse().map((c) => {
    const li = document.createElement("li"), what = document.createElement("div"), small = document.createElement("small");
    what.textContent = niceDate(c.date);
    small.textContent = `${c.mites} in ${c.days} ${c.days === 1 ? "day" : "days"}, ${c.method === "eye" ? "by eye" : "from photos"}${c.lookedOver ? "" : ", part checked"}${c.note ? ". " + c.note : ""}`;
    what.append(small);
    const n = document.createElement("b"); n.textContent = perDay(c.mites, c.days);
    const del = document.createElement("button"); del.className = "quiet"; del.textContent = "Delete";
    del.setAttribute("aria-label", `Delete the check from ${niceDate(c.date)}`);
    del.onclick = () => { const before = load(); save(before.filter((x) => x.id !== c.id)); home(); toast("Check deleted", () => { save(before); home(); }); };
    li.append(what, n, del); return li;
  }));
  drawChart(checks);
}

function drawChart(checks) {
  const W = 340, H = 170, L = 30, R = 14, T = 14, B = 26, NS = "http://www.w3.org/2000/svg";
  $("key").hidden = checks.length < 2 || checks.every((c) => c.lookedOver);
  $("chart").replaceChildren(); if (checks.length < 2) return;
  const el = (n, a, text) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };
  const v = checks.map((c) => perDay(c.mites, c.days)), t = checks.map((c) => Date.parse(c.date));
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => s * 4 >= Math.max(...v, 1)) ?? Math.ceil(Math.max(...v) / 4);
  const top = Math.ceil(Math.max(...v, 1) / step) * step, span = t.at(-1) - t[0];
  const x = (i) => span ? L + ((t[i] - t[0]) / span) * (W - L - R) : (L + W - R) / 2, y = (n) => H - B - (n / top) * (H - T - B);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Mites per day from ${niceDate(checks[0].date)} to ${niceDate(checks.at(-1).date)}: ${v.join(", ")}` });
  for (let n = 0; n <= top; n += step) svg.append(el("line", { x1: L, x2: W - R, y1: y(n), y2: y(n), stroke: "#c9d0ca" }), el("text", { x: L - 6, y: y(n) + 4, "text-anchor": "end" }, n));
  svg.append(el("polyline", { points: v.map((n, i) => `${x(i)},${y(n)}`).join(" "), fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
  // a hollow dot means part of the board was skipped
  v.forEach((n, i) => svg.append(el("circle", { cx: x(i), cy: y(n), r: 4.5, fill: checks[i].lookedOver ? "#8c2f1b" : "#f3f5f1", stroke: "#8c2f1b", "stroke-width": 2 })));
  const short = (d) => new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  svg.append(el("text", { x: L, y: H - 6 }, short(checks[0].date)));
  if (span) svg.append(el("text", { x: W - R, y: H - 6, "text-anchor": "end" }, short(checks.at(-1).date)));
  $("chart").append(svg);
}

// ---------- the AI ----------
function ask(message, transfer = []) {
  if (!worker) {
    worker = new Worker("worker.js", { type: "module" });
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w?.reject(new Error(data.error)) : w?.resolve(data.boxes); };
    worker.onerror = () => { for (const w of waiting.values()) w.reject(new Error("The AI could not start")); waiting.clear(); stopWorker(); };
  }
  const id = ++nextId;
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ ...message, id }, transfer); });
}
function stopWorker() { worker?.terminate(); worker = null; waiting.clear(); }
function endRun() { run?.bitmap?.close(); if (run) { run.stopped = true; stopWorker(); } run = null; }

// Draws a square of the scaled photo straight onto a small canvas: phones can't hold the whole thing on one.
function drawArea(ctx, bitmap, scale, x, y, size, out) {
  ctx.fillStyle = "#727272"; ctx.fillRect(0, 0, out, out);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const x0 = Math.max(x, 0), y0 = Math.max(y, 0), x1 = Math.min(x + size, bitmap.width * scale), y1 = Math.min(y + size, bitmap.height * scale), k = out / size;
  if (x1 > x0 && y1 > y0) ctx.drawImage(bitmap, x0 / scale, y0 / scale, (x1 - x0) / scale, (y1 - y0) / scale, (x0 - x) * k, (y0 - y) * k, (x1 - x0) * k, (y1 - y0) * k);
}

async function findMites(me) {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = TILE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  $("bar").value = 0; $("status").textContent = "Getting the AI ready. The first time takes longer.";
  await ask({ type: "load" });
  for (const [i, file] of me.files.entries()) {
    const bitmap = await createImageBitmap(file); if (me.stopped) { bitmap.close(); return; }
    const plan = planTiles(bitmap.width, bitmap.height), boxes = [];
    for (const [j, tile] of plan.tiles.entries()) {
      $("status").textContent = `Photo ${i + 1} of ${me.files.length}`;
      $("bar").value = (i + j / plan.tiles.length) / me.files.length;
      drawArea(ctx, bitmap, plan.scale, tile.x, tile.y, TILE, TILE);
      const pixels = ctx.getImageData(0, 0, TILE, TILE).data.buffer;
      const found = await ask({ type: "tile", pixels, tile, w: plan.w, h: plan.h }, [pixels]);
      if (me.stopped) { bitmap.close(); return; }
      boxes.push(...found);
    }
    bitmap.close();
    const marks = mergeBoxes(boxes).map((b) => ({ x: (b.l + b.r) / 2, y: (b.t + b.b) / 2, r: Math.max(b.r - b.l, b.b - b.t) / 2, score: b.score, mite: null, byHand: false }));
    me.photos.push({ file, scale: plan.scale, w: plan.w, h: plan.h, marks });
  }
  me.suggested = me.photos.reduce((n, p) => n + p.marks.length, 0);
  stopWorker(); // frees the memory before the photos are opened again
  await openPhoto(0);
}

// ---------- checking by eye ----------
async function openPhoto(i) {
  const me = run; me.bitmap?.close(); me.bitmap = null;
  const bitmap = await createImageBitmap(me.photos[i].file);
  if (me.stopped) { bitmap.close(); return; }
  me.bitmap = bitmap; me.at = i; me.card = 0; me.part = 0;
  me.photos[i].marks.length ? showCard() : showPart();
}
const photo = () => run.photos[run.at];
const photoLabel = () => run.photos.length > 1 ? `Photo ${run.at + 1} of ${run.photos.length}, ` : "";

function ring(ctx, x, y, r) { for (const [w, c] of [[7, "#fff"], [3.5, "#0b6bcb"]]) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); } }

function showCard() {
  if ($("review").hidden) show("review");
  const m = photo().marks[run.card], size = 180;
  $("cardStep").textContent = `${photoLabel()}spot ${run.card + 1} of ${photo().marks.length}`.replace(/^./, (c) => c.toUpperCase());
  $("undo").hidden = run.card === 0;
  drawArea($("card").getContext("2d"), run.bitmap, photo().scale, m.x - size / 2, m.y - size / 2, size, 720);
}
function answer(isMite) { photo().marks[run.card].mite = isMite; if (++run.card < photo().marks.length) showCard(); else showPart(); }

const partSize = () => Math.max(photo().w / (photo().w > photo().h ? PARTS_Y : PARTS_X), photo().h / (photo().w > photo().h ? PARTS_X : PARTS_Y));
function partOrigin() {
  const cols = photo().w > photo().h ? PARTS_Y : PARTS_X, rows = photo().w > photo().h ? PARTS_X : PARTS_Y, c = run.part % cols, r = Math.floor(run.part / cols);
  return { x: c * photo().w / cols, y: r * photo().h / rows };
}
function showPart() {
  if ($("look").hidden) show("look");
  const total = PARTS_X * PARTS_Y, o = partOrigin(), size = partSize(), k = 1080 / size, ctx = $("part").getContext("2d");
  $("lookStep").textContent = `${photoLabel()}part ${run.part + 1} of ${total}`.replace(/^./, (c) => c.toUpperCase());
  drawArea(ctx, run.bitmap, photo().scale, o.x, o.y, size, 1080);
  for (const m of photo().marks) if (m.mite) ring(ctx, (m.x - o.x) * k, (m.y - o.y) * k, Math.max(m.r * 1.5 * k, 26));
  const n = photo().marks.filter((m) => m.mite).length;
  $("partCount").textContent = `${n} ${n === 1 ? "mite" : "mites"} counted on this photo`;
  $("prev").hidden = run.part === 0;
  $("next").textContent = run.part < total - 1 ? "Next part" : run.at < run.photos.length - 1 ? "Next photo" : "Finish";
}
$("part").onclick = (e) => {
  const box = e.currentTarget.getBoundingClientRect(), o = partOrigin(), k = partSize() / box.width;
  const x = o.x + (e.clientX - box.left) * k, y = o.y + (e.clientY - box.top) * k;
  if (x > photo().w || y > photo().h) return;
  const near = photo().marks.map((m) => ({ m, d: Math.hypot(m.x - x, m.y - y) })).filter((q) => q.d < 22 * k).sort((a, b) => a.d - b.d);
  const circled = near.find((q) => q.m.mite), rejected = near.find((q) => !q.m.mite);
  if (circled) circled.m.mite = false; else if (rejected) rejected.m.mite = true;
  else photo().marks.push({ x, y, r: 22, score: 0, mite: true, byHand: true });
  showPart();
};
async function nextPhoto() { if (run.at < run.photos.length - 1) await openPhoto(run.at + 1); else finish(); }

function finish() {
  const all = run.photos.flatMap((p) => p.marks).filter((m) => m.mite), { days, date, note, lookedOver, suggested } = run;
  const check = { id: newId(), date, days, note, mites: all.length, method: "photos", suggested, added: all.filter((m) => m.byHand).length, lookedOver };
  const ok = save([...load(), check]);
  endRun(); showResult(check, ok);
}
const newId = () => crypto.randomUUID?.() ?? String(Date.now() + Math.random());
function showResult(check, ok) {
  const { days, lookedOver } = check;
  $("perDay").textContent = `${perDay(check.mites, days)} mites per day`;
  $("sum").textContent = `You counted ${check.mites} ${check.mites === 1 ? "mite" : "mites"} over ${days} ${days === 1 ? "day" : "days"}.${ok ? "" : " This browser wouldn’t save it, so write it down."}`;
  $("unchecked").hidden = lookedOver;
  show("result");
}
const guard = (job) => async (...a) => { const me = run; try { await job(...a); } catch (e) { if (me?.stopped) return; console.error(e); endRun(); show("setup"); warn("That didn’t work. Try fewer photos, or save them as JPG first."); } };
function warn(text) { $("warning").textContent = text; $("warning").hidden = !text; }

// ---------- buttons ----------
function openSetup(eye) { byEye = eye; $("setupTitle").textContent = eye ? "Record a count" : "Count from photos"; $("go").textContent = eye ? "Save count" : "Find mites"; $("byEye").hidden = !eye; $("byPhoto").hidden = eye; $("mites").disabled = !eye; $("photos").disabled = eye; $("mites").required = eye; $("mites").value = ""; const now = new Date(); $("date").value = $("date").max = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; $("photos").value = ""; $("note").value = ""; warn(""); show("setup"); }
$("new").onclick = () => openSetup(true);
$("newPhotos").onclick = () => openSetup(false);
for (const b of document.querySelectorAll("[data-home]")) b.onclick = home;
$("photos").onchange = guard(async () => {
  warn("");
  for (const f of $("photos").files) {
    let b; try { b = await createImageBitmap(f); } catch { return warn(`${f.name} couldn’t be opened. Save it as a JPG and try again.`); }
    const small = Math.max(b.width, b.height) < 3000; b.close();
    if (small) return warn(`${f.name} is a small photo, so mites may be too blurry to find. Use the original rather than one sent by WhatsApp.`);
  }
});
$("form").onsubmit = (e) => {
  e.preventDefault();
  if (byEye) {
    const check = { id: newId(), date: $("date").value, days: $("days").valueAsNumber, note: $("note").value.trim(), mites: $("mites").valueAsNumber, method: "eye", suggested: 0, added: 0, lookedOver: true };
    return showResult(check, save([...load(), check]));
  }
  run = { files: [...$("photos").files], days: $("days").valueAsNumber, date: $("date").value, note: $("note").value.trim(), photos: [], lookedOver: true, stopped: false }; show("working"); guard(findMites)(run);
};
$("cancel").onclick = home;
$("yes").onclick = () => answer(true);
$("no").onclick = () => answer(false);
$("undo").onclick = () => { run.card--; showCard(); };
$("next").onclick = guard(async () => { if (++run.part < PARTS_X * PARTS_Y) { showPart(); window.scrollTo(0, 0); } else await nextPhoto(); });
$("prev").onclick = () => { run.part--; showPart(); };
$("skip").onclick = guard(async () => { run.lookedOver = false; await nextPhoto(); });
$("export").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + toCsv(load())], { type: "text/csv" })); a.download = "mite-checks.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
home();
