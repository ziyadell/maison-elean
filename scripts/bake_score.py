"""Stretches four harmonies of the campaign score into one slow looping bed.
usage: python bake_score.py <score.wav> <bed.m4a>"""
import sys, wave, subprocess, tempfile, os
import numpy as np, imageio_ffmpeg
w = wave.open(sys.argv[1]); sr = w.getframerate()
b = np.frombuffer(w.readframes(w.getnframes()), np.uint8).reshape(-1, 2, 3).astype(np.int32)
x = (((b[..., 0] | b[..., 1] << 8 | b[..., 2] << 16) ^ 0x800000)-0x800000)/2**23
rng = np.random.default_rng(3)
def stretch(seg, seconds, win=.42):
    n = int(win*sr)//2*2; h = np.hanning(n+1)[:n]; N = int(seconds*sr)+n; o = np.zeros((N, 2))
    hops = np.arange(0, N-n, n//2); src = np.linspace(0, len(seg)-n-1, len(hops)).astype(int)
    for p, s in zip(hops, src):
        F = np.fft.rfft(seg[s:s+n]*h[:, None], axis=0)
        ph = np.exp(2j*np.pi*rng.random((F.shape[0], 1)))*np.exp(1j*rng.normal(0, .5, F.shape))
        o[p:p+n] += np.fft.irfft(np.abs(F)*ph, n=n, axis=0)*h[:, None]
    return o[n//2:-n//2]
parts = [(1.0, 5.2), (14.1, 15.9), (26.9, 29.0), (31.0, 33.2)]
L, X = 17, 5
total = np.zeros((int(len(parts)*(L-X)*sr), 2)); fade = np.sin(np.linspace(0, np.pi/2, X*sr))[:, None]
for i, (a, c) in enumerate(parts):
    s = stretch(x[int(a*sr):int(c*sr)], L)[:L*sr]; s /= np.sqrt((s**2).mean())
    s[:X*sr] *= fade; s[-X*sr:] *= fade[::-1]
    idx = (np.arange(len(s))+int(i*(L-X)*sr)) % len(total); np.add.at(total, idx, s)
f = np.fft.rfftfreq(len(total), 1/sr); F = np.fft.rfft(total, axis=0)
F *= ((1/(1+(f/3800)**4))*(1-1/(1+(f/45)**4)))[:, None]
total = np.fft.irfft(F, axis=0); total *= .5/np.abs(total).max()
raw = (total*32767).astype('<i2').tobytes()
subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(sr), '-ac', '2', '-i', '-', '-c:a', 'aac', '-b:a', '96k', sys.argv[2]], input=raw, check=True)
print(len(total)/sr, os.path.getsize(sys.argv[2]))
