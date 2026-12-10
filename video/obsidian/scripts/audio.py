"""Seeded procedural sound design: warm low pad, damped clicks, filtered air.
No samples, speech or external sound assets. Normalize in two passes to -14 LUFS.
"""
from pathlib import Path
import numpy as np
import wave, json, subprocess, os, re
root=Path(__file__).resolve().parents[1];out=root/'out';out.mkdir(exist_ok=True)
manifest=json.loads((out/'audio-cues.json').read_text());sr=48000;duration=manifest['totalFrames']/manifest['fps'];N=round(duration*sr);t=np.arange(N,dtype=np.float64)/sr
rng=np.random.default_rng(91053)
fade=np.minimum(np.minimum(t/2.4,(duration-t)/2.4),1).clip(0,1)
# Warm harmonic pad, almost no upper spectrum; no melody or rhythmic bass line.
ambient=(.004*np.sin(2*np.pi*55*t)+.0015*np.sin(2*np.pi*82.4*t+.4)+.0007*np.sin(2*np.pi*110*t))*(.72+.12*np.sin(2*np.pi*.11*t))*fade
clicks=np.zeros(N);sweeps=np.zeros(N)
def place(target,sound,frame,gain):
 offset=round(frame/manifest['fps']*sr);n=min(len(sound),len(target)-offset)
 if n>0:target[offset:offset+n]+=sound[:n]*gain
for cue in manifest['cues']:
 if cue['type']=='click':
  x=np.arange(round(.075*sr))/sr;noise=np.convolve(rng.normal(size=len(x)),np.ones(23)/23,'same')
  sound=(.13*noise+.045*np.sin(2*np.pi*(210*x-310*x*x)))*np.exp(-x*88)*(1-np.exp(-x*1800))
  place(clicks,sound,cue['frame'],cue['gain'])
 elif cue['type']=='sweep':
  x=np.arange(round(.9*sr))/sr;noise=rng.normal(size=len(x));spectrum=np.fft.rfft(noise);hz=np.fft.rfftfreq(len(x),1/sr);spectrum*=np.exp(-(hz/1300)**4)*(1-np.exp(-(hz/170)**2));noise=np.fft.irfft(spectrum,n=len(x));env=np.sin(np.pi*np.arange(len(x))/len(x))**2
  sound=.032*noise*env
  place(sweeps,sound,cue['frame']-12,cue['gain'])
 else:
  x=np.arange(round(1.4*sr))/sr;sound=.012*np.sin(2*np.pi*(65*x-5*x*x))*np.exp(-x*3.4)*(1-np.exp(-x*40))
  place(sweeps,sound,cue['frame'],cue['gain'])
def write(p,signal):
 stereo=np.column_stack([signal,np.roll(signal,7)*.99]);stereo[:7,1]=signal[:7]
 with wave.open(str(p),'wb') as f:f.setnchannels(2);f.setsampwidth(2);f.setframerate(sr);f.writeframes((stereo.clip(-1,1)*32767).astype('<i2').tobytes())
for name,signal in [('ambient',ambient),('clicks',clicks),('sweeps',sweeps)]:write(out/(name+'.wav'),signal)
write(out/'sound-design-raw.wav',(ambient+clicks+sweeps)*fade)
ff=os.environ.get('FFMPEG','ffmpeg');raw=out/'sound-design-raw.wav'
p=subprocess.run([ff,'-hide_banner','-i',str(raw),'-af','loudnorm=I=-14:TP=-2:LRA=7:print_format=json','-f','null','-'],capture_output=True,text=True,check=True)
m=json.loads(re.findall(r'\{[^{}]+\}',p.stderr)[-1]);(out/'audio-analysis-pass1.json').write_text(json.dumps(m,indent=2))
flt=f"loudnorm=I=-14:TP=-2:LRA=7:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true:print_format=json"
p=subprocess.run([ff,'-v','info','-y','-i',str(raw),'-af',flt,'-ar',str(sr),'-c:a','pcm_s24le',str(out/'soundtrack.wav')],capture_output=True,text=True,check=True)
(out/'audio-analysis-pass2.txt').write_text(p.stderr)
print('Generated stereo soundtrack with',len(manifest['cues']),'cues; 48kHz; two-pass -14 LUFS / -2dBTP target.')
