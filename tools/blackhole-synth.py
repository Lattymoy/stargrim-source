#!/usr/bin/env python3
"""
THE BLACK-HOLE JUMP — synthesis spine.

Every tonal element of this sequence is DESIGNED here rather than prompted for.
Generated texture still has a place underneath (metal, air, room), but the
things that carry the feeling — the fall, the approach, the tightening, the
collapse, the tube dying — are built, because they need exact control over
pitch, beat rate and phase, and a text prompt cannot give that.

The idea the whole thing hangs on: a black hole is infinite falling, and there
is a real auditory illusion for infinite falling — the Shepard-Risset
glissando. Octave-spaced partials all sweeping downward under a fixed spectral
window, so voices fade in at the top and out at the bottom and the tone
descends forever without ever getting lower. That is the drive into the hole.

Run:  python3 tools/blackhole-synth.py <outdir>
"""

import math
import os
import subprocess
import sys

import numpy as np

SR = 48000


def t_arr(dur):
    return np.arange(int(dur * SR)) / SR


def fade(x, fin=0.01, fout=0.01):
    n = len(x)
    a = np.ones(n)
    ni, no = int(fin * SR), int(fout * SR)
    if ni > 0:
        a[:ni] = np.linspace(0, 1, ni) ** 1.5
    if no > 0:
        a[-no:] = np.linspace(1, 0, no) ** 1.5
    return x * a


def norm(x, peak=0.9):
    m = np.max(np.abs(x))
    return x if m < 1e-9 else x * (peak / m)


