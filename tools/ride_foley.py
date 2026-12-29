"""Prepare the optional ride sound bank from isolated chain, tire, wind and hub WAVs.

python tools/ride_foley.py .cache/audio98
The game ships with the bank already built. Editing it requires numpy, scipy and ffmpeg.
"""
from pathlib import Path
import subprocess
import sys

import numpy as np
from scipy import ndimage, signal
from scipy.io import wavfile

RATE = 32000
rng = np.random.default_rng(981)


def take(folder, name):
    rate, s = wavfile.read(folder / (name + ".wav"))
    assert s.dtype == np.int16
    x = s.astype("float64") / 32768
    if x.ndim > 1:
        x = x.mean(axis=1)
    return signal.resample_poly(x, RATE, rate)


def band(x, lower, upper):
    return signal.sosfiltfilt(signal.butter(3, [lower, upper], fs=RATE, btype="band", output="sos"), x)


def part(x, a, b):
    return x[round(a * RATE) : round(b * RATE)]


def smooth(x, span, strength):
    """Soften outliers before looping, without erasing fine mechanical details."""
    envelope = np.sqrt(np.maximum(1e-12, ndimage.uniform_filter1d(x * x, round(RATE * span))))
    return x / np.maximum(envelope, np.median(envelope) * 0.63) ** strength


def road_texture(x):
    # Keep the tyre's spectral envelope while suppressing isolated splashes
    # and distant pitched sounds. Retain a little irregular contact detail.
    power = signal.welch(x, RATE, nperseg=1024, average="median")[1]
    amplitude = np.sqrt(ndimage.gaussian_filter1d(power, 2.5))
    carrier = np.fft.rfft(rng.standard_normal(len(x)))
    tone = np.interp(np.fft.rfftfreq(len(x)), np.linspace(0, 0.5, len(amplitude)), amplitude)
    bed = np.fft.irfft(carrier * tone, n=len(x))
    # Very short stochastic variations as individual pieces of aggregate pass.
    modulation = ndimage.gaussian_filter1d(rng.standard_normal(len(x)), 27)
    bed *= 1 + 0.13 * modulation / np.std(modulation)
    return bed / np.std(bed) + 0.16 * x / np.std(x)


def loop(x, seconds):
    # Blend the tail into the beginning at constant power. Samples outside
    # the seam are unchanged. The low frequencies meet at the same phase.
    n = int(seconds * RATE)
    outside = len(x) - n
    assert 0 < outside < n
    u = np.linspace(0, np.pi / 2, outside)
    y = x[:n].copy()
    y[:outside] = x[:outside] * np.sin(u) + x[n:] * np.cos(u)
    return y


def ticks(x, count, positions, width, variation):
    # One turn of a repeating group of pawls or plank joints. Preserve
    # small variations in impact strength and the ring of the metal.
    y = np.zeros(RATE)
    for i in range(count):
        at = rng.choice(positions)
        click = part(x, at - width * 0.13, at + width * 0.87)
        click = click * signal.windows.tukey(len(click), 0.22)
        click = click / np.sqrt(np.mean(click**2))
        first = round(RATE * (i + rng.normal() * variation) / count)
        y[(first + np.arange(len(click))) % RATE] += click * rng.uniform(0.72, 1.13)
    return y


def gravel(tire):
    # Scattered stone contacts have no regular spacing. Keep these separate
    # from the longer swishes used for water on the road.
    sound = np.zeros(RATE * 2)
    for at in rng.uniform(0, len(sound), 275):
        center = rng.choice([4.6859, 3.3998, 3.5987, 5.1824, 5.0591, 8.1074])
        chunk = part(tire, center - 0.002, center + rng.uniform(0.006, 0.015))
        grain = chunk * signal.windows.tukey(len(chunk), 0.28)
        sound[(round(at) + np.arange(len(chunk))) % len(sound)] += grain * rng.uniform(0.13, 1)
    return band(np.tile(sound, 3), 290, 6800)[len(sound) : len(sound) * 2]


def pad(x):
    # Quarter-second cyclic handles keep MP3 encoder delay, resampling
    # and neighboring sounds clear of the loop on every supported decoder.
    peak = x / np.sqrt(np.mean(x**2))
    x = 0.90 * np.tanh(peak / 7.0)
    return np.pad(x, RATE // 4, mode="wrap")


def build(folder):
    chain, tire, wind, hub = (take(folder, name) for name in ("chain", "tire", "wind", "hub"))
    # Remove isolated knocks that would otherwise recur on every lap.
    roll = tire.copy()
    for left, right, src in [(5.73, 6.05, 8.35), (7.78, 8.23, 6.16), (9.57, 9.92, 6.25)]:
        a = part(roll, left, right)
        u = signal.windows.tukey(len(a), 0.31)
        a[:] = a * (1 - u) + part(tire, src, src + right - left) * u
    clatter = band(chain, 320, 12600)
    chain_bed = smooth(part(clatter, 4.11, 9.91), 0.026, 0.58)
    road = band(roll, 103, 11200) + 1.45 * band(roll, 134, 575)
    road = smooth(smooth(part(road, 5.36, 11.94), 0.018, 0.55), 0.27, 0.6)
    # Reduce microphone buffeting while preserving the long gusts.
    rush = band(wind, 88, 10100) + 0.57 * band(wind, 450, 8900)
    rush = smooth(smooth(part(rush, 0.70, 11.87), 0.063, 0.52), 0.54, 0.42)
    grit = smooth(part(band(tire, 580, 11600), 2.16, 4.65), 0.019, 0.72)
    # Three reference speeds keep the resonance of each pawl close to its
    # original pitch while its firing rate follows the wheel exactly.
    def pawls(rate):
        anchors = [3.043, 3.4605, 4.0439, 4.4621, 4.516, 5.0748, 5.386, 6.1772, 6.6405]
        row = ticks(hub, rate, anchors, 0.018, 0.009)
        return band(np.tile(row, 3), 680, 13000)[RATE : RATE * 2]

    joints = ticks(tire, 30, [7.9593, 4.6859, 3.5987, 5.0591], 0.029, 0.018)
    sounds = [
        loop(chain_bed, 5),
        loop(road_texture(road), 6),
        loop(rush, 10),
        loop(grit, 2),
        pawls(44),
        band(np.tile(joints, 3), 118, 1400)[RATE : RATE * 2],
        pawls(14),
        pawls(88),
        gravel(tire),
    ]
    samples = np.concatenate([pad(x) for x in sounds])
    assert len(samples) == RATE * 33.5
    target = Path(__file__).resolve().parents[1] / "src" / "ride-foley.mp3"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1",
         "-i", "pipe:0", "-map_metadata", "-1", "-c:a", "libmp3lame", "-q:a", "3", str(target)],
        input=samples.astype("<f4").tobytes(), check=True
    )
    print(f"{target.name}  {target.stat().st_size:,} bytes")


if __name__ == "__main__":
    build(Path(sys.argv[1]))
