import { AUTH_STORAGE_KEYS, DEMO_MODE } from '../config/auth.config';
import type { AuthOrganisation, AuthUser } from './authService';
import { decodeJwtPayload, isValidJwtToken } from '../utils/authValidation';

const KEYSTORE_DB_NAME = 'silvares_secure_auth_v1';
const KEYSTORE_STORE_NAME = 'keystore';
const KEYSTORE_KEY_ID = 'device_aes_gcm_key';
const AAD_LABEL = 'silvares-secure-session-v1';
const DEFAULT_REMEMBER_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 jours

const LEGACY_DEMO_USER_IDS = new Set([
  'u-demo-admin',
  'u-demo-gerant',
  'u-demo-vendeur',
  'u-demo-suspendu',
  'u1',
  'u2',
  'u3',
  'u4',
  'u5',
]);

export interface RememberedSessionData {
  token: string;
  user: AuthUser;
  organisation: AuthOrganisation;
  savedAt: string;
  expiresAt: number;
}

interface EncryptedEnvelope {
  v: 1;
  iv: string;
  ct: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function isWebCryptoAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.crypto !== 'undefined' &&
    typeof window.crypto.subtle !== 'undefined' &&
    typeof window.indexedDB !== 'undefined'
  );
}

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Délai dépassé pour IndexedDB.'));
      }
    }, 1500);

    const request = window.indexedDB.open(KEYSTORE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KEYSTORE_STORE_NAME)) {
        db.createObjectStore(KEYSTORE_STORE_NAME);
      }
    };
    request.onsuccess = () => {
      window.clearTimeout(timer);
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      window.clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(request.error || new Error('IndexedDB inaccessible.'));
      }
    };
    request.onblocked = () => {
      window.clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(new Error('IndexedDB bloqué.'));
      }
    };
  });
}

async function readStoredKey(db: IDBDatabase): Promise<CryptoKey | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEYSTORE_STORE_NAME, 'readonly');
    const store = tx.objectStore(KEYSTORE_STORE_NAME);
    const req = store.get(KEYSTORE_KEY_ID);
    req.onsuccess = () => resolve((req.result as CryptoKey | undefined) || null);
    req.onerror = () => reject(req.error || new Error('Lecture clé impossible.'));
  });
}

async function writeStoredKey(db: IDBDatabase, key: CryptoKey): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEYSTORE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(KEYSTORE_STORE_NAME);
    const req = store.put(key, KEYSTORE_KEY_ID);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Écriture clé impossible.'));
  });
}

async function deleteStoredKey(db: IDBDatabase): Promise<void> {
  return new Promise((resolve) => {
    const tx = db.transaction(KEYSTORE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(KEYSTORE_STORE_NAME);
    const req = store.delete(KEYSTORE_KEY_ID);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
  });
}

async function getOrCreateDeviceKey(): Promise<CryptoKey> {
  const db = await openKeystoreDb();
  try {
    const existing = await readStoredKey(db);
    if (existing) {
      return existing;
    }
    // Clé AES-GCM 256 bits non-extractable : le navigateur protège les octets de la clé
    const generated = await window.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    await writeStoredKey(db, generated);
    return generated;
  } finally {
    db.close();
  }
}

export function clearLegacyPlaintextAuthKeys(): void {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEYS.token);
    localStorage.removeItem(AUTH_STORAGE_KEYS.session);
    localStorage.removeItem(AUTH_STORAGE_KEYS.rememberedEmail);
    sessionStorage.removeItem(AUTH_STORAGE_KEYS.token);
    sessionStorage.removeItem(AUTH_STORAGE_KEYS.session);
    sessionStorage.removeItem(AUTH_STORAGE_KEYS.rememberedEmail);
  } catch {
    // Ignore storage access errors
  }
}

export function hasRememberedSessionMarker(): boolean {
  try {
    return (
      localStorage.getItem(AUTH_STORAGE_KEYS.rememberFlag) === '1' &&
      Boolean(localStorage.getItem(AUTH_STORAGE_KEYS.secureSession))
    );
  } catch {
    return false;
  }
}

