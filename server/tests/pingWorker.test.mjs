import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { handleRequest } from '../src/index.ts';

function createMockDb() {
  const rows = new Map();
  return {
    rows,
    prepare(query) {
      let bound = [];
      const stmt = {
        bind(...values) {
          bound = values;
          return stmt;
        },
        async run() {
          if (query.includes('INSERT OR IGNORE INTO lifetime_installs')) {
            const [hash, date] = bound;
            if (rows.has(hash)) {
              return { meta: { changes: 0 } };
            }
            rows.set(hash, date);
            return { meta: { changes: 1 } };
          }
          throw new Error(`Unexpected run query: ${query}`);
        },
        async first() {
          if (query.includes('SELECT 1 AS found FROM lifetime_installs WHERE install_hash = ?')) {
            const [hash] = bound;
            return rows.has(hash) ? { found: 1 } : null;
          }
          if (query.includes('SELECT COUNT(*) AS todayTotal FROM lifetime_installs WHERE first_seen_date = ?')) {
            const [date] = bound;
            let todayTotal = 0;
            for (const d of rows.values()) {
              if (d === date) todayTotal += 1;
            }
            return { todayTotal };
          }
          if (query.includes('SELECT COUNT(*) AS total FROM lifetime_installs')) {
            return { total: rows.size };
          }
          throw new Error(`Unexpected first query: ${query}`);
        },
        async all() {
          if (query.includes('GROUP BY first_seen_date')) {
            const [startDate] = bound;
            const counts = new Map();
            for (const d of rows.values()) {
              if (d >= startDate) {
                counts.set(d, (counts.get(d) ?? 0) + 1);
              }
            }
            const results = Array.from(counts.entries())
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([first_seen_date, count]) => ({ first_seen_date, count }));
            return { results };
          }
          throw new Error(`Unexpected all query: ${query}`);
        },
      };
      return stmt;
    },
  };
}

