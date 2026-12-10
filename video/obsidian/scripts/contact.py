from PIL import Image,ImageDraw
from pathlib import Path
root=Path(__file__).resolve().parents[1]
frames=[120,320,440,680,860,1000,1180,1390,1490,1740,2060,2210,2430,2570,2760,3000]
out=Image.new('RGB',(1920,4*300),'#151515');d=ImageDraw.Draw(out)
for i,f in enumerate(frames):
 im=Image.open(root/'qa-frames'/f'{f}.png').convert('RGB').resize((480,270))
 x=i%4*480;y=i//4*300;out.paste(im,(x,y));d.text((x+12,y+276),f'FRAME {f}  /  {f/60:.2f}s',fill='#b3b3b8')
out.save(root/'qa-contact-sheet.png')
