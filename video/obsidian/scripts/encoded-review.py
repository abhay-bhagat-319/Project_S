"""Extract the 16 review frames from the published encoded picture."""
from pathlib import Path
import subprocess,io
from PIL import Image,ImageDraw
import imageio_ffmpeg
root=Path(__file__).resolve().parents[1]
frames=[120,320,440,680,860,1000,1180,1390,1490,1740,2060,2210,2430,2570,2760,3000]
expr='+'.join(f'eq(n,{f})' for f in frames)
p=root/'out/encoded-review';p.mkdir(parents=True,exist_ok=True)
subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-y','-i',str(root/'project_s_launch.mp4'),'-vf',f"select='{expr}'",'-fps_mode','passthrough',str(p/'%02d.png')],check=True)
sheet=Image.new('RGB',(1920,1200),'#151515');d=ImageDraw.Draw(sheet)
for i,f in enumerate(frames):
 im=Image.open(p/f'{i+1:02d}.png').convert('RGB').resize((480,270));x=i%4*480;y=i//4*300;sheet.paste(im,(x,y));d.text((x+12,y+276),f'FRAME {f} / {f/60:.2f}s — ENCODED',fill='#b3b3b8')
sheet.save(root/'visual-review.jpg',quality=95)
