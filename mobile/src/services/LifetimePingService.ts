import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { AppConfig } from '../constants/Config';
import { hmacSha256Hex, sha256Hex, solveProofOfWorkAsync } from '../utils/sha256';

const CONSENT_STATE_KEY = 'project_s_lifetime_consent_v1';
const FALLBACK_ID_KEY = 'project_s_lifetime_fallback_id_v1';
const HASH_DOMAIN_PREFIX = 'project_s_lifetime_ping_v1:';
const PING_TIMEOUT_MS = 8000;

export interface LifetimeConsentState {
  acknowledged: boolean;
  pingSent: boolean;
}

export type PingFlushResult =
  | { status: 'not_acknowledged' }
  | { status: 'already_sent' }
  | { status: 'unconfigured' }
  | { status: 'sent'; counted: boolean; totalUsers?: number }
  | { status: 'deferred'; reason: string };

const DEFAULT_STATE: LifetimeConsentState = {
  acknowledged: false,
  pingSent: false,
};

function parseConsentState(raw: string | null | undefined): LifetimeConsentState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      acknowledged: parsed.acknowledged === true,
      pingSent: parsed.pingSent === true,
    };
  } catch {
    return null;
  }
}

async function readLocalState(): Promise<LifetimeConsentState> {
  let asyncState: LifetimeConsentState | null = null;
  let secureState: LifetimeConsentState | null = null;

  try {
    asyncState = parseConsentState(await AsyncStorage.getItem(CONSENT_STATE_KEY));
  } catch {
    // Ignore AsyncStorage read failures and fall back to SecureStore.
  }

  try {
    secureState = parseConsentState(await SecureStore.getItemAsync(CONSENT_STATE_KEY));
  } catch {
    // Ignore SecureStore read failures.
  }

  if (!asyncState && !secureState) {
    return { ...DEFAULT_STATE };
  }

  const merged: LifetimeConsentState = {
    acknowledged: Boolean(asyncState?.acknowledged || secureState?.acknowledged),
    pingSent: Boolean(asyncState?.pingSent || secureState?.pingSent),
  };

  // Keep both local stores in sync so CacheService.clearCache() or a single-store hiccup never resets consent.
  if (
    !asyncState ||
    asyncState.acknowledged !== merged.acknowledged ||
    asyncState.pingSent !== merged.pingSent
  ) {
    AsyncStorage.setItem(CONSENT_STATE_KEY, JSON.stringify(merged)).catch(() => {});
  }
  if (
    !secureState ||
    secureState.acknowledged !== merged.acknowledged ||
    secureState.pingSent !== merged.pingSent
  ) {
    SecureStore.setItemAsync(CONSENT_STATE_KEY, JSON.stringify(merged)).catch(() => {});
  }

  return merged;
}

async function writeLocalState(next: LifetimeConsentState): Promise<void> {
  const serialized = JSON.stringify(next);
  await Promise.allSettled([
    AsyncStorage.setItem(CONSENT_STATE_KEY, serialized),
    SecureStore.setItemAsync(CONSENT_STATE_KEY, serialized),
  ]);
}

