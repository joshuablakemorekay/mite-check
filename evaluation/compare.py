"""Scores both models against the fuller XML labels (269 mites) as well as the CSV ones (227)."""
import json, pathlib, sys, numpy as np, pandas as pd, xml.etree.ElementTree as ET
from scipy.optimize import linear_sum_assignment
d = pd.read_csv("data/zips/df_dataset.csv"); names = sorted(d[~d.is_train].name.unique())
def iou(a, b):
    i = max(min(a[2], b[2])-max(a[0], b[0]), 0)*max(min(a[3], b[3])-max(a[1], b[1]), 0)
    ar = lambda q: (q[2]-q[0])*(q[3]-q[1]); return i/(ar(a)+ar(b)-i)
def xml(n): return [[int(o.find("bndbox").find(k).text)-1 for k in ("xmin", "ymin", "xmax", "ymax")] for o in ET.parse(f"data/dataset/dataset/labels/{n}.xml").getroot().iter("object")]
def csv(n): return d[d.name == n][["x_min", "y_min", "x_max", "y_max"]].values.tolist()
def score(folder, th, labels):
    r = []
    for n in names:
        P = [p for p in json.loads(pathlib.Path(folder, n+".json").read_text())["mites"] if p[4] > th]; G = labels(n)
        M = np.array([[iou(g, p) for p in P] for g in G]).reshape(len(G), len(P)); i, j = linear_sum_assignment(-(M*(M >= .3)))
        r.append((n[4:], len(G), len(P), int((M[i, j] >= .3).sum())))
    return pd.DataFrame(r, columns=["photo", "labelled", "reported", "correct"])
if __name__ == "__main__":
    for lab, f in (("XML", xml), ("CSV", csv)):
        for name, folder, ths in (("old", "results", (.5, .95)), ("VarroDetector", "results/varrodetector_6016", (.1, .25, .4))):
            for th in ths:
                t = score(folder, th, f); s = t.sum(numeric_only=True)
                print(f"{lab} {name:13} >{th}: labelled {s.labelled} reported {s.reported} | found {s.correct/s.labelled:.1%} | right {s.correct/s.reported:.1%} | avg error {(t.reported-t.labelled).abs().mean():.1f}")
    t = score("results/varrodetector_6016", .1, xml); print(t.to_string(index=False)); t.to_csv("results/varrodetector_summary.csv", index=False)
