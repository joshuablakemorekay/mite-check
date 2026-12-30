"""Same steps the phone app will use: scale the long side to 6016, 1024px tiles with overlap, merge."""
import json, pathlib, sys, time, cv2, numpy as np, onnxruntime as ort, pandas as pd
LONG, T, OV = 6016, 1024, 128
so = ort.SessionOptions(); so.intra_op_num_threads = 5
s = ort.InferenceSession("data/varrodetector/best.onnx", so, providers=["CPUExecutionProvider"])
def starts(n): return [0] if n <= T else [*range(0, n-T, T-OV), n-T]
def run(im):
    h, w = im.shape[:2]; k = LONG/max(h, w); W, H = round(w*k), round(h*k)
    r = cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR); B = []
    for y in starts(H):
        for x in starts(W):
            t = np.full((T, T, 3), 114, np.uint8); c = r[y:y+T, x:x+T]; t[:c.shape[0], :c.shape[1]] = c
            p = s.run(None, {"images": t[:, :, ::-1].transpose(2, 0, 1)[None].astype(np.float32)/255})[0][0]
            for cx, cy, bw, bh, q in p[:, p[4] > .03].T:
                a, b, c2, d2 = cx-bw/2, cy-bh/2, cx+bw/2, cy+bh/2
                # cut by an inner tile edge: the overlapping neighbour sees it whole
                if (a < 3 and x > 0) or (b < 3 and y > 0) or (c2 > T-3 and x+T < W) or (d2 > T-3 and y+T < H): continue
                B.append([a+x, b+y, c2+x, d2+y, q])
    B.sort(key=lambda b: -b[4]); keep = []
    for b in B:
        ok = True
        for c in keep:
            i = max(min(b[2], c[2])-max(b[0], c[0]), 0)*max(min(b[3], c[3])-max(b[1], c[1]), 0)
            if i > .5*min((b[2]-b[0])*(b[3]-b[1]), (c[2]-c[0])*(c[3]-c[1])): ok = False; break
        if ok: keep.append(b)
    return [[float(v)/k for v in b[:4]]+[float(b[4])] for b in keep]
if __name__ == "__main__":
    d = pd.read_csv("data/zips/df_dataset.csv"); o = pathlib.Path("results/tiled"); o.mkdir(exist_ok=True)
    for n in sorted(d[~d.is_train].name.unique())[int(sys.argv[1])::2]:
        t = time.time(); b = run(cv2.imread(f"data/dataset/dataset/images/{n}.jpg")); (o/f"{n}.json").write_text(json.dumps(dict(name=n, mites=b))); print(n, len(b), round(time.time()-t, 1), "s", flush=True)
