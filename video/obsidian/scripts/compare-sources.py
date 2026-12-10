"""Pair untouched app captures with representative film frames for fidelity review."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageOps
root=Path(__file__).resolve().parents[1]
sources=root.parent/'project-s-orbit/assets/screenshots'
pairs=[('01_login_screen',320),('02_lock_screen',440),('03_dashboard_profile',680),('11_attendance_overview',860),('12_attendance_buffer_simulator',1180),('16_course_marks_modal',1740),('10b_timetable_export_modal',2060),('06_id_card_back',2430),('08_academic_schedules',2570)]
sheet=Image.new('RGB',(1280,len(pairs)*390),'#171719');d=ImageDraw.Draw(sheet)
for i,(name,frame) in enumerate(pairs):
 y=i*390;d.text((16,y+10),f'ACTUAL APP: {name}',fill='white');d.text((360,y+10),f'FILM FRAME {frame} (optical rig enabled)',fill='white')
 for file,box in [(sources/(name+'.png'),(15,y+32,330,y+380)),(root/'qa-frames'/f'{frame}.png',(350,y+32,1265,y+380))]:
  im=ImageOps.contain(Image.open(file).convert('RGB'),(box[2]-box[0],box[3]-box[1]));sheet.paste(im,(box[0]+(box[2]-box[0]-im.width)//2,box[1]))
sheet.save(root/'source-comparison.jpg',quality=93)
