import {
  buildCumulativeSeries,
  buildUtcDateRange,
  renderLifetimeUsersBadgeSvg,
  renderLifetimeUsersChartSvg,
} from './chart.ts';

export interface D1Meta {
  changes?: number;
}

export interface D1RunResult {
  meta?: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<D1RunResult>;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatement;
}

export interface RateLimiterLike {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  DB: D1DatabaseLike;
  PING_HMAC_SECRET?: string;
  MAX_DAILY_NEW_INSTALLS?: string;
  PING_RATE_LIMITER?: RateLimiterLike;
}

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;
const REPO_SERVER_URL = 'https://github.com/abhay-bhagat-319/Project_S/tree/main/server';
const MAX_BODY_BYTES = 512;
const MAX_CLOCK_SKEW_SECONDS = 300;
const POW_PREFIX = '000';
const DEFAULT_MAX_DAILY_NEW_INSTALLS = 2000;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

const textEncoder = new TextEncoder();

function svgResponse(svg: string, maxAgeSeconds = 3600): Response {
  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': `public, max-age=${maxAgeSeconds}, s-maxage=${maxAgeSeconds}`,
      'Access-Control-Allow-Origin': '*',
    },
  });
}

async function handleChartSvg(url: URL, env: Env): Promise<Response> {
  const daysParam = Number(url.searchParams.get('days') || '30');
  const dates = buildUtcDateRange(Number.isFinite(daysParam) ? daysParam : 30);
  const startDate = dates[0];

  const [totalUsers, dailyResult] = await Promise.all([
    getTotalLifetimeUsers(env.DB),
    env.DB.prepare(
      'SELECT first_seen_date, COUNT(*) AS count FROM lifetime_installs WHERE first_seen_date >= ? GROUP BY first_seen_date ORDER BY first_seen_date ASC'
    )
      .bind(startDate)
      .all<{ first_seen_date: string; count: number | string }>(),
  ]);

  const series = buildCumulativeSeries(dates, dailyResult.results ?? [], totalUsers);
  const svg = renderLifetimeUsersChartSvg({
    points: series.points,
    totalUsers,
    windowNewUsers: series.windowNewUsers,
    todayNewUsers: series.todayNewUsers,
  });
  return svgResponse(svg);
}

async function handleBadgeSvg(env: Env): Promise<Response> {
  const totalUsers = await getTotalLifetimeUsers(env.DB);
  return svgResponse(renderLifetimeUsersBadgeSvg(totalUsers));
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function bufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!SHA256_HEX_REGEX.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function verifyProofOfWork(installHash: string, timestamp: number, nonce: number): Promise<boolean> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(`${installHash}:${timestamp}:${nonce}`)
  );
  return bufferToHex(digest).startsWith(POW_PREFIX);
}

async function verifyHmacSignature(
  secret: string,
  installHash: string,
  timestamp: number,
  nonce: number,
  signatureHex: string
): Promise<boolean> {
  const sigBytes = hexToBytes(signatureHex);
  if (!sigBytes) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );

  return crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    textEncoder.encode(`${installHash}:${timestamp}:${nonce}`)
  );
}

