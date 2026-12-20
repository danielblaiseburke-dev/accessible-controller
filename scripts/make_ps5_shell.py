"""PS5-style shell for controller3d.js, sculpted from the app's own front drawing.

Shape = side profile (traced from photos) x a height field over the front outline:
the back pulls forward near every edge (rounded grips and underside), the front rounds a little at the rim.
Colour is a planar mask (panel + seam depth) applied in the shader, so the black/white edge stays crisp.

Run (needs numpy, scipy, scikit-image, trimesh, fast_simplification, pillow):
    python scripts/make_ps5_shell.py scripts/ps5_outline.json voice_helper/web/shapes/ps5-shell.json sig=1.5 rf=0.45 rb=1.1
ps5_outline.json is the PlayStation drawing's body and panel outlines in 3D units (100 px = 1, y up),
sampled from controllers.js in a browser.
"""
import json, sys, base64, io
import numpy as np
from skimage.draw import polygon as rasterize
from skimage.measure import marching_cubes
from scipy.ndimage import gaussian_filter, distance_transform_edt
import trimesh
from PIL import Image, ImageDraw

src = json.load(open(sys.argv[1]))
front = np.array(src["bodies"][0])
from scipy.interpolate import splprep, splev
_tck, _ = splprep([front[:, 0], front[:, 1]], s=len(front) * 2e-5, per=True)
front = np.stack(splev(np.linspace(0, 1, 2400, endpoint=False), _tck), 1)
panel = np.array(next(p for p in src["panels"] if p["fill"] and "url" in p["fill"] and p["w"] > 500)["pts"])

# Side profile traced from a straight side view of the real pad (u: 0 top .. 1 grip tip; v: 0 front .. 1 back).
SIDE = [(0.0, 0.42), (0.025, 0.35), (0.1, 0.18), (0.18, 0.067), (0.27, 0.017), (0.4, 0.0), (0.57, 0.0),
        (0.68, 0.033), (0.8, 0.1), (0.9, 0.18), (0.97, 0.28), (1.0, 0.45), (0.99, 0.62), (0.93, 0.70),
        (0.77, 0.83), (0.6, 0.95), (0.43, 1.0), (0.3, 1.0), (0.22, 0.88), (0.13, 0.78), (0.07, 0.62),
        (0.0, 0.5)]
P = dict(a.split("=") for a in sys.argv[3:])
RB = float(P.get("rb", 0.8)); RF = float(P.get("rf", 0.22)); SIG = float(P.get("sig", 1.0)); step = float(P.get("step", 0.022))
SEAM = float(P.get("seam", 0.42))

top, bot = front[:, 1].max(), front[:, 1].min()
H = top - bot
D = float(P.get("depth", 0.54)) * H
zf = 0.42 * D
pad = 0.25
xs = np.arange(front[:, 0].min() - pad, front[:, 0].max() + pad, step)
ys = np.arange(bot - pad, top + pad, step)
zs = np.arange(zf - D - pad - 0.5, zf + pad, step)

def mask2d(pa, pb, A, B):
    rr, cc = rasterize((pa - A[0]) / step, (pb - B[0]) / step, shape=(len(A), len(B)))
    m = np.zeros((len(A), len(B)), bool); m[rr, cc] = True; return m

fm = mask2d(front[:, 0], front[:, 1], xs, ys)                     # (x, y)
sdf = (distance_transform_edt(fm) - distance_transform_edt(~fm)) * step
# distance to the left/right/lower edges; the top edge is shaped by the side profile instead
j0 = np.searchsorted(ys, top - 0.9)
fm2 = fm.copy(); fm2[:, j0:] |= fm[:, j0:j0 + 1]
d = distance_transform_edt(fm2) * step

# front and back of the side profile at each height, found exactly on the polygon (no steps)
side = np.array([(top - u * H, zf - v * D) for u, v in SIDE])
_tck2, _ = splprep([side[:, 0], side[:, 1]], s=len(side) * 1e-4, per=True)
side = np.stack(splev(np.linspace(0, 1, 600, endpoint=False), _tck2), 1)
zfront = np.full(len(ys), np.nan); zback = np.full(len(ys), np.nan)
for k, y in enumerate(ys):
    hits = []
    for (ya, za), (yb, zb) in zip(side, np.roll(side, -1, 0)):
        if (ya - y) * (yb - y) <= 0 and ya != yb:
            hits.append(za + (y - ya) / (yb - ya) * (zb - za))
    if len(hits) >= 2:
        zfront[k], zback[k] = max(hits), min(hits)
