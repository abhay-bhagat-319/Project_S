"""Decode precisely selected takes for deterministic browser rendering."""
from pathlib import Path
import subprocess, json, os
ROOT=Path(__file__).resolve().parent
SHOTS=[
 dict(id='login',clip='01_initial_login',start=0,duration=6,label='DIRECT TO IISERB',title='Sign in once.',sub='Your institute login. No Project_S backend.'),
 dict(id='biometric',clip='02_biometric_unlock',start=0,duration=6,label='BIOMETRIC UNLOCK',title='Then, just a touch.',sub='Faster access after your initial sign-in.'),
 dict(id='dashboard',clip='03_dashboard_digital_id',start=0,duration=3,label='YOUR SEMESTER',title='The bigger picture.',sub='Profile. Progress. Everything in reach.'),
 dict(id='id',clip='03_dashboard_digital_id',start=3,duration=9,label='DIGITAL STUDENT ID',title='A new perspective.',sub='Flip it. Personalize it. Keep it close.'),
 dict(id='attendance',clip='04_attendance_history_whatif',start=6,duration=10,label='ATTENDANCE, WITH FORESIGHT',title='Know before you miss.',sub='Try attended and missed classes before you decide.',crop=[27,243,486,586,36]),
 dict(id='buffer',clip='05_attendance_admin_buffer',start=3,duration=7,label='THE OPTIONAL +3 BUFFER',title='See the other scenario.',sub='An administrative estimate. Not guaranteed eligibility.'),
 dict(id='courses',clip='06_courses_details_marks',start=0,duration=10,label='COURSES + MARKS',title='Beyond the course code.',sub='Syllabus, objectives and uploaded scores.'),
 dict(id='timetable',clip='07_timetable_export',start=0,duration=10,label='YOUR WEEK, ORGANIZED',title='Make room for what’s next.',sub='Browse your days. Export your timetable.'),
 dict(id='reports',clip='08_schedules_reports',start=0,duration=15,label='SCHEDULES + GRADE REPORTS',title='Dates. Documents. Done.',sub='Keep downloaded reports available offline.'),
 dict(id='portal',clip='09_portal_settings_update',start=0,duration=3,label='THE OFFICIAL PORTAL',title='Still connected.',sub='Open Shiksha directly inside the app.'),
 dict(id='updates',clip='09_portal_settings_update',start=12.2,duration=6,label='BUILT TO KEEP IMPROVING',title='Keep moving forward.',sub='Updates checked and downloaded in the app. Demo version shown.'),
 dict(id='end',duration=6,label='',title='',sub='')]
(ROOT/'shots.json').write_text(json.dumps(SHOTS,indent=2))
ff=os.environ.get('FFMPEG','ffmpeg')
for s in SHOTS:
 if 'clip' not in s: continue
 p=ROOT/'out'/s['id'];p.mkdir(parents=True,exist_ok=True)
 subprocess.run([ff,'-v','error','-y','-ss',str(s['start']),'-i',str(ROOT/'assets'/'recordings'/(s['clip']+'.mp4')),'-t',str(s['duration']),'-vf','fps=30,scale=540:1200','-q:v','2',str(p/'%04d.jpg')],check=True)
 print(s['id'],flush=True)
