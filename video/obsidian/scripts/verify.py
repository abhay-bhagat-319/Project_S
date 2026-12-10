"""Verify final stream properties, decode health, loudness and black end frame."""
from pathlib import Path
import subprocess,json,os,re
import numpy as np
root=Path(__file__).resolve().parents[1];out=root/'out'
ff=os.environ.get('FFMPEG')
if not ff:
 import imageio_ffmpeg
 ff=imageio_ffmpeg.get_ffmpeg_exe()
probe=Path(os.environ.get('FFPROBE',root.parent/'node_modules/@remotion/compositor-linux-x64-gnu/ffprobe'))
def run(args):return subprocess.run(list(map(str,args)),capture_output=True,check=True)
report={'render':'ProjectSObsidian','ui':'source-matched vector UI with actual-app cropped assets (fidelity v2)','files':{}}
if (out/'range-grade.json').exists(): report['pictureRangeGrade']=json.loads((out/'range-grade.json').read_text())
for name,audio in [('project_s_launch.mp4',True),('project_s_launch_silent.mp4',False)]:
 path=root/name
 data=json.loads(run([probe,'-v','error','-show_streams','-show_format','-of','json',path]).stdout)
 video=next(s for s in data['streams'] if s['codec_type']=='video');aud=[s for s in data['streams'] if s['codec_type']=='audio']
 assert video['width']==1920 and video['height']==1080
 assert video['r_frame_rate']=='60/1' and video['nb_frames']=='3180'
 assert video['codec_name']=='h264' and video['profile'] in ('High','100') and video['pix_fmt']=='yuv420p'
 assert video.get('color_range')=='tv' and video.get('color_space')=='bt709'
 assert abs(float(data['format']['duration'])-53)<.04
 assert bool(aud)==audio
 decode=run([ff,'-v','error','-i',path,'-f','null','-'])
 assert not decode.stderr,decode.stderr
 # Faststart: metadata precedes first media chunk.
 head=path.read_bytes();assert head.find(b'moov')<head.find(b'mdat')
 last=run([ff,'-v','error','-i',path,'-vf',"select='eq(n,3179)'",'-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-']).stdout
 end=np.frombuffer(last,dtype=np.uint8);assert end.size==1920*1080*3
 assert end.max()<=2,int(end.max())
 record={'duration':float(data['format']['duration']),'frames':3180,'fps':60,'resolution':'1920×1080','codec':'H.264 High','pixelFormat':'yuv420p','range':'limited / bt709','audio':audio,'bytes':path.stat().st_size,'fullDecode':'pass','faststart':True,'lastFrameMaxRGB':int(end.max())}
 if audio:
  result=run([ff,'-hide_banner','-i',path,'-af','loudnorm=I=-14:TP=-2:LRA=7:print_format=json','-vn','-f','null','-'])
  stats=json.loads(re.findall(rb'\{[^{}]+\}',result.stderr)[-1]);record['loudnessLUFS']=float(stats['input_i']);record['truePeakDBTP']=float(stats['input_tp'])
  assert -15<record['loudnessLUFS']<-13
  assert record['truePeakDBTP']<-.8
 report['files'][name]=record
(root/'verification.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
