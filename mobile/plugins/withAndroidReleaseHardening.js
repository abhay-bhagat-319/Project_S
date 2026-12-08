const {
  withAndroidManifest,
  withGradleProperties,
  withAppBuildGradle,
  withDangerousMod,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const ABI_SPLITS_MARKER = '// [project_s] ABI splits (opt-in via -PenableAbiSplits=true)';
const VERSION_CODE_MARKER = '// [project_s] Semantic versionCode:';
const PROGUARD_MARKER = '# [project_s] R8 keep rules';

function computeSemanticVersionCode(rawVer) {
  const core = String(rawVer || '1.0.0').replace(/^v/i, '').split('-')[0];
  const parts = core.split('.').map((p) => {
    const parsed = parseInt(p, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  const major = parts[0] ?? 1;
  const minor = parts[1] ?? 0;
  const patch = parts[2] ?? 0;
  return Math.max(1, major * 10000 + minor * 100 + patch);
}

const ABI_SPLITS_BLOCK = `
    ${ABI_SPLITS_MARKER}
    def enableAbiSplits = (findProperty('enableAbiSplits') ?: 'false').toBoolean()
    def buildUniversalApk = (findProperty('universalApk') ?: 'false').toBoolean()
    if (enableAbiSplits && !buildUniversalApk) {
        splits {
            abi {
                reset()
                enable true
                universalApk false
                include "arm64-v8a"
            }
        }
    }
`;

const PROGUARD_RULES = `
${PROGUARD_MARKER}
-keep class com.iiserb.project_s.IiserbOkHttpClientFactory { *; }
-keep class com.iiserb.project_s.IiserbTrustManager { *; }
-keep class com.iiserb.project_s.IiserbOkHttpClientFactory$* { *; }
-keep class com.reactnativecommunity.webview.** { *; }
-keep class com.airbnb.lottie.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
`;

function upsertGradleProperty(props, key, value) {
  const existing = props.find((item) => item.type === 'property' && item.key === key);
  if (existing) {
    existing.value = String(value);
  } else {
    props.push({ type: 'property', key, value: String(value) });
  }
}

/**
 * Configures Android release security & APK size optimizations:
 * 1. Sets android:allowBackup="false" in AndroidManifest.xml
 * 2. Enables R8 minification & resource shrinking in release builds (without restricting debug ABIs)
 * 3. Configures opt-in ABI splits targeting arm64-v8a (-PenableAbiSplits=true)
 * 4. Adds ProGuard/R8 keep rules for custom OkHttp SSL factory and native bridges
 */
const withAndroidReleaseHardening = (config) => {
  // 1. Disable Android Auto Backup / adb backup
  config = withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest.$ = manifest.$ || {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const mainApplication = manifest.application[0];
    mainApplication.$['android:allowBackup'] = 'false';

    const existingReplace = mainApplication.$['tools:replace'];
    if (!existingReplace) {
      mainApplication.$['tools:replace'] = 'android:allowBackup';
    } else if (!existingReplace.split(',').map((s) => s.trim()).includes('android:allowBackup')) {
      mainApplication.$['tools:replace'] = `${existingReplace},android:allowBackup`;
    }

    return config;
  });

  // 2. Enable R8 minification and resource shrinking in release builds
  config = withGradleProperties(config, (config) => {
    upsertGradleProperty(config.modResults, 'android.enableMinifyInReleaseBuilds', 'true');
    upsertGradleProperty(config.modResults, 'android.enableShrinkResourcesInReleaseBuilds', 'true');
    return config;
  });

  // 3. Configure opt-in ABI splits and monotonic semantic versionCode in android/app/build.gradle
  config = withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;

    if (!contents.includes(VERSION_CODE_MARKER)) {
      const targetVersion = config.version || '1.0.0';
      const semanticCode = computeSemanticVersionCode(targetVersion);
      contents = contents.replace(
        /(versionCode\s+\d+)(\s*\n\s*versionName\s+"[^"]+")/,
        (_match, _versionCodeLine, versionNameLine) =>
          `versionCode ${semanticCode} ${VERSION_CODE_MARKER} ${targetVersion}${versionNameLine}`
      );
    }

    if (!contents.includes(ABI_SPLITS_MARKER)) {
      const androidBlockMatch = contents.match(/android\s*\{/);
      if (androidBlockMatch && androidBlockMatch.index !== undefined) {
        const insertPos = androidBlockMatch.index + androidBlockMatch[0].length;
        contents =
          contents.slice(0, insertPos) +
          ABI_SPLITS_BLOCK +
          contents.slice(insertPos);
      }
    }

    config.modResults.contents = contents;
    return config;
  });

  // 4. Append R8/ProGuard keep rules
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const proguardPath = path.join(
        config.modRequest.projectRoot,
        'android',
        'app',
        'proguard-rules.pro'
      );
      if (fs.existsSync(proguardPath)) {
        const current = fs.readFileSync(proguardPath, 'utf8');
        if (!current.includes(PROGUARD_MARKER)) {
          fs.writeFileSync(proguardPath, `${current.trimEnd()}\n${PROGUARD_RULES}`);
        }
      }
      return config;
    },
  ]);

  return config;
};

module.exports = withAndroidReleaseHardening;
