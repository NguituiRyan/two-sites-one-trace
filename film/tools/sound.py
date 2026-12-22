"""Mixes the film's sound: the recorded voice, effects where the blocks land, and a music bed made here.

    python film/tools/sound.py          writes film/assets/sound.wav (48 kHz, stereo, -16 LUFS)

The music is not a recording of anyone: it is a slow marimba pattern worked out below, note by note.
"""
import json, pathlib, subprocess, wave
import numpy as np
from scipy.signal import butter, resample_poly, sosfilt

FILM = pathlib.Path(__file__).resolve().parents[1]
SKILLS = pathlib.Path.home() / ".claude/skills"
RATE = 48000
plan = json.loads((FILM / "assets/plan.js").read_text().removeprefix("export default ").rstrip(";\n"))
hits = json.loads((FILM / "assets/hits.json").read_text())
LENGTH = plan[-1][1] + plan[-1][2]
N = int(LENGTH * RATE)
rng = np.random.default_rng(7)


def add(track, sound, at, gain=1.0, pan=0.0):
    i = int(round(at * RATE)); sound = sound[: max(0, N - i)]
    track[i:i + len(sound), 0] += sound * gain * np.cos((pan + 1) * np.pi / 4) * 1.414
    track[i:i + len(sound), 1] += sound * gain * np.sin((pan + 1) * np.pi / 4) * 1.414


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    return x / (np.abs(x).max() + 1e-9)


def band(x, low=None, high=None):
    if low: x = sosfilt(butter(2, low, "high", fs=RATE, output="sos"), x, axis=0)
    if high: x = sosfilt(butter(2, high, "low", fs=RATE, output="sos"), x, axis=0)
    return x


# ---- voice ----
voice = np.zeros((N, 2)); spoken = np.zeros(N)
for name, start, _ in plan:
    with wave.open(str(FILM / f"voice/{name}.wav")) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16) / 32768; r = w.getframerate()
    x = band(resample_poly(x, RATE, r), low=75); add(voice, x, start + 0.35)
    i = int((start + 0.35) * RATE); spoken[i:i + len(x)] = np.abs(x[: N - i])

# ---- effects: Kenney's wood and card sounds; the low notes and the air are made here ----
K = SKILLS / "brag/assets/sfx"
WOOD = [load(K / f"impact/impactWood_medium_00{i}.ogg") for i in range(5)] + [load(K / f"impact/impactPlank_medium_00{i}.ogg") for i in range(3)]
TICK = [load(K / f"impact/impactWood_light_00{i}.ogg") for i in range(5)]
PAPER = [load(K / f"casino/card-slide-{i}.ogg") for i in (1, 3, 5)]
SLIDE = [load(K / f"casino/card-shove-{i}.ogg") for i in (1, 2)]
CLICK = [load(K / "ui/mouseclick1.ogg")]


def low():
    t = np.arange(int(1.9 * RATE)) / RATE
    return np.sin(2 * np.pi * (46 * t + 9 * (1 - np.exp(-t * 14)) / 14 * 3)) * np.exp(-t * 2.6) * np.minimum(1, t / 0.004)


def air():
    t = np.linspace(0, 1, int(0.95 * RATE)); x = band(rng.normal(size=len(t)), 300, 1900)
    return x / np.abs(x).max() * np.sin(np.pi * t ** 0.75) ** 2


def scratch():
    t = np.arange(int(0.95 * RATE)) / RATE; x = band(rng.normal(size=len(t)), 1700, 7000)
    return x / np.abs(x).max() * (0.35 + 0.65 * np.abs(np.sin(t * 21)) ** 0.6) * np.minimum(1, (0.95 - t) * 9).clip(0) * np.minimum(1, t * 60)


BANK = {"clack": (WOOD, .30), "tick": (TICK, .22), "paper": (PAPER, .42), "slide": (SLIDE, .32), "click": (CLICK, .5), "low": ([low()], .42), "air": ([air()], .15), "scratch": ([scratch()], .10)}
effects = np.zeros((N, 2)); last = {}
for at, kind, gain in hits:
    bank, level = BANK[kind]; j = int(rng.integers(len(bank)))
    if len(bank) > 1 and last.get(kind) == j: j = (j + 1) % len(bank)
    last[kind] = j; add(effects, bank[j], max(0, at - 0.004), level * gain, float(rng.uniform(-.3, .3)))

# ---- music: a marimba, 84 beats a minute, A minor to F to C to G; it opens up for the fix ----
BEAT = 60 / 84; BAR = BEAT * 4
CHORDS = [[57, 64, 69, 72], [53, 60, 69, 72], [48, 64, 67, 72], [55, 62, 67, 71]]
SHAPE = [0, 2, 1, 3, 2, 1, 3, 2]
hz = lambda n: 440 * 2 ** ((n - 69) / 12)