def onepole_lp(x, cutoff):
    """Cheap one-pole low pass — used to take the edge off synthetic material."""
    a = math.exp(-2 * math.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y


def soft_clip(x, drive=1.0):
    return np.tanh(x * drive) / math.tanh(drive)


# ── 1. THE FALL — Shepard-Risset descending glissando ─────────────────────
def shepard_fall(dur, octaves=2.6, voices=8, f_lo=22.0, f_hi=4000.0, swell=True):
    """
    Voices spaced an octave apart, ALL sweeping down at the same rate in
    log-frequency. A fixed Gaussian window in log-frequency decides how loud a
    voice is by WHERE it currently sits, so each fades in near the top and out
    near the bottom. The ear hears one tone descending without end.
    """
    t = t_arr(dur)
    n = len(t)
    out = np.zeros(n)
    lo, hi = math.log2(f_lo), math.log2(f_hi)
    centre = (lo + hi) / 2
    width = (hi - lo) / 2.6  # spectral window: wide enough to overlap voices
    # rate accelerates slightly — the fall gets away from you
    sweep = octaves * (t / dur) ** 1.25
    for v in range(voices):
        start = lo + (hi - lo) * (v / voices)
        # each voice's log-frequency over time, wrapping so it re-enters at top
        logf = start + (hi - lo) - sweep
        logf = lo + np.mod(logf - lo, hi - lo)
        f = 2.0**logf
        # amplitude from position under the window
        amp = np.exp(-(((logf - centre) / width) ** 2))
        # continuous phase from the instantaneous frequency
        phase = 2 * np.pi * np.cumsum(f) / SR
        # a touch of odd harmonic for body, never brightness
        out += amp * (np.sin(phase) + 0.16 * np.sin(2 * phase + 0.6))
    out /= voices * 0.6
    if swell:
        out *= (t / dur) ** 1.35 * 0.85 + 0.15
    return out


# ── 2. THE APPROACH — thuds closing in ────────────────────────────────────
def approaching_thuds(dur, n_hits=9, f0=52.0):
    """
    Sub-bass impacts whose SPACING contracts geometrically and whose level
    rises: something enormous walking toward you. The intervals are computed,
    not performed, so the acceleration is perfectly even.
    """
    out = np.zeros(int(dur * SR))
    # geometric contraction that exactly fills the duration
    r = 0.78
    raw = np.array([r**i for i in range(n_hits)])
    gaps = raw / raw.sum() * (dur * 0.92)
    pos = np.concatenate([[0.0], np.cumsum(gaps)])[:n_hits]
    for i, p in enumerate(pos):
        k = i / max(1, n_hits - 1)
        idx = int(p * SR)
        L = int(min(0.42, 0.34 + 0.1 * k) * SR)
        if idx + L > len(out):
            L = len(out) - idx
        if L <= 0:
            continue
        tt = np.arange(L) / SR
        # each thud drops in pitch as it decays — a body, not a beep
        f = f0 * (1 - 0.28 * (tt / (L / SR)))
        env = np.exp(-tt * (9.0 - 3.0 * k))
        hit = np.sin(2 * np.pi * np.cumsum(f) / SR) * env
        hit += 0.25 * np.sin(2 * np.pi * np.cumsum(f * 0.5) / SR) * env  # subharmonic
        out[idx : idx + L] += hit * (0.22 + 0.78 * k**1.4)
    return out


# ── 3. THE TIGHTENING — beating that speeds up ────────────────────────────
def tightening_drone(dur, f=41.0):
    """
    Two low voices detuning further apart over time, so the beat between them
    accelerates from a slow throb into a rough flutter. Physical tension you can
    feel arriving, built from interference rather than from volume.
    """
    t = t_arr(dur)
    k = (t / dur) ** 1.2
    detune = 0.4 + 7.5 * k  # Hz apart, widening
    a = np.sin(2 * np.pi * f * t)
    b = np.sin(2 * np.pi * np.cumsum(f + detune) / SR)
    # an inharmonic upper partial for the metal in it
    c = 0.14 * np.sin(2 * np.pi * np.cumsum(f * 5.43 + detune * 3) / SR) * k
    return (a + b) * 0.5 * (0.25 + 0.75 * k) + c


# ── 4. THE COLLAPSE — the suck, the hole, the hit ─────────────────────────
def collapse(dur=2.25, impact_at=1.341):
    """
    One stem carrying its own silence. The suck rises for a second, DUCKS to
    almost nothing for a quarter second — the breath before it — then the
    impact: a sine falling 90 Hz -> 24 Hz in 140 ms, which is a drop you feel in
    the chest rather than a boom you hear.
    """
    n = int(dur * SR)
    out = np.zeros(n)
    t = t_arr(dur)

    # the suck: filtered noise rising in pitch and level, plus a converging tone
    ns = int(impact_at * SR)
    ts = t[:ns]
    k = (ts / ts[-1]) ** 1.6
    noise = np.random.default_rng(7).normal(0, 1, ns)
    noise = onepole_lp(noise, 900)
    sweep = np.sin(2 * np.pi * np.cumsum(70 + 320 * k) / SR)
    suck = (noise * 0.5 + sweep * 0.5) * k
    # the DUCK: everything gets out of the way for the hit
    duck = np.ones(ns)
    d0 = int(0.88 * SR)
    d1 = int(1.16 * SR)
    duck[d0:d1] = np.maximum(0.015, np.linspace(1, 0, d1 - d0) ** 2.4)
    duck[d1:] = 0.015
    out[:ns] += suck * duck * 0.55

    # the impact
    L = n - ns
    ti = np.arange(L) / SR
    f = 90 * np.exp(-ti / 0.10) + 24
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-ti * 3.4)
    sub = np.sin(2 * np.pi * np.cumsum(f * 0.5) / SR) * np.exp(-ti * 2.2) * 0.7
    # a short dark transient so it has an edge without being a click
    tr = onepole_lp(np.random.default_rng(11).normal(0, 1, L), 320) * np.exp(-ti * 55) * 0.5
    out[ns:] += soft_clip(body + sub + tr, 1.4)
    return out


# ── 5. THE VERTICAL DIES — a real CRT power-down ──────────────────────────
def crt_powerdown(dur=1.15):
    """
    What a tube actually does when the power cuts: the horizontal scan collapses,
    so the whine SWOOPS DOWN rather than clicking, and the degauss coil lets go
    with a low thump. Built, because the swoop has to be a real glide.
    """
    n = int(dur * SR)
    t = t_arr(dur)
    # the collapsing scan: a fast downward glide, filtered dark
    g = int(0.34 * SR)
    tg = np.arange(g) / SR
    f = 520 * np.exp(-tg / 0.075) + 38
    saw = np.zeros(g)
    for h in (1, 2, 3):
        saw += np.sin(2 * np.pi * np.cumsum(f * h) / SR) / h
    swoop = onepole_lp(saw, 700) * np.exp(-tg * 6.5)
    out = np.zeros(n)
    out[:g] += swoop * 0.55
    # the degauss thump
    ft = 46 * np.exp(-t / 0.16) + 28
    out += np.sin(2 * np.pi * np.cumsum(ft) / SR) * np.exp(-t * 5.2) * 0.85
    # the tube's last breath: a dark rumble under it
    out += onepole_lp(np.random.default_rng(3).normal(0, 1, n), 160) * np.exp(-t * 4.0) * 0.25
    return out


