"""sound.py plan.json seconds out.wav · music by mood and effects by name, all synthesised here, so there is nothing to license."""

import json, sys, wave, numpy as np

plan = json.load(open(sys.argv[1]))
sec = float(sys.argv[2])
SR = 48000
N = int(SR * sec)
mix = np.zeros((N + SR * 3, 2))
rng = np.random.default_rng(7)
T = lambda d: np.arange(int(d * SR)) / SR
hz = lambda m: 440 * 2 ** ((m - 69) / 12)


def add(t, s, g=1, pan=0):
    i = int(t * SR)
    s = s[: max(0, len(mix) - i)]
    mix[i : i + len(s), 0] += s * g * np.sqrt((1 - pan) / 2)
    mix[i : i + len(s), 1] += s * g * np.sqrt((1 + pan) / 2)


def pluck(m, d=1.1):
    n = int(SR / hz(m))
    b = rng.uniform(-1, 1, n)
    b = (b + np.roll(b, 1) + np.roll(b, 2)) / 3
    o = np.empty(int(d * SR))
    for i in range(0, len(o), n):
        k = min(n, len(o) - i)
        o[i : i + k] = b[:k]
        b = 0.994 * (0.5 * b + 0.5 * np.roll(b, 1))
    return o * np.minimum(1, (d - T(d)[: len(o)]) / 0.15)


def bell(m, d=0.9):
    t = T(d)
    f = hz(m)
    return (
        (np.sin(6.283 * f * t) + 0.35 * np.sin(25.13 * f * t) * np.exp(-t * 14))
        * np.exp(-t * 5.5)
        * np.minimum(1, t / 0.003)
    )


def noise(d, lo, hi):
    n = int(d * SR)
    X = np.fft.rfft(rng.normal(size=n))
    f = np.fft.rfftfreq(n, 1 / SR)
    X *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4)
    x = np.fft.irfft(X, n)
    return x / np.abs(x).max()


def slide(a, b, d):
    t = T(d)
    f = a * (b / a) ** (t / d)
    return np.sin(np.cumsum(f) * 6.283 / SR) * np.sin(np.pi * np.minimum(1, t / d)) ** 0.4


def voice(a, b, d, buzz=6):
    t = T(d)
    f = a * (b / a) ** (t / d)
    p = np.cumsum(f) * 6.283 / SR
    return sum((np.sin(p * k) / k for k in range(1, buzz))) * np.sin(np.pi * t / d) ** 0.6 * 0.5


