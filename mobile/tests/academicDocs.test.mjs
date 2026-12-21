import assert from 'node:assert/strict';
import { register } from 'node:module';
import test, { beforeEach } from 'node:test';

register(new URL('./helpers/rn-mock-loader.mjs', import.meta.url));
console.log = () => {};
console.warn = () => {};

const { AcademicDocsService } = await import(
  new URL('../src/services/AcademicDocsService.ts', import.meta.url).href
);

const reply = (status, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers(headers) });
const offline = async () => {
  throw new TypeError('Network request failed');
};

beforeEach(() => {
  globalThis.__MOCK_ASYNC_STORAGE__?.clear();
});

test('an offline refresh reports every document as failed and keeps the last real check', async () => {
  globalThis.fetch = async () => reply(200, { etag: 'v1' });
  const online = await AcademicDocsService.revalidateAllSchedules();
  assert.equal(online.failedCount, 0);

  globalThis.fetch = offline;
  const result = await AcademicDocsService.revalidateAllSchedules();
  assert.equal(result.failedCount, result.docs.length);
  assert.equal(result.updatedCount, 0);
  assert.deepEqual(
    result.docs.map((d) => [d.etag, d.lastCheckedAt]),
    online.docs.map((d) => [d.etag, d.lastCheckedAt])
  );
});

test('a never-checked document has no check time after an offline refresh', async () => {
  globalThis.fetch = offline;
  const { docs } = await AcademicDocsService.revalidateAllSchedules();
  assert.ok(docs.every((d) => d.lastCheckedAt === undefined));
});

test('server errors count as failed and 304 counts as checked', async () => {
  let calls = 0;
  globalThis.fetch = async () => reply(calls++ === 0 ? 503 : 304);
  const { failedCount } = await AcademicDocsService.revalidateAllSchedules();
  assert.equal(failedCount, 1);
});
