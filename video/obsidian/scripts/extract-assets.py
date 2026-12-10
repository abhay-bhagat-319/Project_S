"""Reproducible, native-resolution crops of supplied synthetic demo captures.
Coordinates are in the 540×1200 review coordinate system; no UI is invented.
"""
from pathlib import Path
from PIL import Image
import subprocess,json,os,tempfile
root=Path(__file__).resolve().parents[1];sources=root.parent/'project-s-orbit/assets';dest=root/'public/app';dest.mkdir(exist_ok=True)
manifest={}
def crop(name,source,rect):
 im=Image.open(source).convert('RGBA');s=im.width/540
 box=tuple(round(v*s) for v in rect);out=im.crop(box);out.save(dest/(name+'.png'))
 manifest[name]={'source':str(source.relative_to(root.parent.parent)) if source.is_relative_to(root.parent.parent) else '07_timetable_export.mp4 @ 8s','boxNative':box,'pixels':out.size}
 return out
ss=sources/'screenshots'
crop('jesse-avatar',ss/'03_dashboard_profile.png',(54,173,159,278))
crop('id-front',ss/'05_id_card_front.png',(19,409,521,726))
crop('id-back',ss/'06_id_card_back.png',(19,409,521,726))
crop('export-horizontal',ss/'10b_timetable_export_modal.png',(44,514,496,710))
crop('timetable-screen',ss/'10_timetable_grid.png',(0,34,540,1175))
# Reuse the real fingerprint silhouette, converting its dark background to alpha.
im=Image.open(ss/'02_lock_screen.png').convert('RGBA');im.thumbnail((540,1200));im.save(dest/'lock-review.png')
# Glyph at the bottom of the lock screen. Threshold only the white icon, not labels.
im=Image.open(ss/'02_lock_screen.png').convert('RGBA').crop((476,1982,604,2112))
import numpy as np
arr=np.array(im);lum=arr[:,:,:3].min(axis=2);arr[:,:,:3]=255;arr[:,:,3]=np.clip((lum.astype(float)-25)*255/210,0,255).astype('uint8');Image.fromarray(arr).save(dest/'fingerprint.png')
ff=os.environ.get('FFMPEG')
if not ff:
 import imageio_ffmpeg
 ff=imageio_ffmpeg.get_ffmpeg_exe()
with tempfile.TemporaryDirectory() as t:
 p=Path(t)/'vertical.png';subprocess.run([ff,'-v','error','-ss','8','-i',str(sources/'recordings/07_timetable_export.mp4'),'-frames:v','1','-y',str(p)],check=True)
 crop('export-vertical',p,(44,362,496,862))
(dest/'lock-review.png').unlink() # review helper is not a production asset
(dest/'provenance.json').write_text(json.dumps(manifest,indent=2)+'\n')
print('Extracted real avatar, ID faces, export previews, timetable background and fingerprint.')
