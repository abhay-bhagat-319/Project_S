<div align="center">
  <img src="./mobile/assets/icon_transparent.svg" width="200" height="200" alt="Project_S Mortarboard Logo" />

  <h1>Project_S: Shiksha Portal, Reimagined</h1>

  <h3>One native Android app for attendance, grades, courses, and schedules at IISER Bhopal.</h3>

  <p>Check your 75% attendance math, CPI/SPI trends, syllabi, and grade reports in seconds — even completely offline.</p>

  <!-- Badges -->
  <p>
    <a href="https://github.com/abhay-bhagat-319/Project_S/releases/latest"><img src="https://img.shields.io/badge/Android-ARM64%20%7C%20Universal-6366f1?style=flat" alt="Android Platform" /></a>
    <a href="https://project-s-ping.wangyachibhaji.workers.dev/"><img src="https://project-s-ping.wangyachibhaji.workers.dev/badge.svg" alt="Lifetime Users" /></a>
    <a href="https://github.com/abhay-bhagat-319/Project_S"><img src="https://img.shields.io/badge/%E2%96%B2%20Backend-Local%20Data%20Only-111827?style=flat" alt="Local Data Only" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-d29922?style=flat" alt="License: MIT" /></a>
  </p>

  <br />

  <!-- Live Lifetime User Count Graph (auto-updates periodically via Cloudflare Worker SVG) -->
  <p>
    <a href="https://project-s-ping.wangyachibhaji.workers.dev/">
      <img src="https://project-s-ping.wangyachibhaji.workers.dev/chart.svg" alt="Project_S Lifetime Users Graph" width="680" />
    </a>
  </p>

  <br />

  <!-- Action Links -->
  <p>
    <a href="https://github.com/abhay-bhagat-319/Project_S/releases/latest"><strong>Download APK</strong></a> · 
    <a href="https://github.com/abhay-bhagat-319/Project_S/releases"><strong>Releases</strong></a> · 
    <a href="https://chat.whatsapp.com/De2Im4U8G6W7spo3YZfZ6B"><strong>WhatsApp Community</strong></a>
  </p>

  <!-- Navigation -->
  <p>
    <a href="#whats-new-coming-in-the-next-release">What's New</a> · 
    <a href="#quick-install-for-students">Quick Install</a> · 
    <a href="#features">Features</a> · 
    <a href="#why-i-built-this-problem--solution">Why Project_S</a> · 
    <a href="#benefits-over-the-shiksha-portal">Comparison</a> · 
    <a href="#your-privacy--security">Privacy &amp; Security</a> · 
    <a href="#technical-deep-dive-for-developers">Technical Deep Dive</a> · 
    <a href="https://github.com/abhay-bhagat-319/Project_S/issues">Issues</a>
  </p>

  <!-- Code Snippet -->
  <p><code>git clone https://github.com/abhay-bhagat-319/Project_S.git</code></p>
</div>

<br />


**Project_S** is a free, open-source Android app built for **IISER Bhopal** students. It turns the web-only [Shiksha Portal](shiksha.iiserb.ac.in) and DOAA schedule pages into a clean mobile app—so you can check your attendance, CPI/SPI, course syllabi, grade reports, and exam schedules in seconds, **even without internet**.

## What's New (Coming in the Next Release)

These changes are in the source code now, but not yet in the APK on the Releases page.

- **Faster Attendance Sync**: Attendance is fetched alongside the rest of your data, and each section appears as soon as it is ready.
- **More Reliable Refresh**: If one course fails to load, its saved numbers are kept. Expired sessions reconnect with a single login.
- **Stricter Connection Security**: Every connection to IISERB servers now goes through Android's full certificate checks, and in-app requests use HTTPS only.
- **Honest DOAA Update Checks**: Refreshing schedules while offline now says it could not check, instead of "Up to Date".
- **Cleaner Logout**: Logging out stops any sync in progress, so old data cannot be saved again afterwards.

### Progress Checklist

- [x] Faster attendance sync
- [x] Stricter certificate checks and HTTPS-only requests
- [x] Correct offline message for DOAA schedules
- [x] Automated tests for portal sync and DOAA checks
- [x] Test on a phone over campus Wi-Fi
- [ ] Test the DOAA offline message on a phone
- [ ] Test login, sync and the Portal tab over the IISERB VPN
- [ ] Set up a dedicated release signing key and test updating from the current version
- [ ] Publish the next release

