"""Sculpted 3D bodies for controller3d.js, built from the app's own front drawings.

    python scripts/make_shell.py playstation scripts/outlines/playstation.json voice_helper/web/shapes/playstation.json

Each body is a smooth solid: the front outline from the drawing, a side profile traced from photos of the real
pad (front, sides, back, top and bottom), edges rounded so the grips are round, not slabs. Switch pads add the
grip's two handles behind the Joy-Cons. Colour comes from a mask the shader reads per pixel (crisp edges):
R and B mark the left and right coloured regions in front view, G the depth of the seam behind which the
body colour returns. The outlines (scripts/outlines/*.json) are the drawings' shapes in 3D units
(100 px = 1, y up), sampled in a browser from controllers.js.

Needs numpy, scipy, scikit-image, trimesh, fast_simplification and pillow.
"""
import base64
import io
import json
import sys

import numpy as np
import trimesh
from PIL import Image, ImageDraw
from scipy.interpolate import splev, splprep
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from skimage.draw import polygon as rasterize
from skimage.measure import marching_cubes

# Side profiles: u 0 = top of the body .. 1 = grip tip, v 0 = front face .. 1 = deepest point at the back.
PS_SIDE = [(0.0, 0.42), (0.025, 0.35), (0.1, 0.18), (0.18, 0.067), (0.27, 0.017), (0.4, 0.0), (0.57, 0.0),
           (0.68, 0.033), (0.8, 0.1), (0.9, 0.18), (0.97, 0.28), (1.0, 0.45), (0.99, 0.62), (0.93, 0.70),
           (0.77, 0.83), (0.6, 0.95), (0.43, 1.0), (0.3, 1.0), (0.22, 0.88), (0.13, 0.78), (0.07, 0.62), (0.0, 0.5)]
XBOX_SIDE = [(0.0, 0.33), (0.065, 0.128), (0.205, 0.05), (0.366, 0.01), (0.506, 0.0), (0.636, 0.05), (0.765, 0.168),
             (0.873, 0.325), (0.959, 0.5), (0.997, 0.64), (1.0, 0.74), (0.97, 0.897), (0.905, 0.976), (0.744, 1.0),
             (0.582, 0.966), (0.42, 0.858), (0.259, 0.68), (0.151, 0.542), (0.043, 0.513), (0.0, 0.483)]

CONFIG = {
    "playstation": dict(kind="profile", side=PS_SIDE, depth=0.54, bend=0.028, rf=0.45, rb=1.1, seam=0.42,
                        regions="panel", tip=True, colors=dict(base=[0.86, 0.865, 0.875], left=[0.035, 0.037, 0.045]),
                        bumper=0.6, trigger=1.45),
    "xbox": dict(kind="profile", side=XBOX_SIDE, depth=0.55, bend=0.02, rf=0.4, rb=1.0, seam=0.5,
                 regions=None, tip=False, colors="drawing", bumper=0.55, trigger=1.35),
    "switch": dict(kind="grip", slab=0.8, colors="drawing", bumper=0.22, trigger=0.62),
    "switch2": dict(kind="grip", slab=0.82, colors="drawing", bumper=0.22, trigger=0.64),
}

console, src_path, out_path = sys.argv[1:4]
C = CONFIG[console]
src = json.load(open(src_path))
bodies = [np.array(b["pts"] if isinstance(b, dict) else b) for b in src["bodies"]]
bodies.sort(key=lambda p: -np.ptp(p[:, 0]) * np.ptp(p[:, 1]))

def smooth_loop(p, n, s):
    tck, _ = splprep([p[:, 0], p[:, 1]], s=len(p) * s, per=True)
    return np.stack(splev(np.linspace(0, 1, n, endpoint=False), tck), 1)

step, pad, SIG = 0.022, 0.3, 1.5
allpts = np.concatenate(bodies)
top, bot = allpts[:, 1].max(), allpts[:, 1].min()
H = top - bot
xs = np.arange(allpts[:, 0].min() - pad - 0.3, allpts[:, 0].max() + pad + 0.3, step)
ys = np.arange(bot - pad - 0.6, top + pad, step)

def mask2d(poly, A, B):
    rr, cc = rasterize((poly[:, 0] - A[0]) / step, (poly[:, 1] - B[0]) / step, shape=(len(A), len(B)))
    m = np.zeros((len(A), len(B)), bool)
    m[rr, cc] = True
    return m

