import test from "node:test";
import assert from "node:assert/strict";
import { tileStarts, planTiles, readTile, mergeBoxes, perDay, toCsv, makeBackup, readBackup, addMissing, TILE, OVERLAP } from "../logic.js";

test("tiles cover the whole photo and always overlap enough", () => {
  for (const n of [500, 1024, 1025, 4512, 6016]) {
    const s = tileStarts(n); assert.equal(s[0], 0); assert.ok(s.at(-1) + TILE >= n);
    for (let i = 1; i < s.length; i++) { assert.ok(s[i - 1] + TILE - s[i] >= OVERLAP); assert.ok(s[i] > s[i - 1]); }
  }
});
test("photos are scaled so the long side is what the model expects", () => { const p = planTiles(3024, 4032); assert.equal(p.h, 6016); assert.equal(p.w, 4512); });
test("a mite cut by an inner tile edge is left to the next tile", () => {
  const one = (cx, tile) => readTile(new Float32Array([cx, 500, 40, 40, 0.9]), 1, tile, 6016, 4512).length;
  assert.equal(one(1010, { x: 0, y: 0 }), 0); assert.equal(one(500, { x: 0, y: 0 }), 1);
  assert.equal(one(10, { x: 0, y: 0 }), 1, "the photo's own edge is allowed");
});
test("the same mite seen twice is counted once", () => {
  const b = (l, score) => ({ l, t: 0, r: l + 40, b: 40, score });
  const m = mergeBoxes([b(0, 0.5), b(3, 0.9), b(200, 0.4)]); assert.equal(m.length, 2); assert.equal(m[0].score, 0.9);
});
test("a count made by eye exports without AI numbers", () => {
  const csv = toCsv([{ date: "2027-05-01", days: 7, mites: 0, method: "eye", suggested: 0, added: 0, lookedOver: true, note: "" }]);
  assert.equal(csv.split("\r\n")[1], `count,2027-05-01,7,0,0,by eye,,,yes,,,""`);
});
test("mites per day", () => { assert.equal(perDay(10, 7), 1.4); assert.equal(perDay(0, 7), 0); });
test("spreadsheet notes are safe", () => {
  const csv = toCsv([{ date: "2027-05-01", days: 7, mites: 14, suggested: 20, added: 1, lookedOver: true, note: '=1+1, "x"' }]);
  assert.equal(csv.split("\r\n")[1], `count,2027-05-01,7,14,2,photos,20,1,yes,,,"'=1+1, ""x"""`);
});
const count = { id: "a", date: "2027-05-01", days: 7, mites: 14, note: "Windy", method: "eye", suggested: 0, added: 0, lookedOver: true, corrected: false };
const strips = { id: "t", date: "2027-08-15", end: "2027-10-10", name: "Apivar", note: "" };
test("a backup comes back exactly as it was saved", () => {
  assert.deepEqual(readBackup(makeBackup([count], [strips])), { checks: [count], treatments: [strips], skipped: 0 });
});
test("damaged records are skipped and other files refused", () => {
  const bad = [{ ...count, id: "b", mites: -3 }, { ...count, id: "c", date: "2027-02-31" }, { ...count, id: "d", days: 0 }, null];
  const b = readBackup(makeBackup([count, ...bad], [{ ...strips, name: " " }]));
  assert.equal(b.checks.length, 1); assert.equal(b.treatments.length, 0); assert.equal(b.skipped, 5);
  for (const f of ["", "hello", "[]", "{}", "null", '{"app":"other","checks":[],"treatments":[]}']) assert.equal(readBackup(f), null);
});
test("restoring adds what is missing and never changes what is there", () => {
  const edited = { ...count, mites: 99 }, r = addMissing([edited], [count, { ...count, id: "new" }, { ...count, id: "new" }]);
  assert.equal(r.added, 1); assert.equal(r.list[0].mites, 99); assert.equal(r.list.length, 2);
});
test("treatments go in the spreadsheet in date order", () => {
  const lines = toCsv([{ ...count, date: "2027-09-01" }], [strips]).split("\r\n");
  assert.equal(lines[1], '2027-08-15'.replace(/^/, 'treatment,') + ',,,,,,,,"Apivar",2027-10-10,""'); assert.ok(lines[2].startsWith("count,2027-09-01"));
});
