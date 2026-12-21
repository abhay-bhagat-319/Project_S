import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export async function resolve(specifier, context, nextResolve) {
  if (
    [
      'react-native',
      'expo-constants',
      'expo-application',
      'expo-file-system',
      'expo-file-system/legacy',
      'expo-intent-launcher',
      '@react-native-async-storage/async-storage',
      'expo-notifications',
      'expo-secure-store',
    ].includes(specifier)
  ) {
    return {
      shortCircuit: true,
      url: `mock-rn:${specifier}`,
    };
  }
  if (specifier.startsWith('.') && !specifier.endsWith('.ts') && !specifier.endsWith('.mjs')) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {}
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('file:') && url.endsWith('.ts')) {
    // Node only strips types; TypeScript also drops type-only imports not marked with "type"
    const { outputText } = ts.transpileModule(await readFile(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', shortCircuit: true, source: outputText };
  }
  if (!url.startsWith('mock-rn:')) {
    return nextLoad(url, context);
  }
  const pkg = url.slice('mock-rn:'.length);
  const stubs = {
    'react-native': `
      export const Platform = globalThis.__MOCK_PLATFORM__ || { OS: 'android' };
      export const Linking = { openURL: async () => {} };
      export const NativeModules = new Proxy(
        {},
        {
          get(_target, prop) {
            return (globalThis.__MOCK_NATIVE_MODULES__ || {})[prop];
          },
        }
      );
      const appStateListeners = new Set();
      globalThis.__APP_STATE_LISTENER_COUNT__ = () => appStateListeners.size;
      globalThis.__TRIGGER_APP_STATE__ = async (nextState) => {
        AppState.currentState = nextState;
        for (const cb of [...appStateListeners]) {
          await cb(nextState);
        }
      };
      export const AppState = {
        currentState: 'active',
        addEventListener: (_event, cb) => {
          appStateListeners.add(cb);
          return {
            remove: () => {
              appStateListeners.delete(cb);
            },
          };
        },
      };
    `,
    'expo-constants': `
      export const ExecutionEnvironment = { Standalone: 'standalone', StoreClient: 'storeClient', Bare: 'bare' };
      export default { appOwnership: null, executionEnvironment: 'bare', expoConfig: { version: '1.3.5' } };
    `,
    'expo-application': `
      export const nativeApplicationVersion = '1.3.5';
      export const applicationId = 'com.iiserb.project_s';
      export const getAndroidId = () => globalThis.__MOCK_ANDROID_ID__ ?? 'dd96dec43fb81c97';
    `,
    'expo-secure-store': `
      const mem = (globalThis.__MOCK_SECURE_STORE__ ||= new Map());
      export const getItemAsync = async (k) => mem.get(k) ?? null;
      export const setItemAsync = async (k, v) => { mem.set(k, v); };
      export const deleteItemAsync = async (k) => { mem.delete(k); };
      export default { getItemAsync, setItemAsync, deleteItemAsync };
    `,
    'expo-file-system': `
      export class File {
        constructor(uri) { this.uri = uri; }
        async digest() { return 'f'.repeat(64); }
      }
    `,
    'expo-file-system/legacy': `
      export const documentDirectory = 'file:///mock-docs/';
      export const cacheDirectory = 'file:///mock-cache/';
      export const EncodingType = { Base64: 'base64' };
      const hook = () => globalThis.__MOCK_FS__ || {};
      export const getInfoAsync = async (uri) => hook().getInfoAsync ? hook().getInfoAsync(uri) : { exists: false };
      export const makeDirectoryAsync = async () => {};
      export const deleteAsync = async (uri, opts) => hook().deleteAsync ? hook().deleteAsync(uri, opts) : undefined;
      export const moveAsync = async () => {};
      export const readDirectoryAsync = async (uri) => hook().readDirectoryAsync ? hook().readDirectoryAsync(uri) : [];
      export const readAsStringAsync = async () => 'UEsDB';
      export const getContentUriAsync = async (u) => 'content://' + u;
      export class DownloadResumable {
        constructor(url, path, opts, cb, resume) { this.url = url; this.path = path; this.cb = cb; }
        savable() { return { url: this.url, fileUri: this.path, resumeData: '' }; }
        async downloadAsync() { return hook().downloadAsync ? hook().downloadAsync(this.url, this.path) : { uri: this.path }; }
        async resumeAsync() { return this.downloadAsync(); }
      }
      export const createDownloadResumable = (url, path, opts, cb) => new DownloadResumable(url, path, opts, cb);
    `,
    'expo-intent-launcher': `export const startActivityAsync = async () => {};`,
    '@react-native-async-storage/async-storage': `
      const mem = (globalThis.__MOCK_ASYNC_STORAGE__ ||= new Map());
      export default {
        getItem: async (k) => mem.get(k) ?? null,
        setItem: async (k, v) => { mem.set(k, v); },
        removeItem: async (k) => { mem.delete(k); },
        getAllKeys: async () => Array.from(mem.keys()),
        multiRemove: async (keys) => { keys.forEach((k) => mem.delete(k)); },
        clear: async () => { mem.clear(); },
      };
    `,
    'expo-notifications': `
      export const AndroidImportance = { HIGH: 4 };
      export const setNotificationChannelAsync = async () => {};
      export const setNotificationHandler = () => {};
      export const getPermissionsAsync = async () => ({ status: 'granted' });
      export const requestPermissionsAsync = async () => ({ status: 'granted' });
      export const scheduleNotificationAsync = async (req) => {
        if (globalThis.__MOCK_NOTIFICATIONS__) {
          globalThis.__MOCK_NOTIFICATIONS__.push(req);
        }
        return 'notif-id';
      };
      export const addNotificationResponseReceivedListener = () => ({ remove: () => {} });
      export const getLastNotificationResponseAsync = async () => null;
      export default {};
    `,
  };
  return {
    format: 'module',
    shortCircuit: true,
    source: stubs[pkg] || 'export default {};',
  };
}
