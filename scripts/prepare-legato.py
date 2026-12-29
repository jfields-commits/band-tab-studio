"""Build the legato1 transitions from EG-IPT's HB-bridge/DI directory.
Run with that directory as the argument. Requires Python, scipy, numpy and ffmpeg.
See public/hq/samples/guitar-dist/legato1/CREDITS.txt for attribution.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[1]
SR = 48000
# Take, contact offset (frames after resampling to 48 kHz), measured landing pitch.
CUTS = {
    'hammer-on': [
        ('14-20', 26736, 48.96), ('13-68', 28848, 52.0), ('13-06', 26256, 55.04),
        ('14-70', 26160, 58.0), ('16-54', 24048, 61.08), ('14-106', 25200, 64.12),
        ('16-96', 24528, 68.21), ('16-212', 22704, 71.04), ('16-238', 21360, 76.17),
    ],
    'pull-off': [
        ('13-58', 22608, 49.08), ('13-72', 21456, 50.96), ('14-52', 23952, 53.04),
        ('13-30', 24240, 56.12), ('17-08', 22416, 60.04), ('17-58', 22032, 68.0),
        ('17-72', 22128, 69.92), ('18-68', 21264, 75.04), ('18-80', 21936, 77.04),
    ],
}


def build(directory):
    pack = bytearray()
    index = {}
    for technique, cuts in CUTS.items():
        index[technique] = []
        for take, start, pitch in cuts:
            path, = (directory / technique).glob(f'HB-bridge_{technique}_{take}_?s_DI.wav')
            sr, data = wavfile.read(path)
            assert sr == 96000 and data.ndim == 1 and data.dtype == np.int32
            mono = signal.resample_poly(data.astype(float) / 2**31, 1, 2)
            filtered = signal.sosfilt(signal.butter(2, 35, 'highpass', fs=SR, output='sos'), mono)
            x = filtered[start:start + 7200].copy()
            x *= min(.065 / np.std(x[480:4900]), .85 / np.max(np.abs(x)))
            x[:48] *= np.linspace(0, 1, 48)
            x[-960:] *= np.linspace(1, 0, 960)
            mp3 = subprocess.run([
                'ffmpeg', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1',
                '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '112k', '-f', 'mp3', 'pipe:1',
            ], input=x.astype('<f4').tobytes(), capture_output=True, check=True).stdout
            index[technique].append({'pitch': pitch, 'file': f'legato1/contact.bin#{len(pack)}:{len(mp3)}'})
            pack.extend(mp3)
    (ROOT / 'public/hq/samples/guitar-dist/legato1/contact.bin').write_bytes(pack)
    (ROOT / 'src/hq/legato.json').write_text(json.dumps(index, indent=2) + '\n')


if __name__ == '__main__':
    build(Path(sys.argv[1]))
