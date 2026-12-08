import { AppState, Linking, NativeEventEmitter, NativeModules, Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Application from 'expo-application';
import { File } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { NotificationService } from './NotificationService';

export interface UpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  apkDownloadUrl: string | null;
  htmlUrl: string;
  apkSizeFormatted?: string;
  apkSizeBytes?: number;
  apkSha256?: string;
  apkArchitecture?: 'arm64-v8a' | 'universal' | 'standard';
  apkName?: string;
  isCached?: boolean;
}

const SNOOZE_KEY_PREFIX = 'shiksha_update_snooze_';
const SNOOZE_DURATION_MS = 24 * 60 * 60 * 1000; // 24 Hours
const RESUME_SNAP_KEY_PREFIX = 'shiksha_update_resume_snap_';
const SHA256_KEY_PREFIX = 'shiksha_update_sha256_';
const UPDATE_FETCH_TIMEOUT_MS = 10000;

type ProgressCallback = (fraction: number, totalBytes: number) => void;

interface NativeDownloadSnapshot {
  state: 'NONE' | 'PENDING' | 'RUNNING' | 'PAUSED' | 'READY' | 'FAILED';
  progress: number;
  bytesDownloaded: number;
  totalBytes: number;
  finalPath: string;
  errorMessage: string;
  notificationPosted: boolean;
  version?: string;
}

interface NativeUpdateDownloaderBridge {
  enqueueDownload(
    url: string,
    version: string,
    releaseName: string,
    expectedSize: number,
    expectedSha256: string
  ): Promise<{
    alreadyCompleted: boolean;
    attached: boolean;
    downloadId: number;
    finalPath: string;
    notificationPosted: boolean;
  }>;
  getDownloadState(version: string): Promise<NativeDownloadSnapshot>;
  cancelAndClear(): Promise<boolean>;
  getSupportedAbis?(): Promise<string[]>;
  canRequestPackageInstalls?(): Promise<boolean>;
  openUnknownAppSourcesSettings?(): Promise<boolean>;
  installApk?(
    version: string,
    expectedSha256?: string | null
  ): Promise<{ launched: boolean; needsInstallPermission: boolean }>;
  pruneInstalledUpdates?(currentVersion?: string | null): Promise<number>;
  consumeLaunchInstallVersion?(): Promise<string | null>;
  addListener?(eventName: string): void;
  removeListeners?(count: number): void;
}

const NATIVE_POLL_INTERVAL_MS = 450;

export class UpdateService {
  private static GITHUB_OWNER = 'abhay-bhagat-319';
  private static GITHUB_REPO = 'Project_S';
  private static RELEASES_API_URL = `https://api.github.com/repos/${UpdateService.GITHUB_OWNER}/${UpdateService.GITHUB_REPO}/releases/latest`;
  public static RELEASES_WEB_URL = `https://github.com/${UpdateService.GITHUB_OWNER}/${UpdateService.GITHUB_REPO}/releases/latest`;

  private static activeDownloadResumable: FileSystem.DownloadResumable | null = null;
  private static activeDownloadPromise: Promise<string> | null = null;
  private static activeDownloadVersion: string | null = null;
  private static activeDownloadProgress = 0;
  private static completedDownloadVersion: string | null = null;
  private static nativeNotifiedVersion: string | null = null;
  private static pendingUnknownSourcesInstall: {
    versionTag: string;
    expectedSha256?: string;
    appSub?: { remove?: () => void } | null;
  } | null = null;
  private static cachedSupportedAbis: string[] | null = null;
  private static progressListeners = new Set<ProgressCallback>();
  private static lastSnapSaveTime = 0;

  private static getNativeDownloader(): NativeUpdateDownloaderBridge | null {
    if (Platform.OS !== 'android') return null;
    const mod = (NativeModules as Record<string, any> | undefined)?.UpdateDownloader;
    if (!mod || typeof mod.enqueueDownload !== 'function' || typeof mod.getDownloadState !== 'function') {
      return null;
    }
    return mod as NativeUpdateDownloaderBridge;
  }

  private static async getDeviceSupportedAbis(): Promise<string[] | undefined> {
    if (Platform.OS !== 'android') return undefined;
    if (this.cachedSupportedAbis) return this.cachedSupportedAbis;
    const nativeDownloader = this.getNativeDownloader();
    if (nativeDownloader?.getSupportedAbis) {
      try {
        const abis = await nativeDownloader.getSupportedAbis();
        if (Array.isArray(abis) && abis.length > 0) {
          this.cachedSupportedAbis = abis.map((a) => String(a).toLowerCase());
          return this.cachedSupportedAbis;
        }
      } catch {}
    }
    return undefined;
  }

  /**
   * Registers a listener for native fallback notification taps (when app was opened from
   * Android's native install notification while unknown-app-sources permission was needed)
   * and consumes any launch intent extra immediately.
   */
  public static registerNativeInstallIntentListener(
    onInstallVersion: (version: string) => void
  ): () => void {
    const nativeDownloader = this.getNativeDownloader();
    if (!nativeDownloader) return () => {};

    if (nativeDownloader.consumeLaunchInstallVersion) {
      nativeDownloader
        .consumeLaunchInstallVersion()
        .then((ver) => {
          if (ver && typeof ver === 'string') {
            onInstallVersion(ver);
          }
        })
        .catch(() => {});
    }

    try {
      const emitter = new NativeEventEmitter(nativeDownloader as any);
      const sub = emitter.addListener('UpdateDownloaderInstallRequested', (event: any) => {
        const ver = event?.version ? String(event.version) : '';
        if (ver) {
          onInstallVersion(ver);
        }
      });
      return () => {
        sub.remove();
      };
    } catch {
      return () => {};
    }
  }

  private static emitProgress(fraction: number, totalBytes: number): void {
    this.activeDownloadProgress = fraction;
    this.progressListeners.forEach((fn) => {
      try {
        fn(fraction, totalBytes);
      } catch {}
    });
  }