ok = np.isfinite(zfront)
zfront = np.where(ok, zfront, zf - D / 2); zback = np.where(ok, zback, zf - D / 2)

def bulge(dd, r):
    t = np.clip(dd, 0, r)
    return r - np.sqrt(np.maximum(0, r * r - (r - t) ** 2))
depth = zfront - zback
rb = np.maximum(1e-3, np.minimum(RB, 0.48 * depth))[None, :]
BEND = float(P.get("bend", 0.028))          # the wings sweep back, like the real pad seen from above
bend = -BEND * xs[:, None] ** 2
backz = zback[None, :] + bulge(d, rb) + bend
frontz = zfront[None, :] - bulge(d, RF) + bend
Z = zs[None, None, :]
vol = np.minimum(np.minimum(sdf[:, :, None], frontz[:, :, None] - Z), Z - backz[:, :, None]).astype(np.float32)
vol = gaussian_filter(vol, sigma=SIG)
verts, faces, normals, _ = marching_cubes(vol, level=0.0, step_size=1)
verts = verts * step + np.array([xs[0], ys[0], zs[0]])
mesh = trimesh.Trimesh(verts, faces, process=True)
trimesh.smoothing.filter_taubin(mesh, iterations=10)
try:
    mesh = mesh.simplify_quadric_decimation(face_count=int(P.get("faces", 60000)))
except Exception as e:
    print("no decimation:", e)
mesh.fix_normals()
print("volume", mesh.volume, "watertight", mesh.is_watertight)
if mesh.volume < 0: mesh.invert()
v = mesh.vertices.astype(np.float32)
# shading normals from the smooth field itself, so the surface shows no facets
from scipy.ndimage import map_coordinates
gx, gy, gz = np.gradient(gaussian_filter(vol, float(P.get('nsig', 3.0))))
idx = ((v - np.array([xs[0], ys[0], zs[0]])) / step).T
g = np.stack([map_coordinates(a, idx, order=1) for a in (gx, gy, gz)], 1)
n = (-g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))).astype(np.float32)
fn = mesh.vertex_normals
print("normal agreement", float(np.mean(np.sum(n * fn, 1))))

# Colour mask in front projection: R = black panel, G = seam depth (0 = back .. 1 = front of the box).
W = 1024
x0, x1 = xs[0], xs[-1]; y0, y1 = ys[0], ys[-1]
Hh = int(round(W * (y1 - y0) / (x1 - x0)))
ss = 4
img = Image.new("L", (W * ss, Hh * ss), 0)
pts = [((px - x0) / (x1 - x0) * W * ss, (y1 - py) / (y1 - y0) * Hh * ss) for px, py in panel]
ImageDraw.Draw(img).polygon(pts, fill=255)
R = np.asarray(img.resize((W, Hh), Image.LANCZOS))
# seam: a little behind the middle of the solid at that point
seamz = frontz - SEAM * (frontz - backz)
gi = ((np.linspace(x0, x1, W) - xs[0]) / step).astype(int).clip(0, len(xs) - 1)
gj = ((np.linspace(y1, y0, Hh) - ys[0]) / step).astype(int).clip(0, len(ys) - 1)
S = seamz[gi[None, :], gj[:, None]]
S = gaussian_filter(np.where(np.isfinite(S), S, zf - D), 3)
G = np.clip((S - (zf - D - pad - 0.5)) / (D + 2 * pad + 0.5), 0, 1)
rgba = np.stack([R, (G * 255).astype(np.uint8), np.zeros_like(R), np.full_like(R, 255)], -1).astype(np.uint8)
buf = io.BytesIO(); Image.fromarray(rgba, "RGBA").save(buf, "PNG", optimize=True)


b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
out = {
    "about": "PS5-style shell, sculpted from the app's own front drawing and a side profile traced from photos. No logos.",
    "count": int(len(v)),
    "position": b64(v), "normal": b64(n),
    "index": b64(mesh.faces.astype(np.uint32)),
    "front": float(zf), "back": float(zf - D), "bend": BEND,
    "mask": {"png": base64.b64encode(buf.getvalue()).decode(), "x0": float(x0), "x1": float(x1), "y0": float(y0), "y1": float(y1),
             "z0": float(zf - D - pad - 0.5), "z1": float(zf + pad), "tipY": float(bot + 0.32)},
}
json.dump(out, open(sys.argv[2], "w"))
print(len(v), "verts", len(mesh.faces), "faces", "zf", round(zf, 3), "D", round(D, 3), "mask", W, Hh)
