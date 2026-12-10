"""Generate an original 128 BPM instrumental soundtrack, without external assets."""
import wave
import numpy as np
from pathlib import Path

SR = 44100
DURATION = 30
BEAT = 60 / 128
rng = np.random.default_rng(77)
audio = np.zeros((DURATION * SR, 2), dtype=np.float64)

def add(start, signal, level=1, pan=0):
    i = int(start * SR)
    if i < 0: return
    n = min(len(signal), len(audio) - i)
    if n > 0:
        audio[i:i+n, 0] += signal[:n] * level * (1 - pan * .45)
        audio[i:i+n, 1] += signal[:n] * level * (1 + pan * .45)

def kick():
    t = np.arange(int(.35*SR))/SR
    phase = 2*np.pi*(47*t + 95*.035*(1-np.exp(-t/.035)))
    return np.sin(phase)*np.exp(-t*13) + .18*rng.standard_normal(len(t))*np.exp(-t*120)

def hat(open_hat=False):
    t = np.arange(int((.19 if open_hat else .07)*SR))/SR
    noise = rng.standard_normal(len(t)); high = noise - np.r_[0, noise[:-1]]*.8
    return high*np.exp(-t*(24 if open_hat else 70))

def synth(freq, length, kind='pluck'):
    t = np.arange(int(length*SR))/SR
    if kind == 'pluck':
        env = np.exp(-t*5) * np.minimum(1, t*150)
        return (np.sin(2*np.pi*freq*t) + .35*np.sin(2*np.pi*freq*2*t) + .12*np.sin(2*np.pi*freq*3*t))*env
    env = np.minimum(1, t*2) * np.minimum(1, (length-t)*2)
    return (np.sin(2*np.pi*freq*t) + .25*np.sin(2*np.pi*freq*1.003*t) + .12*np.sin(2*np.pi*freq*2*t))*env

# Four-bar harmonic loop; layered arpeggios and warm pads.
chords = [[110,130.81,164.81,220], [87.31,130.81,174.61,220], [98,123.47,146.83,196], [82.41,123.47,164.81,196]]
for bar in range(16):
    start = bar*4*BEAT
    chord = chords[bar % 4]
    for j, f in enumerate(chord[:3]):
        add(start, synth(f, 4*BEAT, 'pad'), .035, (j-1)*.7)
    for step in range(8):
        at = start + step*BEAT/2
        f = chord[[0,2,3,2,1,2,3,2][step]] * (2 if bar >= 4 else 1)
        add(at, synth(f, .27), .047 if bar < 12 else .035, (-1 if step%2 else 1)*.65)
        if bar < 13:
            add(at, hat(step%4==3), .018 if step%2 else .026, (-1 if step%2 else 1)*.5)
    if bar < 13:
        for beat in range(4):
            add(start+beat*BEAT, kick(), .23 if beat in (0,2) else .18)
            if beat in (1,3):
                t = np.arange(int(.16*SR))/SR
                snare = rng.standard_normal(len(t))*np.exp(-t*24) + .35*np.sin(2*np.pi*180*t)*np.exp(-t*20)
                add(start+beat*BEAT, snare, .06)
# Short transition risers and impact accents at scene changes.
for end in [3.75, 7.5, 11.25, 15, 18.75, 22.5]:
    dur = .36
    t = np.arange(int(dur*SR))/SR
    noise = rng.standard_normal(len(t)); high = noise - np.r_[0,noise[:-1]]*.65
    add(end-dur, high*(t/dur)**2, .025, .3)
    t2 = np.arange(int(.5*SR))/SR
    add(end, np.sin(2*np.pi*(85*t2+30*.04*(1-np.exp(-t2/.04))))*np.exp(-t2*8), .22)
# Smooth fade at both ends; soft limiting protects headroom.
t = np.arange(len(audio))/SR
fade = np.minimum(1,t/.12)*np.minimum(1,(DURATION-t)/1.3)
audio = np.tanh(audio*1.25)*fade[:,None]
pcm = np.int16(np.clip(audio,-1,1)*32767)
out = Path(__file__).parent / 'out' / 'score.wav'
out.parent.mkdir(exist_ok=True)
with wave.open(str(out), 'wb') as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
print('Generated', out)
