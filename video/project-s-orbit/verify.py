"""Validate shot coverage and decode the entire published stream."""
from pathlib import Path
import json, os, subprocess
root=Path(__file__).resolve().parent
shots=json.loads((root/'shots.json').read_text())
assert sum(s['duration'] for s in shots)==91
assert len({s['id'] for s in shots})==len(shots)
for s in shots:
 if 'clip' not in s: continue
 frames=list((root/'out'/s['id']).glob('*.jpg'))
 assert len(frames)==round(s['duration']*30),(s['id'],len(frames))
 assert (root/'out'/s['id']/'0001.jpg').exists()
 assert (root/'out'/s['id']/f"{round(s['duration']*30):04}.jpg").exists()
card=next(s for s in shots if s['id']=='attendance')['crop']
x,y,w,h,r=card
assert 0<r<min(w,h)/2 and x+w<=540 and y+h<=1200
p=subprocess.run([os.environ.get('FFMPEG','ffmpeg'),'-hide_banner','-i',str(root/'project-s-orbit.mp4'),'-f','null','-'],capture_output=True,text=True)
assert p.returncode==0,p.stderr
assert 'Audio:' not in p.stderr
assert '1920x1080' in p.stderr and '30 fps' in p.stderr
assert 'frame= 2730' in p.stderr,p.stderr[-1000:]
print('PASS: 91 seconds, 2730 frames, 1080p30, no audio, full decode, source coverage')