## Quick Install (For Students)

1. **Download the APK** from [GitHub Releases](https://github.com/abhay-bhagat-319/Project_S/releases):
   - **Recommended (99% of phones)**: `Project_S-v*-arm64-v8a.apk` (~20 MB)
   - **Older / Other phones**: `Project_S-v*-universal.apk` (~70 MB)
2. **Connect to Campus Wi-Fi or IISERB VPN** and log in once with your LDAP username and password.
3. **Use it anywhere**: Once synced, your dashboard, attendance logs, course info, and downloaded PDFs work **100% offline**.

## Features

- **Instant Offline Dashboard & CPI/SPI Graph**: Opens straight to your profile, roll number, passed/failed courses, and an interactive **CPI & SPI chart** across semesters—no waiting for pages to load.
- **Digital Student ID Card**: Flippable front/back digital ID card (`StudentIdCardModal`) with a **Code128 barcode**, custom drawn signature pad, and one-tap card export/share.
- **Smart 75% Attendance Calculator & What-If Simulator**:
  - Shows exact attendance percentage and date-wise Present/Absent history for every course.
  - Calculates how many classes you can safely skip (**above 75%**) or must attend in a row (**below 75%**), with a **True vs Admin Buffer** toggle.
  - Includes an interactive **What-If Simulator** to preview how attending or missing upcoming classes shifts your percentage.
- **Personal Weekly Timetable & Export**: Auto-builds your weekly class grid from Shiksha timetable/slots with customizable classes & breaks, color-coded cards, live attendance status badges per class, and portrait/landscape **image export**.
- **Courses, Syllabi, Assessment Marks & 1-Tap SRS**: View registered courses with credits & slot badges, read full syllabi and textbooks offline, inspect **quiz, mid-sem, and end-sem marks**, or jump straight to **SRS** course feedback in one tap.
- **Offline Grade Reports**: Download official Semester and Cumulative Grade Report PDFs once, validate integrity, and open anytime in your phone's PDF viewer.
- **DOAA Academic Schedules**: Access Academic Calendars, Class Timetables, Mid/End-Sem Exam Schedules, and Holiday lists inside the app, with lightweight `HEAD` checks when DOAA uploads a revised PDF.
- **Built-in Shiksha Portal & Biometric Lock**: Full desktop-viewport **Portal** tab with **silent background auto-login**, plus optional fingerprint/face unlock (`LockScreen`).
- **Smart Background In-App Updates**: Wi-Fi prefetching, native Android `DownloadManager` background downloads with notification actions, SHA-256 verification against `SHA256SUMS.txt`, and 1-tap APK installation.
- **Companion Laptop Extension**: Also available for desktop browsers via [IISERB Shiksha Portal Attendance Extension](https://github.com/abhay-bhagat-319/IISERB-shiksha-portal-attendance-extension).

## Why I Built This (Problem & Solution)

### The Problem with the Shiksha Website on Phones
- **Made for Desktops, Not Phones**: Wide HTML tables force you to pinch, zoom, and scroll sideways just to read a single row of attendance.
- **Useless Offline**: Want to check your course slot, textbook, or how many classes you've missed while walking to the lecture hall? If you aren't on Campus Wi-Fi or VPN, the portal won't load.
- **Constant Logouts**: Shiksha logs you out frequently and forces you back to the login screen.
- **Browser Security Warnings**: Intranet certificate errors often block pages or PDFs from opening on mobile browsers.
- **Server Outages**: The server faces severe crashes or outages during peak hours (result release, marks updates, etc.).
- **Scattered PDFs**: Your grade reports are on Shiksha, while exam schedules and academic calendars are buried on separate DOAA web pages.

### How Project_S Solves It
- **Saves Everything on Your Phone**: Syncs your portal data once and stores it locally so the app opens in under a second—even in airplane mode.
- **Logs You Back In Silently**: If your Shiksha session expires while you're on campus Wi-Fi, the app refreshes your session in the background in ~0.2 seconds without interrupting you.
- **Does the Math for You**: Replaces raw numbers with clear 75% attendance targets and visual CPI/SPI charts.
- **Reduces Server Load by ~90%**: Cuts bandwidth consumption on the institute server by fetching only compact data payloads instead of heavy web assets, and only syncs what is needed.
- **Unifies Shiksha + DOAA**: Brings your courses, attendance, grade transcripts, and official DOAA calendars under one roof.

## Benefits Over the Shiksha Portal

| What You're Doing | Shiksha Website (Mobile Browser) | Project_S App |
| :--- | :--- | :--- |
| **Opening the app** | 3–8 seconds per page (needs Wi-Fi/VPN) | **Instant (< 50 ms)**, works offline |
| **Checking attendance** | Raw numbers in wide desktop tables | **75% Skip / Recovery Calculator** + date logs |
| **Session timeouts** | Forces you to re-type LDAP password | **Auto-reconnects silently** + Fingerprint lock |
| **Reading syllabi** | Must log in and click each course online | **Saved offline** with credits, slots & textbooks |
| **Grade reports & schedules** | Re-downloads PDFs every time across 2 websites | **Saved once on phone**, auto-checks for DOAA updates |

## Your Privacy & Security

You log in with your IISERB LDAP credentials, so **Project_S** is built to make sure nobody—including the app developers—can ever see your data:

- **No Student Data Backend**: Project_S has **zero analytics SDKs and zero student data servers**. Your phone talks directly to IISER Bhopal's official servers (`shiksha.iiserb.ac.in` and `iiserb.ac.in`). On first launch after explicit consent, official builds send only one anonymized one-way SHA-256 lifetime install ping to [the open-source counter](https://project-s-ping.wangyachibhaji.workers.dev/) (or compile from source to disable even that).
- **Hardware-Encrypted Password**: Your login details never leave your phone. They are encrypted inside Android's hardware **Keystore** (the same secure chip banking apps use).
- **Fingerprint / Face Lock**: Turn on Biometric Lock in Settings so only you can open your dashboard.
- **Zero Creepy Permissions**: The app **never** asks for your contacts, camera, photos, microphone, or location. It only uses internet access, update notifications, and Android's package installer for in-app updates.
- **100% Open Source**: Every line of code is public in this repository and compiled transparently on GitHub Actions.

### How to Verify It Yourself

Wondering how Project_S works without a student-data backend? You don't have to take anyone's word for it—you can verify it directly on your phone:

1. **The "Smart Browser" Design**: Project_S works just like Chrome on your phone—it logs straight into `shiksha.iiserb.ac.in`, parses the HTML pages right on your device's CPU ([`HttpPortalClient.ts`](mobile/src/services/HttpPortalClient.ts), [`htmlParser.ts`](mobile/src/utils/htmlParser.ts)), and stores everything locally.
2. **Campus Wi-Fi / VPN Test**: Turn off Campus Wi-Fi and IISERB VPN, switch to mobile data, and try logging in or syncing—it cannot reach `shiksha.iiserb.ac.in`, proving **your phone itself** connects directly to the intranet portal.
3. **Airplane Mode Test**: Once synced, turn on Airplane Mode. Your dashboard, CPI/SPI chart, attendance math, timetable, syllabi, and grade PDFs still load instantaneously—proving the data lives on your phone.
4. **Packet Inspection (PCAPdroid)**: Run a no-root Android packet monitor like **PCAPdroid** while logging in and syncing. You will see requests **only** to `shiksha.iiserb.ac.in`, `acad.iiserb.ac.in` / `www.iiserb.ac.in` (DOAA PDFs), `api.github.com` / `github.com` (update checks), and the single one-time anonymized `POST` to [the open-source counter](https://project-s-ping.wangyachibhaji.workers.dev/) right after tapping **OK, I understand** (and never again after).
5. **Reproducible Builds & Source Compilation**: Release APKs are built publicly on [GitHub Actions](.github/workflows/release-apk.yml) with published `SHA256SUMS.txt` checksums—or you can compile your own APK straight from source (which doesn't even send the one-time ping).

## Technical Deep Dive (For Developers)

The sections below cover the internal architecture, networking design, server-load optimizations, and local build setup for developers and contributors.

### System Architecture

```mermaid
graph LR
    subgraph App["Mobile App (Expo 58 · React Native 0.88)"]
        UI["Consent · Login / Lock · 5-Tab Pager<br/>(Dashboard · ID Card · Attendance · Courses · Timetable · Reports · Portal)"]
        Sync["HttpPortalClient · HtmlParser<br/>SessionLifecycleManager"]
        Storage["SecureStore (Keystore) · AsyncStorage<br/>FileSystem (PDFs & Updates)"]
        Updates["UpdateService (Native Downloader)<br/>LifetimePingService (SHA-256 + PoW)"]
    end

    subgraph Remote["Direct Endpoints"]
        Shiksha["Shiksha Portal<br/>(shiksha.iiserb.ac.in)"]
        DOAA["DOAA PDFs<br/>(acad.iiserb.ac.in)"]
        GH["GitHub Releases<br/>(APK & SHA256SUMS)"]
        CF["Cloudflare Worker + D1<br/>(1-Time Anonymized Count)"]
    end

    UI --> Sync & Storage & Updates
    Sync --> Storage
    Sync -->|"Scoped TLS (iiserb.ac.in)"| Shiksha
    Sync -->|"HTTP HEAD / PDF Stream"| DOAA
    Updates -->|"HTTPS + SHA-256 Verify"| GH
    Updates -.->|"1-Time Signed Hash (Opt-in)"| CF
```

#### Key Engineering Highlights

1. **Direct HTTP Sync Engine (`HttpPortalClient.ts`)**:
   - Bypasses headless WebView scraping entirely. Authenticates via `POST /ldap_login_progress`, verifies the hidden `<input id="status" value="ok"/>` token, and fetches `/secure/studenthome`, `/secure/studentMyCourses`, `/secure/studentMyCourseAttendance`, `/secure/courseMoreDetails`, and `/secure/studentReports` directly over native HTTP.
   - Extracts `ng-init` JSON payloads (`initProfileInfo`, `initDiscp`, `initPrformanceRep`, `initReports`) and HTML tables in milliseconds via `HtmlParser.ts`.
2. **Transparent Session Recovery & Mutex (`SessionLifecycleManager.ts`)**:
   - Detects `401/403` statuses, `/login` redirects, or login-form HTML responses mid-request.
   - Uses a single shared in-flight Promise (`reauthPromise`) so concurrent requests trigger only **one** silent re-authentication handshake (~200 ms) before automatically retrying.
3. **Dual-Strategy PDF Downloader (`ReportsService.ts`)**:
   - **Primary Path**: Streams PDFs over authenticated HTTP (`FileSystem.downloadAsync`) in ~250 ms and validates the `%PDF` magic byte header so HTML login redirects are never cached as corrupt files.
   - **Fallback Path**: If an intranet route rejects native cookie forwarding, delegates the fetch to `PortalWebviewScreen` via an injected `FileReader` Base64 bridge (`JVBER` header check).
4. **Strict Institutional TLS (`plugins/withIiserbSsl.js`)**:
   - Bundles the public Sectigo intermediate certificate that some `iiserb.ac.in` servers omit and trusts it for `*.iiserb.ac.in` through `network_security_config.xml`.
   - Keeps Android's standard certificate and hostname checks for every request and the Portal WebView, and blocks plain HTTP.
5. **Hardware-Accelerated UI (`App.tsx`)**:
   - Keeps all 5 tabs mounted inside a native `PagerView` (`offscreenPageLimit={4}`) to eliminate tab-switch re-renders, paired with a `dimezisBlurView` glassmorphic navigation bar and runtime-recolored Lottie JSON trees (`lottieColor.ts`).

### Security & Permission Audit

| Mechanism / Permission | Implementation Details |
| :--- | :--- |
| `expo-secure-store` | Encrypts `shiksha_username` and `shiksha_password` in the hardware-backed Android Keystore. |
| `expo-local-authentication` | Hardware biometric gate (`LockScreen.tsx`) before loading cached student data into memory. |
| **Dual-Phase Logout Purge** | Wipes `SecureStore`, clears `AsyncStorage` & cached PDFs, sends a `/logout` beacon, and expires WebView cookies across `/`, `/secure`, and `/login`. |
| `INTERNET` & `ACCESS_NETWORK_STATE` | Direct HTTPS requests to `*.iiserb.ac.in` and `api.github.com` + offline state detection. |
| `POST_NOTIFICATIONS` | Local system tray alerts when background APK prefetching completes (`NotificationService.ts`). |
| `REQUEST_INSTALL_PACKAGES` | Launches `android.intent.action.VIEW` to install verified updates from `UpdateService.ts`. |

### How This Reduces IISERB Server Load

During peak periods (exam weeks, grade releases, course registration), hundreds of students refreshing the portal simultaneously strain institutional servers. Project_S reduces server load through five mechanisms:

1. **24-Hour Sync Cooldown (`CacheService.isSyncCooledDown`)**: App launches read exclusively from local storage and only trigger an automatic background sync if $\ge 24\text{ hours}$ have passed since `shiksha_last_sync_time`. Daily attendance/CPI checks generate **zero** server hits.
2. **Targeted Sync Scopes (`SyncScope`)**: Pulling to refresh on a specific tab (`PROFILE`, `ATTENDANCE`, `COURSES`, or `REPORTS`) queries only that endpoint instead of re-fetching the entire portal.
3. **>90% Bandwidth Reduction (No Static Assets)**: A browser reload pulls megabytes of CSS, AngularJS/jQuery bundles, fonts, and images. `HttpPortalClient` fetches only the raw 10–30 KB HTML/JSON response.
4. **8-Slot Concurrency Semaphore (`MAX_CONCURRENT_REQUESTS = 8`)**: Throttles parallel course-detail and attendance requests to prevent PHP/Express session file-lock contention on the Shiksha backend, while coalescing expired-session retries into a single login POST.
5. **Zero-Payload HTTP `HEAD` Revalidation (`AcademicDocsService.ts`)**: Grade reports and DOAA schedules are cached on disk after the first download. Checking for updated DOAA schedules sends lightweight HTTP `HEAD` requests with `If-None-Match` (`ETag`) and `If-Modified-Since` headers—returning a 0-byte `304 Not Modified` response unless a PDF was actually replaced on the server.

### Local Development Setup

**Prerequisites**: Node.js `20+`, JDK `17` (Temurin), and Android SDK (`ANDROID_HOME`).

```bash
# 1. Clone the repository
git clone https://github.com/abhay-bhagat-319/Project_S.git
cd Project_S/mobile

# 2. Install dependencies
npm ci

# 3. Run on a connected Android device or emulator
npx expo run:android
```

**Building Release APKs Locally**:

```bash
npx expo prebuild --platform android --no-install
cd android
# Build targeted ARM64 APK (~20 MB)
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

## Call for Contributors

Project_S is built by students, for students. Contributions, bug reports, and UI improvements are always welcome!

### Open Roadmap & Good First Issues
- **Parser Resilience**: Expand `HttpPortalClient.ts` and `htmlParser.ts` test coverage for edge-case department syllabus, timetable, and marks formats.
- **UI & Accessibility Polish**: Improve small-screen spacing, dark-theme contrast, and TalkBack labels across modals and charts.
- **Documentation & Guides**: Add campus VPN setup tips, screenshots, and troubleshooting notes for new students.

### Contribution Workflow
1. Fork the [Project\_S repository](https://github.com/abhay-bhagat-319) and create a branch (`git checkout -b feat/your-feature`).
2. Run `npm run typecheck` inside `mobile/` to verify TypeScript compilation.
3. Open a Pull Request with a concise summary and screenshots of any UI changes.

### Community & Links
- **Creator & Lead Maintainer**: [Abhay Bhagat (@abhay-bhagat-319)](https://github.com/abhay-bhagat-319)
- **Issues & Feature Requests**: [GitHub Issues](https://github.com/abhay-bhagat-319/Project_S/issues)
- **Student Feedback & Dev Group**: [Join the WhatsApp Community](https://chat.whatsapp.com/De2Im4U8G6W7spo3YZfZ6B?s=cl&p=a&mlu=4&ilr=4&iam=2)
- **License**: Released under the [MIT License](.%2FLICENSE).
