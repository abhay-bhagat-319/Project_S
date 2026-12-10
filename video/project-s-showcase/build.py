#!/usr/bin/env python3
"""Render a silent Project_S product film from the supplied demo captures.

Requires Pillow and ffmpeg with libx264. Run from any directory:
  FFMPEG=/path/to/ffmpeg python3 build.py
Intermediate images/clips are stored under out/ (ignored by git).
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from pathlib import Path
import os, subprocess, math, shutil

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / 'assets'
OUT = ROOT / 'out'
OUT.mkdir(exist_ok=True)
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
S = 1.5
W,H = 1920,1080
FPS = 30
FONTPATH = ROOT / 'fonts' / 'SpaceGrotesk.ttf'

def font(size, bold=False):
    f = ImageFont.truetype(str(FONTPATH), round(size*S))
    f.set_variation_by_name('Bold' if bold else 'Medium')
    return f

def xy(box): return tuple(round(x*S) for x in box)
def txt(d, pos, text, size, fill, bold=False): d.text(xy(pos), text, font=font(size,bold), fill=fill, stroke_width=0)
def rr(d, box, radius, fill, outline=None, width=1): d.rounded_rectangle(xy(box), radius=round(radius*S), fill=fill, outline=outline, width=round(width*S))

def make_bg():
    # Radiant ink/blue canvas with subtle concentric geometry, retaining the earlier film's visual DNA.
    im=Image.new('RGB',(W,H)); p=im.load()
    for y in range(H):
        for x in range(W):
            a=math.exp(-(((x/W-.24)/.35)**2+((y/H-.48)/.55)**2)*2)
            b=math.exp(-(((x/W-.83)/.4)**2+((y/H-.1)/.6)**2)*2)
            p[x,y]=(int(8+13*a+3*b),int(10+12*a+4*b),int(20+48*a+20*b))
    d=ImageDraw.Draw(im,'RGBA')
    for r in [240,320,400,480,560]:
        d.ellipse(xy((250-r,360-r,250+r,360+r)),outline=(154,140,255,21),width=2)
    for x in range(0,1280,80): d.line(xy((x,0,x,720)),fill=(206,207,255,7),width=1)
    for y in range(0,720,80): d.line(xy((0,y,1280,y)),fill=(206,207,255,7),width=1)
    for x,y in [(72,118),(101,510),(465,83),(627,183),(1085,98),(1187,548),(997,612),(539,607),(1139,332)]:
        d.ellipse(xy((x,y,x+2,y+2)), fill=(200,205,255,110))
    d.line(xy((32,28,1248,28)), fill=(212,215,255,48), width=1)
    d.line(xy((32,692,1248,692)), fill=(212,215,255,48), width=1)
    txt(d,(34,38),'PROJECT_S   /   BUILT FOR IISER BHOPAL',11,(190,188,221,255),True)
    txt(d,(1044,38),'PRODUCT FILM   /   01',10,(190,188,221,255),True)
    txt(d,(34,671),'OPEN SOURCE  ·  OFFLINE-FIRST  ·  DIRECT SYNC',10,(166,166,193,255),True)
    txt(d,(1134,671),'DEMO DATA',10,(166,166,193,255),True)
    im.save(OUT/'background.png')

def make_phone():
    # Separate back, display and bezel layers; shadow and visible extruded metallic side give the phone real depth.
    im=Image.new('RGBA',xy((380,700)),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle(xy((34,22,343,694)),radius=round(37*S),fill=(0,0,0,100))
    shadow=im.filter(ImageFilter.GaussianBlur(18*S))
    im=Image.new('RGBA',im.size); d=ImageDraw.Draw(im)
    d.polygon([xy(p) for p in [(28,27),(45,12),(337,15),(354,34),(354,662),(337,684),(43,684),(28,671)]],fill='#4d4b5e')
    rr(d,(22,14,342,681),38,'#777789','#b8b9c8',2)
    rr(d,(26,18,337,677),35,'#171821','#0d0e15',2)
    rr(d,(31,24,332,672),30,'#090909')
    # side buttons
    rr(d,(338,166,344,234),3,'#c3c2cf'); rr(d,(338,265,344,303),3,'#9d9cae')
    shadow.alpha_composite(im)
    shadow.save(OUT/'phone.png')
    bezel=Image.new('RGBA',shadow.size); d=ImageDraw.Draw(bezel)
    # dark camera island and glass rim over the screenshot
    rr(d,(145,30,218,42),6,'#09090b')
    d.ellipse(xy((203,32,209,38)), fill='#343b58')
    d.rounded_rectangle(xy((31,24,332,672)),radius=round(30*S),outline=(180,180,215,70),width=2)
    bezel.save(OUT/'bezel.png')

# Each screenshot crop is normalized to the supplied 706×1568 captures.
scenes=[
 dict(label='01  /  INTRODUCTION',title=['YOUR CAMPUS.','IN YOUR POCKET.'],sub='Everything academic. One beautifully simple app.',shot='03_dashboard_profile.png',crop=(35,172,670,414),tag='PROJECT_S   /   IISER BHOPAL',dur=7),
 dict(label='02  /  ACCESS',title=['SKIP THE','WEBSITE ROUTINE.'],sub='Unlock with biometrics after your first sign-in.',shot='02_lock_screen.png',crop=(170,1270,535,1440),tag='DEVICE BIOMETRICS  ·  OPTIONAL',small='Requires a supported, enrolled device.',dur=8),
 dict(label='03  /  DASHBOARD',title=['YOUR SEMESTER.','AT A GLANCE.'],sub='Profile, progress and CPI / SPI—together.',shot='03_dashboard_profile.png',crop=(35,968,670,1370),tag='YOUR ACADEMIC SNAPSHOT',dur=8),
 dict(label='04  /  STUDENT ID',title=['YOUR ID.','IN YOUR POCKET.'],sub='Flip, customize and export a digital reference.',video='01_id_card_3d_flip.mp4',cropfile='05_id_card_front.png',crop=(24,532,682,948),tag='DIGITAL STUDENT ID',small='Digital reference copy · fictional demo data.',dur=10),
 dict(label='05  /  ATTENDANCE',title=['KNOW WHERE','YOU STAND.'],sub='Attendance, class history and 75% targets.',shot='11_attendance_overview.png',crop=(35,317,670,736),tag='ATTENDANCE  /  CLASS HISTORY',dur=8),
 dict(label='06  /  SIMULATOR',title=['WHAT IF YOU','MISS A CLASS?'],sub='Try attend / miss scenarios before you decide.',video='02_attendance_whatif_and_buffer.mp4',cropfile='12_attendance_buffer_simulator.png',crop=(36,923,670,1199),tag='LIVE WHAT-IF SIMULATOR',small='The optional +3 buffer is an estimate, not a guarantee.',dur=10),
 dict(label='07  /  COURSES',title=['YOUR COURSES.','THE FULL PICTURE.'],sub='Slots, credits, syllabi, instructors and SRS.',shot='14_courses_list.png',crop=(35,173,670,504),tag='COURSE DETAILS',dur=8),
 dict(label='08  /  ASSESSMENTS',title=['EVERY MARK.','RIGHT HERE.'],sub='Uploaded scores, organized by course.',shot='16_course_marks_modal.png',crop=(37,918,670,1410),tag='COURSE EVALUATION  /  MARKS',small='Marks appear when uploaded and synced.',dur=7),
 dict(label='09  /  TIMETABLE',title=['OWN YOUR','WEEK.'],sub='Your classes, organized. Export and share.',video='03_tabs_courses_timetable_walkthrough.mp4',start=2,clip=4,cropfile='10_timetable_grid.png',crop=(35,390,670,765),tag='PERSONAL TIMETABLE',dur=8),
 dict(label='10  /  SCHEDULES',title=['DATES THAT','MATTER.'],sub='Calendars, class schedules and exam dates.',shot='08_academic_schedules.png',crop=(28,263,678,685),tag='ACADEMIC SCHEDULES',dur=7),
 dict(label='11  /  REPORTS',title=['YOUR REPORTS.','READY OFFLINE.'],sub='Download grade reports once, open them later.',shot='09_reports_screen.png',crop=(28,184,678,530),tag='GRADE REPORTS  /  PDF',small='Downloaded reports are available offline.',dur=7),
 dict(label='12  /  PORTAL',title=['THE PORTAL.','STILL CLOSE.'],sub='Open Shiksha directly inside the app.',shot='17_shiksha_portal_webview.png',crop=(28,132,678,320),tag='BUILT-IN PORTAL',small='An internet connection is required.',dur=7),
 dict(label='13  /  UPDATES',title=['UP TO DATE.','WITHOUT THE HUNT.'],sub='Check for releases and download in the background.',shot='20_update_modal.png',crop=(37,788,670,1085),tag='IN-APP UPDATES',dur=7),
 dict(label='14  /  PRIVACY',title=['NO APP BACKEND.','NO ANALYTICS.'],sub='Sync directly with IISERB. Keep cached data local.',shot='18_settings_screen.png',crop=(35,218,670,485),tag='OPEN SOURCE  /  OFFLINE-FIRST',small='Sync, sign-in and updates require connectivity.',dur=9),
 dict(label='15  /  BUILT FOR YOU',title=['BUILT BY STUDENTS.','FOR STUDENTS.'],sub='Open source. Made for IISER Bhopal.',shot='19_credits_modal.png',crop=(35,711,670,958),tag='github.com/abhay-bhagat-319/Project_S',dur=8),
]

def make_copy(s, idx):
    im=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(im)
    txt(d,(675,126),s['label'],14,(176,167,255,255),True)
    d.line(xy((675,157,735,157)),fill=(144,122,255,255),width=round(3*S))
    y=181
    for line in s['title']:
        txt(d,(672,y),line,52,(250,250,253,255),True); y+=61
    txt(d,(676,y+17),s['sub'],21,(187,190,207,255))
    rr(d,(675,603,1215,641),19,(23,24,40,220),(105,95,167,180),1)
    txt(d,(692,611),s['tag'],13,(209,200,255,255),True)
    if s.get('small'): txt(d,(677,655),s['small'],11,(155,155,177,255))
    txt(d,(1195,53),f'{idx+1:02d}',16,(156,146,239,255),True)
    im.save(OUT/f'copy_{idx:02}.png')

def make_card(s, idx):
    # Lift a literal crop of the provided screen, rather than a redrawn imitation.
    img=Image.open(ASSETS/'screenshots'/(s.get('cropfile') or s['shot'])).convert('RGBA')
    x0,y0,x1,y1=s['crop']; w,h=img.size
    crop=img.crop((round(x0*w/706),round(y0*h/1568),round(x1*w/706),round(y1*h/1568)))
    maxw,maxh=round(500*S),round(225*S); crop.thumbnail((maxw,maxh),Image.Resampling.LANCZOS)
    canvas=Image.new('RGBA',(round(540*S),round(255*S))); shadow=Image.new('RGBA',canvas.size)
    sd=ImageDraw.Draw(shadow); rr(sd,(10,10,530,246),22,(0,0,0,130))
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(8*S)))
    d=ImageDraw.Draw(canvas); rr(d,(10,4,528,237),21,(28,28,38,250),(137,125,191,130),1)
    canvas.alpha_composite(crop,((canvas.width-crop.width)//2, round(12*S)+(round(213*S)-crop.height)//2))
    canvas.save(OUT/f'card_{idx:02}.png')

def run(cmd): subprocess.run([str(c) for c in cmd],check=True)

def build_scene(s, idx):
    d=s['dur']; screen = ASSETS/('recordings' if 'video' in s else 'screenshots')/(s.get('video') or s['shot'])
    # A slow floating device, with genuine video embedded for interactions, plus a separate feature element pulled into focus.
    # Input time and footage duration are aligned; short clips may be extended by their last frame only.
    inputs=[FFMPEG,'-hide_banner','-loglevel','error','-y','-loop','1','-framerate',FPS,'-i',OUT/'background.png',
            '-loop','1','-framerate',FPS,'-i',OUT/'phone.png']
    if 'video' in s:
        if 'start' in s: inputs+=['-ss',str(s['start']),'-t',str(s['clip'])]
        inputs+=['-i',screen]
    else: inputs+=['-loop','1','-framerate',FPS,'-i',screen]
    inputs+=['-loop','1','-framerate',FPS,'-i',OUT/'bezel.png','-loop','1','-framerate',FPS,'-i',OUT/f'copy_{idx:02}.png','-loop','1','-framerate',FPS,'-i',OUT/f'card_{idx:02}.png']
    # Device positioned left. Eased entrance in first half-second, soft ongoing hover.
    scale=lambda x: round(x*S)
    px,py=scale(165),scale(9)
    sx,sy=px+scale(33),py+scale(25)
    ease="max(0,1-t/0.65)*max(0,1-t/0.65)"
    live = idx == 5
    split = '[2:v]split=2[scr][livein];' if live else '[2:v]null[scr];'
    livefilter = f'[livein]crop=972:500:54:1380,scale={scale(490)}:{scale(200)}:flags=lanczos,format=rgba,fade=t=in:st=0.55:d=0.5:alpha=1[live];' if live else ''
    ending = (f"[e][card]overlay=x='{scale(665)}-110*max(0,1-(t-0.55)/0.7)*max(0,1-(t-0.55)/0.7)':y='{scale(365)}+3*sin(t*1.4)':shortest=1[carded];" + f"[carded][live]overlay=x='{scale(690)}-110*max(0,1-(t-0.55)/0.7)*max(0,1-(t-0.55)/0.7)':y='{scale(382)}+3*sin(t*1.4)':shortest=1" if live else f"[e][card]overlay=x='{scale(665)}-110*max(0,1-(t-0.55)/0.7)*max(0,1-(t-0.55)/0.7)':y='{scale(365)}+3*sin(t*1.4)':shortest=1")
    pad = f"tpad=stop_mode=clone:stop_duration={s['dur']}," if 'clip' in s else ''
    filt=(f"[0:v]format=rgba[bg];"
          f"[1:v]format=rgba[phone];" +
          split + livefilter + f"[scr]{pad}scale={scale(297)}:{scale(642)}:flags=lanczos,setsar=1,format=rgba[screen];"
          f"[3:v]format=rgba[bezel];[4:v]format=rgba,fade=t=in:st=0.12:d=0.48:alpha=1[copy];"
          f"[5:v]format=rgba,fade=t=in:st=0.55:d=0.5:alpha=1[card];"
          f"[bg][phone]overlay=x='{px}-100*{ease}':y='{py}+5*sin(t*1.1)':shortest=1[a];"
          f"[a][screen]overlay=x='{sx}-100*{ease}':y='{sy}+5*sin(t*1.1)':shortest=1[b];"
          f"[b][bezel]overlay=x='{px}-100*{ease}':y='{py}+5*sin(t*1.1)':shortest=1[c];"
          f"[c][copy]overlay=x='38*{ease}':y=0:shortest=1[e];"
          + ending + ',' +
          f"fade=t=in:st=0:d=0.22,fade=t=out:st={d-.22}:d=0.22,format=yuv420p[v]")
    run(inputs+['-filter_complex',filt,'-map','[v]','-an','-t',str(d),'-r',str(FPS),'-c:v','libx264','-preset','veryfast','-crf','18','-threads','3',OUT/f'scene_{idx:02}.mp4'])
    print(f'scene {idx+1}/{len(scenes)} rendered',flush=True)

if __name__=='__main__':
    import sys
    make_bg(); make_phone()
    for i,s in enumerate(scenes): make_copy(s,i); make_card(s,i)
    if '--preview' in sys.argv:
        for i in (1,3,5,13): build_scene(scenes[i],i)
    else:
        for i,s in enumerate(scenes): build_scene(s,i)
        manifest=OUT/'concat.txt'
        manifest.write_text(''.join("file '"+str(OUT/f'scene_{i:02}.mp4')+"'\n" for i in range(len(scenes))))
        run([FFMPEG,'-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',manifest,'-c','copy','-movflags','+faststart',OUT/'project-s-showcase.mp4'])
        print('DONE',OUT/'project-s-showcase.mp4',flush=True)
