import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

register(new URL('./helpers/rn-mock-loader.mjs', import.meta.url));
globalThis.__DEV__ = false;

const { sha256Hex, hmacSha256Hex, solveProofOfWork, solveProofOfWorkAsync, POW_PREFIX } = await import(
  new URL('../src/utils/sha256.ts', import.meta.url).href
);
const { LifetimePingService } = await import(
  new URL('../src/services/LifetimePingService.ts', import.meta.url).href
);
const { AppConfig } = await import(new URL('../src/constants/Config.ts', import.meta.url).href);

function resetAll() {
  globalThis.__MOCK_ASYNC_STORAGE__?.clear();
  globalThis.__MOCK_SECURE_STORE__?.clear();
  globalThis.__MOCK_ANDROID_ID__ = 'dd96dec43fb81c97';
  AppConfig.PING_SERVER_URL = 'https://ping.project-s.test';
  AppConfig.PING_HMAC_SECRET = 'test-release-hmac-secret';
}

test('sha256Hex and hmacSha256Hex match Node crypto test vectors', () => {
  for (const input of [
    '',
    'abc',
    'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
    'project_s_lifetime_ping_v1:dd96dec43fb81c97',
  ]) {
    const expected = crypto.createHash('sha256').update(input, 'utf8').digest('hex');
    assert.equal(sha256Hex(input), expected);
  }

  for (const key of ['short', 'x'.repeat(80), 'test-release-hmac-secret']) {
    const msg = `${'a'.repeat(64)}:1766000000:42`;
    const expectedHmac = crypto.createHmac('sha256', key).update(msg, 'utf8').digest('hex');
    assert.equal(hmacSha256Hex(key, msg), expectedHmac);
  }
});

test('solveProofOfWork and solveProofOfWorkAsync produce valid POW_PREFIX digests', async () => {
  const hash = 'c'.repeat(64);
  const ts = 1766000000;
  const nonce = solveProofOfWork(hash, ts);
  const asyncNonce = await solveProofOfWorkAsync(hash, ts);
  assert.equal(asyncNonce, nonce);
  const check = crypto.createHash('sha256').update(`${hash}:${ts}:${nonce}`).digest('hex');
  assert.ok(check.startsWith(POW_PREFIX));
});

test('never makes a network request before user checks box and clicks OK I understand', async () => {
  resetAll();
  let fetchCalled = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('fetch must not be called before consent');
  };

  try {
    assert.equal(await LifetimePingService.hasAcknowledged(), false);
    const result = await LifetimePingService.flushPendingPing();
    assert.equal(result.status, 'not_acknowledged');
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('acknowledges consent locally, retries when offline, sends signed PoW ping, and stops forever after confirmation', async () => {
  resetAll();
  const origFetch = globalThis.fetch;
  const requests = [];
  let shouldFail = true;

  globalThis.fetch = async (url, opts) => {
    requests.push({ url: String(url), body: JSON.parse(opts.body) });
    if (shouldFail) {
      throw new Error('Offline');
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, counted: true, alreadyCounted: false, totalUsers: 42 }),
    };
  };

  try {
    await LifetimePingService.acknowledgeConsent();
    assert.equal(await LifetimePingService.hasAcknowledged(), true);

    // Offline attempt: defers without blocking and preserves acknowledged=true
    const deferred = await LifetimePingService.flushPendingPing();
    assert.equal(deferred.status, 'deferred');
    assert.equal(requests.length, 1);
    assert.equal(await LifetimePingService.hasAcknowledged(), true);
    assert.equal((await LifetimePingService.getConsentState()).pingSent, false);

    // Online retry succeeds and marks pingSent=true
    shouldFail = false;
    const sent = await LifetimePingService.flushPendingPing();
    assert.deepEqual(sent, { status: 'sent', counted: true, totalUsers: 42 });
    assert.equal(requests.length, 2);
    assert.equal(requests[1].url, 'https://ping.project-s.test/ping');

    const sentBody = requests[1].body;
    assert.match(sentBody.installHash, /^[a-f0-9]{64}$/);
    assert.equal(typeof sentBody.timestamp, 'number');
    assert.equal(typeof sentBody.nonce, 'number');

    const expectedPow = crypto
      .createHash('sha256')
      .update(`${sentBody.installHash}:${sentBody.timestamp}:${sentBody.nonce}`)
      .digest('hex');
    assert.ok(expectedPow.startsWith(POW_PREFIX));

    const expectedSig = crypto
      .createHmac('sha256', AppConfig.PING_HMAC_SECRET)
      .update(`${sentBody.installHash}:${sentBody.timestamp}:${sentBody.nonce}`)
      .digest('hex');
    assert.equal(sentBody.signature, expectedSig);
    assert.equal((await LifetimePingService.getConsentState()).pingSent, true);

    // Subsequent launches / foreground events never ping again
    const subsequent = await LifetimePingService.flushPendingPing();
    assert.equal(subsequent.status, 'already_sent');
    assert.equal(requests.length, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('produces identical anonymized installHash across Clear Data / Uninstall+Reinstall and is untouched by CacheService.clearCache()', async () => {
  resetAll();
  const firstHash = await LifetimePingService.getAnonymizedInstallHash();

  await LifetimePingService.acknowledgeConsent();
  const cacheServiceSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'services', 'CacheService.ts'),
    'utf8'
  );
  assert.ok(!cacheServiceSource.includes('project_s_lifetime_consent_v1'));
  assert.ok(!cacheServiceSource.includes('project_s_lifetime_fallback_id_v1'));
  assert.equal(await LifetimePingService.hasAcknowledged(), true);

  // Simulate OS Clear Data / Uninstall + Reinstall (storage wiped, ANDROID_ID retained by Android OS)
  globalThis.__MOCK_ASYNC_STORAGE__?.clear();
  globalThis.__MOCK_SECURE_STORE__?.clear();
  const afterReinstallHash = await LifetimePingService.getAnonymizedInstallHash();

  assert.equal(afterReinstallHash, firstHash);
  assert.ok(!afterReinstallHash.includes(globalThis.__MOCK_ANDROID_ID__));
});

test('App.tsx gates startup on NEEDS_CONSENT before NEEDS_LOGIN and FirstLaunchConsentScreen requires checkbox', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'App.tsx'), 'utf8');
  const screenSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'screens', 'FirstLaunchConsentScreen.tsx'),
    'utf8'
  );

  assert.match(appSource, /NEEDS_CONSENT/);
  assert.match(appSource, /LifetimePingService\.hasAcknowledged\(\)/);
  assert.match(appSource, /<FirstLaunchConsentScreen\s+onAccepted=\{handleConsentAccepted\}/);
  assert.match(screenSource, /OK, I understand/);
  assert.match(screenSource, /disabled=\{!checked \|\| submitting\}/);
  assert.match(screenSource, /open-source repository/i);
});
