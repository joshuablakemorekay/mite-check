// Runs the AI away from the page, so the screen never freezes.
import * as ort from "./vendor/ort.wasm.min.mjs";
import { TILE, readTile } from "./logic.js";
ort.env.wasm.wasmPaths = new URL("./vendor/", import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
let session;
self.onmessage = async ({ data: m }) => {
  try {
    session ??= await ort.InferenceSession.create(new URL("./model/varroa.onnx", import.meta.url).href, { executionProviders: ["wasm"] });
    if (m.type === "load") return postMessage({ id: m.id });
    const px = new Uint8ClampedArray(m.pixels), n = TILE * TILE, input = new Float32Array(3 * n);
    for (let i = 0, p = 0; i < n; i++, p += 4) { input[i] = px[p] / 255; input[n + i] = px[p + 1] / 255; input[2 * n + i] = px[p + 2] / 255; }
    const out = await session.run({ images: new ort.Tensor("float32", input, [1, 3, TILE, TILE]) });
    const t = out[session.outputNames[0]];
    postMessage({ id: m.id, boxes: readTile(t.data, t.dims[2], m.tile, m.w, m.h) });
  } catch (e) { postMessage({ id: m.id, error: String(e?.message ?? e) }); }
};
