"""Assemble master segments, verify black range, mux audio, publish copies."""
from pathlib import Path
import subprocess, os, shutil, json
import numpy as np
root=Path(__file__).resolve().parents[1];out=root/'out'
ff=os.environ.get('FFMPEG')
if not ff:
 import imageio_ffmpeg
 ff=imageio_ffmpeg.get_ffmpeg_exe()
def run(args):return subprocess.run([ff,'-v','error','-y',*map(str,args)],check=True,capture_output=True)
silent=out/'project_s_launch_silent.mp4'
parts=[out/'master_0_1589.mp4',out/'master_1590_3179.mp4']
raw=silent
if all(p.exists() for p in parts):
 raw=out/'picture-assembled.mp4'
 (out/'concat.txt').write_text(''.join(f"file '{p.resolve()}'\n" for p in parts))
 run(['-f','concat','-safe','0','-i',out/'concat.txt','-map','0:v:0','-c','copy',raw])
assert raw.exists(),'Render master (full or two halves) first.'
# The authored final frame is pure black. Use it as an objective output-range gate.
last=run(['-i',raw,'-vf',"select='eq(n,3179)'",'-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-']).stdout
black=np.frombuffer(last,dtype=np.uint8);assert black.size>0
raised=14<=float(black.mean())<=19
assert raised or black.max()<=2,('Unexpected end-frame exposure',black.min(),black.max())
publish=out/'picture-publish.mp4'
if raised:
 # Compatibility correction for the initial in-flight intermediate encodes:
 # range=limited was applied twice. Invert only that second transfer in YUV.
 # Current render.mjs avoids the extra transfer; future encodes skip this branch.
 filt="lutyuv=y='clip((val-16)*255/219,16,235)':u='clip((val-128)*255/224+128,16,240)':v='clip((val-128)*255/224+128,16,240)'"
 run(['-i',raw,'-an','-vf',filt,'-c:v','libx264','-crf','15','-preset','fast','-profile:v','high','-pix_fmt','yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',publish])
else:
 run(['-i',raw,'-map','0:v:0','-c','copy','-movflags','+faststart',publish])
grade={'doubleRangeCorrectionApplied':bool(raised),'inputEndFrameMeanRGB':float(black.mean()),'outputRange':'tv / bt709','correction':'inverse second full-to-limited transfer' if raised else 'not needed'}
(out/'range-grade.json').write_text(json.dumps(grade,indent=2)+'\n')
os.replace(publish,silent)
run(['-i',silent,'-i',out/'soundtrack.wav','-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','256k','-ar','48000','-t','53','-movflags','+faststart',out/'project_s_launch.mp4'])
for name in ['project_s_launch.mp4','project_s_launch_silent.mp4']:
 shutil.copy2(out/name,root/name)
print('Published:',root/'project_s_launch.mp4')
print('Silent:',root/'project_s_launch_silent.mp4')
print('Range gate:',grade)