export async function saveRememberedSession(params: {
  token: string;
  user: AuthUser;
  organisation: AuthOrganisation;
}): Promise<boolean> {
  clearLegacyPlaintextAuthKeys();

  if (!isWebCryptoAvailable() || !isValidJwtToken(params.token)) {
    return false;
  }

  try {
    const jwt = decodeJwtPayload(params.token);
    const jwtExpMs =
      typeof jwt?.exp === 'number' ? jwt.exp * 1000 : Date.now() + DEFAULT_REMEMBER_TTL_MS;
    const expiresAt = Math.min(jwtExpMs, Date.now() + DEFAULT_REMEMBER_TTL_MS);

    const payload: RememberedSessionData = {
      token: params.token,
      user: params.user,
      organisation: params.organisation,
      savedAt: new Date().toISOString(),
      expiresAt,
    };

    const key = await getOrCreateDeviceKey();
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encodedPayload = new TextEncoder().encode(JSON.stringify(payload));
    const additionalData = new TextEncoder().encode(AAD_LABEL);

    const cipherBuffer = await window.crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(additionalData),
      },
      key,
      toArrayBuffer(encodedPayload)
    );

    const envelope: EncryptedEnvelope = {
      v: 1,
      iv: toBase64(iv),
      ct: toBase64(new Uint8Array(cipherBuffer)),
    };

    localStorage.setItem(AUTH_STORAGE_KEYS.secureSession, JSON.stringify(envelope));
    localStorage.setItem(AUTH_STORAGE_KEYS.rememberFlag, '1');
    return true;
  } catch {
    await clearRememberedSession();
    return false;
  }
}

export async function loadRememberedSession(): Promise<RememberedSessionData | null> {
  clearLegacyPlaintextAuthKeys();

  if (!hasRememberedSessionMarker() || !isWebCryptoAvailable()) {
    return null;
  }

  let db: IDBDatabase | null = null;
  try {
    const rawEnvelope = localStorage.getItem(AUTH_STORAGE_KEYS.secureSession);
    if (!rawEnvelope) {
      await clearRememberedSession();
      return null;
    }

    const parsedEnvelope = JSON.parse(rawEnvelope) as Partial<EncryptedEnvelope>;
    if (
      parsedEnvelope.v !== 1 ||
      typeof parsedEnvelope.iv !== 'string' ||
      typeof parsedEnvelope.ct !== 'string'
    ) {
      await clearRememberedSession();
      return null;
    }

    db = await openKeystoreDb();
    const key = await readStoredKey(db);
    db.close();
    db = null;

    if (!key) {
      await clearRememberedSession();
      return null;
    }

    const iv = fromBase64(parsedEnvelope.iv);
    const cipherBytes = fromBase64(parsedEnvelope.ct);
    const additionalData = new TextEncoder().encode(AAD_LABEL);

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(additionalData),
      },
      key,
      toArrayBuffer(cipherBytes)
    );

    const decoded = JSON.parse(
      new TextDecoder().decode(decryptedBuffer)
    ) as RememberedSessionData;

    if (
      !decoded?.token ||
      !decoded?.user?.id ||
      !decoded?.organisation?.id ||
      typeof decoded.expiresAt !== 'number' ||
      decoded.expiresAt <= Date.now() ||
      !isValidJwtToken(decoded.token) ||
      (DEMO_MODE && LEGACY_DEMO_USER_IDS.has(decoded.user.id))
    ) {
      await clearRememberedSession();
      return null;
    }

    return decoded;
  } catch {
    if (db) {
      db.close();
    }
    await clearRememberedSession();
    return null;
  }
}

export async function clearRememberedSession(): Promise<void> {
  clearLegacyPlaintextAuthKeys();
  try {
    localStorage.removeItem(AUTH_STORAGE_KEYS.secureSession);
    localStorage.removeItem(AUTH_STORAGE_KEYS.rememberFlag);
    sessionStorage.removeItem(AUTH_STORAGE_KEYS.secureSession);
    sessionStorage.removeItem(AUTH_STORAGE_KEYS.rememberFlag);
  } catch {
    // Ignore storage access errors
  }

  if (typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined') {
    try {
      const db = await openKeystoreDb();
      try {
        await deleteStoredKey(db);
      } finally {
        db.close();
      }
    } catch {
      // Ignore IndexedDB cleanup errors
    }
  }
}