def fx(n, t):
    if n == "step":
        add(t, noise(0.07, 140, 900) * np.exp(-T(0.07) * 55), 0.26)
    elif n == "jump":
        add(t, slide(330, 1050, 0.35), 0.16)
    elif n == "bounce":
        add(t, slide(420, 190, 0.16), 0.3)
        add(t, noise(0.06, 200, 1500) * np.exp(-T(0.06) * 60), 0.2)
    elif n == "pop":
        add(t, slide(380, 900, 0.09), 0.24)
    elif n == "whoosh":
        add(t, noise(0.45, 400, 3500) * np.sin(np.pi * T(0.45) / 0.45) ** 2, 0.16)
    elif n == "splash":
        add(t, noise(0.9, 250, 7000) * np.exp(-T(0.9) * 6), 0.55)
    elif n == "bark":
        for k in (0, 0.21):
            add(t + k, voice(520, 290, 0.12) + noise(0.12, 300, 2500) * 0.25 * np.exp(-T(0.12) * 18), 0.42)
    elif n == "meow":
        add(t, voice(480, 720, 0.22), 0.28)
        add(t + 0.2, voice(720, 420, 0.35), 0.28)
    elif n == "chirp":
        for k in range(3):
            add(t + k * 0.1, slide(2300, 3300, 0.06), 0.1)
    elif n == "laugh":
        for k in range(5):
            add(t + k * 0.17, slide(760 - k * 25, 540 - k * 20, 0.1), 0.1)
    elif n == "chime":
        for k, m in enumerate((88, 91, 96, 100)):
            add(t + k * 0.07, bell(m, 1.2), 0.085)
    elif n == "thud":
        add(t, np.sin(6.283 * 70 * T(0.25)) * np.exp(-T(0.25) * 16), 0.6)
    elif n == "trumpet":
        d = 1.05
        u = T(d) / d
        f = np.interp(u, [0, 0.12, 0.3, 0.75, 1], [330, 520, 690, 640, 430]) * (1 + 0.018 * np.sin(6.283 * 27 * T(d)))
        p = np.cumsum(f) * 6.283 / SR
        x = sum((np.sin(p * k) * np.exp(-abs(k - 4) * 0.35) for k in range(1, 14)))
        add(t, np.tanh(x * 0.8) * np.minimum(1, T(d) / 0.04) * np.minimum(1, (d - T(d)) / 0.22), 0.15)
    elif n == "roar":
        d = 1.1
        add(t, np.tanh(voice(150, 75, d, 16) * 1.6) * 0.5 + noise(d, 90, 1100) * np.sin(np.pi * T(d) / d) * 0.5, 0.4)
    elif n == "moo":
        add(t, voice(170, 125, 1.0, 9), 0.34)
    elif n == "flap":
        add(t, noise(0.14, 120, 1100) * np.sin(np.pi * T(0.14) / 0.14) ** 2, 0.16)
    elif n == "engine":
        d = max(0.5, s["for"])
        add(t, np.tanh(sum(np.sin(6.283 * 62 * k * T(d)) / k for k in range(1, 7))) * (0.8 + 0.2 * np.sin(6.283 * 9 * T(d))) * np.minimum(1, T(d) / 0.3) * np.minimum(1, (d - T(d)) / 0.3), 0.09)
    elif n in ("rain", "wind"):
        d = max(0.5, s["for"])
        add(t, noise(d, *((1500, 9000) if n == "rain" else (120, 700))) * np.minimum(1, T(d) / 0.3) * np.minimum(1, (d - T(d)) / 0.3), 0.08)


CH = {
    "happy": [[60, 64, 67, 72], [57, 64, 69, 72], [60, 65, 69, 72], [59, 62, 67, 74]],
    "calm": [[60, 64, 67, 71], [57, 60, 64, 67], [53, 60, 65, 69], [55, 59, 62, 67]],
    "tense": [[57, 60, 64, 69], [56, 59, 64, 68], [57, 60, 64, 69], [55, 59, 62, 65]],
    "sad": [[57, 60, 64, 69], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 67]],
}
ch = CH.get(plan.get("mood"), CH["happy"])
t = 0
b = 0
while t < sec:
    c = ch[b % 4]
    for k, o in enumerate((0, 0.5, 0.75, 1.25, 1.5)):
        for i, m in enumerate(c if k % 2 == 0 else c[::-1]):
            add(t + o + i * 0.012, pluck(m), 0.13, -0.25)
    add(t, pluck(c[0] - 24, 1.6), 0.36)
    for k in range(0, 4, 1 + b % 2):
        add(t + k * 0.5, bell(c[(k * 2 + b) % 4] + 12), 0.07, 0.3)
    t += 2
    b += 1
for s in plan.get("sounds", [])[:80]:
    if 0 <= float(s["at"]) < sec:
        fx(s["name"], float(s["at"]))
for clip in plan.get("clips", []):
    # The own sound of a generated shot, with soft edges so that no cut clicks.
    with wave.open(clip["file"]) as w:
        own = np.frombuffer(w.readframes(w.getnframes()), "<i2").reshape(-1, 2) / 32768
    edge = np.minimum(1, np.minimum(np.arange(len(own)), np.arange(len(own))[::-1]) / (0.05 * SR))
    i = int(clip["at"] * SR)
    own = own[: max(0, len(mix) - i)]
    mix[i : i + len(own)] += own * edge[: len(own), None] * 1.3
x = mix[:N]
k = int(0.35 * SR)
x[-k:] *= (np.linspace(1, 0, k) ** 0.7)[:, None]
x = np.tanh(x / np.abs(x).max() * 1.25) * 0.8
with wave.open(sys.argv[3], "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((x * 32767).astype("<i2").tobytes())