function buildSignedPingPayload(installHash, secret, timestamp = Math.floor(Date.now() / 1000)) {
  let nonce = 0;
  while (true) {
    const digest = crypto
      .createHash('sha256')
      .update(`${installHash}:${timestamp}:${nonce}`)
      .digest('hex');
    if (digest.startsWith('000')) break;
    nonce += 1;
  }
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${installHash}:${timestamp}:${nonce}`)
    .digest('hex');
  return { installHash, timestamp, nonce, signature };
}

const VALID_HASH_A = 'a'.repeat(64);
const VALID_HASH_B = 'b'.repeat(64);
const TEST_SECRET = 'super-secret-ci-hmac-key-for-tests';

test('POST /ping verifies HMAC + PoW, counts once per lifetime, and ignores duplicates', async () => {
  const db = createMockDb();
  const env = { DB: db, PING_HMAC_SECRET: TEST_SECRET };

  const payloadA1 = buildSignedPingPayload(VALID_HASH_A, TEST_SECRET);
  const firstRes = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadA1),
    }),
    env
  );
  assert.equal(firstRes.status, 200);
  assert.deepEqual(await firstRes.json(), {
    ok: true,
    counted: true,
    alreadyCounted: false,
    totalUsers: 1,
  });

  // Duplicate ping (Clear Data / Uninstall + Reinstall / Update)
  const payloadA2 = buildSignedPingPayload(VALID_HASH_A, TEST_SECRET);
  const dupRes = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadA2),
    }),
    env
  );
  assert.equal(dupRes.status, 200);
  assert.deepEqual(await dupRes.json(), {
    ok: true,
    counted: false,
    alreadyCounted: true,
    totalUsers: 1,
  });

  // Second device increments to 2
  const payloadB = buildSignedPingPayload(VALID_HASH_B, TEST_SECRET);
  const secondRes = await handleRequest(
    new Request('https://ping.example.workers.dev/api/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadB),
    }),
    env
  );
  assert.equal(secondRes.status, 200);
  assert.deepEqual(await secondRes.json(), {
    ok: true,
    counted: true,
    alreadyCounted: false,
    totalUsers: 2,
  });
});

test('POST /ping rejects missing/wrong HMAC signature, bad PoW, stale timestamp, and oversized payloads', async () => {
  const db = createMockDb();
  const env = { DB: db, PING_HMAC_SECRET: TEST_SECRET };

  // Wrong HMAC secret
  const wrongSecretPayload = buildSignedPingPayload(VALID_HASH_A, 'wrong-secret');
  const badSigRes = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      body: JSON.stringify(wrongSecretPayload),
    }),
    env
  );
  assert.equal(badSigRes.status, 401);

  // Missing signature
  const { signature: _omitted, ...noSigPayload } = buildSignedPingPayload(VALID_HASH_A, TEST_SECRET);
  const missingSigRes = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      body: JSON.stringify(noSigPayload),
    }),
    env
  );
  assert.equal(missingSigRes.status, 401);

  // Bad PoW nonce
  const validPayload = buildSignedPingPayload(VALID_HASH_A, TEST_SECRET);
  const badPowRes = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      body: JSON.stringify({ ...validPayload, nonce: validPayload.nonce + 1 }),
    }),
    env
  );
  assert.equal(badPowRes.status, 403);

  // Stale timestamp (> 5 mins old)
  const staleTs = Math.floor(Date.now() / 1000) - 600;
  const stalePayload = buildSignedPingPayload(VALID_HASH_A, TEST_SECRET, staleTs);
  const staleRes = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      body: JSON.stringify(stalePayload),
    }),
    env
  );
  assert.equal(staleRes.status, 403);

  // Oversized body (> 512 bytes)
  const hugeRes = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      body: 'x'.repeat(600),
    }),
    env
  );
  assert.equal(hugeRes.status, 413);

  assert.equal(db.rows.size, 0);
});

test('POST /ping enforces ephemeral rate limiter and daily new-install circuit breaker', async () => {
  const db = createMockDb();
  let allowRateLimit = false;
  const env = {
    DB: db,
    PING_HMAC_SECRET: TEST_SECRET,
    MAX_DAILY_NEW_INSTALLS: '1',
    PING_RATE_LIMITER: {
      async limit() {
        return { success: allowRateLimit };
      },
    },
  };

  // Rate limit blocked
  const p1 = buildSignedPingPayload(VALID_HASH_A, TEST_SECRET);
  const rateBlocked = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '203.0.113.10' },
      body: JSON.stringify(p1),
    }),
    env
  );
  assert.equal(rateBlocked.status, 429);

  // Allow rate limit -> first install succeeds (reaches MAX_DAILY_NEW_INSTALLS = 1)
  allowRateLimit = true;
  const firstOk = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      body: JSON.stringify(p1),
    }),
    env
  );
  assert.equal(firstOk.status, 200);

  // Re-pinging an already-counted hash still succeeds cleanly
  const repeatOk = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      body: JSON.stringify(buildSignedPingPayload(VALID_HASH_A, TEST_SECRET)),
    }),
    env
  );
  assert.equal(repeatOk.status, 200);
  assert.equal((await repeatOk.json()).alreadyCounted, true);

  // Brand-new hash hits daily circuit breaker
  const secondBlocked = await handleRequest(
    new Request('https://ping.example.workers.dev/ping', {
      method: 'POST',
      body: JSON.stringify(buildSignedPingPayload(VALID_HASH_B, TEST_SECRET)),
    }),
    env
  );
  assert.equal(secondBlocked.status, 429);
});

test('GET / returns transparency summary, abuseProtections, and live totalLifetimeUsers', async () => {
  const db = createMockDb();
  db.rows.set(VALID_HASH_A, '2026-12-17');
  const env = { DB: db, PING_HMAC_SECRET: TEST_SECRET };

  const res = await handleRequest(new Request('https://ping.example.workers.dev/'), env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.totalLifetimeUsers, 1);
  assert.ok(Array.isArray(data.dataStored));
  assert.ok(Array.isArray(data.dataNeverCollected));
  assert.ok(Array.isArray(data.abuseProtections));
  assert.ok(typeof data.sourceCode === 'string' && data.sourceCode.includes('Project_S'));
});

test('GET /chart.svg and GET /badge.svg return valid cacheable SVGs with live cumulative count', async () => {
  const db = createMockDb();
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  db.rows.set('1'.repeat(64), yesterday);
  db.rows.set('2'.repeat(64), today);
  db.rows.set('3'.repeat(64), today);
  const env = { DB: db, PING_HMAC_SECRET: TEST_SECRET };

  const chartRes = await handleRequest(new Request('https://ping.example.workers.dev/chart.svg'), env);
  assert.equal(chartRes.status, 200);
  assert.match(chartRes.headers.get('content-type') || '', /image\/svg\+xml/);
  assert.match(chartRes.headers.get('cache-control') || '', /max-age=3600/);
  const chartSvg = await chartRes.text();
  assert.ok(chartSvg.startsWith('<svg '));
  assert.ok(chartSvg.includes('Project_S · Lifetime Users'));
  assert.ok(chartSvg.includes('>3</text>'));
  assert.ok(chartSvg.includes('+2 today'));
  assert.ok(!chartSvg.includes('<script'));

  const badgeRes = await handleRequest(new Request('https://ping.example.workers.dev/badge.svg'), env);
  assert.equal(badgeRes.status, 200);
  assert.match(badgeRes.headers.get('content-type') || '', /image\/svg\+xml/);
  const badgeSvg = await badgeRes.text();
  assert.ok(badgeSvg.includes('lifetime users'));
  assert.ok(badgeSvg.includes('>3</text>'));
});