def bulge(dd, r):
    t = np.clip(dd, 0, r)
    return r - np.sqrt(np.maximum(0, r * r - (r - t) ** 2))

fm = np.zeros((len(xs), len(ys)), bool)
for b in bodies:
    fm |= mask2d(smooth_loop(b, 2400, 2e-5), xs, ys)
sdf = (distance_transform_edt(fm) - distance_transform_edt(~fm)) * step

if C["kind"] == "profile":
    D = C["depth"] * H
    zf = 0.42 * D
    zs = np.arange(zf - D - pad - 0.5, zf + pad, step)
    j0 = np.searchsorted(ys, top - 0.9)              # the top edge is shaped by the side profile, not rounded
    fm2 = fm.copy()
    fm2[:, j0:] |= fm[:, j0:j0 + 1]
    d = distance_transform_edt(fm2) * step
    side = np.array([(top - u * H, zf - v * D) for u, v in C["side"]])
    side = smooth_loop(side, 600, 1e-4)
    zfront = np.full(len(ys), np.nan)
    zback = np.full(len(ys), np.nan)
    for k, y in enumerate(ys):
        hits = [za + (y - ya) / (yb - ya) * (zb - za)
                for (ya, za), (yb, zb) in zip(side, np.roll(side, -1, 0)) if (ya - y) * (yb - y) <= 0 and ya != yb]
        if len(hits) >= 2:
            zfront[k], zback[k] = max(hits), min(hits)
    ok = np.isfinite(zfront)
    zfront = np.where(ok, zfront, zf - D / 2)
    zback = np.where(ok, zback, zf - D / 2)
    rb = np.maximum(1e-3, np.minimum(C["rb"], 0.48 * (zfront - zback)))[None, :]
    bend = -C["bend"] * xs[:, None] ** 2
    backz = zback[None, :] + bulge(d, rb) + bend
    frontz = zfront[None, :] - bulge(d, C["rf"]) + bend
    Z = zs[None, None, :]
    vol = np.minimum(np.minimum(sdf[:, :, None], frontz[:, :, None] - Z), Z - backz[:, :, None])
    seamz = frontz - C["seam"] * (frontz - backz)
    back_extent = zf - D
else:
    # Joy-Con grip: a flat block (grip and Joy-Cons) plus two handles behind the lower half of each Joy-Con.
    T = C["slab"]
    zf = 0.35
    zs = np.arange(zf - T - 2.2, zf + pad, step)
    d = distance_transform_edt(fm) * step
    frontz = zf - bulge(d, 0.2 * T)
    backz = zf - T + bulge(d, 0.42 * T)
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
    slab = np.minimum(np.minimum(sdf[:, :, None], frontz[:, :, None] - Z), Z - backz[:, :, None])
    joy = bodies[1:] if len(bodies) > 1 else []
    handles = np.full(slab.shape, -9.0, np.float32)
    for jc in joy:
        cx = jc[:, 0].mean()
        x_out = jc[:, 0].max() if cx > 0 else jc[:, 0].min()
        jb = jc[:, 1].min()
        hx = cx + 0.05 * np.sign(cx)
        hy, hz = jb + 1.3, zf - T - 0.5
        rx, ry, rz = 0.82, 1.75, 0.78
        tilt = 0.42                                  # the handle's lower end reaches further back
        yy, zz = Y - hy, Z - hz
        yr = yy * np.cos(tilt) + zz * np.sin(tilt)
        zr = -yy * np.sin(tilt) + zz * np.cos(tilt)
        q = np.sqrt(((X - hx) / rx) ** 2 + (yr / ry) ** 2 + (zr / rz) ** 2)
        handles = np.maximum(handles, ((1 - q) * min(rx, ry, rz)).astype(np.float32))
    a, b, k = -slab, -handles, 0.35                  # smooth union of the two solids
    h = np.maximum(k - np.abs(a - b), 0) / k
    vol = -(np.minimum(a, b) - h * h * k * 0.25)
    seamz = np.broadcast_to((zf - T + 0.12), frontz.shape).astype(float)
    back_extent = zf - T - 2.2
    D = T

