<div align="center">
  <img src="./logo.svg" width="140" height="140" alt="Project_S Logo" />

  <h1>Project_S</h1>
  <h3><strong>IISER Bhopal's Shiksha &amp; DOAA Portal — Reimagined for Mobile.</strong></h3>
  <p><em>100% Open Source · Hardware-Secured · Strictly Serverless</em></p>
</div>

---

**Project_S** turns IISER Bhopal's desktop-only Shiksha portal and scattered DOAA schedule PDFs into a fast, offline-first Android companion—with **zero Project_S backend**, **zero analytics**, and **credentials sealed directly inside Android's hardware Keystore**.

## Features at a Glance

| Feature | Product Launch One-Liner |
| :--- | :--- |
| **Biometric Vault & Zero-Server Auth** | *Sign in once directly with IISERB LDAP—your credentials stay hardware-encrypted on-device behind native fingerprint/face unlock.* |
| **Offline-First Academic Dashboard** | *Open to your CPI/SPI trajectory chart, course audit, and profile snapshot in milliseconds—even in airplane mode.* |
| **3D Digital Student ID Card** | *Flip a crisp CR-80 reference ID in 3D, sketch your own vector signature, and export shareable PNG cards in one tap.* |
| **Attendance & Class Logs** | *Track every date-stamped lecture, filter Present/Absent logs, and see exact skip headroom or 75% recovery counts instantly.* |
| **Attendance What-If Simulator** | *Model skipping or attending future classes before you decide—and preview the discretionary +3 class admin buffer with one switch.* |
| **Courses, Syllabi & 1-Tap SRS** | *Browse slots, credits, faculty, learning objectives, textbooks, and jump straight into mid/end-sem SRS forms.* |
| **Course Evaluation & Marks** | *Check quizzes, mid-sems, assignments, and instructor remarks cleanly by course as scores go live.* |
| **Interactive Weekly Timetable** | *Navigate your Monday–Friday slot grid and export studio-sharp `3840×1644` horizontal or vertical schedule PNGs.* |
| **DOAA Schedules & Grade Reports** | *Filter official calendars, exam dates, and holidays alongside verified `%PDF` grade reports cached for instant offline viewing.* |
| **Embedded Portal & OTA Updates** | *Open the full Shiksha web portal inside the app, audit/wipe local cache storage, and install SHA-256 verified background APK updates.* |

## Clean Screen Recordings (`1080×2400` · `60 fps` · Portrait)

All demo recordings use synthetic fictional student data (`Pinkman Jesse Bruce` / Roll `24148` / `jesse24@iiserb.ac.in`), with zero personal student records or real credentials.

| Clip | Flow Demonstrated | Duration | Size |
| :--- | :--- | :---: | :---: |
| [`recordings/01_initial_login.mp4`](./recordings/01_initial_login.mp4) | Initial LDAP login → biometric opt-in prompt → dashboard | 8.6 s | 562 KB |
| [`recordings/02_biometric_unlock.mp4`](./recordings/02_biometric_unlock.mp4) | Lock screen → native Android `BiometricPrompt` → dashboard | 7.8 s | 520 KB |
| [`recordings/03_dashboard_digital_id.mp4`](./recordings/03_dashboard_digital_id.mp4) | Dashboard → Digital ID wallet open, 3D flip, customization & PNG export | 26.7 s | 2.98 MB |
| [`recordings/04_attendance_history_whatif.mp4`](./recordings/04_attendance_history_whatif.mp4) | Attendance → class history filters → What-If (`+/-` attended & missed) | 16.4 s | 1.73 MB |
| [`recordings/05_attendance_admin_buffer.mp4`](./recordings/05_attendance_admin_buffer.mp4) | Attendance admin 3-class buffer breakdown modal & live toggle | 11.5 s | 1.99 MB |
| [`recordings/06_courses_details_marks.mp4`](./recordings/06_courses_details_marks.mp4) | Courses list → course syllabus & objectives → uploaded evaluation marks | 10.7 s | 2.26 MB |
| [`recordings/07_timetable_export.mp4`](./recordings/07_timetable_export.mp4) | Weekly timetable day navigation → Horizontal/Vertical PNG export preview | 10.9 s | 1.23 MB |
| [`recordings/08_schedules_reports.mp4`](./recordings/08_schedules_reports.mp4) | Academic schedules filter + cached PDF → grade reports + cached PDF | 15.9 s | 1.78 MB |
| [`recordings/09_portal_settings_update.mp4`](./recordings/09_portal_settings_update.mp4) | Embedded Shiksha portal → Settings (biometrics, 57 KB cache, v1.4.0 OTA flow) | 19.3 s | 5.38 MB |

## Design & Reference Assets

- **Brand Logo (Transparent Background SVG):** [`logo.svg`](./logo.svg)
- **Brand Logo (Obsidian Background SVG):** [`logo-dark.svg`](./logo-dark.svg)
- **Motion Reference Video:** [`reference/linear-orbit-631450.mp4`](./reference/linear-orbit-631450.mp4)
- **Full Static Screen Suite (22 PNGs):** [`screenshots/`](./screenshots)

---

### Why Open-Source, Secure & Serverless Matters

Most third-party student apps ask you to trust a random cloud server with your university password. **Project_S takes the opposite stance:** there is no Project_S server to breach, monetize, or go down. Your device talks directly to official institute endpoints (`shiksha.iiserb.ac.in` and `iiserb.ac.in`), stores every cached schedule and transcript strictly on your phone, and ships every line of source code under the **MIT License** so any student can inspect, audit, and build it themselves.

<div align="center">
  <p><strong>Built cleanly by students, for IISER Bhopal — zero trackers, zero middlemen, yours forever.</strong></p>
</div>