# ── 6. WHAT IS LEFT — the void ────────────────────────────────────────────
def void_hum(dur=1.6, f=37.0):
    """
    Not a texture: a slow, detuned low hum that decays. Two voices a hair apart
    so it breathes, and a subharmonic beneath so it sits under everything.
    """
    t = t_arr(dur)
    a = np.sin(2 * np.pi * f * t)
    b = np.sin(2 * np.pi * (f + 0.6) * t + 1.1)
    sub = 0.5 * np.sin(2 * np.pi * (f / 2) * t)
    air = onepole_lp(np.random.default_rng(5).normal(0, 1, len(t)), 120) * 0.18
    env = np.maximum(0, 1 - t / dur) ** 0.85
    return (a * 0.5 + b * 0.5 + sub + air) * env * 0.5


# ── 7. ARRIVAL ────────────────────────────────────────────────────────────
def powerup(dur=0.9):
    """The set catching: a thunk, then the scan winding UP — the swoop reversed."""
    n = int(dur * SR)
    t = t_arr(dur)
    out = np.zeros(n)
    # the thunk
    ft = 52 * np.exp(-t / 0.13) + 30
    out += np.sin(2 * np.pi * np.cumsum(ft) / SR) * np.exp(-t * 6.5) * 0.8
    # the scan spinning up
    g = int(0.5 * SR)
    tg = np.arange(g) / SR
    f = 40 + 300 * (tg / (g / SR)) ** 1.6
    saw = sum(np.sin(2 * np.pi * np.cumsum(f * h) / SR) / h for h in (1, 2, 3))
    out[:g] += onepole_lp(saw, 900) * (tg / (g / SR)) * 0.4
    return out


def release(dur=2.5):
    """Space flooding back: the Shepard RISING, and the pressure lifting."""
    up = shepard_fall(dur, octaves=2.2, swell=False)[::-1].copy()
    t = t_arr(dur)
    env = np.sin(np.pi * np.minimum(1, t / dur) ** 0.8) ** 0.7
    sub = np.sin(2 * np.pi * np.cumsum(30 + 14 * (t / dur)) / SR) * env * 0.5
    return up * env * 0.7 + sub


# ── writing ───────────────────────────────────────────────────────────────
def write(path, x, target_dbfs):
    x = np.asarray(x, dtype=np.float64)
    x = norm(x, 0.95)
    rms = math.sqrt(float(np.mean(x**2))) or 1e-9
    x = x * (10 ** (target_dbfs / 20) / rms)
    x = np.clip(x, -0.99, 0.99)
    st = np.repeat(x[:, None], 2, axis=1).ravel()
    raw = (st * 32767).astype("<i2").tobytes()
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "2",
         "-i", "pipe:0", "-c:a", "libmp3lame", "-b:a", "160k", path],
        input=raw, check=True,
    )
    print(f"  {os.path.basename(path):18s} {len(x)/SR:5.2f}s  {target_dbfs:+.0f} dBFS RMS")


def main(outdir):
    os.makedirs(outdir, exist_ok=True)
    print("synthesising the spine:")
    write(os.path.join(outdir, "bh-approach.mp3"), fade(shepard_fall(1.94), 0.06, 0.42), -21)
    write(os.path.join(outdir, "bh-pulse.mp3"), fade(approaching_thuds(1.70), 0.01, 0.26), -21)
    write(os.path.join(outdir, "bh-strain.mp3"), fade(tightening_drone(1.50), 0.10, 0.26), -26)
    write(os.path.join(outdir, "bh-horizon.mp3"), fade(collapse(), 0.02, 0.10), -16)
    write(os.path.join(outdir, "bh-vertical.mp3"), fade(crt_powerdown(), 0.002, 0.12), -15)
    write(os.path.join(outdir, "bh-void.mp3"), fade(void_hum(), 0.03, 0.20), -22)
    write(os.path.join(outdir, "bh-powerup.mp3"), fade(powerup(), 0.002, 0.08), -18)
    write(os.path.join(outdir, "bh-release.mp3"), fade(release(), 0.15, 0.35), -19)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "public/audio/signature")
