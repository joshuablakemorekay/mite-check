import { TILE, planTiles, mergeBoxes, perDay, toCsv, makeBackup, readBackup, addMissing } from "./logic.js";

const $ = (id) => document.getElementById(id);
const KEYS = { checks: "mite-check.v1", treatments: "mite-check.treatments.v1" };
const CHANGES = "mite-check.changes"; // how many changes since the last backup
const PARTS_X = 3, PARTS_Y = 4;
let run = null;      // the photo count in progress
let editing = null;  // the saved record being edited, if any
let byEye = true;    // which kind of count the form is for
let worker = null, nextId = 0;
const waiting = new Map();

// ---------- saved checks ----------
function load(kind) { try { const v = JSON.parse(localStorage.getItem(KEYS[kind])); return Array.isArray(v) ? v : []; } catch { return []; } }
function save(kind, list) {
  try { localStorage.setItem(KEYS[kind], JSON.stringify(list)); localStorage.setItem(CHANGES, changes() + 1); } catch { return false; }
  navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear the records
  return true;
}
function changes() { try { return Number(localStorage.getItem(CHANGES)) || 0; } catch { return 0; } }
const put = (kind, record) => save(kind, [...load(kind).filter((r) => r.id !== record.id), record]);
function remove(kind, record, what) {
  save(kind, load(kind).filter((r) => r.id !== record.id)); home();
  toast(`${what} deleted`, () => { put(kind, record); home(); });
}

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

const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function home() {
  endRun(); editing = null; show("home");
  const byDate = (a, b) => a.date.localeCompare(b.date), checks = load("checks").sort(byDate), treatments = load("treatments").sort(byDate);
  const all = [...treatments.map((t) => ({ t, date: t.date })), ...checks.map((c) => ({ c, date: c.date }))].sort(byDate).reverse();
  $("history").hidden = !all.length;
  $("checks").replaceChildren(...all.map(({ c, t, date }) => {
    const li = document.createElement("li"), what = document.createElement("div"), small = document.createElement("small"), n = document.createElement("b"), edit = document.createElement("button");
    what.textContent = niceDate(date); edit.className = "quiet"; edit.textContent = "Edit";
    if (c) {
      small.textContent = `${c.mites} in ${many(c.days, "day")}, ${c.method === "eye" ? "by eye" : "from photos"}${c.corrected ? ", corrected" : ""}${c.lookedOver ? "" : ", part checked"}${c.note ? ". " + c.note : ""}`;
      n.textContent = perDay(c.mites, c.days);
      edit.setAttribute("aria-label", `Edit the count from ${niceDate(date)}`); edit.onclick = () => openSetup(true, c);
    } else {
      const name = document.createElement("span"); name.className = "treat"; name.textContent = t.name; what.append(document.createElement("br"), name);
      small.textContent = `Treatment${t.end ? `, out ${niceDate(t.end)}` : ""}${t.note ? ". " + t.note : ""}`;
      edit.setAttribute("aria-label", `Edit ${t.name} from ${niceDate(date)}`); edit.onclick = () => openTreatment(t);
    }
    what.append(small); li.append(what, n, edit); return li;
  }));
  drawChart(checks, treatments);
  const due = changes(), some = all.length > 0;
  $("backup").hidden = $("export").hidden = !some;
  $("backupNote").classList.toggle("due", some && due >= 3);
  $("backupNote").textContent = !some ? "Moving from another phone? Restore the backup you saved there."
    : due ? `Your records are only on this device. You’ve made ${many(due, "change")} since your last backup.` : "Your latest backup is up to date.";
}