async function getOrCreateFallbackId(): Promise<string> {
  try {
    const fromSecure = await SecureStore.getItemAsync(FALLBACK_ID_KEY);
    if (fromSecure) return fromSecure;
  } catch {
    // Fall through to AsyncStorage.
  }

  try {
    const fromAsync = await AsyncStorage.getItem(FALLBACK_ID_KEY);
    if (fromAsync) return fromAsync;
  } catch {
    // Fall through to generating a random fallback token.
  }

  const generated = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random()
    .toString(36)
    .slice(2)}`;

  await Promise.allSettled([
    AsyncStorage.setItem(FALLBACK_ID_KEY, generated),
    SecureStore.setItemAsync(FALLBACK_ID_KEY, generated),
  ]);

  return generated;
}

let inFlightFlush: Promise<PingFlushResult> | null = null;

export class LifetimePingService {
  /**
   * Returns the configured base server URL (without trailing slash), or null if unset.
   */
  public static getServerBaseUrl(): string | null {
    const raw = (AppConfig.PING_SERVER_URL || '').trim().replace(/\/+$/, '');
    return raw.length > 0 ? raw : null;
  }

  /**
   * Purely local check. Never makes any network request before the user taps "OK, I understand".
   */
  public static async hasAcknowledged(): Promise<boolean> {
    const state = await readLocalState();
    return state.acknowledged;
  }

  /**
   * Reads the current local consent/ping status.
   */
  public static async getConsentState(): Promise<LifetimeConsentState> {
    return readLocalState();
  }

  /**
   * Derives the anonymized one-way SHA-256 install token on-device.
   * On Android, uses Settings.Secure.ANDROID_ID, which survives Clear Data,
   * Uninstall + Reinstall, and Version Updates so the server counts each device once.
   */
  public static async getAnonymizedInstallHash(): Promise<string> {
    let rawId = '';
    if (Platform.OS === 'android') {
      try {
        const androidId = Application.getAndroidId();
        if (typeof androidId === 'string' && androidId.trim().length > 0) {
          rawId = androidId.trim();
        }
      } catch {
        // Fallback handled below.
      }
    }

    if (rawId.length > 0) {
      return sha256Hex(`${HASH_DOMAIN_PREFIX}${rawId}`);
    }

    const fallbackId = await getOrCreateFallbackId();
    return sha256Hex(`${HASH_DOMAIN_PREFIX}fallback:${fallbackId}`);
  }

  /**
   * Records explicit local user acknowledgement so the consent screen never appears again
   * across launches or version updates. Does not block on network availability.
   */
  public static async acknowledgeConsent(): Promise<void> {
    const current = await readLocalState();
    if (!current.acknowledged) {
      await writeLocalState({
        acknowledged: true,
        pingSent: current.pingSent,
      });
    }
  }

  /**
   * Sends the single consented lifetime ping if and only if:
   * 1. The user has explicitly acknowledged the notice, AND
   * 2. The ping has not yet been confirmed by the server, AND
   * 3. A ping server URL is configured.
   *
   * If offline or unreachable, keeps pingSent=false so the next launch/foreground retries automatically.
   */
  public static async flushPendingPing(): Promise<PingFlushResult> {
    if (inFlightFlush) {
      return inFlightFlush;
    }

    inFlightFlush = (async (): Promise<PingFlushResult> => {
      const state = await readLocalState();
      if (!state.acknowledged) {
        return { status: 'not_acknowledged' };
      }
      if (state.pingSent) {
        return { status: 'already_sent' };
      }

      const baseUrl = LifetimePingService.getServerBaseUrl();
      if (!baseUrl) {
        if (__DEV__) console.log('[LifetimePing] Skipped: PING_SERVER_URL is not configured.');
        return { status: 'unconfigured' };
      }

      const installHash = await LifetimePingService.getAnonymizedInstallHash();
      const timestamp = Math.floor(Date.now() / 1000);
      const nonce = await solveProofOfWorkAsync(installHash, timestamp);
      const hmacSecret = (AppConfig.PING_HMAC_SECRET || '').trim();
      const signature = hmacSecret
        ? hmacSha256Hex(hmacSecret, `${installHash}:${timestamp}:${nonce}`)
        : undefined;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);

      try {
        const response = await fetch(`${baseUrl}/ping`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            installHash,
            timestamp,
            nonce,
            ...(signature ? { signature } : {}),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          if (__DEV__) console.log(`[LifetimePing] Deferred: HTTP ${response.status}`);
          return { status: 'deferred', reason: `HTTP ${response.status}` };
        }

        let counted = true;
        let totalUsers: number | undefined;
        try {
          const data = await response.json();
          if (data && typeof data === 'object') {
            if (typeof data.counted === 'boolean') counted = data.counted;
            if (typeof data.totalUsers === 'number') totalUsers = data.totalUsers;
          }
        } catch {
          // Accept empty 2xx responses cleanly.
        }

        await writeLocalState({
          acknowledged: true,
          pingSent: true,
        });

        if (__DEV__) console.log('[LifetimePing] Sent successfully', { counted, totalUsers });
        return { status: 'sent', counted, totalUsers };
      } catch (err: any) {
        if (__DEV__) console.log('[LifetimePing] Deferred:', err?.message || 'Network request failed');
        return {
          status: 'deferred',
          reason: err?.message || 'Network request failed',
        };
      } finally {
        clearTimeout(timeoutId);
      }
    })();

    try {
      return await inFlightFlush;
    } finally {
      inFlightFlush = null;
    }
  }
}
