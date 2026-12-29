"""Build the optional mono footstep bank from isolated walking WAVs.

python tools/footsteps.py .cache/audio99
Requires numpy, scipy and ffmpeg. The game includes the encoded result.
"""
from pathlib import Path
import subprocess
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

RATE = 32000
SLOT = round(0.4 * RATE)
# Start of each heel contact, in seconds. Preserve the following toe and scuff.
TAKES = {
    "asphalt": [0.315, 1.76, 3.157, 4.544],
    "slab": [0.777, 2.034, 3.195, 4.519],
    "stone": [0.202, 1.302, 2.343, 4.505],
    "wood": [0.165, 1.23, 2.36, 3.384],
    "gravel": [1.304, 2.29, 4.245, 5.366],
    "wet": [0.218, 1.854, 3.408, 4.978],
}


def contact(wave, pos):
    x = wave[round(pos * RATE):round((pos + 0.36) * RATE)]
    # Align transients across the whole bank. Leave quiet guards around each
    # slot for encoder delay and a short tail in case the foot lifts early.
    blocks = np.sqrt(np.mean(x.reshape(-1, RATE // 1000) ** 2, axis=1))
    first = np.flatnonzero(blocks > blocks.max() * 0.105)[0]
    i = max(0, first - 5) * (RATE // 1000)
    part = x[i:i + round(0.323 * RATE)].copy()
    part[:128] *= np.linspace(0, 1, 128)
    n = min(len(part), round(0.083 * RATE))
    part[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    slot = np.zeros(SLOT)
    slot[round(0.031 * RATE):round(0.031 * RATE) + len(part)] = part
    return slot


def balance(x):
    # Give bass-rich wood a little more headroom than bright stone or gravel.
    bright = signal.sosfilt(signal.butter(2, 1300, fs=RATE, btype="high", output="sos"), x)
    energy = np.sqrt(np.mean(x*x + 1.9 * bright*bright))
    return x * min(0.065 / energy, 0.82 / np.max(np.abs(x)))


def build(folder):
    bank = []
    for key, times in TAKES.items():
        r, raw = wavfile.read(folder / (key + ".wav"))
        assert raw.dtype == np.int16
        x = raw.astype(float) / 32768
        if x.ndim > 1:
            x = x.mean(axis=1)
        x = signal.resample_poly(x, RATE, r)
        x = signal.sosfiltfilt(signal.butter(3, [67, 12800], fs=RATE, btype="band", output="sos"), x)
        for i, time in enumerate(times):
            y = balance(contact(x, time))
            if key == "wood":
                # Keep the little scrape of the shoe over the plank resonance.
                y += np.roll(bank[i], 800) * 0.18
            bank.append(y)
    target = Path(__file__).resolve().parents[1] / "src" / "footsteps.mp3"
    samples = np.concatenate(bank).astype("<f4")
    assert len(samples) == 24 * SLOT
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1",
         "-i", "pipe:0", "-map_metadata", "-1", "-codec:a", "libmp3lame", "-q:a", "3", str(target)],
        input=samples.tobytes(), check=True
    )
    print(target.name, target.stat().st_size, "bytes")


if __name__ == "__main__":
    build(Path(sys.argv[1]))