vol = gaussian_filter(vol.astype(np.float32), sigma=SIG)
verts, faces, _, _ = marching_cubes(vol, level=0.0, step_size=1)
origin = np.array([xs[0], ys[0], zs[0]])
mesh = trimesh.Trimesh(verts * step + origin, faces, process=True)
trimesh.smoothing.filter_taubin(mesh, iterations=10)
mesh = mesh.simplify_quadric_decimation(face_count=60000)
mesh.fix_normals()
if mesh.volume < 0:
    mesh.invert()
v = mesh.vertices.astype(np.float32)
gx, gy, gz = np.gradient(gaussian_filter(vol, 3.0))    # shading normals from the smooth field: no facets
g = np.stack([map_coordinates(a, ((v - origin) / step).T, order=1) for a in (gx, gy, gz)], 1)
n = (-g / np.maximum(1e-9, np.linalg.norm(g, axis=1, keepdims=True))).astype(np.float32)

# Height of the front surface over the front view, so parts can sit exactly on it.
inside = vol > 0
has = inside.any(2)
kk = (vol.shape[2] - 1 - np.argmax(inside[:, :, ::-1], 2)).clip(0, vol.shape[2] - 2)
a = np.take_along_axis(vol, kk[:, :, None], 2)[:, :, 0]
b = np.take_along_axis(vol, kk[:, :, None] + 1, 2)[:, :, 0]
zsurf = zs[kk] + step * a / np.maximum(1e-6, a - b)
zsurf = np.where(has, zsurf, np.nan)[::2, ::2]
height = {"x0": float(xs[0]), "y0": float(ys[0]), "cell": step * 2, "nx": int(zsurf.shape[0]), "ny": int(zsurf.shape[1]),
          "z": base64.b64encode(np.ascontiguousarray(zsurf.T.astype(np.float32)).tobytes()).decode()}

# Colour mask in front projection.
W = 1024
x0, x1, y0, y1 = xs[0], xs[-1], ys[0], ys[-1]
Hh = int(round(W * (y1 - y0) / (x1 - x0)))
ss = 4

def paint(polys):
    img = Image.new("L", (W * ss, Hh * ss), 0)
    for poly in polys:
        pts = [((px - x0) / (x1 - x0) * W * ss, (y1 - py) / (y1 - y0) * Hh * ss) for px, py in poly]
        ImageDraw.Draw(img).polygon(pts, fill=255)
    return np.asarray(img.resize((W, Hh), Image.LANCZOS))

zero = np.zeros((Hh, W), np.uint8)
if C.get("regions") == "panel":
    panel = np.array(next(p for p in src["panels"] if p["fill"] and "url" in p["fill"] and p["w"] > 500)["pts"])
    R = paint([panel]); B = R
elif C["kind"] == "grip" and len(bodies) == 3:
    left, right = sorted(bodies[1:], key=lambda p: p[:, 0].mean())
    R = paint([left]); B = paint([right])
else:
    R = B = zero
z0, z1 = back_extent - pad, zf + pad
gi = ((np.linspace(x0, x1, W) - xs[0]) / step).astype(int).clip(0, len(xs) - 1)
gj = ((np.linspace(y1, y0, Hh) - ys[0]) / step).astype(int).clip(0, len(ys) - 1)
S = gaussian_filter(np.asarray(seamz)[gi[None, :], gj[:, None]], 3)
G = (np.clip((S - z0) / (z1 - z0), 0, 1) * 255).astype(np.uint8)
buf = io.BytesIO()
Image.fromarray(np.stack([R, G, B, np.full_like(R, 255)], -1).astype(np.uint8), "RGBA").save(buf, "PNG", optimize=True)

b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
out = {
    "about": f"{console} body, sculpted from the app's own front drawing and photos of the real pad. No logos.",
    "count": int(len(v)), "position": b64(v), "normal": b64(n), "index": b64(mesh.faces.astype(np.uint32)),
    "front": float(zf), "back": float(zf - D), "bend": C.get("bend", 0.0),
    "bumper": C["bumper"], "trigger": C["trigger"],
    "mask": {"png": base64.b64encode(buf.getvalue()).decode(), "x0": float(x0), "x1": float(x1),
             "y0": float(y0), "y1": float(y1), "z0": float(z0), "z1": float(z1),
             "tipY": float(bot + 0.32) if C.get("tip") else -99.0},
    "colors": C["colors"], "height": height,
}
json.dump(out, open(out_path, "w"))
print(console, len(v), "verts", len(mesh.faces), "faces", "watertight", mesh.is_watertight)
