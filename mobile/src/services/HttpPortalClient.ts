import { SecureStorageService } from './SecureStorageService';
import * as FileSystem from 'expo-file-system/legacy';
import {
  CacheService,
  ReportItem,
  AttendanceData,
  AttendanceItem,
  AttendanceRecord,
  ProfileData,
  Course,
  CourseDetail,
  CourseMarkItem,
  CourseMarksData,
  TimetableData,
  TimetableEntry,
  UnslottedCourse,
  DEFAULT_TIMETABLE_PALETTE,
  buildDefaultLunchEntries,
} from './CacheService';
import { HtmlParser } from '../utils/htmlParser';
import { DoaaTimetableService } from './DoaaTimetableService';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface HttpRequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  body?: string | URLSearchParams | FormData;
  timeoutMs?: number;
  skipSessionCheck?: boolean;
  skipQueue?: boolean;
  isRetry?: boolean;
  /** Higher values leave the request queue first (default 0). */
  priority?: number;
}

/** Callbacks fired by syncAll() as soon as each section is parsed and cached. */
export interface SyncAllHandlers {
  onProfile?: (profile: ProfileData) => void;
  onCourses?: (courses: Course[], courseDetails: Record<string, CourseDetail>) => void;
  onAttendance?: (attendance: AttendanceData) => void;
  onTimetable?: (timetable: TimetableData) => void;
}

export interface HttpResponse<T = any> {
  status: number;
  ok: boolean;
  url: string;
  data: T;
  rawText: string;
  headers: Headers;
  isSessionExpired: boolean;
}

export type PortalErrorCode =
  | 'NETWORK_ERROR'
  | 'SESSION_EXPIRED'
  | 'TIMEOUT'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export class PortalHttpError extends Error {
  public readonly code: PortalErrorCode;
  public readonly statusCode?: number;
  public readonly responseUrl?: string;

  constructor(
    message: string,
    code: PortalErrorCode,
    statusCode?: number,
    responseUrl?: string
  ) {
    super(message);
    this.name = 'PortalHttpError';
    this.code = code;
    this.statusCode = statusCode;
    this.responseUrl = responseUrl;
  }
}

/**
 * Core HTTP Client for the Shiksha Portal (shiksha.iiserb.ac.in).
 *
 * Provides:
 * - Native authenticated direct HTTP communication (bypassing headless WebViews)
 * - Domain-appropriate browser headers (User-Agent, Origin, Referer)
 * - Automatic cookie jar tracking & bidirectional CookieManager synchronization
 * - Detection of single-session expirations (302 redirects to /login/)
 */
export class HttpPortalClient {
  public static readonly BASE_URL = 'https://shiksha.iiserb.ac.in';

  private static readonly DEFAULT_TIMEOUT_MS = 10000;

  private static readonly BROWSER_USER_AGENT =
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Mobile Safari/537.36';

  private static activeSessionCookie: string | null = null;
  private static activeRequests = 0;
  private static readonly MAX_CONCURRENT_REQUESTS = 8;
  private static readonly PRIORITY_ATTENDANCE = 10;
  private static readonly requestQueue: Array<{ priority: number; start: () => void }> = [];
  private static reauthPromise: Promise<boolean> | null = null;
  /** Bumped on every successful login, so late "expired" replies can tell they used an old session. */
  private static sessionGeneration = 0;
  /** Bumped on logout, so in-flight syncs cannot write the previous student's data back. */
  private static syncEpoch = 0;
  private static attendanceInFlight: Promise<AttendanceData> | null = null;

  /**
   * Acquires a concurrency slot to prevent PHP session file lock contention
   */
  private static async acquireRequestSlot(priority = 0): Promise<void> {
    if (this.activeRequests < this.MAX_CONCURRENT_REQUESTS) {
      this.activeRequests++;
      return;
    }

    return new Promise<void>((resolve) => {
      const entry = {
        priority,
        start: () => {
          this.activeRequests++;
          resolve();
        },
      };
      const insertAt = this.requestQueue.findIndex((queued) => queued.priority < priority);
      if (insertAt === -1) {
        this.requestQueue.push(entry);
      } else {
        this.requestQueue.splice(insertAt, 0, entry);
      }
    });
  }

  /**
   * Releases an active concurrency slot and unblocks the next queued request
   */
  private static releaseRequestSlot(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    if (this.requestQueue.length > 0 && this.activeRequests < this.MAX_CONCURRENT_REQUESTS) {
      this.requestQueue.shift()?.start();
    }
  }

  /**
   * Resets the request queue and active counter in case of catastrophic network drop or retry
   */
  public static resetQueue(): void {
    this.activeRequests = 0;
    while (this.requestQueue.length > 0) {
      this.requestQueue.shift()?.start();
    }
  }

  /**
   * Abandons every in-flight sync. Call before wiping credentials and caches on logout.
   */
  public static cancelActiveSyncs(): void {
    this.syncEpoch++;
    this.attendanceInFlight = null;
  }

  private static assertSyncCurrent(epoch: number): void {
    if (epoch !== this.syncEpoch) {
      throw new PortalHttpError('Sync cancelled because the student logged out.', 'UNKNOWN');
    }
  }

  /**
   * Renews an expired session, unless another request already did so after this one was sent.
   * Shiksha allows one session per student, so a redundant login would evict the fresh session.
   */
  private static async renewSession(seenGeneration: number): Promise<boolean> {
    if (seenGeneration !== this.sessionGeneration) return true;
    return this.recoverSession();
  }

  /**
   * Silently recovers an invalidated or expired session using stored credentials.
   * Utilizes a single in-flight Promise mutex so concurrent requests share the exact same login attempt.
   */
  public static async recoverSession(): Promise<boolean> {
    if (this.reauthPromise) {
      return this.reauthPromise;
    }

    this.reauthPromise = (async () => {
      try {
        console.log('[HttpPortalClient] Attempting transparent session recovery via direct HTTP login...');
        const creds = await SecureStorageService.getCredentials();
        if (!creds || !creds.username || !creds.password) {
          console.warn('[HttpPortalClient] Cannot auto-recover session: no credentials stored in SecureStore.');
          return false;
        }

        // The caller retries its own request next, which verifies the session without an extra page load.
        const loginResult = await this.login(creds.username, creds.password, 15000, {
          confirmSession: false,
        });
        if (loginResult.success) {
          console.log('[HttpPortalClient] Transparent session recovery succeeded! New session established.');
          return true;
        } else {
          console.warn('[HttpPortalClient] Transparent session recovery failed:', loginResult.message);
          return false;
        }
      } catch (err) {
        console.error('[HttpPortalClient] Error during session recovery:', err);
        return false;
      } finally {
        this.reauthPromise = null;
      }
    })();

    return this.reauthPromise;
  }

  /**
   * Manually sets or overrides the active session cookie (e.g. PHPSESSID=...)
   */
  public static setSessionCookie(cookie: string | null): void {
    this.activeSessionCookie = cookie;
    if (cookie) {
      console.log('[HttpPortalClient] Updated active session cookie in memory');
    } else {
      console.log('[HttpPortalClient] Cleared active session cookie');
    }
  }

  /**
   * Retrieves the current active session cookie in memory
   */
  public static getSessionCookie(): string | null {
    return this.activeSessionCookie;
  }

  /**
   * Clears the current session cookie
   */
  public static clearSession(): void {
    this.activeSessionCookie = null;
  }