function drawChart(checks, treatments) {
  $("chart").replaceChildren();
  $("key").hidden = $("treatKey").hidden = true;
  if (!checks.length || checks.length + treatments.length < 2) return;
  $("key").hidden = checks.every((c) => c.lookedOver); $("treatKey").hidden = !treatments.length;
  const W = 340, L = 30, R = 14, B = 26, NS = "http://www.w3.org/2000/svg", BLUE = "#0b6bcb", day = (d) => Date.parse(d);
  const el = (n, a, text) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };
  const days = [...checks, ...treatments].flatMap((r) => [r.date, r.end || r.date]).sort(), first = days[0], last = days.at(-1), span = day(last) - day(first);
  const x = (d) => span ? L + ((day(d) - day(first)) / span) * (W - L - R) : (L + W - R) / 2;
  // Each treatment's name gets its own line if it would run into another one.
  const ends = [], labels = treatments.map((t) => {
    const width = t.name.length * 7 + 6, left = Math.max(0, Math.min(x(t.date) - 2, W - width));
    let row = ends.findIndex((e) => e <= left); if (row < 0) row = ends.length; ends[row] = left + width;
    return { t, left, row };
  });
  const T = 14 + ends.length * 15, H = T + 130 + B, v = checks.map((c) => perDay(c.mites, c.days)), max = Math.max(...v, 1);
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => s * 4 >= max), top = Math.ceil(max / step) * step, y = (n) => H - B - (n / top) * 130;
  const said = treatments.length ? `. Treatments: ${treatments.map((t) => `${t.name} on ${niceDate(t.date)}`).join(", ")}` : "";
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Mites per day: ${checks.map((c, i) => `${v[i]} on ${niceDate(c.date)}`).join(", ")}${said}` });
  for (const { t } of labels) if (t.end) svg.append(el("rect", { x: x(t.date), y: T, width: Math.max(x(t.end) - x(t.date), 1), height: 130, fill: BLUE, opacity: 0.1 }));
  for (let n = 0; n <= top; n += step) svg.append(el("line", { x1: L, x2: W - R, y1: y(n), y2: y(n), stroke: "#c9d0ca" }), el("text", { x: L - 6, y: y(n) + 4, "text-anchor": "end" }, n));
  for (const { t, left, row } of labels) svg.append(el("line", { x1: x(t.date), x2: x(t.date), y1: 14 + row * 15, y2: H - B, stroke: BLUE, "stroke-width": 1.5, "stroke-dasharray": "4 3" }), el("text", { x: left + 3, y: 11 + row * 15, class: "t" }, t.name));
  svg.append(el("polyline", { points: v.map((n, i) => `${x(checks[i].date)},${y(n)}`).join(" "), fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
  // a hollow dot means part of the board was skipped
  v.forEach((n, i) => svg.append(el("circle", { cx: x(checks[i].date), cy: y(n), r: 4.5, fill: checks[i].lookedOver ? "#8c2f1b" : "#f3f5f1", stroke: "#8c2f1b", "stroke-width": 2 })));
  const short = (d) => new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  svg.append(el("text", { x: L, y: H - 6 }, short(first)));
  if (span) svg.append(el("text", { x: W - R, y: H - 6, "text-anchor": "end" }, short(last)));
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
  const ok = put("checks", check);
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
function localToday() { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; }
function openSetup(eye, old = null) {
  byEye = eye; editing = old; warn("");
  $("setupTitle").textContent = old ? "Edit count" : eye ? "Record a count" : "Count from photos";
  $("go").textContent = old ? "Save changes" : eye ? "Save count" : "Find mites";
  $("byEye").hidden = $("mites").disabled = !eye; $("byPhoto").hidden = $("photos").disabled = eye; $("deleteCount").hidden = !old;
  $("date").max = localToday(); $("date").value = old?.date ?? localToday();
  $("days").value = old?.days ?? 7; $("mites").value = old?.mites ?? ""; $("note").value = old?.note ?? ""; $("photos").value = "";
  show("setup");
}
function openTreatment(old = null) {
  editing = old;
  $("treatmentTitle").textContent = old ? "Edit treatment" : "Add a treatment"; $("tGo").textContent = old ? "Save changes" : "Save treatment"; $("deleteTreatment").hidden = !old;
  $("tName").value = old?.name ?? ""; $("tDate").max = localToday(); $("tDate").value = old?.date ?? localToday(); $("tEnd").min = $("tDate").value; $("tEnd").value = old?.end ?? ""; $("tNote").value = old?.note ?? "";
  show("treatment");
}
const NOT_SAVED = "This browser wouldn’t save it, so write it down.";
$("newTreatment").onclick = () => openTreatment();
$("tDate").onchange = () => { $("tEnd").min = $("tDate").value; };
$("tName").oninput = () => $("tName").setCustomValidity("");
$("treatmentForm").onsubmit = (e) => {
  e.preventDefault(); const name = $("tName").value.trim();
  if (!name) { $("tName").setCustomValidity("Type the treatment’s name"); return $("tName").reportValidity(); }
  const ok = put("treatments", { id: editing?.id ?? newId(), name, date: $("tDate").value, end: $("tEnd").value, note: $("tNote").value.trim() });
  home(); toast(ok ? "Treatment saved" : NOT_SAVED);
};
$("deleteTreatment").onclick = () => remove("treatments", editing, "Treatment");
$("deleteCount").onclick = () => remove("checks", editing, "Count");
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
    const typed = { date: $("date").value, days: $("days").valueAsNumber, note: $("note").value.trim(), mites: $("mites").valueAsNumber };
    if (editing) {
      const corrected = editing.corrected || (editing.method !== "eye" && editing.mites !== typed.mites);
      const ok = put("checks", { ...editing, ...typed, corrected });
      home(); return toast(ok ? "Changes saved" : NOT_SAVED);
    }
    const check = { id: newId(), ...typed, method: "eye", suggested: 0, added: 0, lookedOver: true };
    return showResult(check, put("checks", check));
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
function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
$("export").onclick = () => download("mite-checks.csv", "\ufeff" + toCsv(load("checks"), load("treatments")), "text/csv");
$("backup").onclick = async () => {
  const name = `mite-check-backup-${localToday()}.json`, text = makeBackup(load("checks"), load("treatments")), file = new File([text], name, { type: "application/json" });
  // iPhones handle the share sheet ("Save to Files") better than a download, above all from the Home Screen
  if (/iPhone|iPad/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { return toast(e.name === "AbortError" ? "Backup cancelled" : "That didn’t work. Try again."); }
  } else download(name, text, "application/json");
  try { localStorage.setItem(CHANGES, 0); } catch { /* the reminder just stays */ }
  home(); toast("Backup made. Keep a copy off this phone.");
};
$("restore").onclick = () => { $("restoreFile").value = ""; $("restoreFile").click(); };
$("restoreFile").onchange = async () => {
  const file = $("restoreFile").files[0]; if (!file) return;
  const b = file.size < 5e6 ? readBackup(await file.text().catch(() => "")) : null;
  if (!b) return toast("That isn’t a Mite Check backup. Nothing was changed.");
  const before = { checks: load("checks"), treatments: load("treatments") }, c = addMissing(before.checks, b.checks), t = addMissing(before.treatments, b.treatments), added = c.added + t.added;
  const bad = b.skipped ? ` ${many(b.skipped, "damaged record")} skipped.` : "";
  if (!added) return toast(`Nothing new in that backup.${bad}`);
  const undo = () => { save("checks", before.checks); save("treatments", before.treatments); home(); };
  if (!save("checks", c.list) || !save("treatments", t.list)) { undo(); return toast("This browser wouldn’t save the records. Nothing was changed."); }
  if (!before.checks.length && !before.treatments.length) try { localStorage.setItem(CHANGES, 0); } catch { /* the reminder just stays */ }
  home(); toast(`${many(added, "record")} restored.${bad}`, undo);
};

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
home();
