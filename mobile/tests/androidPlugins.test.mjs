import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const mobileDir = path.resolve(path.dirname(__filename), '..');
const require = createRequire(path.join(mobileDir, 'package.json'));
const { compileModsAsync } = require('@expo/config-plugins');
const { getPrebuildConfigAsync } = require('@expo/prebuild-config');

const withBackgroundUpdateDownloader = require(path.join(
  mobileDir,
  'plugins',
  'withBackgroundUpdateDownloader.js'
));
const withIiserbSsl = require(path.join(mobileDir, 'plugins', 'withIiserbSsl.js'));
const withAndroidReleaseHardening = require(path.join(
  mobileDir,
  'plugins',
  'withAndroidReleaseHardening.js'
));

const BASE_MANIFEST_XML = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:name=".MainApplication" android:label="@string/app_name">
  </application>
</manifest>
`;

const BASE_MAIN_APPLICATION_KT = `package com.iiserb.project_s

import android.app.Application
import com.facebook.react.PackageList
import expo.modules.ApplicationLifecycleDispatcher

class MainApplication : Application() {
  val packages = PackageList(this).packages.apply {
    // add(MyReactNativePackage())
  }

  override fun onCreate() {
    super.onCreate()
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }
}
`;

const BASE_BUILD_GRADLE = `android {
  defaultConfig {
    applicationId 'com.iiserb.project_s'
    versionCode 1
    versionName "1.3.6"
  }
}
`;

test('Expo prebuild config loads cleanly without hardcoded static versionCode in app.json', async () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(mobileDir, 'app.json'), 'utf8'));
  assert.equal(appJson.expo.android.versionCode, undefined);

  const { exp } = await getPrebuildConfigAsync(mobileDir, { platforms: ['android'] });
  assert.equal(exp.android.package, 'com.iiserb.project_s');
  assert.equal(Boolean(exp.mods?.android?.manifest), true);
  assert.equal(Boolean(exp.mods?.android?.mainApplication), true);
  assert.equal(Boolean(exp.mods?.android?.appBuildGradle), true);
});

test('Android config plugins generate valid, idempotent Kotlin, Manifest, Gradle, and ProGuard files', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'project-s-plugin-suite-'));
  const androidApp = path.join(tmpRoot, 'android', 'app');
  const mainDir = path.join(androidApp, 'src', 'main');
  const pkgDir = path.join(mainDir, 'java', 'com', 'iiserb', 'project_s');
  fs.mkdirSync(pkgDir, { recursive: true });

  fs.writeFileSync(path.join(mainDir, 'AndroidManifest.xml'), BASE_MANIFEST_XML, 'utf8');
  fs.writeFileSync(path.join(pkgDir, 'MainApplication.kt'), BASE_MAIN_APPLICATION_KT, 'utf8');
  fs.writeFileSync(path.join(androidApp, 'build.gradle'), BASE_BUILD_GRADLE, 'utf8');
  fs.writeFileSync(path.join(androidApp, 'proguard-rules.pro'), '# base proguard\n', 'utf8');
  fs.writeFileSync(path.join(tmpRoot, 'android', 'gradle.properties'), '', 'utf8');

  const runPluginsOnce = async () => {
    let config = {
      name: 'Project S',
      slug: 'project_s',
      version: '1.3.6',
      android: { package: 'com.iiserb.project_s' },
    };
    config = withIiserbSsl(config);
    config = withAndroidReleaseHardening(config);
    config = withBackgroundUpdateDownloader(config);
    await compileModsAsync(config, {
      projectRoot: tmpRoot,
      platforms: ['android'],
      assertMissingMod: false,
    });
  };

  try {
    await runPluginsOnce();
    await runPluginsOnce();

    const expectedKtFiles = [
      'UpdateDownloadHelper.kt',
      'UpdateDownloadReceiver.kt',
      'UpdatePackageReplacedReceiver.kt',
      'UpdateDownloaderModule.kt',
      'UpdateDownloaderPackage.kt',
      'IiserbOkHttpClientFactory.kt',
    ];

    for (const file of expectedKtFiles) {
      const fullPath = path.join(pkgDir, file);
      assert.equal(fs.existsSync(fullPath), true, `Missing generated file: ${file}`);
      const kt = fs.readFileSync(fullPath, 'utf8');
      assert.equal(kt.includes('undefined'), false, `${file} leaked JS "undefined"`);
      assert.equal(kt.includes('\\${'), false, `${file} leaked escaped JS interpolation`);
    }

    const helperKt = fs.readFileSync(path.join(pkgDir, 'UpdateDownloadHelper.kt'), 'utf8');
    assert.match(helperKt, /fun isUnmeteredConnection\(/);
    assert.match(helperKt, /fun canRequestPackageInstalls\(/);
    assert.match(helperKt, /fun pruneInstalledUpdates\(/);
    assert.match(helperKt, /fun verifyAndBuildInstallIntent\(/);
    assert.match(helperKt, /\.addAction\(0, "Install Now", pendingIntent\)/);
    assert.equal(
      helperKt.includes('Regex("^Project_S-v([0-9A-Za-z._-]+)\\\\.apk(?:\\\\.(?:tmp|stage))?$"'),
      true,
      'Generated Kotlin must contain valid double-backslash Kotlin regex escapes'
    );

    const moduleKt = fs.readFileSync(path.join(pkgDir, 'UpdateDownloaderModule.kt'), 'utf8');
    assert.match(moduleKt, /UiThreadUtil\.runOnUiThread/);
    assert.match(moduleKt, /fun isUnmeteredNetwork\(/);
    assert.match(moduleKt, /fun getSupportedAbis\(/);
    assert.match(moduleKt, /fun installApk\(/);
    assert.match(moduleKt, /fun pruneInstalledUpdates\(/);

    const pkgReplacedKt = fs.readFileSync(path.join(pkgDir, 'UpdatePackageReplacedReceiver.kt'), 'utf8');
    assert.match(pkgReplacedKt, /Intent\.ACTION_MY_PACKAGE_REPLACED/);
    assert.match(pkgReplacedKt, /UpdateDownloadHelper\.pruneInstalledUpdates\(appContext\)/);

    const manifestXml = fs.readFileSync(path.join(mainDir, 'AndroidManifest.xml'), 'utf8');
    assert.equal((manifestXml.match(/android:name="\.UpdateDownloadReceiver"/g) || []).length, 1);
    assert.equal((manifestXml.match(/android:name="\.UpdatePackageReplacedReceiver"/g) || []).length, 1);
    assert.match(manifestXml, /android\.intent\.action\.DOWNLOAD_COMPLETE/);
    assert.match(manifestXml, /android\.intent\.action\.MY_PACKAGE_REPLACED/);
    assert.equal(
      (manifestXml.match(/android:mimeType="application\/vnd\.android\.package-archive"/g) || []).length,
      1
    );

    const mainAppKt = fs.readFileSync(path.join(pkgDir, 'MainApplication.kt'), 'utf8');
    assert.equal((mainAppKt.match(/add\(UpdateDownloaderPackage\(\)\)/g) || []).length, 1);
    assert.equal((mainAppKt.match(/UpdateDownloadHelper\.pruneOnStartupAsync\(this\)/g) || []).length, 1);

    const buildGradle = fs.readFileSync(path.join(androidApp, 'build.gradle'), 'utf8');
    assert.equal((buildGradle.match(/\[project_s\] Semantic versionCode:/g) || []).length, 1);
    assert.match(buildGradle, /versionCode 10306 \/\/ \[project_s\] Semantic versionCode: 1\.3\.6/);
    assert.equal(buildGradle.includes('def computeSemanticVersionCode'), false);

    const proguardTxt = fs.readFileSync(path.join(androidApp, 'proguard-rules.pro'), 'utf8');
    assert.match(proguardTxt, /-keep class com\.iiserb\.project_s\.UpdatePackageReplacedReceiver \{ \*; \}/);

    const sslKt = fs.readFileSync(path.join(pkgDir, 'IiserbOkHttpClientFactory.kt'), 'utf8');
    assert.match(sslKt, /maxRequestsPerHost = 8/);
    assert.doesNotMatch(sslKt, /TrustManager|hostnameVerifier|sslSocketFactory/, 'TLS checks must stay at platform defaults');

    const resDir = path.join(mainDir, 'res');
    const releaseNsc = fs.readFileSync(path.join(resDir, 'xml', 'network_security_config.xml'), 'utf8');
    assert.doesNotMatch(releaseNsc, /cleartextTrafficPermitted="true"/);
    assert.match(releaseNsc, /@raw\/sectigo_dv_r36/);

    const intermediate = new X509Certificate(
      fs.readFileSync(path.join(resDir, 'raw', 'sectigo_dv_r36.crt'))
    );
    assert.equal(intermediate.ca, true);
    assert.equal(
      intermediate.fingerprint256.replaceAll(':', ''),
      '8C54C334B66BA4E426772AF4A3F9136C19A1AEC729FDB28C535C07A5A4EF22E0'
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