async function getTotalLifetimeUsers(db: D1DatabaseLike): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS total FROM lifetime_installs')
    .first<{ total: number | string }>();
  const parsed = Number(row?.total ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function handlePing(request: Request, env: Env): Promise<Response> {
  // 1. Optional Cloudflare ephemeral edge rate limit (never writes IPs to D1 or logs)
  if (env.PING_RATE_LIMITER) {
    const edgeIp = request.headers.get('cf-connecting-ip') || 'unknown';
    const { success } = await env.PING_RATE_LIMITER.limit({ key: `ping:${edgeIp}` });
    if (!success) {
      return jsonResponse({ ok: false, error: 'Too many requests. Please try again later.' }, 429);
    }
  }

  // 2. Reject oversized payloads before parsing JSON or touching D1
  const declaredLen = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'Payload too large.' }, 413);
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ ok: false, error: 'Unable to read request body.' }, 400);
  }

  if (rawText.length > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'Payload too large.' }, 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  if (typeof payload !== 'object' || payload === null) {
    return jsonResponse({ ok: false, error: 'JSON object body required.' }, 400);
  }

  const { installHash, timestamp, nonce, signature } = payload as Record<string, unknown>;

  if (typeof installHash !== 'string' || !SHA256_HEX_REGEX.test(installHash)) {
    return jsonResponse(
      { ok: false, error: 'installHash must be a 64-character lowercase SHA-256 hex digest.' },
      400
    );
  }

  // 3. Anti-replay timestamp window check
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (
    typeof timestamp !== 'number' ||
    !Number.isInteger(timestamp) ||
    Math.abs(nowSeconds - timestamp) > MAX_CLOCK_SKEW_SECONDS
  ) {
    return jsonResponse({ ok: false, error: 'Stale or invalid request timestamp.' }, 403);
  }

  if (typeof nonce !== 'number' || !Number.isInteger(nonce) || nonce < 0) {
    return jsonResponse({ ok: false, error: 'Invalid Proof-of-Work nonce.' }, 400);
  }

  // 4. Verify client Proof-of-Work before touching D1
  const powValid = await verifyProofOfWork(installHash, timestamp, nonce);
  if (!powValid) {
    return jsonResponse({ ok: false, error: 'Invalid Proof-of-Work.' }, 403);
  }

  // 5. Verify build-time HMAC app signature (keeps repo scrapers & unofficial builds out)
  const hmacSecret = (env.PING_HMAC_SECRET || '').trim();
  if (hmacSecret.length > 0) {
    if (typeof signature !== 'string') {
      return jsonResponse({ ok: false, error: 'Missing app signature.' }, 401);
    }
    const sigValid = await verifyHmacSignature(hmacSecret, installHash, timestamp, nonce, signature);
    if (!sigValid) {
      return jsonResponse({ ok: false, error: 'Invalid app signature.' }, 401);
    }
  }

  // 6. Check if already counted before applying daily new-install circuit breaker
  const existing = await env.DB.prepare(
    'SELECT 1 AS found FROM lifetime_installs WHERE install_hash = ?'
  )
    .bind(installHash)
    .first<{ found: number }>();

  if (existing) {
    const totalUsers = await getTotalLifetimeUsers(env.DB);
    return jsonResponse({
      ok: true,
      counted: false,
      alreadyCounted: true,
      totalUsers,
    });
  }

  const firstSeenDate = new Date().toISOString().slice(0, 10);
  const parsedMaxDaily = Number(env.MAX_DAILY_NEW_INSTALLS ?? DEFAULT_MAX_DAILY_NEW_INSTALLS);
  const maxDailyNewInstalls =
    Number.isFinite(parsedMaxDaily) && parsedMaxDaily > 0
      ? parsedMaxDaily
      : DEFAULT_MAX_DAILY_NEW_INSTALLS;

  const dailyRow = await env.DB.prepare(
    'SELECT COUNT(*) AS todayTotal FROM lifetime_installs WHERE first_seen_date = ?'
  )
    .bind(firstSeenDate)
    .first<{ todayTotal: number | string }>();
  const todayTotal = Number(dailyRow?.todayTotal ?? 0);

  if (Number.isFinite(todayTotal) && todayTotal >= maxDailyNewInstalls) {
    return jsonResponse(
      { ok: false, error: 'Daily new-install protection limit reached. Please retry later.' },
      429
    );
  }

  const insertResult = await env.DB.prepare(
    'INSERT OR IGNORE INTO lifetime_installs (install_hash, first_seen_date) VALUES (?, ?)'
  )
    .bind(installHash, firstSeenDate)
    .run();

  const counted = (insertResult.meta?.changes ?? 0) > 0;
  const totalUsers = await getTotalLifetimeUsers(env.DB);

  return jsonResponse({
    ok: true,
    counted,
    alreadyCounted: !counted,
    totalUsers,
  });
}

async function handleTransparencyInfo(env: Env): Promise<Response> {
  const totalLifetimeUsers = await getTotalLifetimeUsers(env.DB);
  return jsonResponse({
    service: 'Project_S Lifetime User Counter',
    totalLifetimeUsers,
    howItWorks:
      'On first launch after tapping "OK, I understand", official builds send a single one-way SHA-256 hash derived from the app-scoped Android ID. Duplicate pings after Clear Data, uninstall/reinstall, or version updates are ignored by the primary key constraint.',
    dataStored: [
      'install_hash (64-char one-way SHA-256 hex digest)',
      'first_seen_date (UTC YYYY-MM-DD)',
    ],
    dataNeverCollected: [
      'IP addresses',
      'Names or roll numbers',
      'LDAP credentials',
      'Device model, OS version, or analytics events',
    ],
    abuseProtections: [
      'Build-time HMAC-SHA256 release signature (injected only in official CI builds)',
      'Per-ping Proof-of-Work challenge and 5-minute anti-replay timestamp window',
      'Strict 512-byte payload limit, ephemeral edge rate limiting, and daily new-insert cap',
    ],
    endpoints: {
      'GET /': 'Returns this transparency summary and total lifetime user count',
      'GET /stats': 'Alias for GET /',
      'GET /chart.svg': 'Embeddable SVG growth graph (cached 1h for GitHub README)',
      'GET /badge.svg': 'Compact SVG lifetime-users badge (cached 1h for GitHub README)',
      'POST /ping': 'Accepts signed PoW ping payload and counts once per lifetime',
    },
    sourceCode: REPO_SERVER_URL,
  });
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'GET' && (pathname === '/' || pathname === '/stats')) {
    return handleTransparencyInfo(env);
  }

  if (request.method === 'GET' && pathname === '/chart.svg') {
    return handleChartSvg(url, env);
  }

  if (request.method === 'GET' && pathname === '/badge.svg') {
    return handleBadgeSvg(env);
  }

  if (request.method === 'POST' && (pathname === '/ping' || pathname === '/api/ping')) {
    return handlePing(request, env);
  }

  return jsonResponse({ ok: false, error: 'Not found' }, 404);
}

export default {
  fetch: handleRequest,
};
