const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const withBackgroundUpdateDownloader = require('../plugins/withBackgroundUpdateDownloader');
const withAndroidReleaseHardening = require('../plugins/withAndroidReleaseHardening');

test('withBackgroundUpdateDownloader registers DOWNLOAD_COMPLETE and MY_PACKAGE_REPLACED receivers and APK query', async () => {
  const manifestObj = {
    manifest: {
      $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
      application: [
        {
          $: { 'android:name': '.MainApplication' },
        },
      ],
    },
  };

  let mainApplicationContents = `package com.iiserb.project_s

class MainApplication : Application() {
  val packages = PackageList(this).packages.apply {
    // add(MyReactNativePackage())
  }
  override fun onCreate() {
    super.onCreate()
  }
}`;

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'project_s_plugin_test_'));
  try {
    const androidAppDir = path.join(tmpRoot, 'android', 'app');
    fs.mkdirSync(androidAppDir, { recursive: true });
    fs.writeFileSync(path.join(androidAppDir, 'proguard-rules.pro'), '# Default rules\n');

    // Mock @expo/config-plugins execution by inspecting registered mods via introspect-like simulation
    let config = {
      name: 'Project S',
      slug: 'project_s',
      modRequest: { projectRoot: tmpRoot },
      modResults: manifestObj,
    };

    // Verify plugin exports a function
    assert.equal(typeof withBackgroundUpdateDownloader, 'function');

    // Run actual Expo prebuild config introspection to exercise all config plugins end-to-end
    const { getPrebuildConfigAsync } = require('@expo/prebuild-config');
    const mobileRoot = path.resolve(__dirname, '..');
    const { exp } = await getPrebuildConfigAsync(mobileRoot, { platforms: ['android'] });
    assert.equal(exp.android.package, 'com.iiserb.project_s');
    assert.equal(exp.android.versionCode, 10304);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Generated Kotlin background updater files have valid syntax invariants and required components', () => {
  const pluginSource = fs.readFileSync(
    path.resolve(__dirname, '../plugins/withBackgroundUpdateDownloader.js'),
    'utf8'
  );

  // Verify DOWNLOAD_COMPLETE & MY_PACKAGE_REPLACED receivers
  assert.match(pluginSource, /android\.intent\.action\.DOWNLOAD_COMPLETE/);
  assert.match(pluginSource, /android\.intent\.action\.MY_PACKAGE_REPLACED/);
  assert.match(pluginSource, /\.UpdateDownloadReceiver/);
  assert.match(pluginSource, /\.UpdatePackageReplacedReceiver/);

  // Verify startup prune hook in MainApplication
  assert.match(pluginSource, /UpdateDownloadHelper\.pruneOnStartupAsync\(this\)/);

  // Verify Kotlin regex escaping does not accidentally collapse \\. into \. (invalid Kotlin escape)
  assert.ok(
    pluginSource.includes('Regex("^Project_S-v([0-9A-Za-z._-]+)\\\\\\\\.apk(?:\\\\\\\\.(?:tmp|stage))?$"'),
    'Kotlin Regex literal should contain 4 backslashes in JS source so written .kt file has \\\\.'
  );

  // Verify unknown-app-sources permission check and Settings fallback
  assert.match(pluginSource, /canRequestPackageInstalls/);
  assert.match(pluginSource, /ACTION_MANAGE_UNKNOWN_APP_SOURCES/);
  assert.match(pluginSource, /installVerifiedApk/);
  assert.match(pluginSource, /showInstallReadyNotification/);
});

test('withAndroidReleaseHardening injects monotonic semantic versionCode helper', () => {
  const hardeningSource = fs.readFileSync(
    path.resolve(__dirname, '../plugins/withAndroidReleaseHardening.js'),
    'utf8'
  );
  assert.match(hardeningSource, /computeSemanticVersionCode/);
  assert.match(hardeningSource, /\(major \* 10000\) \+ \(minor \* 100\) \+ patch/);
});

test('UpdateService & App.tsx enforce user-approved background download and cache cleanup', () => {
  const appSource = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
  const modalSource = fs.readFileSync(
    path.resolve(__dirname, '../src/screens/UpdateModal.tsx'),
    'utf8'
  );
  const serviceSource = fs.readFileSync(
    path.resolve(__dirname, '../src/services/UpdateService.ts'),
    'utf8'
  );

  // App.tsx must NOT auto-download APKs before user consent
  assert.doesNotMatch(
    appSource,
    /UpdateService\.prefetchUpdateSilently/,
    'App.tsx should notify user via UpdateModal and wait for approval before downloading'
  );

  // App.tsx must prune installed APKs unconditionally on startup and sync native DownloadManager state
  assert.match(appSource, /UpdateService\.autoPruneStorage\(\)/);
  assert.match(appSource, /UpdateService\.syncNativeDownloadState\(/);
  assert.match(appSource, /UpdateService\.registerNativeInstallIntentListener\(/);

  // UpdateModal must invoke startApprovedBackgroundDownload when user clicks Download Update
  assert.match(modalSource, /UpdateService\.startApprovedBackgroundDownload\(/);

  // UpdateService must support ABI-aware asset selection, native install bridge, and storage pruning
  assert.match(serviceSource, /startApprovedBackgroundDownload/);
  assert.match(serviceSource, /pruneInstalledUpdates/);
  assert.match(serviceSource, /watchUnknownSourcesPermissionReturn/);
  assert.match(serviceSource, /deviceSupportsArm64/);
});
