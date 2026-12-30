"""How well does the app's method work if the phone takes 12-megapixel photos (4032 x 3024)?"""
import sys, json, pathlib, cv2
from tiled_eval import run
from compare import names
o = pathlib.Path("results/tiled_12mp"); o.mkdir(exist_ok=True)
for n in names[int(sys.argv[1])::2]:
    im = cv2.imread(f"data/dataset/dataset/images/{n}.jpg"); s = cv2.resize(im, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
    s = cv2.imdecode(cv2.imencode(".jpg", s, [1, 88])[1], 1)
    (o/f"{n}.json").write_text(json.dumps(dict(name=n, mites=[[v*2 for v in b[:4]]+[b[4]] for b in run(s)])))