  /**
   * Formats full URL from a relative or absolute path
   */
  private static resolveUrl(path: string): string {
    if (path.startsWith('http://') || path.startsWith('https://')) {
      return path;
    }
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${this.BASE_URL}${cleanPath}`;
  }

  /**
   * Returns true strictly when rawUrl uses HTTPS and the authority (without userinfo)
   * is shiksha.iiserb.ac.in (optionally :443). Avoids RN's URL polyfill multi-@ / query-port quirks.
   */
  public static isStrictShikshaOrigin(rawUrl: string): boolean {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const match = rawUrl.trim().match(/^https:\/\/([^/?#]+)(?:[/?#]|$)/i);
    if (!match) return false;
    const authority = match[1].toLowerCase();
    if (authority.includes('@')) return false;
    return authority === 'shiksha.iiserb.ac.in' || authority === 'shiksha.iiserb.ac.in:443';
  }

  /**
   * Extracts session cookie from response Set-Cookie headers if present
   */
  private static extractCookies(headers: Headers): void {
    try {
      const setCookie = headers.get('set-cookie');
      if (setCookie) {
        // Extract connect.sid (Express backend), PHPSESSID, or ci_session
        const match = setCookie.match(/(?:connect\.sid|PHPSESSID|ci_session)=([^;]+)/i);
        if (match && match[0]) {
          this.activeSessionCookie = match[0];
          if (__DEV__) { console.log('[HttpPortalClient] Captured session cookie from Set-Cookie'); }
        }
      }
    } catch {
      // Header extraction might fail in certain environments, OkHttp ForwardingCookieHandler still handles it
    }
  }

  /**
   * Inspects response to detect whether Shiksha redirected the request back to the login page
   */
  private static checkSessionExpired(url: string, rawText: string, status: number, requestedPath: string): boolean {
    if (status === 401 || status === 403) {
      return true;
    }

    const lowerUrl = url.toLowerCase();
    const isLoginPageUrl =
      (lowerUrl.includes('/login') || lowerUrl.includes('ldap_login_progress')) &&
      !requestedPath.toLowerCase().includes('/login') &&
      !requestedPath.toLowerCase().includes('ldap_login_progress');

    if (isLoginPageUrl) {
      return true;
    }

    // If requested a secure endpoint but server returned the LDAP login form HTML
    if (requestedPath.includes('/secure') || requestedPath.includes('/reports')) {
      if (
        rawText.includes('ldap_login_progress') ||
        rawText.includes('name="secret"') ||
        (rawText.includes('id="ldap"') && rawText.includes('password')) ||
        rawText.includes('Please Login') ||
        rawText.includes('User Login')
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Executes an HTTP request against Shiksha with concurrency throttling and transparent session recovery
   */
  public static async request<T = any>(
    path: string,
    options: HttpRequestOptions = {}
  ): Promise<HttpResponse<T>> {
    const shouldThrottle = !options.skipQueue;
    const epoch = this.syncEpoch;
    if (shouldThrottle) {
      await this.acquireRequestSlot(options.priority);
    }

    try {
      if (options.skipSessionCheck) {
        return await this.executeRequest<T>(path, options);
      }
      this.assertSyncCurrent(epoch);
      const response = await this.executeRequest<T>(path, options);
      this.assertSyncCurrent(epoch);
      return response;
    } finally {
      if (shouldThrottle) {
        this.releaseRequestSlot();
      }
    }
  }

  /**
   * Low-level fetch execution with session expiration detection and automatic retry
   */
  private static async executeRequest<T = any>(
    path: string,
    options: HttpRequestOptions = {}
  ): Promise<HttpResponse<T>> {
    // A login is already running: wait for it instead of sending a request that is bound to expire
    if (!options.skipSessionCheck && this.reauthPromise) {
      await this.reauthPromise;
    }
    const sessionGeneration = this.sessionGeneration;

    const fullUrl = this.resolveUrl(path);
    const isTrustedShiksha = this.isStrictShikshaOrigin(fullUrl);
    const timeout = options.timeoutMs ?? this.DEFAULT_TIMEOUT_MS;

    const headers: Record<string, string> = {
      'User-Agent': this.BROWSER_USER_AGENT,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      ...(isTrustedShiksha
        ? {
            'Origin': this.BASE_URL,
            'Referer': `${this.BASE_URL}/`,
          }
        : {}),
      ...options.headers,
    };

    // Strictly restrict session cookie attachment to https://shiksha.iiserb.ac.in
    if (isTrustedShiksha) {
      if (this.activeSessionCookie && !headers['Cookie'] && !headers['cookie']) {
        headers['Cookie'] = this.activeSessionCookie;
      }
    } else {
      delete headers['Cookie'];
      delete headers['cookie'];
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(fullUrl, {
        method: options.method ?? 'GET',
        headers,
        body: options.body,
        signal: controller.signal,
        redirect: 'follow',
        credentials: isTrustedShiksha ? 'include' : 'omit',
      });

      clearTimeout(timer);

      // Extract cookies only from trusted https://shiksha.iiserb.ac.in responses
      if (isTrustedShiksha && this.isStrictShikshaOrigin(response.url || fullUrl)) {
        this.extractCookies(response.headers);
      }

      const rawText = await response.text();
      const isSessionExpired = this.checkSessionExpired(response.url, rawText, response.status, path);

      let parsedData: any = rawText;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          parsedData = JSON.parse(rawText);
        } catch {}
      }

      const httpResponse: HttpResponse<T> = {
        status: response.status,
        ok: response.ok && !isSessionExpired,
        url: response.url,
        data: parsedData as T,
        rawText,
        headers: response.headers,
        isSessionExpired,
      };

      if (!options.skipSessionCheck && isSessionExpired) {
        if (!options.isRetry) {
          console.warn(`[HttpPortalClient] Session expired on ${path}. Initiating silent auto-recovery...`);
          const recovered = await this.renewSession(sessionGeneration);
          if (recovered) {
            console.log(`[HttpPortalClient] Silent session recovery succeeded! Retrying request to ${path}...`);
            return await this.executeRequest<T>(path, {
              ...options,
              isRetry: true,
            });
          }
        }

        throw new PortalHttpError(
          'Shiksha session expired or invalidated by another login.',
          'SESSION_EXPIRED',
          response.status,
          response.url
        );
      }

      if (!response.ok && response.status >= 500) {
        throw new PortalHttpError(
          `Shiksha server error (${response.status})`,
          'SERVER_ERROR',
          response.status,
          response.url
        );
      }

      return httpResponse;
    } catch (err: any) {
      clearTimeout(timer);

      if (err instanceof PortalHttpError) {
        throw err;
      }

      const errMsg = String(err?.message || '');
      const isAbort =
        err?.name === 'AbortError' ||
        errMsg.toLowerCase().includes('canceled') ||
        errMsg.toLowerCase().includes('cancelled') ||
        errMsg.toLowerCase().includes('aborted');

      if (isAbort) {
        throw new PortalHttpError(
          `Request to ${path} timed out. Please check campus connection and retry.`,
          'TIMEOUT'
        );
      }

      throw new PortalHttpError(
        'Unable to reach Shiksha portal. Connect to campus network and retry.',
        'NETWORK_ERROR'
      );
    }
  }

  /**
   * Helper: GET request
   */
  public static async get<T = string>(
    path: string,
    options: Omit<HttpRequestOptions, 'method' | 'body'> = {}
  ): Promise<HttpResponse<T>> {
    return this.request<T>(path, { ...options, method: 'GET' });
  }

  /**
   * Helper: POST request with URL-encoded form data (application/x-www-form-urlencoded)
   */
  public static async postForm<T = string>(
    path: string,
    formData: Record<string, string>,
    options: Omit<HttpRequestOptions, 'method' | 'body'> = {}
  ): Promise<HttpResponse<T>> {
    const encodedBody = Object.entries(formData)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');

    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
      ...options.headers,
    };

    return this.request<T>(path, {
      ...options,
      method: 'POST',
      headers,
      body: encodedBody,
    });
  }

  /**
   * Helper: POST request with JSON payload (application/json)
   */
  public static async postJson<T = any>(
    path: string,
    jsonData: any,
    options: Omit<HttpRequestOptions, 'method' | 'body'> = {}
  ): Promise<HttpResponse<T>> {
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    return this.request<T>(path, {
      ...options,
      method: 'POST',
      headers,
      body: JSON.stringify(jsonData),
    });
  }

  /**
   * Directly authenticates credentials against Shiksha portal via POST /ldap_login_progress
   */
  public static async login(
    username: string,
    password: string,
    timeoutMs = 15000,
    options: { confirmSession?: boolean } = {}
  ): Promise<{
    success: boolean;
    code?: PortalErrorCode | 'AUTH_FAILED';
    message?: string;
    sessionCookie?: string;
  }> {
    const trimmedUser = username.trim();
    const trimmedPass = password.trim();

    if (!trimmedUser || !trimmedPass) {
      return {
        success: false,
        code: 'AUTH_FAILED',
        message: 'Please enter both username and password.',
      };
    }

    // Reset current session state before fresh authentication
    this.clearSession();


    try {
      const response = await this.postForm(
        '/ldap_login_progress',
        {
          email: trimmedUser,
          secret: trimmedPass,
        },
        {
          timeoutMs,
          skipSessionCheck: true, // We inspect authentication outcome manually
          skipQueue: true,
        }
      );

      // Never log response bodies or cookies here: console output reaches logcat in release builds.
      const responseUrlLower = response.url.toLowerCase();
      const rawTextLower = response.rawText.toLowerCase();

      // 1. Check for explicit FAILURE indicators first (these are definitive)
      const hasExplicitError =
        rawTextLower.includes('invalid username') ||
        rawTextLower.includes('invalid credential') ||
        rawTextLower.includes('incorrect ldap') ||
        rawTextLower.includes('authentication failed') ||
        rawTextLower.includes('login failed') ||
        rawTextLower.includes('invalid password') ||
        rawTextLower.includes('wrong password');

      if (hasExplicitError) {
        console.warn('[HttpPortalClient] Login FAILED: explicit error string found in response body.');
        return {
          success: false,
          code: 'AUTH_FAILED',
          message: 'Invalid username or password.',
        };
      }

      // 2. Parse the hidden status field that Shiksha's AngularJS login controller reads
      //    <input type="hidden" value="ok" id="status"/>  → success
      //    <input type="hidden" value="error" id="status"/> → failure (or missing)
      const statusFieldMatch = response.rawText.match(
        /id=["']status["'][^>]*value=["']([^"']+)["']|value=["']([^"']+)["'][^>]*id=["']status["']/i
      );
      const hiddenStatusValue = (statusFieldMatch?.[1] || statusFieldMatch?.[2] || '').toLowerCase().trim();

      // 3. Check for positive SUCCESS signals
      const urlIndicatesSecure = responseUrlLower.includes('/secure');
      const bodyReferencesSecure =
        response.rawText.includes('/secure/studenthome') ||
        response.rawText.includes('/secure/studentMyCourses') ||
        response.rawText.includes('/secure/studentReports');
      const hiddenStatusOk = hiddenStatusValue === 'ok';

      const isSuccess =
        urlIndicatesSecure ||
        bodyReferencesSecure ||
        hiddenStatusOk;

      if (isSuccess && options.confirmSession === false) {
        this.sessionGeneration++;
        return {
          success: true,
          sessionCookie: this.activeSessionCookie || undefined,
        };
      }

      if (isSuccess) {
        // The server authenticated us but uses a JS redirect instead of HTTP 302.
        // OkHttp's internal cookie jar has the session cookie even though fetch() can't
        // expose Set-Cookie headers to JS. Make a follow-up GET to /secure/studenthome
        // to confirm the session is alive and let OkHttp attach cookies automatically.
        try {
          console.log('[HttpPortalClient] Auth OK — confirming session via GET /secure/studenthome...');
          const confirmResponse = await this.get('/secure/studenthome', {
            timeoutMs: 10000,
            skipSessionCheck: true,
            skipQueue: true,
          });

          // Extract any cookie from the confirmation response
          this.extractCookies(confirmResponse.headers);

          const confirmUrlLower = confirmResponse.url.toLowerCase();
          if (
            confirmUrlLower.includes('/secure') ||
            confirmResponse.rawText.includes('/secure/studenthome')
          ) {
            this.sessionGeneration++;
            return {
              success: true,
              sessionCookie: this.activeSessionCookie || undefined,
            };
          } else {
            // Session confirmation failed — server didn't actually create a session
            console.warn('[HttpPortalClient] Session confirmation failed.');
            return {
              success: false,
              code: 'AUTH_FAILED',
              message: 'Authentication succeeded but session could not be established. Please try again.',
            };
          }
        } catch (confirmErr: any) {
          console.warn('[HttpPortalClient] Session confirmation request failed:', confirmErr.message);
          // Even if confirmation fails, the auth itself succeeded
          this.sessionGeneration++;
          return {
            success: true,
            sessionCookie: this.activeSessionCookie || undefined,
          };
        }
      }

      // 4. If we reached here, the login page was re-rendered with no success/error indicators
      console.warn('[HttpPortalClient] Login AMBIGUOUS: no success or error indicators detected.');
      

      return {
        success: false,
        code: 'AUTH_FAILED',
        message: 'Invalid LDAP credentials. Please check your username and password.',
      };
    } catch (err: any) {
      if (err instanceof PortalHttpError) {
        return {
          success: false,
          code: err.code,
          message: err.message,
        };
      }

      return {
        success: false,
        code: 'NETWORK_ERROR',
        message: err.message || 'Unable to connect to Shiksha portal.',
      };
    }
  }

  /**
   * Fetches and parses student grade reports from /secure/studentReports in ~0.4ms
   */
  public static async getStudentReports(): Promise<ReportItem[]> {
    const response = await this.get<string>('/secure/studentReports');
    const html = response.rawText;

    let reports: any[] = [];

    // Strategy 1: Extract JSON array from ng-init='initReports([...])'
    const initMatch = html.match(/initReports\s*\(\s*(\[.*?\])\s*\)/s);
    if (initMatch && initMatch[1]) {
      try {
        const rawJson = initMatch[1]
          .replace(/&quot;|&#34;/g, '"')
          .replace(/&amp;/g, '&');
        reports = JSON.parse(rawJson);
      } catch (e) {
        console.warn('[HttpPortalClient] Error parsing initReports JSON:', e);
      }
    }

    // Strategy 2: Extract table rows if ng-init was missing or empty
    if (!reports || reports.length === 0) {
      const rowRegex = /<tr[^>]*>[\s\S]*?<\/tr>/gi;
      const rows = html.match(rowRegex) || [];
      for (const row of rows) {
        const tdMatches = Array.from(row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
          m[1].replace(/<[^>]*>/g, '').trim()
        );
        const linkMatch = row.match(/href=["']([^"']*\.pdf[^"']*)["']/i);
        if (tdMatches.length >= 4 && linkMatch) {
          const sem = tdMatches[1];
          const type = tdMatches[2];
          const annotation = tdMatches[3];
          const file = linkMatch[1];
          if (sem && type) {
            reports.push({
              sem,
              type,
              annotation: annotation || `${type} for ${sem}`,
              file,
              show: true,
            });
          }
        }
      }
    }

    // Normalize reports into standard ReportItem structure
    return (reports || [])
      .map((r, idx) => {
        let fileUrl = (r.file || '').trim();
        if (fileUrl && !fileUrl.startsWith('http://') && !fileUrl.startsWith('https://')) {
          if (fileUrl.startsWith('/')) {
            fileUrl = `${this.BASE_URL}${fileUrl}`;
          } else {
            fileUrl = `${this.BASE_URL}/${fileUrl}`;
          }
        }

        const type = (r.type || 'Grade Report').trim();
        const sem = (r.sem || '').trim();
        const annotation = (r.annotation || `${type}${sem ? ` (${sem})` : ''}`).trim();
        const safeId = (sem + '-' + type).toLowerCase().replace(/[^a-z0-9_-]/g, '_') || `report_${idx}`;

        return {
          id: safeId,
          type,
          sem,
          annotation,
          file: fileUrl,
          show: r.show !== false && r.show !== 'false' && r.show !== 0,
        };
      })
      .filter((r) => r.show !== false && r.file && (r.file.includes('.pdf') || r.file.includes('report')));
  }

  /**
   * Directly downloads a report PDF to local file destination using authenticated session
   */
  public static async downloadPdfFile(fileUrl: string, targetPath: string): Promise<string> {
    const fullUrl = this.resolveUrl(fileUrl);
    const isTrustedShiksha = this.isStrictShikshaOrigin(fullUrl);
    const sessionCookie = this.activeSessionCookie;
    const sessionGeneration = this.sessionGeneration;

    const headers: Record<string, string> = {
      'User-Agent': this.BROWSER_USER_AGENT,
    };
    if (isTrustedShiksha) {
      headers['Referer'] = `${this.BASE_URL}/secure/studentReports`;
      if (sessionCookie) {
        headers['Cookie'] = sessionCookie;
      }
    }

    let downloadRes = await FileSystem.downloadAsync(fullUrl, targetPath, {
      headers,
    });

    if (
      isTrustedShiksha &&
      (downloadRes.status === 401 || downloadRes.status === 403 || downloadRes.status === 302)
    ) {
      console.warn('[HttpPortalClient] PDF download unauthorized. Attempting silent session recovery...');
      const recovered = await this.renewSession(sessionGeneration);
      if (recovered) {
        if (this.activeSessionCookie) {
          headers['Cookie'] = this.activeSessionCookie;
        }
        downloadRes = await FileSystem.downloadAsync(fullUrl, targetPath, {
          headers,
        });
      }
    }

    if (downloadRes.status !== 200) {
      throw new Error(`Server returned HTTP ${downloadRes.status} when downloading PDF`);
    }

    return targetPath;
  }

  /**
   * Parses raw attendance records list into normalized AttendanceRecord format
   */
  private static parseAttendanceRecords(raw: any[]): AttendanceRecord[] {
    if (!Array.isArray(raw)) return [];
    const list: AttendanceRecord[] = [];

    for (const item of raw) {
      if (!item) continue;
      if (typeof item === 'string') {
        const parts = item.split(/[:,-]/);
        list.push({
          date: parts[0] ? parts[0].trim() : item,
          status: parts[1] ? parts[1].trim() : 'Present',
        });
      } else if (Array.isArray(item)) {
        list.push({
          date: (item[0] || '').toString(),
          status: (item[1] || 'Present').toString(),
        });
      } else if (typeof item === 'object') {
        const keys = Object.keys(item);
        let dateVal = '';
        let statusVal = '';

        for (const k of keys) {
          const lk = k.toLowerCase();
          if (lk.includes('date') || lk.includes('day') || lk.includes('time') || lk.includes('session')) {
            dateVal = item[k];
            break;
          }
        }
        for (const k of keys) {
          const lk = k.toLowerCase();
          if (lk.includes('status') || lk.includes('attend') || lk.includes('present') || lk.includes('mark') || lk.includes('state')) {
            statusVal = item[k];
            break;
          }
        }
        if (!dateVal && keys.length > 0) dateVal = item[keys[0]];
        if (!statusVal && keys.length > 1) statusVal = item[keys[1]];

        const normalizeDate = (ds: string): string => {
          if (!ds) return '';
          const str = ds.trim();
          const ymd = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
          if (ymd) return `${ymd[3].padStart(2, '0')}-${ymd[2].padStart(2, '0')}-${ymd[1]}`;
          const y8 = str.match(/^(\d{4})(\d{2})(\d{2})$/);
          if (y8) return `${y8[3]}-${y8[2]}-${y8[1]}`;
          const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
          if (dmy) return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
          return str;
        };

        if (dateVal || statusVal) {
          list.push({
            date: normalizeDate(String(dateVal)),
            status: String(statusVal || 'Present'),
          });
        }
      }
    }

    return list;
  }

  /**
   * Parses registered courses table from /secure/studentMyCourses HTML
   */
  private static parseRegisteredCoursesFromHtml(html: string): Array<{
    courseCode: string;
    courseTitle: string;
    instructor: string;
    attendanceArg: string;
    srsStatus: {
      midSemAvailable: boolean;
      midSemUrl?: string;
      endSemAvailable: boolean;
      endSemUrl?: string;
    };
  }> {
    const courses: Array<{
      courseCode: string;
      courseTitle: string;
      instructor: string;
      attendanceArg: string;
      srsStatus: {
        midSemAvailable: boolean;
        midSemUrl?: string;
        endSemAvailable: boolean;
        endSemUrl?: string;
      };
    }> = [];

    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    const rows = html.match(rowRegex) || [];

    for (const row of rows) {
      const tdMatches = Array.from(row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) => m[1]);
      if (tdMatches.length >= 4) {
        const stripTags = (s: string) => s.replace(/<[^>]*>/g, '').trim();
        const courseCode = stripTags(tdMatches[0]);
        const courseTitle = stripTags(tdMatches[1]);
        const instructor = stripTags(tdMatches[2]).replace(/\s+/g, ' ');

        if (!courseCode || courseCode.toLowerCase().includes('course') || courseCode.toLowerCase().includes('no data')) {
          continue;
        }

        const actionCell = tdMatches[3];
        const argMatch = actionCell.match(/getAttendanceData\(['"](.*?)['"]\)/i);
        const attendanceArg = argMatch ? argMatch[1] : `${courseCode},`;

        const midSemMatch = actionCell.match(/href=["']([^"']*studentMidSemSRS[^"']*)["']/i);
        const midSemAvailable = !!midSemMatch;
        const midSemUrl = midSemMatch ? midSemMatch[1] : undefined;

        const endSemMatch = actionCell.match(/href=["']([^"']*studentSRS[^"']*)["']/i);
        const isEndSem = endSemMatch && !endSemMatch[1].includes('studentMidSemSRS');
        const endSemAvailable = !!isEndSem;
        const endSemUrl = isEndSem ? endSemMatch[1] : undefined;

        courses.push({
          courseCode,
          courseTitle,
          instructor,
          attendanceArg,
          srsStatus: {
            midSemAvailable,
            midSemUrl,
            endSemAvailable,
            endSemUrl,
          },
        });
      }
    }

    return courses;
  }

  /**
   * Fetches attendance metrics for a single course from /secure/studentMyCourseAttendance
   */
  public static async getCourseAttendance(
    courseId: string,
    roll: string
  ): Promise<{
    status: string;
    totalClasses: number;
    presentClasses: number;
    relPresentPercentage?: string;
    data: AttendanceRecord[];
  }> {
    const arg = courseId.endsWith(',') ? courseId : `${courseId},`;

    const response = await this.postJson<{
      status?: string;
      totalClasses?: number;
      presentClasses?: number;
      relPresentPercentage?: string;
      data?: any[];
      records?: any[];
      userAttendanceInfo?: any[];
    }>('/secure/studentMyCourseAttendance', {
      courseId: arg,
      roll: roll.trim(),
    }, { timeoutMs: 10000, priority: this.PRIORITY_ATTENDANCE });

    const resJson = response.data;
    if (resJson && resJson.status === 'ok') {
      const records = this.parseAttendanceRecords(
        resJson.data || resJson.records || resJson.userAttendanceInfo || []
      );
      return {
        status: 'ok',
        totalClasses: resJson.totalClasses ?? records.length,
        presentClasses: resJson.presentClasses ?? 0,
        relPresentPercentage: resJson.relPresentPercentage,
        data: records,
      };
    }

    return {
      status: 'error',
      totalClasses: 0,
      presentClasses: 0,
      data: [],
    };
  }

  /**
   * Extracts roll number from /secure/studentMyCourses HTML if embedded
   */
  private static extractRollFromMyCoursesHtml(html: string): string | undefined {
    const infoMatch = html.match(/id=["']userInfo["'][^>]*>([\s\S]*?)<\/div>/i);
    if (infoMatch) {
      try {
        const parsed = JSON.parse(infoMatch[1]);
        if (parsed && parsed.roll) return String(parsed.roll);
      } catch {}
    }
    // The raw page HTML-encodes this JSON inside ng-init (&#34;roll&#34;:24401)
    const rollMatch = html.match(
      /(?:["']|&quot;|&#34;)roll(?:["']|&quot;|&#34;)\s*:\s*(?:["']|&quot;|&#34;)?(\w+)/i
    );
    return rollMatch ? rollMatch[1] : undefined;
  }

  /**
   * Fetches one course without rejecting, so requests started early never surface as unhandled errors
   */
  private static async tryCourseAttendance(
    attendanceArg: string,
    roll: string
  ): Promise<
    | { result: Awaited<ReturnType<typeof HttpPortalClient.getCourseAttendance>> }
    | { error: unknown }
  > {
    try {
      return { result: await this.getCourseAttendance(attendanceArg, roll) };
    } catch (error) {
      return { error };
    }
  }

  /**
   * Fetches and caches attendance for every registered course.
   *
   * Courses known from the last sync are requested right away, in parallel with the My Courses page,
   * instead of waiting for that page. Once it arrives it stays authoritative: courses it does not list
   * are dropped, new ones are fetched, and a different roll number discards the early results.
   *
   * A course that fails to load keeps its last cached numbers rather than being reset to zero.
   */
  private static async loadAttendance(
    myCoursesPromise: Promise<HttpResponse<string>>,
    cachedRoll: string | undefined,
    resolveMissingRoll?: () => Promise<string>
  ): Promise<AttendanceData> {
    const epoch = this.syncEpoch;
    // Mark handled now; the rejection is still observed by the await below
    myCoursesPromise.catch(() => {});

    const cachedItems = new Map<string, AttendanceItem>();
    try {
      const cached = await CacheService.getCachedAttendanceData();
      for (const item of cached?.items ?? []) {
        cachedItems.set(item.courseCode, item);
      }
    } catch {
      // An unreadable cache only costs the head start
    }

    const early = new Map<string, ReturnType<typeof HttpPortalClient.tryCourseAttendance>>();
    if (cachedRoll) {
      for (const { attendanceArg } of cachedItems.values()) {
        if (attendanceArg && !early.has(attendanceArg)) {
          early.set(attendanceArg, this.tryCourseAttendance(attendanceArg, cachedRoll));
        }
      }
    }

    const html = (await myCoursesPromise).rawText;
    const courses = this.parseRegisteredCoursesFromHtml(html);
    if (courses.length === 0 && cachedItems.size > 0 && !html.includes('studentMyCourse')) {
      throw new PortalHttpError('Shiksha returned an unexpected My Courses page.', 'SERVER_ERROR');
    }

    const roll =
      this.extractRollFromMyCoursesHtml(html) ||
      cachedRoll ||
      (courses.length > 0 && resolveMissingRoll ? await resolveMissingRoll() : '');

    const failures: unknown[] = [];
    const items: AttendanceItem[] = await Promise.all(
      courses.map(async (course) => {
        const outcome = await ((roll === cachedRoll && early.get(course.attendanceArg)) ||
          this.tryCourseAttendance(course.attendanceArg, roll));

        const courseInfo = {
          courseCode: course.courseCode,
          courseTitle: course.courseTitle,
          instructor: course.instructor,
          attendanceArg: course.attendanceArg,
          srsStatus: course.srsStatus,
        };

        if ('error' in outcome) {
          console.warn(`[HttpPortalClient] Error fetching attendance for ${course.courseCode}:`, outcome.error);
          failures.push(outcome.error);
        }

        const cached = cachedItems.get(course.courseCode);
        const loaded = 'result' in outcome ? outcome.result : null;
        if (loaded?.status !== 'ok' && cached && cached.totalClasses > 0) {
          return { ...cached, ...courseInfo };
        }

        const total = loaded?.totalClasses ?? 0;
        const present = loaded?.presentClasses ?? 0;
        return {
          ...courseInfo,
          present,
          absent: Math.max(0, total - present),
          totalClasses: total,
          percentage: total > 0 ? (present / total) * 100 : loaded ? 100 : 0,
          records: loaded?.data ?? [],
        };
      })
    );

    // Nothing loaded at all: report the failure and leave the cache and its timestamp untouched
    if (courses.length > 0 && failures.length === courses.length) {
      throw failures[0];
    }

    const data: AttendanceData = {
      items,
      timestamp: new Date().toISOString(),
    };

    this.assertSyncCurrent(epoch);
    await CacheService.cacheAttendanceData(data);
    return data;
  }

  /**
   * Joins an attendance sync that is already running instead of sending the same requests twice
   */
  private static shareAttendanceSync(start: () => Promise<AttendanceData>): Promise<AttendanceData> {
    if (this.attendanceInFlight) return this.attendanceInFlight;
    const running = start().finally(() => {
      if (this.attendanceInFlight === running) this.attendanceInFlight = null;
    });
    this.attendanceInFlight = running;
    return running;
  }

  private static getMyCoursesPage(): Promise<HttpResponse<string>> {
    return this.get<string>('/secure/studentMyCourses', { priority: this.PRIORITY_ATTENDANCE });
  }

  /**
   * Directly synchronizes all course attendance records over HTTP in parallel
   */
  public static async syncAttendance(rollNumber?: string): Promise<AttendanceData> {
    return this.shareAttendanceSync(async () => {
      const myCoursesPromise = this.getMyCoursesPage();
      myCoursesPromise.catch(() => {});
      const roll =
        rollNumber || (await CacheService.getCachedProfileData().catch(() => null))?.roll;
      return this.loadAttendance(myCoursesPromise, roll);
    });
  }

  /**
   * Extracts a JSON argument from an Angular ng-init="fnName('...')" attribute.
   */
  private static parseNgInitJson<T = any>(html: string, fnName: string): T | null {
    const escaped = fnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regexObj = new RegExp(`${escaped}\\s*\\(\\s*['"]?(\\{[\\s\\S]*?\\})['"]?\\s*\\)`);
    const regexStr = new RegExp(`${escaped}\\s*\\(\\s*['"]([\\s\\S]*?)['"]\\s*\\)`);
    const match = html.match(regexObj) || html.match(regexStr);
    if (!match || !match[1]) return null;
    try {
      const raw = match[1].replace(/&quot;|&#34;/g, '"').replace(/&amp;/g, '&');
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  /**
   * Formats portal YYYY-MM-DD DOB strings into DD/MM/YYYY matching physical ID cards.
   */
  private static formatPortalDob(rawDob?: unknown): string | undefined {
    const clean = typeof rawDob === 'string' ? rawDob.trim() : '';
    if (!clean) return undefined;
    const iso = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso) {
      return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
    }
    return clean;
  }

  /**
   * Normalizes emergency contact numbers cleanly (adds +91 for 10-digit Indian numbers).
   */
  private static formatEmergencyPhone(rawPhone?: unknown): string | undefined {
    const clean = String(rawPhone ?? '').trim();
    if (!clean) return undefined;
    if (clean.startsWith('+')) return clean;
    const digits = clean.replace(/\D/g, '');
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    return clean;
  }

  /**
   * Converts a fetched Blob into a base64 string using FileReader.
   */
  private static readBlobAsBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx !== -1 ? result.slice(commaIdx + 1).trim() : '');
      };
      reader.onerror = () => reject(new Error('Failed to encode fetched image blob.'));
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Downloads the student's authenticated profile image into a base64 data URI
   * using fetch() (which shares React Native's IiserbOkHttpClientFactory SSL trust)
   * instead of expo-file-system's separate OkHttp stack.
   */
  private static async downloadProfilePhotoAsDataUri(
    photoUrl: string
  ): Promise<string | undefined> {
    const fullUrl = this.resolveUrl(photoUrl);
    if (!this.isStrictShikshaOrigin(fullUrl)) return undefined;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.DEFAULT_TIMEOUT_MS);

    try {
      const headers: Record<string, string> = {
        'User-Agent': this.BROWSER_USER_AGENT,
        Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5',
        Referer: `${this.BASE_URL}/secure/studenthome`,
      };
      if (this.activeSessionCookie) {
        headers['Cookie'] = this.activeSessionCookie;
      }

      const fetchPhoto = () =>
        fetch(fullUrl, {
          method: 'GET',
          headers,
          signal: controller.signal,
          redirect: 'follow',
          credentials: 'include',
        });

      const sessionGeneration = this.sessionGeneration;
      let res = await fetchPhoto();
      const redirectedToLogin =
        res.url && res.url.toLowerCase().includes('/login');

      if (res.status === 401 || res.status === 403 || redirectedToLogin) {
        const recovered = await this.renewSession(sessionGeneration);
        if (recovered && this.activeSessionCookie) {
          headers['Cookie'] = this.activeSessionCookie;
          res = await fetchPhoto();
        }
      }

      if (!res.ok) return undefined;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) return undefined;

      const blob = await res.blob();
      const base64 = await this.readBlobAsBase64(blob);
      if (!base64 || base64.length < 64) return undefined;

      // Validate raster image magic prefix so non-image error bodies are rejected
      const mime = base64.startsWith('/9j/')
        ? 'image/jpeg'
        : base64.startsWith('iVBOR')
          ? 'image/png'
          : base64.startsWith('R0lGOD')
            ? 'image/gif'
            : base64.startsWith('UklGR')
              ? 'image/webp'
              : null;

      if (!mime) return undefined;
      return `data:${mime};base64,${base64}`;
    } catch (e) {
      console.warn('[HttpPortalClient] Profile photo fetch failed:', e);
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Fetches and parses student profile and academic performance from /secure/studenthome
   */
  public static async getProfile(
    options: { skipCacheReports?: boolean } = {}
  ): Promise<ProfileData> {
    const response = await this.get('/secure/studenthome');
    const html = response.rawText;

    // 1. Extract JSON from ng-init="initProfileInfo('...')"
    let parsed: any = this.parseNgInitJson(html, 'initProfileInfo');

    if (!parsed) {
      // Fallback: search for profile JSON in document text
      const jsonMatch = html.match(/\{[\s\S]*?"roll"[\s\S]*?"name"[\s\S]*?\}/);
      if (jsonMatch) {
        try {
          parsed = JSON.parse(jsonMatch[0].replace(/&quot;|&#34;/g, '"').replace(/&amp;/g, '&'));
        } catch {}
      }
    }

    if (!parsed) {
      throw new Error('Unable to extract student profile information from portal.');
    }

    // 2. Extract discipline and program mappings if available
    const discpMap: Record<string, string> =
      this.parseNgInitJson<Record<string, string>>(html, 'initDiscp') || {};
    const programMap: Record<string, string> =
      this.parseNgInitJson<Record<string, string>>(html, 'initProgram') || {};

    const major = parsed.acadIISER && parsed.acadIISER.major ? parsed.acadIISER.major : '';
    const dept = (major && discpMap[major]) || (major ? major.toUpperCase() : (parsed.dept || ''));

    const rawProg = parsed.acadIISER?.prog ? String(parsed.acadIISER.prog) : '';
    const rawAdmProg = parsed.acadIISER?.admProg ? String(parsed.acadIISER.admProg) : '';
    const program = (rawProg && programMap[rawProg]) || rawProg || undefined;
    const admProgram = (rawAdmProg && programMap[rawAdmProg]) || rawAdmProg || undefined;

    // 3. Performance array extraction
    let performance: Array<{ sem: string; spi: number; cpi: number }> = [];
    if (Array.isArray(parsed.performance) && parsed.performance.length > 0) {
      performance = parsed.performance.map((p: any) => ({
        sem: String(p.sem || ''),
        spi: p.spi !== undefined ? Number(p.spi) : 0,
        cpi: p.cpi !== undefined ? Number(p.cpi) : 0,
      }));
    } else {
      // Fallback to initPrformanceRep if performance array inside profile is empty
      const pData = this.parseNgInitJson<any>(html, 'initPrformanceRep');
      if (pData && Array.isArray(pData.x)) {
        performance = pData.x.map((semName: string, sIdx: number) => ({
          sem: semName,
          spi: pData.ySPI && pData.ySPI[sIdx] !== undefined ? Number(pData.ySPI[sIdx]) : 0,
          cpi: pData.yCPI && pData.yCPI[sIdx] !== undefined ? Number(pData.yCPI[sIdx]) : 0,
        }));
      }
    }

    // 4. Photo URL resolution
    let photoUrl = '';
    if (parsed.profilePicture && typeof parsed.profilePicture === 'string') {
      photoUrl = parsed.profilePicture;
    } else if (parsed._attachments && parsed._id) {
      const attachKeys = Object.keys(parsed._attachments);
      const picKey = attachKeys.find((k) => {
        const lk = k.toLowerCase();
        return lk.includes('profilepic') || lk.includes('.jpg') || lk.includes('.png') || lk.includes('.jpeg');
      });
      if (picKey) {
        photoUrl = `https://shiksha.iiserb.ac.in/students/profilepic/${parsed._id}/${picKey}`;
      }
    }
    if (!photoUrl) {
      const imgMatch = html.match(/<img[^>]+src=["'](https?:\/\/[^"']*profilepic[^"']*)["']/i);
      if (imgMatch) {
        photoUrl = imgMatch[1];
      }
    }

    // Preserve existing photoBase64 from cache if roll matches, or download it once
    let photoBase64: string | undefined = undefined;
    const existingCache = await CacheService.getCachedProfileData();
    if (existingCache && existingCache.roll === String(parsed.roll || '') && existingCache.photoBase64) {
      photoBase64 = existingCache.photoBase64;
    } else if (photoUrl) {
      photoBase64 = await this.downloadProfilePhotoAsDataUri(photoUrl);
    }

    const dob = this.formatPortalDob(parsed.personal?.dob);
    const bloodGroup = parsed.personal?.bloodGroup
      ? String(parsed.personal.bloodGroup).trim()
      : undefined;
    const emergencyContact = this.formatEmergencyPhone(
      parsed.father?.phone || parsed.mother?.phone || parsed.guardian?.phone
    );
    const admissionDate = parsed.acadIISER?.admissionDate
      ? String(parsed.acadIISER.admissionDate).trim()
      : undefined;
    const abcId = parsed.acadIISER?.abcId ? String(parsed.acadIISER.abcId).trim() : undefined;
    const email = parsed.email ? String(parsed.email).trim() : undefined;

    const profileData: ProfileData = {
      name: String(parsed.name || ''),
      roll: String(parsed.roll || ''),
      dept,
      passedCourses:
        parsed.current && Array.isArray(parsed.current.passedCourses)
          ? parsed.current.passedCourses
          : (Array.isArray(parsed.passedCourses) ? parsed.passedCourses : []),
      failedCourses:
        parsed.current && Array.isArray(parsed.current.failedCourses)
          ? parsed.current.failedCourses
          : (Array.isArray(parsed.failedCourses) ? parsed.failedCourses : []),
      performance,
      photoUrl: photoUrl || undefined,
      photoBase64,
      program,
      admProgram,
      dob,
      bloodGroup,
      emergencyContact,
      admissionDate,
      abcId,
      email,
    };

    // 5. If reports are embedded in the profile, cache them immediately (unless caller handles getStudentReports concurrently)
    if (!options.skipCacheReports && Array.isArray(parsed.reports) && parsed.reports.length > 0) {
      try {
        const normalizedReports: ReportItem[] = parsed.reports
          .map((r: any, idx: number) => {
            let fileUrl = r.file || '';
            if (fileUrl && !fileUrl.startsWith('http')) {
              fileUrl = fileUrl.startsWith('/')
                ? `https://shiksha.iiserb.ac.in${fileUrl}`
                : `https://shiksha.iiserb.ac.in/${fileUrl}`;
            }
            const type = (r.type || 'Grade Report').trim();
            const sem = (r.sem || '').trim();
            const annotation = (r.annotation || `${type}${sem ? ` (${sem})` : ''}`).trim();
            const safeId = `${sem}-${type}`.toLowerCase().replace(/[^a-z0-9_-]/g, '_') || `report_${idx}`;
            return {
              id: safeId,
              type,
              sem,
              annotation,
              file: fileUrl,
              show: r.show !== false,
            };
          })
          .filter((r: any) => r.show !== false && r.file && r.file.length > 0);

        if (normalizedReports.length > 0) {
          await CacheService.cacheReportsData(normalizedReports);
        }
      } catch (e) {
        console.warn('[HttpPortalClient] Error caching embedded reports:', e);
      }
    }

    return profileData;
  }

  /**
   * Syncs profile data directly via HTTP and caches it locally
   */
  public static async syncProfile(
    options: { skipCacheReports?: boolean } = {}
  ): Promise<ProfileData> {
    const epoch = this.syncEpoch;
    const profile = await this.getProfile(options);
    this.assertSyncCurrent(epoch);
    await CacheService.cacheProfileData(profile);
    return profile;
  }

  /**
   * Fetches official course details & syllabus metadata from /secure/courseMoreDetails
   */
  public static async getCourseDetail(courseCode: string): Promise<CourseDetail | null> {
    const code = (courseCode || '').trim().toUpperCase();
    if (!code) return null;

    try {
      const response = await this.postJson<{
        value?: number;
        moreDetails?: Record<string, any>;
      }>('/secure/courseMoreDetails', {
        courseId: code,
      }, { timeoutMs: 8000 });

      const resData = response.data;
      if (resData && resData.value !== 0 && resData.moreDetails) {
        const d = resData.moreDetails;
        const cleanText = (t: any): string => {
          if (!t) return '';
          return HtmlParser.stripHtml(String(t));
        };

        const parseList = (html: any): string[] => {
          if (!html) return [];
          return HtmlParser.parseListItems(String(html));
        };

        const rawCredits = d['Credits'] ?? d['credits'] ?? d['Credit'] ?? d['credit'];
        const credits = rawCredits !== undefined && rawCredits !== null ? String(rawCredits).trim() : '';

        return {
          courseCode: code,
          courseTitle: cleanText(d['Course Title'] || d['courseTitle']),
          credits: credits,
          slot: (d['Slot'] || d['slot'] || 'N/A').toString().trim(),
          instructors: cleanText(d['Instructors'] || d['instructors']),
          tutors: cleanText(d['Tutors'] || d['tutors']),
          teachingAssistants: cleanText(d['Teaching Assistants'] || d['teachingAssistants']),
          prerequisites: cleanText(d['Prerequisites'] || d['prerequisites']),
          otherPrerequisites: cleanText(d['Other Prerequisites'] || d['otherPrerequisites']),
          learningObjectives: parseList(d['Learning Objectives'] || d['learningObjectives']),
          textBooks: parseList(d['Text Books'] || d['textBooks']),
          referenceBooks: parseList(d['Reference Books'] || d['referenceBooks']),
          content: cleanText(d['Content'] || d['content']),
          remark: cleanText(d['Remark'] || d['remark']),
        };
      }
    } catch (e) {
      console.warn(`[HttpPortalClient] Error fetching courseMoreDetails for ${code}:`, e);
    }

    return null;
  }

  /**
   * Fetches component-wise evaluation marks from /secure/studentMyCourseInSpreadsheetdb
   */
  public static async getCourseMarks(
    courseCode: string,
    courseTitle?: string
  ): Promise<CourseMarksData> {
    const code = (courseCode || '').trim().toUpperCase();
    if (!code) {
      return { courseCode: '', courseTitle, components: [] };
    }

    const response = await this.postJson<{
      status?: string;
      msg?: string;
      data?: Record<string, { val?: unknown; remark?: unknown } | unknown>;
    }>(
      '/secure/studentMyCourseInSpreadsheetdb',
      { courseId: code },
      { timeoutMs: 8000 }
    );

    const resData = response.data;
    if (resData?.status === 'ok' && resData.data && typeof resData.data === 'object') {
      const components: CourseMarkItem[] = [];
      for (const [rawKey, rawEntry] of Object.entries(resData.data)) {
        const componentName = HtmlParser.stripHtml(rawKey);
        if (!componentName) continue;

        const isObj = rawEntry !== null && typeof rawEntry === 'object';
        const rawVal = isObj ? (rawEntry as { val?: unknown }).val : rawEntry;
        const rawRemark = isObj ? (rawEntry as { remark?: unknown }).remark : '';

        const value =
          rawVal !== undefined && rawVal !== null
            ? HtmlParser.stripHtml(String(rawVal))
            : '';
        const remarks =
          rawRemark !== undefined && rawRemark !== null
            ? HtmlParser.stripHtml(String(rawRemark))
            : '';

        components.push({
          componentName,
          value: value || '—',
          remarks: remarks || undefined,
        });
      }

      const result: CourseMarksData = {
        courseCode: code,
        courseTitle,
        components,
        lastUpdated: new Date().toISOString(),
      };

      if (components.length > 0) {
        await CacheService.cacheCourseMarks(code, result);
      }
      return result;
    }

    return {
      courseCode: code,
      courseTitle,
      components: [],
      emptyMessage:
        typeof resData?.msg === 'string' && resData.msg.trim()
          ? HtmlParser.stripHtml(resData.msg)
          : undefined,
    };
  }

  /**
   * Checks whether a cached CourseDetail entry already contains substantive syllabus/metadata
   */
  private static hasCachedCourseDetail(detail: CourseDetail | undefined): boolean {
    if (!detail) return false;
    return Boolean(
      detail.credits ||
      (detail.slot && detail.slot !== 'N/A') ||
      detail.content ||
      (detail.learningObjectives && detail.learningObjectives.length > 0)
    );
  }

  /**
   * Builds registered courses and fetches /secure/courseMoreDetails only for uncached courses
   * (unless forceRefreshDetails is true).
   */
  private static async resolveCoursesAndDetails(
    rawCourses: ReturnType<typeof HttpPortalClient.parseRegisteredCoursesFromHtml>,
    options: { forceRefreshDetails?: boolean } = {}
  ): Promise<{
    courses: Course[];
    courseDetails: Record<string, CourseDetail>;
  }> {
    const courses: Course[] = rawCourses.map((c) => ({
      courseCode: c.courseCode,
      courseTitle: c.courseTitle,
      instructor: c.instructor,
      srsStatus: {
        midSemAvailable: c.srsStatus.midSemAvailable,
        midSemUrl: c.srsStatus.midSemUrl,
        endSemAvailable: c.srsStatus.endSemAvailable,
        endSemUrl: c.srsStatus.endSemUrl,
      },
    }));

    const cachedDetails = (await CacheService.getCachedCourseDetails()) || {};
    const courseDetails: Record<string, CourseDetail> = { ...cachedDetails };

    const coursesToFetch = options.forceRefreshDetails
      ? rawCourses
      : rawCourses.filter((c) => {
          const code = c.courseCode.trim().toUpperCase();
          return !this.hasCachedCourseDetail(courseDetails[code]);
        });

    await Promise.all(
      coursesToFetch.map(async (c) => {
        const code = c.courseCode.trim().toUpperCase();
        try {
          const detail = await this.getCourseDetail(code);
          if (detail) {
            courseDetails[code] = {
              ...detail,
              courseTitle: detail.courseTitle || c.courseTitle,
              instructors: detail.instructors || c.instructor,
            };
          }
        } catch (e) {
          console.warn(`[HttpPortalClient] Failed to fetch details for ${code}:`, e);
        }
      })
    );

    return { courses, courseDetails };
  }

  /**
   * Fetches registered courses list and course details from /secure/studentMyCourses
   */
  public static async getCourses(
    options: { forceRefreshDetails?: boolean } = {}
  ): Promise<{
    courses: Course[];
    courseDetails: Record<string, CourseDetail>;
  }> {
    const response = await this.get('/secure/studentMyCourses');
    const rawCourses = this.parseRegisteredCoursesFromHtml(response.rawText);
    return this.resolveCoursesAndDetails(rawCourses, options);
  }

  /**
   * Syncs registered courses directly via HTTP and caches them locally
   */
  public static async syncCourses(
    options: { forceRefreshDetails?: boolean } = {}
  ): Promise<{
    courses: Course[];
    courseDetails: Record<string, CourseDetail>;
  }> {
    const epoch = this.syncEpoch;
    const result = await this.getCourses(options);
    this.assertSyncCurrent(epoch);
    await CacheService.cacheCoursesData(result.courses);
    if (result.courseDetails && Object.keys(result.courseDetails).length > 0) {
      await CacheService.cacheCourseDetails(result.courseDetails);
    }
    return result;
  }

  /**
   * Parses Shiksha /secure/studentClassTimeTable HTML into structured TimetableEntries,
   * semester label, and unslotted courses (e.g. labs).
   */
  public static parseTimetableFromHtml(html: string): {
    semester: string;
    slottedEntries: TimetableEntry[];
    unslottedCourses: UnslottedCourse[];
  } {
    const noCommentsHtml = html.replace(/<!--[\s\S]*?-->/g, '');

    // 1. Extract semester string (e.g. "2026-2027-1")
    const semMatch = noCommentsHtml.match(
      /My\s+Time\s+Table\s+for\s+([^\s<]+)\s+Semester/i
    );
    const semester = semMatch ? semMatch[1].trim() : '';

    // 2. Parse time columns from table headers (fallback to standard 9-period IISERB schedule)
    const parseTimeTo24hMinutes = (timeStr: string): number => {
      const [hRaw, mRaw] = timeStr.split(':').map((n) => parseInt(n, 10));
      const hour = Number.isFinite(hRaw) ? (hRaw < 8 ? hRaw + 12 : hRaw) : 9;
      const min = Number.isFinite(mRaw) ? mRaw : 0;
      return hour * 60 + min;
    };

    const parsedPeriods: Array<{ startMinutes: number; endMinutes: number }> = [];
    const printSectionMatch = noCommentsHtml.match(/<div[^>]*id=["']printIt["'][^>]*>([\s\S]*?)<\/table>/i);
    const tableHtml = printSectionMatch ? printSectionMatch[1] : noCommentsHtml;
    const thRegex = /<th[^>]*>([\s\S]*?)<\/th>/gi;
    let thMatch: RegExpExecArray | null;
    while ((thMatch = thRegex.exec(tableHtml)) !== null) {
      const text = HtmlParser.stripHtml(thMatch[1]);
      const timeRange = text.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
      if (timeRange) {
        const startMinutes = parseTimeTo24hMinutes(timeRange[1]);
        let endMinutes = parseTimeTo24hMinutes(timeRange[2]);
        if (endMinutes <= startMinutes) endMinutes += 12 * 60;
        parsedPeriods.push({ startMinutes, endMinutes });
      }
    }

    const periods =
      parsedPeriods.length >= 5
        ? parsedPeriods
        : [
            { startMinutes: 9 * 60, endMinutes: 9 * 60 + 55 },
            { startMinutes: 10 * 60, endMinutes: 10 * 60 + 55 },
            { startMinutes: 11 * 60, endMinutes: 11 * 60 + 55 },
            { startMinutes: 12 * 60, endMinutes: 12 * 60 + 55 },
            { startMinutes: 14 * 60, endMinutes: 14 * 60 + 55 },
            { startMinutes: 15 * 60, endMinutes: 15 * 60 + 55 },
            { startMinutes: 16 * 60, endMinutes: 16 * 60 + 55 },
            { startMinutes: 17 * 60, endMinutes: 17 * 60 + 55 },
            { startMinutes: 18 * 60, endMinutes: 18 * 60 + 55 },
          ];

    // 3. Parse ng-init="init('[...]', ...)" JSON payload
    const slottedEntries: TimetableEntry[] = [];
    const initMatch = noCommentsHtml.match(/ng-init\s*=\s*"init\(\s*'([^']*)'/i) ||
      noCommentsHtml.match(/ng-init\s*=\s*'init\(\s*"([^"]*)"/i);

    if (initMatch && initMatch[1]) {
      const decodedJson = initMatch[1]
        .replace(/&#34;|&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>');

      try {
        const rawItems = JSON.parse(decodedJson);
        if (Array.isArray(rawItems)) {
          const courseColorMap: Record<string, string> = {};
          let colorIdx = 0;

          for (const item of rawItems) {
            const courseCode = String(item?.course || '').trim().toUpperCase();
            const courseTitle = HtmlParser.stripHtml(String(item?.cname || courseCode));
            const room = HtmlParser.stripHtml(String(item?.class || ''));
            const slotName = String(item?.slotName || '').trim();
            const slotIds: number[] = Array.isArray(item?.slot) ? item.slot : [];

            if (!courseCode || slotIds.length === 0) continue;

            if (!courseColorMap[courseCode]) {
              courseColorMap[courseCode] =
                DEFAULT_TIMETABLE_PALETTE[colorIdx % DEFAULT_TIMETABLE_PALETTE.length];
              colorIdx++;
            }

            const periodCount = periods.length;
            for (const rawId of slotIds) {
              const slotId = Number(rawId);
              if (!Number.isFinite(slotId) || slotId < 1) continue;
              const dayIndex = Math.floor((slotId - 1) / periodCount);
              const periodIndex = (slotId - 1) % periodCount;
              if (dayIndex < 0 || dayIndex > 6) continue;
              const period = periods[periodIndex];
              if (!period) continue;

              slottedEntries.push({
                id: `shiksha_${courseCode}_${slotId}`,
                dayIndex,
                startMinutes: period.startMinutes,
                endMinutes: period.endMinutes,
                courseCode,
                courseTitle,
                room: room || undefined,
                slotName: slotName || undefined,
                type: 'class',
                color: courseColorMap[courseCode],
                source: 'shiksha',
              });
            }
          }
        }
      } catch (e) {
        console.warn('[HttpPortalClient] Failed to parse timetable init JSON:', e);
      }
    }

    // 4. Parse Note section for unslotted courses (e.g. Lab courses)
    const unslottedCourses: UnslottedCourse[] = [];
    const seenUnslotted = new Set<string>();
    const unslottedRegex =
      /Course[\s\S]{0,60}?([A-Z]{2,6}\s*\d{2,4}[A-Z]?)\s*(?:&nbsp;|\s)*:\s*([\s\S]*?)has\s+not\s+been\s+assigned\s+any\s+slot/gi;
    let unslottedMatch: RegExpExecArray | null;
    while ((unslottedMatch = unslottedRegex.exec(noCommentsHtml)) !== null) {
      const courseCode = unslottedMatch[1].replace(/\s+/g, '').toUpperCase();
      const courseTitle = HtmlParser.stripHtml(unslottedMatch[2]);
      if (courseCode && !seenUnslotted.has(courseCode)) {
        seenUnslotted.add(courseCode);
        unslottedCourses.push({
          courseCode,
          courseTitle: courseTitle || courseCode,
        });
      }
    }

    return { semester, slottedEntries, unslottedCourses };
  }

  /**
   * Fetches and syncs the student's class timetable.
   * Prefers the DOAA interactive HTML timetable (exact classes, lab batches & rooms decoded by roll number)
   * and falls back to Shiksha /secure/studentClassTimeTable if unavailable or roll number is missing.
   * Preserves custom user edits within the same semester; resets automatically on a new semester.
   */
  public static async syncTimetable(options: {
    rollNumber?: string;
    forceRefresh?: boolean;
  } = {}): Promise<TimetableData> {
    const epoch = this.syncEpoch;
    const cached = await CacheService.getCachedTimetableData();
    const resolvedRoll =
      options.rollNumber ||
      (await CacheService.getCachedProfileData().catch(() => null))?.roll ||
      '';

    if (resolvedRoll) {
      const doaaResult = await DoaaTimetableService.tryBuildTimetableForRoll(resolvedRoll, {
        forceRefresh: options.forceRefresh,
        shouldPersist: () => this.syncEpoch === epoch,
      });
      if (doaaResult) {
        this.assertSyncCurrent(epoch);
        const isNewSemester =
          !!cached &&
          doaaResult.semester !== '' &&
          cached.semester !== '' &&
          cached.semester !== doaaResult.semester;
        const shouldPreserveCustomEdits =
          !!cached && cached.hasCustomEdits && !isNewSemester;

        const timetableData: TimetableData = {
          semester: doaaResult.semester || cached?.semester || '',
          fetchedAt: new Date().toISOString(),
          baselineSignature: doaaResult.baselineSignature,
          baselineEntries: doaaResult.baselineEntries,
          entries: shouldPreserveCustomEdits ? cached.entries : doaaResult.baselineEntries,
          unslottedCourses: [],
          hasCustomEdits: shouldPreserveCustomEdits,
        };

        await CacheService.cacheTimetableData(timetableData);
        return timetableData;
      }
    }

    this.assertSyncCurrent(epoch);
    const response = await this.get<string>('/secure/studentClassTimeTable');
    const html = response.rawText;

    const { semester, slottedEntries, unslottedCourses } =
      this.parseTimetableFromHtml(html);

    const baselineEntries: TimetableEntry[] = [
      ...slottedEntries,
      ...buildDefaultLunchEntries(),
    ].sort(
      (a, b) =>
        a.dayIndex - b.dayIndex ||
        a.startMinutes - b.startMinutes ||
        a.courseCode.localeCompare(b.courseCode)
    );

    const baselineSignature = JSON.stringify({
      semester,
      slotted: slottedEntries
        .map((e) => `${e.dayIndex}:${e.startMinutes}:${e.courseCode}:${e.room || ''}`)
        .sort(),
      unslotted: unslottedCourses.map((u) => u.courseCode).sort(),
    });

    const isNewSemester =
      !!cached &&
      semester !== '' &&
      cached.semester !== '' &&
      cached.semester !== semester;

    const shouldPreserveCustomEdits =
      !!cached && cached.hasCustomEdits && !isNewSemester;

    const timetableData: TimetableData = {
      semester: semester || cached?.semester || '',
      fetchedAt: new Date().toISOString(),
      baselineSignature,
      baselineEntries,
      entries: shouldPreserveCustomEdits ? cached.entries : baselineEntries,
      unslottedCourses,
      hasCustomEdits: shouldPreserveCustomEdits,
    };

    this.assertSyncCurrent(epoch);
    await CacheService.cacheTimetableData(timetableData);
    return timetableData;
  }

  /**
   * Performs a parallelized complete portal sync of Profile, Courses, Attendance, Timetable, and Reports.
   * Fetches /secure/studentMyCourses once and overlaps all independent requests without a sequential waterfall.
   *
   * Handlers receive each section as soon as it is ready, so attendance never waits for slower pages.
   * If a required section fails, the others still finish before the first error is thrown.
   */
  public static async syncAll(
    options: { forceRefreshDetails?: boolean; handlers?: SyncAllHandlers } = {}
  ): Promise<{
    profile: ProfileData;
    courses: Course[];
    courseDetails: Record<string, CourseDetail>;
    attendance: AttendanceData;
    reports: ReportItem[];
    timetable?: TimetableData;
  }> {
    const { handlers } = options;
    const epoch = this.syncEpoch;

    // Attendance first: it claims its request slots before the slower pages below
    const myCoursesPromise = this.getMyCoursesPage();
    myCoursesPromise.catch(() => {});
    const cachedRoll = (await CacheService.getCachedProfileData().catch(() => null))?.roll;
    let profilePromise: Promise<ProfileData>;
    const attendancePromise = this.shareAttendanceSync(() =>
      this.loadAttendance(myCoursesPromise, cachedRoll, async () => (await profilePromise).roll)
    ).then((attendance) => {
      handlers?.onAttendance?.(attendance);
      return attendance;
    });

    profilePromise = this.syncProfile({ skipCacheReports: true }).then((profile) => {
      handlers?.onProfile?.(profile);
      return profile;
    });

    const reportsPromise: Promise<ReportItem[]> = (async () => {
      try {
        const fetchedReports = await this.getStudentReports();
        if (fetchedReports.length > 0) {
          await CacheService.cacheReportsData(fetchedReports);
        }
        return fetchedReports;
      } catch (e) {
        console.warn('[HttpPortalClient] Error syncing reports in syncAll:', e);
        return (await CacheService.getCachedReportsData()) || [];
      }
    })();

    const timetablePromise: Promise<TimetableData | undefined> = (async () => {
      try {
        const rollForTimetable =
          cachedRoll || (await profilePromise.catch(() => null))?.roll || '';
        this.assertSyncCurrent(epoch);
        const freshTimetable = await this.syncTimetable({
          rollNumber: rollForTimetable || undefined,
          forceRefresh: options.forceRefreshDetails,
        });
        this.assertSyncCurrent(epoch);
        handlers?.onTimetable?.(freshTimetable);
        return freshTimetable;
      } catch (e) {
        if (this.syncEpoch !== epoch) return undefined;
        console.warn('[HttpPortalClient] Error syncing timetable in syncAll:', e);
        return (await CacheService.getCachedTimetableData()) || undefined;
      }
    })();

    const coursesResultPromise = (async () => {
      const rawCourses = this.parseRegisteredCoursesFromHtml((await myCoursesPromise).rawText);
      const result = await this.resolveCoursesAndDetails(rawCourses, options);
      this.assertSyncCurrent(epoch);
      await CacheService.cacheCoursesData(result.courses);
      if (result.courseDetails && Object.keys(result.courseDetails).length > 0) {
        await CacheService.cacheCourseDetails(result.courseDetails);
      }
      handlers?.onCourses?.(result.courses, result.courseDetails);
      return result;
    })();

    const sections = [
      profilePromise,
      coursesResultPromise,
      attendancePromise,
      reportsPromise,
      timetablePromise,
    ] as const;
    // Let every section finish (and publish) before reporting a failure
    await Promise.allSettled(sections);
    const [profile, coursesResult, attendance, reports, timetable] = await Promise.all(sections);

    this.assertSyncCurrent(epoch);
    await CacheService.setLastSyncTime(Date.now());

    return {
      profile,
      courses: coursesResult.courses,
      courseDetails: coursesResult.courseDetails,
      attendance,
      reports,
      timetable,
    };
  }
}