  /**
   * Validates that an APK download URL strictly uses HTTPS and points to the official GitHub repository
   * or GitHub's official release asset CDN.
   */
  public static isTrustedApkUrl(rawUrl: string | null | undefined): boolean {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const match = rawUrl.trim().match(/^https:\/\/([^/?#]+)(\/[^?#]*)?(?:[?#].*)?$/i);
    if (!match) return false;
    const authority = match[1].toLowerCase();
    if (authority.includes('@')) return false;

    const host = authority.replace(/:443$/, '');
    const rawPath = match[2] || '/';
    if (rawPath.includes('..')) return false;

    const expectedRepoPrefix = `/${this.GITHUB_OWNER.toLowerCase()}/${this.GITHUB_REPO.toLowerCase()}/releases/download/`;
    if (host === 'github.com' && rawPath.toLowerCase().startsWith(expectedRepoPrefix)) {
      return true;
    }

    return (
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com'
    );
  }

  /**
   * Registers a listener for live background download progress
   */
  public static addProgressListener(listener: ProgressCallback): () => void {
    this.progressListeners.add(listener);
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  /**
   * Checks if a download is currently active in the background
   */
  public static isDownloading(versionTag?: string): boolean {
    if (!this.activeDownloadPromise) return false;
    if (!versionTag) return true;
    return this.cleanVersion(versionTag) === this.cleanVersion(this.activeDownloadVersion || '');
  }

  /**
   * Returns current download progress fraction (0..1) if active
   */
  public static getActiveDownloadProgress(versionTag?: string): number {
    if (!this.isDownloading(versionTag)) return 0;
    return this.activeDownloadProgress;
  }

  /**
   * Returns current active download version if any
   */
  public static getActiveDownloadVersion(): string | null {
    return this.activeDownloadVersion;
  }

  /**
   * Returns the latest version whose download completed during this app session
   * (or was re-attached from native DownloadManager)
   */
  public static getCompletedDownloadVersion(): string | null {
    return this.completedDownloadVersion;
  }

  /**
   * Clears the completed-download pill state when dismissed or installed
   */
  public static clearCompletedDownloadVersion(): void {
    this.completedDownloadVersion = null;
  }

  /**
   * Synchronizes JS state with an active or completed native DownloadManager task
   * (e.g. if the OS restarted the React Native bundle while a download was running or finished).
   */
  public static async syncNativeDownloadState(versionTag?: string): Promise<boolean> {
    const nativeDownloader = this.getNativeDownloader();
    if (!nativeDownloader) return false;

    try {
      const cleanQuery = versionTag ? this.cleanVersion(versionTag) : '';
      const snap = await nativeDownloader.getDownloadState(cleanQuery);
      const snapVer = this.cleanVersion(snap?.version || cleanQuery);
      if (!snapVer) return false;

      // Ignore obsolete downloads for versions <= current running version
      if (!this.isNewerVersion(snapVer, this.getCurrentVersion())) {
        return false;
      }

      if (snap.state === 'READY') {
        if (snap.notificationPosted) {
          this.nativeNotifiedVersion = snapVer;
        }
        this.completedDownloadVersion = snapVer;
        this.emitProgress(1, snap.totalBytes || 0);
        return true;
      }

      if (snap.state === 'PENDING' || snap.state === 'RUNNING' || snap.state === 'PAUSED') {
        if (!this.activeDownloadPromise) {
          const finalPath = snap.finalPath || this.getApkPath(snapVer);
          this.activeDownloadVersion = snapVer;
          this.activeDownloadProgress = Math.min(0.99, Math.max(0.01, snap.progress || 0.01));
          this.activeDownloadPromise = (async () => {
            let completed = false;
            try {
              const res = await this.watchNativeDownload(
                nativeDownloader,
                snapVer,
                finalPath,
                snap.totalBytes || undefined,
                () => {
                  completed = true;
                  this.completedDownloadVersion = snapVer;
                }
              );
              if (this.nativeNotifiedVersion !== snapVer) {
                await NotificationService.notifyUpdateReady(snapVer);
              }
              return res;
            } finally {
              if (!completed) {
                this.emitProgress(0, 0);
              }
              this.activeDownloadPromise = null;
              this.activeDownloadVersion = null;
              this.activeDownloadProgress = 0;
            }
          })();
          this.activeDownloadPromise.catch(() => {});
        }
        return true;
      }
    } catch {
      // Ignore native query failures
    }

    return false;
  }

  /**
   * Extracts a 64-character hex SHA-256 digest from GitHub's asset.digest field ("sha256:...")
   * or from the release body if published there.
   */
  private static extractAssetSha256(asset: any, releaseBody?: string): string | undefined {
    if (asset && typeof asset.digest === 'string') {
      const match = asset.digest.match(/^sha256:([a-fA-F0-9]{64})$/);
      if (match) return match[1].toLowerCase();
    }
    if (releaseBody && asset && typeof asset.name === 'string') {
      const escapedName = asset.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const bodyMatch = releaseBody.match(new RegExp(`([a-fA-F0-9]{64})\\s+\\*?${escapedName}`, 'i'));
      if (bodyMatch) return bodyMatch[1].toLowerCase();
    }
    return undefined;
  }

  /**
   * Validates that a string is a 64-character hexadecimal SHA-256 digest
   */
  public static isValidSha256(hash: string | null | undefined): hash is string {
    return typeof hash === 'string' && /^[a-fA-F0-9]{64}$/.test(hash.trim());
  }

  /**
   * Persists the trusted expected SHA-256 digest for a release version so cached installs
   * (including notification taps) can always verify integrity.
   */
  private static async saveExpectedSha256(versionTag: string, sha256: string): Promise<void> {
    if (!this.isValidSha256(sha256)) return;
    const clean = this.cleanVersion(versionTag);
    await AsyncStorage.setItem(`${SHA256_KEY_PREFIX}${clean}`, sha256.trim().toLowerCase());
  }

  /**
   * Retrieves the persisted trusted SHA-256 digest for a release version
   */
  private static async getExpectedSha256(versionTag: string): Promise<string | undefined> {
    try {
      const clean = this.cleanVersion(versionTag);
      const val = await AsyncStorage.getItem(`${SHA256_KEY_PREFIX}${clean}`);
      return this.isValidSha256(val) ? val.trim().toLowerCase() : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Fetches SHA256SUMS.txt from the GitHub release assets if asset.digest / release notes
   * did not directly contain the APK's SHA-256 checksum.
   */
  private static async fetchSha256FromChecksumsAsset(
    assets: any[],
    apkName?: string
  ): Promise<string | undefined> {
    if (!Array.isArray(assets) || !apkName) return undefined;
    const sumsAsset = assets.find(
      (a: any) =>
        typeof a.name === 'string' &&
        /^sha256sums(\.txt)?$/i.test(a.name.trim()) &&
        this.isTrustedApkUrl(a.browser_download_url)
    );
    if (!sumsAsset) return undefined;

    try {
      const res = await this.fetchWithTimeout(sumsAsset.browser_download_url);
      if (!res.ok) return undefined;
      const text = await res.text();
      const escapedName = apkName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = text.match(new RegExp(`([a-fA-F0-9]{64})\\s+\\*?${escapedName}`, 'i'));
      return match ? match[1].toLowerCase() : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Computes the lowercase hex SHA-256 digest natively off the JS thread via expo-file-system
   */
  public static async computeFileSha256(fileUri: string): Promise<string> {
    const info = await FileSystem.getInfoAsync(fileUri);
    if (!info.exists || info.isDirectory || !info.size) {
      throw new Error('Cannot hash missing or empty file.');
    }

    const digest = await new File(fileUri).digest('SHA-256');
    return digest.trim().toLowerCase();
  }

  /**
   * Selects the most optimal APK asset from a release payload, matching device CPU ABI
   * (preferring arm64-v8a when supported, falling back to universal APK for 32-bit/x86 devices).
   */
  public static selectBestApkAsset(
    assets: any[],
    releaseBody?: string,
    supportedAbis?: string[]
  ): {
    url: string;
    size: number;
    name: string;
    sha256?: string;
    architecture: 'arm64-v8a' | 'universal' | 'standard';
  } | null {
    if (!Array.isArray(assets) || assets.length === 0) return null;

    const apkAssets = assets.filter(
      (a: any) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.apk') &&
        this.isTrustedApkUrl(a.browser_download_url)
    );

    if (apkAssets.length === 0) return null;

    const deviceSupportsArm64 =
      !supportedAbis ||
      supportedAbis.length === 0 ||
      supportedAbis.some((abi) => abi.toLowerCase().includes('arm64'));

    const arm64Asset = apkAssets.find(
      (a: any) => /arm64[-_]?v8a/i.test(a.name) || /arm64/i.test(a.name)
    );
    const universalAsset = apkAssets.find((a: any) => /universal/i.test(a.name));

    if (deviceSupportsArm64 && arm64Asset) {
      return {
        url: arm64Asset.browser_download_url,
        size: arm64Asset.size || 0,
        name: arm64Asset.name,
        sha256: this.extractAssetSha256(arm64Asset, releaseBody),
        architecture: 'arm64-v8a',
      };
    }

    if (universalAsset) {
      return {
        url: universalAsset.browser_download_url,
        size: universalAsset.size || 0,
        name: universalAsset.name,
        sha256: this.extractAssetSha256(universalAsset, releaseBody),
        architecture: 'universal',
      };
    }

    if (arm64Asset) {
      return {
        url: arm64Asset.browser_download_url,
        size: arm64Asset.size || 0,
        name: arm64Asset.name,
        sha256: this.extractAssetSha256(arm64Asset, releaseBody),
        architecture: 'arm64-v8a',
      };
    }

    const firstAsset = apkAssets[0];
    return {
      url: firstAsset.browser_download_url,
      size: firstAsset.size || 0,
      name: firstAsset.name,
      sha256: this.extractAssetSha256(firstAsset, releaseBody),
      architecture: 'standard',
    };
  }

  /**
   * Retrieves the persistent directory used to store downloaded APKs
   */
  public static getUpdatesDirectory(): string {
    return `${FileSystem.documentDirectory || FileSystem.cacheDirectory}updates/`;
  }

  /**
   * Returns a sanitized semantic version tag without leading 'v' or path traversal characters
   */
  public static cleanVersion(version: string): string {
    return version
      .replace(/^v/i, '')
      .replace(/[^0-9A-Za-z._-]/g, '')
      .trim();
  }

  /**
   * Returns the local file path for a versioned APK
   */
  public static getApkPath(versionTag: string): string {
    const clean = this.cleanVersion(versionTag);
    return `${this.getUpdatesDirectory()}Project_S-v${clean}.apk`;
  }

  /**
   * Verifies that a file on disk has the ZIP/APK magic header (PK\x03\x04 -> Base64 "UEsDB")
   */
  private static async hasValidApkMagicBytes(fileUri: string): Promise<boolean> {
    try {
      const headerB64 = await FileSystem.readAsStringAsync(fileUri, {
        encoding: FileSystem.EncodingType.Base64,
        length: 4,
        position: 0,
      });
      return headerB64.startsWith('UEsDB');
    } catch {
      return false;
    }
  }

  /**
   * Checks whether a complete and cryptographically verified (SHA-256) APK file already exists
   * for the given version.
   */
  public static async isApkCached(
    versionTag: string,
    expectedSize?: number,
    expectedSha256?: string
  ): Promise<boolean> {
    try {
      const targetSha256 = this.isValidSha256(expectedSha256)
        ? expectedSha256.trim().toLowerCase()
        : await this.getExpectedSha256(versionTag);

      if (!targetSha256) {
        return false;
      }

      const fileUri = this.getApkPath(versionTag);
      const fileInfo = await FileSystem.getInfoAsync(fileUri);

      if (!fileInfo.exists || fileInfo.isDirectory || !fileInfo.size) {
        return false;
      }

      // Require exact byte length match when expectedSize is provided by GitHub Releases API
      if (expectedSize && expectedSize > 0) {
        if (fileInfo.size !== expectedSize) {
          await FileSystem.deleteAsync(fileUri, { idempotent: true });
          return false;
        }
      } else if (fileInfo.size < 5 * 1024 * 1024) {
        return false;
      }

      const validMagic = await this.hasValidApkMagicBytes(fileUri);
      if (!validMagic) {
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
        return false;
      }

      const actualSha256 = await this.computeFileSha256(fileUri);
      if (actualSha256 !== targetSha256) {
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
        return false;
      }

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Retrieves the current app version dynamically
   */
  public static getCurrentVersion(): string {
    const isExpoGo =
      Constants.appOwnership === 'expo' ||
      Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

    if (isExpoGo) {
      return Constants.expoConfig?.version || '1.0.0';
    }

    if (Application.nativeApplicationVersion) {
      return Application.nativeApplicationVersion;
    }

    return Constants.expoConfig?.version || '1.0.0';
  }

  /**
   * Fetch wrapper with AbortController timeout and cache bypass headers
   */
  private static async fetchWithTimeout(
    url: string,
    headers: Record<string, string> = {},
    timeoutMs = UPDATE_FETCH_TIMEOUT_MS
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        headers: {
          'User-Agent': 'Project_S-App',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
          ...headers,
        },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Compares two semantic version strings (e.g. "1.3.2" > "1.3.1", "1.3.2" > "1.3.2-rc.1")
   */
  public static isNewerVersion(latestVersion: string, currentVersion: string): boolean {
    const cleanLatest = this.cleanVersion(latestVersion);
    const cleanCurrent = this.cleanVersion(currentVersion);

    if (!cleanLatest || !cleanCurrent) return false;
    if (cleanLatest === cleanCurrent) return false;

    const [latestCore, ...latestPreParts] = cleanLatest.split('-');
    const [currentCore, ...currentPreParts] = cleanCurrent.split('-');
    const latestPre = latestPreParts.join('-');
    const currentPre = currentPreParts.join('-');

    const latestParts = latestCore.split('.').map((p) => parseInt(p, 10) || 0);
    const currentParts = currentCore.split('.').map((p) => parseInt(p, 10) || 0);
    const maxLength = Math.max(latestParts.length, currentParts.length);

    for (let i = 0; i < maxLength; i++) {
      const l = latestParts[i] || 0;
      const c = currentParts[i] || 0;
      if (l > c) return true;
      if (l < c) return false;
    }

    // Core numbers match: stable release outranks pre-release
    if (!latestPre && currentPre) return true;
    if (latestPre && !currentPre) return false;
    if (latestPre && currentPre) {
      return latestPre.localeCompare(currentPre, undefined, { numeric: true }) > 0;
    }

    return false;
  }

  /**
   * Parses APK assets from SHA256SUMS.txt and optional GitHub expanded_assets HTML when
   * api.github.com is rate-limited or unavailable.
   */
  private static async fetchWebReleaseAssets(
    tagName: string
  ): Promise<{ assets: any[]; fallbackSizeFormatted?: string }> {
    const encodedTag = encodeURIComponent(tagName);
    const sumsUrl = `https://github.com/${this.GITHUB_OWNER}/${this.GITHUB_REPO}/releases/download/${encodedTag}/SHA256SUMS.txt`;
    const expandedUrl = `https://github.com/${this.GITHUB_OWNER}/${this.GITHUB_REPO}/releases/expanded_assets/${encodedTag}`;

    const [sumsRes, expandedRes] = await Promise.allSettled([
      this.fetchWithTimeout(sumsUrl),
      this.fetchWithTimeout(expandedUrl),
    ]);

    const assetsByName = new Map<string, { name: string; digest?: string; size: number; browser_download_url: string }>();
    const sizesByName = new Map<string, string>();

    if (sumsRes.status === 'fulfilled' && sumsRes.value.ok) {
      const sumsText = await sumsRes.value.text();
      for (const match of sumsText.matchAll(/([a-fA-F0-9]{64})\s+\*?([^\r\n]+\.apk)\b/gi)) {
        const hash = match[1].toLowerCase();
        const name = match[2].trim();
        assetsByName.set(name, {
          name,
          digest: `sha256:${hash}`,
          size: 0,
          browser_download_url: `https://github.com/${this.GITHUB_OWNER}/${this.GITHUB_REPO}/releases/download/${encodedTag}/${encodeURIComponent(name)}`,
        });
      }
    }

    if (expandedRes.status === 'fulfilled' && expandedRes.value.ok) {
      const html = await expandedRes.value.text();
      const rowRegex = /href="([^"]+\/releases\/download\/[^"/]+\/([^"/?#]+\.apk))"([\s\S]{0,4500}?)(?=<li\b|<\/ul>|$)/gi;
      for (const match of html.matchAll(rowRegex)) {
        const name = decodeURIComponent(match[2]).trim();
        const rowChunk = match[3] || '';
        const digestMatch = rowChunk.match(/sha256:([a-fA-F0-9]{64})/i);
        const sizeMatch = rowChunk.match(/\b([0-9]+(?:\.[0-9]+)?\s*[KMG]B)\b/i);
        if (sizeMatch) {
          sizesByName.set(name, sizeMatch[1].replace(/\s+/g, ' ').trim());
        }
        if (!assetsByName.has(name)) {
          assetsByName.set(name, {
            name,
            digest: digestMatch ? `sha256:${digestMatch[1].toLowerCase()}` : undefined,
            size: 0,
            browser_download_url: `https://github.com${match[1]}`,
          });
        } else if (digestMatch && !assetsByName.get(name)?.digest) {
          assetsByName.get(name)!.digest = `sha256:${digestMatch[1].toLowerCase()}`;
        }
      }
    }

    const assets = Array.from(assetsByName.values());
    const supportedAbis = await this.getDeviceSupportedAbis();
    const chosen = this.selectBestApkAsset(assets, undefined, supportedAbis);
    return {
      assets,
      fallbackSizeFormatted: chosen ? sizesByName.get(chosen.name) : undefined,
    };
  }

  /**
   * Fallback release lookup using GitHub web endpoints (not capped by api.github.com's 60 req/hr IP limit)
   */
  private static async fetchLatestReleaseFromWebFallback(
    currentVersion: string
  ): Promise<UpdateInfo> {
    const response = await this.fetchWithTimeout(this.RELEASES_WEB_URL, {
      Accept: 'application/json',
    });
    if (!response.ok) {
      throw new Error(`GitHub releases web check returned HTTP ${response.status}.`);
    }

    const rawText = await response.text();
    let tagName = '';
    let releaseName = '';

    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed.tag_name === 'string') {
        tagName = parsed.tag_name.trim();
        releaseName = typeof parsed.name === 'string' ? parsed.name.trim() : '';
      }
    } catch {
      // Fall back to redirected URL or HTML tag link
    }

    if (!tagName && response.url) {
      const urlMatch = response.url.match(/\/releases\/tag\/([^/?#]+)/i);
      if (urlMatch) tagName = decodeURIComponent(urlMatch[1]).trim();
    }

    if (!tagName) {
      const htmlTagMatch = rawText.match(/\/releases\/tag\/(v?[^"/?#\s<]+)/i);
      if (htmlTagMatch) tagName = decodeURIComponent(htmlTagMatch[1]).trim();
    }

    if (!tagName) {
      throw new Error('Could not determine latest release version from GitHub.');
    }

    const latestVersion = this.cleanVersion(tagName);
    if (!latestVersion) {
      throw new Error('Latest release tag from GitHub was invalid.');
    }

    const htmlUrl = `https://github.com/${this.GITHUB_OWNER}/${this.GITHUB_REPO}/releases/tag/${encodeURIComponent(tagName)}`;
    const hasUpdate = this.isNewerVersion(latestVersion, currentVersion);

    if (!hasUpdate) {
      this.autoPruneStorage(currentVersion).catch(() => {});
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion,
        releaseName: releaseName || `Release ${tagName}`,
        releaseNotes: '',
        publishedAt: '',
        apkDownloadUrl: null,
        htmlUrl,
        isCached: false,
      };
    }

    const { assets, fallbackSizeFormatted } = await this.fetchWebReleaseAssets(tagName);
    return this.buildUpdateInfoFromRelease(
      {
        tag_name: tagName,
        name: releaseName || `Release ${tagName}`,
        body: '',
        published_at: '',
        html_url: htmlUrl,
        assets,
      },
      currentVersion,
      fallbackSizeFormatted
    );
  }

  /**
   * Shared UpdateInfo builder from either REST API or web fallback release metadata
   */
  private static async buildUpdateInfoFromRelease(
    releaseData: any,
    currentVersion: string,
    fallbackSizeFormatted?: string
  ): Promise<UpdateInfo> {
    const tagName = releaseData.tag_name || '';
    const latestVersion = this.cleanVersion(tagName) || currentVersion;

    let apkDownloadUrl: string | null = null;
    let apkSizeFormatted: string | undefined = undefined;
    let apkSizeBytes: number | undefined = undefined;
    let apkSha256: string | undefined = undefined;
    let apkArchitecture: 'arm64-v8a' | 'universal' | 'standard' = 'standard';
    let apkName: string | undefined = undefined;

    if (Array.isArray(releaseData.assets)) {
      const supportedAbis = await this.getDeviceSupportedAbis();
      const bestAsset = this.selectBestApkAsset(releaseData.assets, releaseData.body, supportedAbis);

      if (bestAsset) {
        apkDownloadUrl = bestAsset.url;
        apkSizeBytes = bestAsset.size > 0 ? bestAsset.size : undefined;
        apkSha256 =
          bestAsset.sha256 ||
          (await this.fetchSha256FromChecksumsAsset(releaseData.assets, bestAsset.name));
        apkArchitecture = bestAsset.architecture;
        apkName = bestAsset.name;
        if (bestAsset.size > 0) {
          const sizeInMb = (bestAsset.size / (1024 * 1024)).toFixed(1);
          apkSizeFormatted = `${sizeInMb} MB`;
        } else if (fallbackSizeFormatted) {
          apkSizeFormatted = fallbackSizeFormatted;
        }
      }
    }

    const hasUpdate = this.isNewerVersion(latestVersion, currentVersion);
    if (hasUpdate && apkSha256) {
      await this.saveExpectedSha256(latestVersion, apkSha256);
    }
    this.autoPruneStorage(currentVersion).catch(() => {});
    const isCached = hasUpdate
      ? await this.isApkCached(latestVersion, apkSizeBytes, apkSha256)
      : false;

    return {
      hasUpdate,
      currentVersion,
      latestVersion,
      releaseName: releaseData.name || tagName,
      releaseNotes: releaseData.body || 'New stability improvements and fixes.',
      publishedAt: releaseData.published_at || '',
      apkDownloadUrl,
      htmlUrl: releaseData.html_url || this.RELEASES_WEB_URL,
      apkSizeFormatted,
      apkSizeBytes,
      apkSha256,
      apkArchitecture,
      apkName,
      isCached,
    };
  }

  /**
   * Checks GitHub Releases API for new published version, falling back to non-rate-limited
   * GitHub web release endpoints on 403/network failures, and throwing if both fail.
   */
  public static async checkForUpdate(): Promise<UpdateInfo> {
    const currentVersion = this.getCurrentVersion();
    let apiError: Error | null = null;

    try {
      const response = await this.fetchWithTimeout(this.RELEASES_API_URL, {
        Accept: 'application/vnd.github.v3+json',
      });

      if (response.ok) {
        const releaseData = await response.json();
        return await this.buildUpdateInfoFromRelease(releaseData, currentVersion);
      }

      apiError = new Error(`GitHub API returned HTTP ${response.status}.`);
    } catch (error: any) {
      apiError = error instanceof Error ? error : new Error('GitHub API request failed.');
    }

    if (__DEV__) {
      console.warn('[UpdateService] Primary API check failed, trying web fallback:', apiError?.message);
    }

    try {
      return await this.fetchLatestReleaseFromWebFallback(currentVersion);
    } catch (webError: any) {
      const webMessage = webError instanceof Error ? webError.message : 'GitHub web check failed.';
      throw new Error(`Could not check for updates (${apiError?.message || webMessage}).`);
    }
  }

  /**
   * Starts a user-approved background download for a verified release and posts an
   * install-ready notification when complete (if the native DownloadManager receiver
   * did not already post it).
   */
  public static async startApprovedBackgroundDownload(
    info: UpdateInfo,
    onProgress?: (fraction: number, totalBytes: number) => void
  ): Promise<string> {
    if (!info.apkDownloadUrl) {
      throw new Error('No APK download URL available for this release.');
    }

    // Ensure notification permission is requested/initialized on Android 13+ before download completes
    NotificationService.init().catch(() => {});

    const cleanVer = this.cleanVersion(info.latestVersion);
    const resultPath = await this.downloadApk(
      info.apkDownloadUrl,
      info.latestVersion,
      info.apkSizeBytes,
      onProgress,
      info.apkSha256,
      info.releaseName
    );

    if (this.nativeNotifiedVersion !== cleanVer) {
      await NotificationService.notifyUpdateReady(info.latestVersion, info.releaseName);
    }

    return resultPath;
  }

  /**
   * Silently pre-fetches the latest update in the background and sends a local notification
   * when the file is verified and ready on disk.
   */
  public static async prefetchUpdateSilently(
    info: UpdateInfo,
    onProgress?: (fraction: number) => void
  ): Promise<boolean> {
    if (
      !info.hasUpdate ||
      !info.apkDownloadUrl ||
      !this.isTrustedApkUrl(info.apkDownloadUrl) ||
      !this.isValidSha256(info.apkSha256)
    ) {
      return false;
    }

    try {
      const isCached = await this.isApkCached(
        info.latestVersion,
        info.apkSizeBytes,
        info.apkSha256
      );
      if (isCached) {
        const nativeDownloader = this.getNativeDownloader();
        const cleanVer = this.cleanVersion(info.latestVersion);
        let alreadyNotifiedNatively = this.nativeNotifiedVersion === cleanVer;
        if (nativeDownloader && !alreadyNotifiedNatively) {
          try {
            const snap = await nativeDownloader.getDownloadState(cleanVer);
            if (snap?.state === 'READY' && snap.notificationPosted) {
              this.nativeNotifiedVersion = cleanVer;
              alreadyNotifiedNatively = true;
            }
          } catch {}
        }
        if (!alreadyNotifiedNatively) {
          await NotificationService.notifyUpdateReady(info.latestVersion, info.releaseName);
        }
        return true;
      }

      await this.downloadApk(
        info.apkDownloadUrl,
        info.latestVersion,
        info.apkSizeBytes,
        (fraction) => {
          if (onProgress) onProgress(fraction);
        },
        info.apkSha256,
        info.releaseName
      );

      if (this.nativeNotifiedVersion !== this.cleanVersion(info.latestVersion)) {
        await NotificationService.notifyUpdateReady(info.latestVersion, info.releaseName);
      }
      return true;
    } catch (e) {
      if (__DEV__) {
        console.warn('[UpdateService] Silent prefetch failed:', e);
      }
      await NotificationService.notifyUpdateAvailable(info.latestVersion, info.releaseName);
      return false;
    }
  }

  /**
   * Downloads APK to an atomic .tmp file, validates its origin, byte size, and APK header,
   * and renames it to the versioned filename.
   */
  public static async downloadApk(
    apkUrl: string,
    versionTag: string,
    expectedSize?: number,
    onProgress?: (fraction: number, totalBytes: number) => void,
    expectedSha256?: string,
    releaseName?: string
  ): Promise<string> {
    if (!this.isTrustedApkUrl(apkUrl)) {
      throw new Error('Untrusted APK download URL rejected.');
    }

    const cleanVer = this.cleanVersion(versionTag);
    const snapKey = `${RESUME_SNAP_KEY_PREFIX}${cleanVer}`;

    if (onProgress) {
      this.progressListeners.add(onProgress);
    }

    // Deduplicate concurrent download calls synchronously before any await yields execution
    if (this.activeDownloadPromise && this.activeDownloadVersion === cleanVer) {
      try {
        return await this.activeDownloadPromise;
      } finally {
        if (onProgress) this.progressListeners.delete(onProgress);
      }
    }

    const downloadExecutor = async (): Promise<string> => {
      let downloadCompleted = false;
      try {
        const targetSha256 = this.isValidSha256(expectedSha256)
          ? expectedSha256.trim().toLowerCase()
          : await this.getExpectedSha256(versionTag);

        if (!targetSha256) {
          throw new Error('Cannot verify update integrity: missing SHA-256 checksum for this release.');
        }

        await this.saveExpectedSha256(versionTag, targetSha256);

        const nativeDownloader = this.getNativeDownloader();
        const finalPath = this.getApkPath(versionTag);
        const alreadyCached = await this.isApkCached(versionTag, expectedSize, targetSha256);
        if (alreadyCached) {
          if (nativeDownloader) {
            try {
              const snap = await nativeDownloader.getDownloadState(cleanVer);
              if (snap?.state === 'READY' && snap.notificationPosted) {
                this.nativeNotifiedVersion = cleanVer;
              }
            } catch {}
          }
          downloadCompleted = true;
          this.completedDownloadVersion = cleanVer;
          this.emitProgress(1, expectedSize || 0);
          return finalPath;
        }

        if (nativeDownloader) {
          const enqueueRes = await nativeDownloader.enqueueDownload(
            apkUrl,
            cleanVer,
            releaseName || `v${cleanVer}`,
            expectedSize && expectedSize > 0 ? expectedSize : 0,
            targetSha256
          );

          if (enqueueRes.alreadyCompleted) {
            if (enqueueRes.notificationPosted) {
              this.nativeNotifiedVersion = cleanVer;
            }
            downloadCompleted = true;
            this.completedDownloadVersion = cleanVer;
            this.emitProgress(1, expectedSize || 0);
            return enqueueRes.finalPath || finalPath;
          }

          return await this.watchNativeDownload(
            nativeDownloader,
            cleanVer,
            finalPath,
            expectedSize,
            () => {
              downloadCompleted = true;
              this.completedDownloadVersion = cleanVer;
            }
          );
        }

        let hasSavedSnap = false;
        try {
          hasSavedSnap = Boolean(await AsyncStorage.getItem(snapKey));
        } catch {}
        await this.purgeOtherApks(versionTag, hasSavedSnap);

        const updateDir = this.getUpdatesDirectory();
        const dirInfo = await FileSystem.getInfoAsync(updateDir);
        if (!dirInfo.exists) {
          await FileSystem.makeDirectoryAsync(updateDir, { intermediates: true });
        }

        const tempPath = `${finalPath}.tmp`;

        const progressCallback = (downloadProgress: FileSystem.DownloadProgressData) => {
          const total = downloadProgress.totalBytesExpectedToWrite || expectedSize || 1;
          const progress = Math.min(1, Math.max(0, downloadProgress.totalBytesWritten / total));

          this.emitProgress(progress, total);

          const now = Date.now();
          if (this.activeDownloadResumable && now - this.lastSnapSaveTime > 1500) {
            this.lastSnapSaveTime = now;
            try {
              const snap = this.activeDownloadResumable.savable();
              AsyncStorage.setItem(snapKey, JSON.stringify(snap)).catch(() => {});
            } catch {}
          }
        };

        let resumable: FileSystem.DownloadResumable;
        let savedSnapJson: string | null = null;
        let useResume = false;
        try {
          savedSnapJson = await AsyncStorage.getItem(snapKey);
        } catch {}

        if (savedSnapJson) {
          try {
            const savedData = JSON.parse(savedSnapJson);
            // Strictly verify that the persisted snapshot URL and destination path have not been tampered with
            if (
              savedData &&
              savedData.url === apkUrl &&
              this.isTrustedApkUrl(savedData.url) &&
              savedData.fileUri === tempPath
            ) {
              resumable = new FileSystem.DownloadResumable(
                apkUrl,
                tempPath,
                {},
                progressCallback,
                savedData.resumeData
              );
              useResume = true;
            } else {
              await AsyncStorage.removeItem(snapKey);
              await FileSystem.deleteAsync(tempPath, { idempotent: true });
              resumable = FileSystem.createDownloadResumable(apkUrl, tempPath, {}, progressCallback);
            }
          } catch {
            await AsyncStorage.removeItem(snapKey);
            await FileSystem.deleteAsync(tempPath, { idempotent: true });
            resumable = FileSystem.createDownloadResumable(apkUrl, tempPath, {}, progressCallback);
          }
        } else {
          resumable = FileSystem.createDownloadResumable(apkUrl, tempPath, {}, progressCallback);
        }

        this.activeDownloadResumable = resumable;

        const downloadResult = useResume
          ? await resumable.resumeAsync()
          : await resumable.downloadAsync();

        if (!downloadResult || !downloadResult.uri) {
          throw new Error('Download stream interrupted.');
        }

        const downloadedInfo = await FileSystem.getInfoAsync(tempPath);
        if (!downloadedInfo.exists || !downloadedInfo.size || downloadedInfo.size < 1024 * 1024) {
          await FileSystem.deleteAsync(tempPath, { idempotent: true });
          throw new Error('Downloaded APK package is corrupted or incomplete.');
        }

        // Enforce exact size match when expectedSize is known
        if (expectedSize && expectedSize > 0 && downloadedInfo.size !== expectedSize) {
          await FileSystem.deleteAsync(tempPath, { idempotent: true });
          throw new Error('Downloaded APK size does not match release asset metadata.');
        }

        // Enforce valid ZIP/APK magic header
        const validMagic = await this.hasValidApkMagicBytes(tempPath);
        if (!validMagic) {
          await FileSystem.deleteAsync(tempPath, { idempotent: true });
          await AsyncStorage.removeItem(snapKey);
          throw new Error('Downloaded file is not a valid Android package archive.');
        }

        // Enforce SHA-256 cryptographic integrity verification before promoting .tmp -> .apk
        const actualSha256 = await this.computeFileSha256(tempPath);
        if (actualSha256 !== targetSha256) {
          await FileSystem.deleteAsync(tempPath, { idempotent: true });
          await AsyncStorage.removeItem(snapKey);
          throw new Error('Downloaded APK failed SHA-256 integrity verification.');
        }

        await FileSystem.deleteAsync(finalPath, { idempotent: true });
        await FileSystem.moveAsync({
          from: tempPath,
          to: finalPath,
        });

        await AsyncStorage.removeItem(snapKey);
        this.purgeOtherApks(versionTag).catch(() => {});

        downloadCompleted = true;
        this.completedDownloadVersion = cleanVer;
        this.emitProgress(1, expectedSize || downloadedInfo.size || 0);

        return finalPath;
      } finally {
        if (!downloadCompleted) {
          // Reset download pill on failure/abort so UI does not stay stuck at 99%
          this.emitProgress(0, 0);
        }
        this.activeDownloadResumable = null;
        this.activeDownloadPromise = null;
        this.activeDownloadVersion = null;
        this.activeDownloadProgress = 0;
        if (onProgress) {
          this.progressListeners.delete(onProgress);
        }
      }
    };

    this.activeDownloadVersion = cleanVer;
    this.activeDownloadProgress = 0;
    this.activeDownloadPromise = downloadExecutor();
    return this.activeDownloadPromise;
  }

  /**
   * Watches an active system DownloadManager update job while JS is alive and re-syncs immediately
   * when returning from background/minimized state.
   */
  private static watchNativeDownload(
    nativeDownloader: NativeUpdateDownloaderBridge,
    cleanVer: string,
    finalPath: string,
    expectedSize: number | undefined,
    onCompleted: () => void
  ): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let appSub: { remove?: () => void } | null = null;

      const cleanup = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        appSub?.remove?.();
        appSub = null;
      };

      const checkOnce = async () => {
        if (settled) return;
        try {
          const snap = await nativeDownloader.getDownloadState(cleanVer);
          if (settled) return;

          if (snap.state === 'READY') {
            settled = true;
            cleanup();
            if (snap.notificationPosted) {
              this.nativeNotifiedVersion = cleanVer;
            }
            onCompleted();
            this.emitProgress(1, snap.totalBytes || expectedSize || 0);
            resolve(snap.finalPath || finalPath);
            return;
          }

          if (snap.state === 'FAILED') {
            settled = true;
            cleanup();
            reject(new Error(snap.errorMessage || 'Download failed.'));
            return;
          }

          if (snap.state === 'NONE') {
            settled = true;
            cleanup();
            reject(new Error('Background download was cancelled.'));
            return;
          }

          this.emitProgress(
            Math.min(0.99, Math.max(0.01, snap.progress || 0.01)),
            snap.totalBytes || expectedSize || 1
          );
        } catch {
          // Transient query error; retry on next poll
        }

        if (!settled) {
          if (timer) {
            clearTimeout(timer);
          }
          timer = setTimeout(checkOnce, NATIVE_POLL_INTERVAL_MS);
        }
      };

      appSub =
        AppState?.addEventListener?.('change', (nextState) => {
          if (nextState === 'active' && !settled) {
            if (timer) {
              clearTimeout(timer);
              timer = null;
            }
            checkOnce();
          }
        }) ?? null;

      checkOnce();
    });
  }

  /**
   * Launches Android Package Installer using the verified cached APK.
   * Automatically guides the user to Android's "Install unknown apps" setting if not yet granted
   * and resumes installation automatically once they return to the app.
   */
  public static async installCachedApk(
    versionTag: string,
    expectedSha256?: string
  ): Promise<void> {
    if (Platform.OS !== 'android') {
      await Linking.openURL(this.RELEASES_WEB_URL);
      return;
    }

    const cleanVer = this.cleanVersion(versionTag);
    const resolvedSha = this.isValidSha256(expectedSha256)
      ? expectedSha256.trim().toLowerCase()
      : await this.getExpectedSha256(cleanVer);

    const nativeDownloader = this.getNativeDownloader();
    if (nativeDownloader?.installApk) {
      const res = await nativeDownloader.installApk(cleanVer, resolvedSha || null);
      if (res.needsInstallPermission) {
        this.watchUnknownSourcesPermissionReturn(cleanVer, resolvedSha);
        return;
      }
      if (res.launched) {
        this.completedDownloadVersion = null;
        return;
      }
    }

    const finalPath = this.getApkPath(cleanVer);
    const isValid = await this.isApkCached(cleanVer, undefined, resolvedSha);
    if (!isValid) {
      throw new Error('Cached APK file not found or failed SHA-256 integrity verification. Please download the update again.');
    }

    const contentUri = await FileSystem.getContentUriAsync(finalPath);

    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      flags: 268435457, // FLAG_ACTIVITY_NEW_TASK (0x10000000) | FLAG_GRANT_READ_URI_PERMISSION (0x1)
      type: 'application/vnd.android.package-archive',
    });
    this.completedDownloadVersion = null;
  }

  private static watchUnknownSourcesPermissionReturn(
    cleanVer: string,
    expectedSha256?: string
  ): void {
    this.pendingUnknownSourcesInstall?.appSub?.remove?.();
    const sub = AppState?.addEventListener?.('change', async (nextState) => {
      if (nextState !== 'active') return;
      const pending = this.pendingUnknownSourcesInstall;
      if (!pending || pending.versionTag !== cleanVer) return;

      const nativeDownloader = this.getNativeDownloader();
      if (!nativeDownloader?.canRequestPackageInstalls || !nativeDownloader?.installApk) {
        pending.appSub?.remove?.();
        this.pendingUnknownSourcesInstall = null;
        return;
      }

      try {
        const granted = await nativeDownloader.canRequestPackageInstalls();
        if (granted) {
          pending.appSub?.remove?.();
          this.pendingUnknownSourcesInstall = null;
          await nativeDownloader.installApk(cleanVer, pending.expectedSha256 || null);
          this.completedDownloadVersion = null;
        }
      } catch {}
    });

    this.pendingUnknownSourcesInstall = {
      versionTag: cleanVer,
      expectedSha256,
      appSub: sub ?? null,
    };
  }

  /**
   * Downloads and installs in a single flow
   */
  public static async downloadAndInstall(
    apkUrl: string,
    versionTag: string,
    expectedSize?: number,
    onProgress?: (fraction: number, totalBytes: number) => void,
    expectedSha256?: string
  ): Promise<void> {
    await this.downloadApk(apkUrl, versionTag, expectedSize, onProgress, expectedSha256);
    await this.installCachedApk(versionTag, expectedSha256);
  }

  /**
   * Records a 24-hour snooze for a specific release version
   */
  public static async snoozeUpdate(versionTag: string): Promise<void> {
    const clean = this.cleanVersion(versionTag);
    await AsyncStorage.setItem(`${SNOOZE_KEY_PREFIX}${clean}`, Date.now().toString());
  }

  /**
   * Checks if an update version has been snoozed within the last 24 hours
   */
  public static async isUpdateSnoozed(versionTag: string): Promise<boolean> {
    try {
      const clean = this.cleanVersion(versionTag);
      const val = await AsyncStorage.getItem(`${SNOOZE_KEY_PREFIX}${clean}`);
      if (!val) return false;
      const timestamp = parseInt(val, 10);
      if (isNaN(timestamp)) return false;
      return Date.now() - timestamp < SNOOZE_DURATION_MS;
    } catch {
      return false;
    }
  }

  /**
   * Automatically prunes all APK files <= current running version, orphaned .tmp/.stage staging files,
   * obsolete AsyncStorage metadata, and stale system notifications once a version is installed.
   */
  public static async autoPruneStorage(currentVersionTag?: string): Promise<void> {
    try {
      const current = this.cleanVersion(currentVersionTag || this.getCurrentVersion());
      if (!current) return;

      const nativeDownloader = this.getNativeDownloader();
      if (nativeDownloader?.pruneInstalledUpdates) {
        await nativeDownloader.pruneInstalledUpdates(current).catch(() => {});
      }

      if (this.completedDownloadVersion && !this.isNewerVersion(this.completedDownloadVersion, current)) {
        this.completedDownloadVersion = null;
      }

      const candidateDirs = Array.from(
        new Set(
          [
            FileSystem.documentDirectory ? `${FileSystem.documentDirectory}updates/` : '',
            FileSystem.cacheDirectory ? `${FileSystem.cacheDirectory}updates/` : '',
          ].filter(Boolean)
        )
      );

      for (const updateDir of candidateDirs) {
        const dirInfo = await FileSystem.getInfoAsync(updateDir);
        if (!dirInfo.exists) continue;

        const files = await FileSystem.readDirectoryAsync(updateDir);
        for (const file of files) {
          const filePath = `${updateDir}${file}`;

          if (file.endsWith('.tmp') || file.endsWith('.stage')) {
            const tmpMatch = file.match(/Project_S-v([0-9A-Za-z._-]+)\.apk\.(?:tmp|stage)$/i);
            const tmpVer = tmpMatch?.[1] || '';
            const isActivelyDownloadingTmp =
              tmpVer && this.isDownloading(tmpVer) && this.isNewerVersion(tmpVer, current);
            if (!isActivelyDownloadingTmp) {
              await FileSystem.deleteAsync(filePath, { idempotent: true });
            }
            continue;
          }

          if (file.endsWith('.apk')) {
            const match = file.match(/Project_S-v([0-9A-Za-z._-]+)\.apk/i);
            if (match && match[1]) {
              const fileVersion = match[1];
              if (!this.isNewerVersion(fileVersion, current)) {
                await FileSystem.deleteAsync(filePath, { idempotent: true });
              }
            } else {
              await FileSystem.deleteAsync(filePath, { idempotent: true });
            }
          }
        }
      }

      // Prune AsyncStorage keys (snooze, resume snapshots, sha256) for versions <= current
      try {
        const allKeys = await AsyncStorage.getAllKeys();
        const prefixes = [SNOOZE_KEY_PREFIX, RESUME_SNAP_KEY_PREFIX, SHA256_KEY_PREFIX];
        const staleKeys: string[] = [];
        for (const key of allKeys) {
          for (const prefix of prefixes) {
            if (key.startsWith(prefix)) {
              const ver = key.slice(prefix.length);
              if (ver && !this.isNewerVersion(ver, current)) {
                staleKeys.push(key);
              }
            }
          }
        }
        if (staleKeys.length > 0) {
          await AsyncStorage.multiRemove(staleKeys);
        }
      } catch {}
    } catch (e) {
      if (__DEV__) {
        console.warn('[UpdateService] Auto prune storage warning:', e);
      }
    }
  }

  /**
   * Purges all APK files other than the specified target version
   */
  public static async purgeOtherApks(
    keepVersionTag: string,
    preserveTempFile = false
  ): Promise<void> {
    try {
      const updateDir = this.getUpdatesDirectory();
      const dirInfo = await FileSystem.getInfoAsync(updateDir);
      if (!dirInfo.exists) return;

      const files = await FileSystem.readDirectoryAsync(updateDir);
      const keepFileName = `Project_S-v${this.cleanVersion(keepVersionTag)}.apk`;
      const keepTempName = `${keepFileName}.tmp`;

      for (const file of files) {
        if (file !== keepFileName && (!preserveTempFile || file !== keepTempName)) {
          await FileSystem.deleteAsync(`${updateDir}${file}`, { idempotent: true });
        }
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Cleans all update files and APKs in storage
   */
  public static async clearAllUpdateFiles(): Promise<void> {
    try {
      this.completedDownloadVersion = null;
      this.emitProgress(0, 0);
      const nativeDownloader = this.getNativeDownloader();
      if (nativeDownloader?.cancelAndClear) {
        await nativeDownloader.cancelAndClear().catch(() => {});
      }
      const candidateDirs = Array.from(
        new Set(
          [
            FileSystem.documentDirectory ? `${FileSystem.documentDirectory}updates/` : '',
            FileSystem.cacheDirectory ? `${FileSystem.cacheDirectory}updates/` : '',
          ].filter(Boolean)
        )
      );
      for (const updateDir of candidateDirs) {
        const dirInfo = await FileSystem.getInfoAsync(updateDir);
        if (dirInfo.exists) {
          await FileSystem.deleteAsync(updateDir, { idempotent: true });
        }
      }
    } catch (e) {
      if (__DEV__) {
        console.warn('[UpdateService] Failed to clear update files:', e);
      }
    }
  }

  /**
   * Computes the total byte size of all update files currently cached on disk
   */
  public static async getTotalUpdateStorageBytes(): Promise<number> {
    try {
      const updateDir = this.getUpdatesDirectory();
      const dirInfo = await FileSystem.getInfoAsync(updateDir);
      if (!dirInfo.exists) return 0;

      const files = await FileSystem.readDirectoryAsync(updateDir);
      let total = 0;
      for (const file of files) {
        const fileInfo = await FileSystem.getInfoAsync(`${updateDir}${file}`);
        if (fileInfo.exists && !fileInfo.isDirectory && fileInfo.size) {
          total += fileInfo.size;
        }
      }
      return total;
    } catch {
      return 0;
    }
  }
}
