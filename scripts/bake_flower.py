"""Bakes the campaign engraving into geometry and fields.

Poppy.svg  -> petals.bin  four Coons patches that match the drawn outlines
           -> time.webp   the moment each ink stroke is drawn
           -> field.png   vein direction (RG) and silhouette (B)
botanic    -> ink.webp    ink coverage
usage: python bake_flower.py <kit folder> <output folder>
"""
import re, sys
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
kit, out = Path(sys.argv[1]), Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
svg = (kit/'02-Identity/Poppy.svg').read_text(encoding='utf8')
pts = lambda d: np.array([[float(a) for a in q.split(',')] for q in re.findall(r'-?[\d.]+,-?[\d.]+', d)])
HALF = 315.0

def resample(p, n):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; s /= s[-1]
    t = np.linspace(0, 1, n)
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]

# petals
NS, NT = 129, 97
outlines = [pts(m) for m in re.findall(r'<path stroke-width="1.40" fill="#F3ECDD" d="([^"]*)"', svg)]
petals = []
for o in outlines:
    A, B = resample(o[:81], NT), resample(o[:400:-1], NT)
    C = resample(o[80:402], NS)
    a0, a1 = np.arctan2(*A[0][::-1]), np.arctan2(*B[0][::-1])
    am = np.arctan2(*(C[NS//2])[::-1])
    near = lambda a: am + (a-am+np.pi) % (2*np.pi) - np.pi
    aa = np.linspace(near(a0), near(a1), NS); rr = np.linspace(np.hypot(*A[0]), np.hypot(*B[0]), NS)
    D = np.c_[rr*np.cos(aa), rr*np.sin(aa)]
    s, t = np.linspace(0, 1, NS)[None, :, None], np.linspace(0, 1, NT)[:, None, None]
    # the frilled tip only shapes the last third of the petal
    smooth = nd.gaussian_filter1d(C, 9, axis=0, mode='nearest'); smooth[0], smooth[-1] = C[0], C[-1]
    k = t**5
    tip = smooth[None]*(1-k)+C[None]*k
    P = (1-s)*A[:, None]+s*B[:, None]+(1-t)*D[None]+t*tip
    P = P-((1-s)*(1-t)*A[0]+s*(1-t)*B[0]+(1-s)*t*C[0]+s*t*C[-1])
    petals.append(P)
P = np.stack(petals)/HALF
P[..., 1] *= -1   # svg is y down
P.astype('<f4').tofile(out/'petals.bin'); print('petals', P.shape, P.min(), P.max())

# strokes
rng = np.random.default_rng(7)
strokes = [(float(w), pts(d)) for w, d in re.findall(r'<path stroke-width="([\d.]+)" fill="none" d="([^"]*)"', svg)]
N = 1024; k = N/(2*HALF)
time = Image.new('L', (N, N), 0); dr = ImageDraw.Draw(time)
M = 512; m = M/(2*HALF)
ix, iy = Image.new('L', (M, M), 0), Image.new('L', (M, M), 0); dx, dy = ImageDraw.Draw(ix), ImageDraw.Draw(iy)
for w, p in strokes:
    if np.hypot(*p[0]) > np.hypot(*p[-1]): p = p[::-1]
    off = rng.uniform(0, .26)
    d = np.gradient(p, axis=0); d /= np.maximum(1e-6, np.hypot(*d.T))[:, None]
    for i in range(len(p)-1):
        r = np.hypot(*p[i])/HALF
        ang = np.arctan2(p[i][1], p[i][0])
        v = np.clip(.04+.64*r+off+.05*np.sin(ang*2.+1.2), 0.01, 1)
        q = [tuple((p[i]+HALF)*k), tuple((p[i+1]+HALF)*k)]
        dr.line(q, fill=int(1+254*v), width=3)
        q = [tuple((p[i]+HALF)*m), tuple((p[i+1]+HALF)*m)]
        dx.line(q, fill=int(128+126*d[i][0]), width=2); dy.line(q, fill=int(128-126*d[i][1]), width=2)
def fill(a):
    j = nd.distance_transform_edt(a == 0, return_distances=False, return_indices=True); return a[tuple(j)]
T = fill(np.array(time)); Image.fromarray(T).save(out/'time.webp', quality=86, method=6)
X, Y = [nd.gaussian_filter(fill(np.array(a)).astype(float)-128, 3) for a in (ix, iy)]
L = np.maximum(1e-3, np.hypot(X, Y)); X, Y = X/L, Y/L
bot = Image.open(kit/'02-Identity/Originals/botanic.png').convert('RGBA'); print('botanic', bot.size)
b2 = np.asarray(bot.resize((2048, 2048), Image.LANCZOS)).astype(float)/255
alpha = b2[..., 3]; lum = b2[..., :3].mean(-1)/.918
ink = np.clip(1-lum, 0, 1)*alpha
if (np.asarray(bot.resize((64, 64)))[..., :3].max(axis=-1) <= np.asarray(bot.resize((64, 64)))[..., 3]+2).all(): ink = np.clip(alpha-lum, 0, 1); print('premultiplied')
Image.fromarray((ink*255).astype('uint8')).save(out/'ink.webp', quality=84, method=6)
mask = nd.gaussian_filter(np.asarray(Image.fromarray((alpha*255).astype('uint8')).resize((M, M), Image.BOX)).astype(float), .7)
F = np.stack([128+127*X, 128+127*Y, mask], -1).clip(0, 255).astype('uint8')
Image.fromarray(F).save(out/'field.png', optimize=True)
prev = np.hstack([np.asarray(Image.fromarray(a).convert('RGB').resize((640, 640))) for a in ((255-ink*255).astype('uint8'), T, F)])
Image.fromarray(prev).save(sys.argv[3])