def bar_note(note, long=1.5):
    f = hz(note); t = np.arange(int(long * RATE)) / RATE
    x = np.sin(2 * np.pi * f * t) * np.exp(-t * 3.4) + .22 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 13) + .07 * np.sin(2 * np.pi * f * 9.2 * t) * np.exp(-t * 34)
    return x * np.minimum(1, t / 0.0025) * np.minimum(1, (long - t) / 0.05)


def pad(notes, long):
    t = np.arange(int(long * RATE)) / RATE; x = sum(np.sin(2 * np.pi * hz(n) * t + p) + .5 * np.sin(2 * np.pi * hz(n) * 1.003 * t) for p, n in enumerate(notes))
    return band(x, high=700) * np.sin(np.pi * np.clip(t / long, 0, 1)) ** 0.8 / len(notes)


starts = {n: s for n, s, _ in plan}
music = np.zeros((N, 2))
for b in range(int(LENGTH / BAR) + 1):
    t0 = b * BAR; chord = CHORDS[b % 4]
    if t0 >= LENGTH - 2.2: break
    wait = starts["hang"] + 7 < t0 < starts["promise"] - 1          # the long wait: one note a bar, nothing else
    bright = t0 > starts["fixes"] - 1
    add(music, pad(chord[:3], BAR * 1.35), t0, .10 if not wait else .13)
    if t0 > 1: add(music, bar_note(chord[0] - 12 if chord[0] > 50 else chord[0], 2.2), t0, .32)
    for i in range(8):
        if wait and i: continue
        if t0 < 2 and i % 2: continue
        n = chord[SHAPE[i]] + (12 if bright and i in (3, 6) else 0)
        add(music, bar_note(n), t0 + i * BEAT / 2 + float(rng.normal(0, .004)) + .005, (.17 if i % 4 == 0 else .11) * (1.1 if bright else 1), .25 * (-1) ** i)
    if bright and b % 2 == 0: add(music, bar_note(chord[3] + 12, 2.5), t0 + BEAT * 3, .09, .3)
add(music, sum(bar_note(n, 3) for n in (48, 60, 64, 67, 72)), max(starts["end"] + 7.66, 0), .12)   # the last word lands on C
echo = band(music, 250, 3500)                                                                        # a small room
for ms, g in ((31, .20), (47, .16), (73, .12), (113, .09), (167, .06)):
    d = int(ms / 1000 * RATE); music[d:] += echo[:-d, ::-1] * g
fade = np.ones(N); k = int(2.2 * RATE); fade[-k:] = np.linspace(1, 0, k) ** 1.5; fade[: int(.4 * RATE)] = np.linspace(0, 1, int(.4 * RATE)); music *= fade[:, None]

# ---- the bed steps back while somebody is speaking ----
level = sosfilt(butter(1, 3, "low", fs=RATE, output="sos"), spoken); level = np.clip(level / (np.percentile(level[level > 1e-4], 60) + 1e-9), 0, 1)
duck = 1 - .68 * level
rms = lambda x: np.sqrt(np.mean(x[np.abs(x).max(axis=1) > 1e-3] ** 2))
music *= rms(voice) / rms(music) * 10 ** (-17 / 20)
mix = voice + effects * (rms(voice) * 4.6) * (1 - .45 * level)[:, None] + music * duck[:, None]
mix = np.tanh(mix / np.abs(mix).max() * 1.8) * .8

raw = FILM / "out/mix.wav"; raw.parent.mkdir(exist_ok=True)
with wave.open(str(raw), "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((mix * 32767).astype("<i2").tobytes())
probe = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(raw), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
m = json.loads(probe[probe.rindex("{"):])
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-af", f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true", "-ar", str(RATE), "-c:a", "pcm_s16le", str(FILM / "assets/sound.wav")], check=True)
for name, x in (("voice", voice), ("effects", effects * rms(voice) * 4.6), ("music under the voice", music * duck[:, None])): print(f"{name:24s} {20 * np.log10(rms(x)):6.1f} dB rms, peak {20 * np.log10(np.abs(x).max()):6.1f}")
print("before", m["input_i"], "LUFS; length", round(LENGTH, 2), "s")

# How clearly is each line heard? The voice should stand at least 10 dB above everything else.
rest = (mix - voice * float((voice * mix).sum() / (voice * voice).sum())).mean(1); clean = voice.mean(1) * float((voice * mix).sum() / (voice * voice).sum())
for name, start, long in plan:
    a, b = int(start * RATE), int((start + long) * RATE); s = spoken[a:b] > .01
    print(f"{name:8s} voice {10 * np.log10((clean[a:b][s] ** 2).sum() / (rest[a:b][s] ** 2).sum()):5.1f} dB above the rest")
