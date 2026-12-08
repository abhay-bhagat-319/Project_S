import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

register(new URL('./helpers/rn-mock-loader.mjs', import.meta.url));
globalThis.__DEV__ = false;

const { UpdateService } = await import(new URL('../src/services/UpdateService.ts', import.meta.url).href);
const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;

const ARM64_URL =
  'https://github.com/abhay-bhagat-319/Project_S/releases/download/v1.3.6/Project_S-v1.3.6-arm64-v8a.apk';
const UNIVERSAL_URL =
  'https://github.com/abhay-bhagat-319/Project_S/releases/download/v1.3.6/Project_S-v1.3.6-universal.apk';
const SHA256_ARM = 'f'.repeat(64);
const SHA256_UNI = 'e'.repeat(64);

function resetMocks() {
  globalThis.__MOCK_NATIVE_MODULES__ = {};
  globalThis.__MOCK_FS__ = {};
  globalThis.__MOCK_NOTIFICATIONS__ = [];
  if (globalThis.__MOCK_ASYNC_STORAGE__) {
    globalThis.__MOCK_ASYNC_STORAGE__.clear();
  }
  UpdateService.clearCompletedDownloadVersion();
}

test('checkForUpdate falls back to github.com web release when api.github.com returns 403 rate limit', async () => {
  resetMocks();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('api.github.com')) {
      return {
        ok: false,
        status: 403,
        headers: new Headers({ 'x-ratelimit-remaining': '0' }),
        json: async () => ({ message: 'API rate limit exceeded' }),
      };
    }
    if (u.endsWith('/releases/latest')) {
      return {
        ok: true,
        status: 200,
        url: 'https://github.com/abhay-bhagat-319/Project_S/releases/tag/v1.3.6',
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () => JSON.stringify({ tag_name: 'v1.3.6' }),
        json: async () => ({ tag_name: 'v1.3.6' }),
      };
    }
    if (u.includes('/SHA256SUMS.txt')) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          `${SHA256_ARM}  Project_S-v1.3.6-arm64-v8a.apk\n${SHA256_UNI}  Project_S-v1.3.6-universal.apk\n`,
      };
    }
    if (u.includes('/expanded_assets/')) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          '<a href="/abhay-bhagat-319/Project_S/releases/download/v1.3.6/Project_S-v1.3.6-arm64-v8a.apk">arm64</a>',
      };
    }
    throw new Error(`Unexpected fetch URL: ${u}`);
  };

  try {
    const info = await UpdateService.checkForUpdate();
    assert.equal(info.hasUpdate, true);
    assert.equal(info.currentVersion, '1.3.5');
    assert.equal(info.latestVersion, '1.3.6');
    assert.equal(info.apkDownloadUrl, ARM64_URL);
    assert.equal(info.apkSha256, SHA256_ARM);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('selectBestApkAsset chooses arm64-v8a on arm64 devices and universal on 32-bit/x86 devices', () => {
  const assets = [
    { name: 'Project_S-v1.3.6-arm64-v8a.apk', size: 33000000, browser_download_url: ARM64_URL, digest: `sha256:${SHA256_ARM}` },
    { name: 'Project_S-v1.3.6-universal.apk', size: 85000000, browser_download_url: UNIVERSAL_URL, digest: `sha256:${SHA256_UNI}` },
  ];

  const arm = UpdateService.selectBestApkAsset(assets, undefined, ['arm64-v8a', 'armeabi-v7a']);
  assert.equal(arm?.architecture, 'arm64-v8a');
  assert.equal(arm?.url, ARM64_URL);

  const arm32 = UpdateService.selectBestApkAsset(assets, undefined, ['armeabi-v7a', 'armeabi']);
  assert.equal(arm32?.architecture, 'universal');
  assert.equal(arm32?.url, UNIVERSAL_URL);

  const x86 = UpdateService.selectBestApkAsset(assets, undefined, ['x86_64']);
  assert.equal(x86?.architecture, 'universal');
});

test('checkForUpdate rejects cleanly instead of returning false Up to Date when both API and web fail', async () => {
  resetMocks();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('Network request failed');
  };

  try {
    await assert.rejects(() => UpdateService.checkForUpdate(), /Network|GitHub|update/i);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('isUnmeteredConnection checks native metered state cleanly and App.tsx gates silent prefetch on it', async () => {
  resetMocks();
  assert.equal(await UpdateService.isUnmeteredConnection(), false);

  globalThis.__MOCK_NATIVE_MODULES__ = {
    UpdateDownloader: {
      enqueueDownload: async () => ({}),
      getDownloadState: async () => ({ state: 'NONE', progress: 0, bytesDownloaded: 0, totalBytes: 0, finalPath: '', errorMessage: '', notificationPosted: false }),
      cancelAndClear: async () => true,
      isUnmeteredNetwork: async () => true,
    },
  };
  assert.equal(await UpdateService.isUnmeteredConnection(), true);

  globalThis.__MOCK_NATIVE_MODULES__.UpdateDownloader.isUnmeteredNetwork = async () => false;
  assert.equal(await UpdateService.isUnmeteredConnection(), false);

  const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
  assert.match(appSrc, /UpdateService\.isUnmeteredConnection\(\)/);
  assert.match(appSrc, /UpdateService\.syncNativeDownloadState\(/);
  assert.match(appSrc, /NotificationService\.notifyUpdateAvailable\(/);
});

test('native UpdateDownloader tracks progress, wakes on AppState active, and avoids duplicate JS notifications', async () => {
  resetMocks();
  let stateCall = 0;
  const nativePath = 'file:///data/user/0/com.iiserb.project_s/files/updates/Project_S-v1.3.6.apk';

  globalThis.__MOCK_NATIVE_MODULES__ = {
    UpdateDownloader: {
      enqueueDownload: async () => ({
        alreadyCompleted: false,
        attached: false,
        downloadId: 777,
        finalPath: nativePath,
        notificationPosted: false,
      }),
      getDownloadState: async () => {
        stateCall += 1;
        if (stateCall === 1) {
          return {
            state: 'RUNNING',
            progress: 0.42,
            bytesDownloaded: 13896218,
            totalBytes: 33086234,
            finalPath: nativePath,
            errorMessage: '',
            notificationPosted: false,
            version: '1.3.6',
          };
        }
        return {
          state: 'READY',
          progress: 1,
          bytesDownloaded: 33086234,
          totalBytes: 33086234,
          finalPath: nativePath,
          errorMessage: '',
          notificationPosted: true,
          version: '1.3.6',
        };
      },
      cancelAndClear: async () => true,
    },
  };

  let stateDuringDownload = false;
  const progressSeen = [];

  await UpdateService.startApprovedBackgroundDownload(
    {
      hasUpdate: true,
      currentVersion: '1.3.5',
      latestVersion: '1.3.6',
      releaseName: 'v1.3.6',
      releaseNotes: 'Fixes',
      apkDownloadUrl: ARM64_URL,
      apkSizeBytes: 33086234,
      apkSha256: SHA256_ARM,
      publishedAt: '2026-12-09T00:00:00Z',
    },
    (p) => {
      progressSeen.push(p);
      if (p > 0 && p < 1) {
        stateDuringDownload = UpdateService.isDownloading('1.3.6');
        globalThis.__TRIGGER_APP_STATE__('active');
      }
    }
  );

  assert.equal(stateDuringDownload, true);
  assert.equal(progressSeen.includes(0.42), true);
  assert.equal(progressSeen[progressSeen.length - 1], 1);
  assert.equal(UpdateService.isDownloading('1.3.6'), false);
  assert.equal(UpdateService.getCompletedDownloadVersion(), '1.3.6');
  assert.equal(globalThis.__MOCK_NOTIFICATIONS__.length, 0);
});

test('syncNativeDownloadState re-attaches active and completed native downloads across app restarts', async () => {
  resetMocks();
  globalThis.__MOCK_NATIVE_MODULES__ = {
    UpdateDownloader: {
      enqueueDownload: async () => ({}),
      getDownloadState: async () => ({
        state: 'READY',
        progress: 1,
        bytesDownloaded: 33086234,
        totalBytes: 33086234,
        finalPath: 'file:///mock-docs/updates/Project_S-v1.3.6.apk',
        errorMessage: '',
        notificationPosted: true,
        version: '1.3.6',
      }),
      cancelAndClear: async () => true,
    },
  };

  const synced = await UpdateService.syncNativeDownloadState();
  assert.equal(synced, true);
  assert.equal(UpdateService.getCompletedDownloadVersion(), '1.3.6');
});

test('installCachedApk redirects to unknown-sources Settings, auto-resumes on grant, and never leaks AppState listeners on cancel', async () => {
  resetMocks();
  let permissionGranted = false;
  let installCalls = 0;

  globalThis.__MOCK_NATIVE_MODULES__ = {
    UpdateDownloader: {
      enqueueDownload: async () => ({}),
      getDownloadState: async () => ({ state: 'NONE', progress: 0, bytesDownloaded: 0, totalBytes: 0, finalPath: '', errorMessage: '', notificationPosted: false }),
      cancelAndClear: async () => true,
      canRequestPackageInstalls: async () => permissionGranted,
      installApk: async () => {
        installCalls += 1;
        if (!permissionGranted) {
          return { launched: false, needsInstallPermission: true };
        }
        return { launched: true, needsInstallPermission: false };
      },
    },
  };

  // Case 1: User returns without enabling permission -> listener removes itself cleanly
  await UpdateService.installCachedApk('1.3.6', SHA256_ARM);
  assert.equal(installCalls, 1);
  assert.equal(globalThis.__APP_STATE_LISTENER_COUNT__(), 1);
  await globalThis.__TRIGGER_APP_STATE__('active');
  assert.equal(installCalls, 1);
  assert.equal(globalThis.__APP_STATE_LISTENER_COUNT__(), 0);

  // Case 2: User enables permission in Settings and returns -> installer launches automatically + cleans listener
  await UpdateService.installCachedApk('1.3.6', SHA256_ARM);
  assert.equal(globalThis.__APP_STATE_LISTENER_COUNT__(), 1);
  permissionGranted = true;
  await globalThis.__TRIGGER_APP_STATE__('active');
  assert.equal(installCalls, 3);
  assert.equal(globalThis.__APP_STATE_LISTENER_COUNT__(), 0);
});

test('autoPruneStorage cleans old APKs, cache temp files, and obsolete AsyncStorage keys while keeping active newer versions', async () => {
  resetMocks();
  let nativePruneArg = null;
  const deletedFiles = [];

  await AsyncStorage.setItem('shiksha_update_snooze_1.3.4', '1000');
  await AsyncStorage.setItem('shiksha_update_sha256_1.3.5', SHA256_UNI);
  await AsyncStorage.setItem('shiksha_update_sha256_1.3.6', SHA256_ARM);

  globalThis.__MOCK_NATIVE_MODULES__ = {
    UpdateDownloader: {
      enqueueDownload: async () => ({}),
      getDownloadState: async () => ({ state: 'NONE', progress: 0, bytesDownloaded: 0, totalBytes: 0, finalPath: '', errorMessage: '', notificationPosted: false }),
      cancelAndClear: async () => true,
      pruneInstalledUpdates: async (v) => {
        nativePruneArg = v;
        return 2;
      },
    },
  };

  globalThis.__MOCK_FS__ = {
    getInfoAsync: async (uri) => ({ exists: uri.endsWith('updates/') }),
    readDirectoryAsync: async (uri) =>
      uri.includes('mock-docs')
        ? ['Project_S-v1.3.5-arm64-v8a.apk', 'Project_S-v1.3.6-arm64-v8a.apk', 'Project_S-v1.3.4.apk.stage']
        : ['Project_S-v1.3.5.apk.tmp'],
    deleteAsync: async (uri) => {
      deletedFiles.push(uri);
    },
  };

  await UpdateService.autoPruneStorage('1.3.5');

  assert.equal(nativePruneArg, '1.3.5');
  assert.equal(deletedFiles.includes('file:///mock-docs/updates/Project_S-v1.3.5-arm64-v8a.apk'), true);
  assert.equal(deletedFiles.includes('file:///mock-docs/updates/Project_S-v1.3.4.apk.stage'), true);
  assert.equal(deletedFiles.includes('file:///mock-cache/updates/Project_S-v1.3.5.apk.tmp'), true);
  assert.equal(deletedFiles.includes('file:///mock-docs/updates/Project_S-v1.3.6-arm64-v8a.apk'), false);

  assert.equal(await AsyncStorage.getItem('shiksha_update_snooze_1.3.4'), null);
  assert.equal(await AsyncStorage.getItem('shiksha_update_sha256_1.3.5'), null);
  assert.equal(await AsyncStorage.getItem('shiksha_update_sha256_1.3.6'), SHA256_ARM);
});

test('downloadApk JS fallback deduplicates concurrent calls and clearAllUpdateFiles invokes native clear', async () => {
  resetMocks();
  let downloadCalls = 0;
  globalThis.__MOCK_FS__ = {
    getInfoAsync: async (uri) => {
      await new Promise((r) => setTimeout(r, 15));
      if (uri.endsWith('.tmp')) return { exists: true, isDirectory: false, size: 33086234 };
      return { exists: false };
    },
    downloadAsync: async (_url, filePath) => {
      downloadCalls += 1;
      await new Promise((r) => setTimeout(r, 35));
      return { uri: filePath };
    },
  };

  const p1 = UpdateService.downloadApk(ARM64_URL, '1.3.6', 33086234, undefined, SHA256_ARM);
  const p2 = UpdateService.downloadApk(ARM64_URL, '1.3.6', 33086234, undefined, SHA256_ARM);
  await Promise.all([p1, p2]);
  assert.equal(downloadCalls, 1);
  assert.equal(UpdateService.isDownloading('1.3.6'), false);

  let cleared = 0;
  globalThis.__MOCK_NATIVE_MODULES__ = {
    UpdateDownloader: {
      enqueueDownload: async () => ({}),
      getDownloadState: async () => ({ state: 'NONE', progress: 0, bytesDownloaded: 0, totalBytes: 0, finalPath: '', errorMessage: '', notificationPosted: false }),
      cancelAndClear: async () => {
        cleared += 1;
        return true;
      },
    },
  };

  await UpdateService.clearAllUpdateFiles();
  assert.equal(cleared, 1);
  assert.equal(UpdateService.getCompletedDownloadVersion(), null);
});

test('isNewerVersion compares semantic versions and pre-releases accurately', () => {
  assert.equal(UpdateService.isNewerVersion('1.3.6', '1.3.5'), true);
  assert.equal(UpdateService.isNewerVersion('v1.3.10', '1.3.6'), true);
  assert.equal(UpdateService.isNewerVersion('1.3.6', '1.3.6'), false);
  assert.equal(UpdateService.isNewerVersion('1.3.5', '1.3.6'), false);
  assert.equal(UpdateService.isNewerVersion('1.3.6', '1.3.6-rc.1'), true);
  assert.equal(UpdateService.isNewerVersion('1.3.6-rc.1', '1.3.6'), false);
});
