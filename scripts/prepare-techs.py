"""Build the Guitar-TECHS DI bank. Python 3 + numpy, scipy, soundfile, ffmpeg.
Pass a directory containing the four original ZIPs from doi:10.5281/zenodo.14963133.
Each pack is a sequence of independent mono MP3s with byte offsets in the manifest.
"""
import hashlib, io, json, subprocess, sys, zipfile
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import soundfile as sf
from scipy import signal

SR = 48000
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/hq/samples/guitar-dist/techs1'
HASHES = {
    'P1_singlenotes': 'ca0c4674dde3805574685a313f7c39eb',
    'P2_singlenotes': '40fbf03d8b04bb2cf42df20f36dc2254',
    'P1_techniques': '18634a41a6db5a8de10d07eb3122a872',
    'P2_techniques': 'f4189251ce50be25f06a173b2c2bba00',
}
def recording(directory, name):
    path = directory / (name + '.zip')
    with path.open('rb') as f:
        if hashlib.file_digest(f, 'md5').hexdigest() != HASHES[name]:
            raise ValueError('Unexpected archive: ' + name)
    suffix = 'allsinglenotes' if 'single' in name else 'PalmMute'
    with zipfile.ZipFile(path) as z:
        raw = z.read(f'{name}/audio/directinput/directinput_{suffix}.wav')
    audio, rate = sf.read(io.BytesIO(raw), dtype='float32', always_2d=True)
    assert rate == SR
    return signal.sosfilt(signal.butter(2, 35, 'highpass', fs=SR, output='sos'), audio[:,0])

def cut(x, i, muted):
    # Four-second slots. Locate the pick in the audio, independent of MIDI tracking errors.
    origin = max(0, i*4*SR - SR//4)
    y = x[origin:i*4*SR+SR//3]
    power = np.mean(y[:len(y)//96*96].reshape(-1,96)**2, axis=1)
    start = int(np.argmax(power > power.max() * .065))
    pick = origin + max(0, start*96 - 240)
    y = x[pick:pick+int(SR*(.64 if muted else 2.25))].copy()
    y[-2400:] *= np.linspace(1,0,2400)
    return y

def pitch(y, key, muted):
    # Estimate string tuning from several partials, avoiding the initial pick transient.
    x = y[960:7200] if muted else y[2600:21000]
    spectrum = abs(np.fft.rfft(x*np.hanning(len(x)), n=65536))
    cents = np.arange(-200,201)
    freq = 440*2**((key-69+cents/100)/12)
    score = sum(np.interp(freq*h*65536/SR, np.arange(len(spectrum)), spectrum)/h for h in range(1,6))
    return int(cents[score.argmax()])

def encode(args):
    name, i, y = args
    player = int(name[1])
    muted = 'techniques' in name
    # Player 2 omitted open strings A, D, G and B during the mute pass.
    # Map the 134 actual slots instead of shifting every subsequent pitch.
    slot = i + sum(i >= k for k in (23,45,67,89)) if name == 'P2_techniques' else i
    string, fret = 6-slot//23, slot%23
    key = [0,64,59,55,50,45,40][string]+fret
    cents = pitch(y, key, muted)
    rms = np.sqrt(np.mean(y[960:7200 if muted else 12000]**2))
    if abs(cents) > (85 if muted else 55) or rms < .0003:
        print('Excluded',name,i,key,cents,round(rms,5),flush=True)
        return None
    y *= min((.075 if muted else .065)/rms,.9/np.max(abs(y)))
    data = subprocess.run(['ffmpeg','-loglevel','error','-f','f32le','-ar',str(SR),'-ac','1','-i','pipe:0',
                           '-c:a','libmp3lame','-b:a','80k','-f','mp3','pipe:1'],
                          input=y.astype('<f4').tobytes(),capture_output=True,check=True).stdout
    entry = dict(note=str(key),keycenter=key,string=string,tune=cents,articulation='palm' if muted else 'sustain',
                 dynamic='mf',rr=player,dur=len(y)/SR,peak=round(float(np.max(abs(y))),5),rms=round(float(np.sqrt(np.mean(y[960:7200 if muted else 12000]**2))),6))
    return f's{string}-{fret//6}',entry,data

def main(directory):
    packs, entries = {}, []
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for name in HASHES:
            x = recording(directory,name)
            print(name,len(x)/SR,flush=True)
            jobs = ((name,i,cut(x,i,'techniques' in name)) for i in range(len(x)//(4*SR)))
            for result in pool.map(encode,jobs):
                if not result: continue
                pack,entry,data = result
                blob = packs.setdefault(pack,bytearray())
                entry['file'] = f'techs1/{pack}.bin#{len(blob)}:{len(data)}'
                blob.extend(data)
                entries.append(entry)
    # Player 2's fifth-string D3 starts on C# for about 200 ms, then jumps in level.
    # Use the same player's stable open D3, keeping both round robins and pack offsets.
    def d3(string):
        return next(e for e in entries if e['string'] == string and e['keycenter'] == 50
                    and e['articulation'] == 'sustain' and e['rr'] == 2)
    target, replacement = d3(5), d3(4)
    target.update(replacement, string=5)
    for pack, data in packs.items():
        (OUT/(pack+'.bin')).write_bytes(data)
    manifest = dict(set='guitar-dist',kind='guitar',sampleRate=SR,keyStep=1,mfRms=.065,
                    source='Guitar-TECHS, CC BY 4.0, doi:10.5281/zenodo.14963133',samples=entries)
    (OUT/'manifest.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')
    print(len(entries),'samples')

if __name__ == '__main__':
    main(Path(sys.argv[1]))
