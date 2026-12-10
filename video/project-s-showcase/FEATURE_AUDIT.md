# Project_S showcase — source audit

Audited checkout: `f521ae3bfa3862a2a4f1d32434821c27c1106c91` (v1.3.7). GitHub history shows this commit includes digital student ID (`2e662912`), what-if attendance and admin buffer (`e674381e`), live marks/timetable (`30327958`), and updater changes (`2c24d02a`). The README's “upcoming” list is stale for timetable and marks; use the current screens as authority.

| Feature | Evidence | Screen / visual |
|---|---|---|
| Direct portal login, saved credentials, optional biometric gate | `LoginScreen.tsx`, `LockScreen.tsx`, `SecureStorageService.ts` | Login → Android biometric prompt → dashboard. Biometric is an optional device unlock after setup, not the initial portal authentication. |
| Cached offline profile and CPI/SPI graph | `DashboardScreen.tsx`, `CacheService.ts` | Profile, performance chart, passed/failed courses. |
| Digital student ID | `StudentIdCardModal.tsx`, `StudentIdCardSvg.tsx` | Tap profile, 3D flip front/back, customize, save/share; use fictitious student data. Do not suggest it replaces the official physical ID. |
| Attendance records and 75% math | `AttendanceScreen.tsx`, `AttendanceCalc.ts` | Course attendance cards; class history and present/absent filters. |
| What-if simulator | `AttendanceScreen.tsx` | Increment attend/miss and show projection; keep examples mathematically consistent and clearly fictional. |
| Optional admin 3-class buffer | `AttendanceScreen.tsx`, `AttendanceCalc.ts` | Show true/admin toggle; explain as a projection, not an eligibility guarantee. |
| Courses, syllabus, textbooks and SRS | `CoursesScreen.tsx`, `CourseDetailModal.tsx` | Course list → detail; SRS opens online portal. |
| Course marks | `CourseMarksModal.tsx` | Uploaded component scores and weightages; availability depends on upload/network/cache. |
| Personal weekly timetable | `TimetableScreen.tsx`, `TimetableExportSvg.tsx` | Weekly slots, current-class marker and PNG export. |
| Academic schedules | `AcademicSchedulesScreen.tsx`, `AcademicDocsService.ts` | Calendars, exams, class timetables, holidays; downloaded documents available offline. |
| Grade reports | `ReportsScreen.tsx`, `ReportsService.ts` | Semester / cumulative PDFs; download then access offline. |
| Full portal | `PortalWebviewScreen.tsx`, `SessionLifecycleManager.ts` | In-app Shiksha portal with session recovery; online service. |
| Settings and update engine | `SettingsScreen.tsx`, `UpdateService.ts`, `BackgroundDownloadPill.tsx` | Optional biometrics, local cache controls, update check/download. |
| Open source, serverless app architecture | `README.md`, `HttpPortalClient.ts`, `SecureStorageService.ts` | No app-operated backend or analytics; direct requests to IISERB and GitHub as needed; local cache and Android secure storage. |

## Accuracy constraints

- “Serverless” means no Project_S backend, not that the app never uses a network or the IISERB portal server. Sync, authentication, fresh portal content, schedules and updates require their respective services and connectivity.
- Credentials are stored using Expo SecureStore and transmitted to the portal for authentication. Never claim that passwords never leave the device, that privacy is absolute, or that open source proves safety.
- Offline means previously cached content and downloaded documents; do not imply that new portal data is available offline.
- All student data used in visual examples must be fictional or explicitly redacted. Avoid real barcode values, names, photos, marks and account details.
- Biometrics depend on hardware/enrolment and opt-in; OS/device fallback may be available.
- The optional three-absence admin projection is not an official guarantee of eligibility; show true attendance and caveat.

## Build and capture status

`npm ci`, `npm run typecheck`, and `npm test` passed in `mobile` (16 tests). `npm run android -- --no-install` successfully generated the Expo native project but stopped because this environment has no Android SDK / ADB (and Java is not installed). A native APK was **not** compiled and no authentic running-app frames were captured here. A release APK exists on GitHub for v1.3.7, but an emulator/device and safely seeded demonstration data are still needed to record real screens. Do not label hand-drawn substitutes as app footage.
