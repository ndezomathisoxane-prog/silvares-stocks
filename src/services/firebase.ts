import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User as FirebaseUser,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  setPersistence,
  signInWithPopup,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { hasRememberedSessionMarker } from './secureLocalAuthStorage';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
] as const;

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createFirestoreDb() {
  try {
    return initializeFirestore(
      firebaseApp,
      {
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
  }
}

const initialRemembered = hasRememberedSessionMarker();

function createAuthInstance() {
  try {
    return initializeAuth(firebaseApp, {
      persistence: initialRemembered ? browserLocalPersistence : inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(firebaseApp);
  }
}

export const db = createFirestoreDb();
export const auth = createAuthInstance();
auth.languageCode = 'fr';

let currentPersistenceRememberMe = initialRemembered;

export async function configureFirebaseAuthPersistence(rememberMe: boolean): Promise<void> {
  if (rememberMe === currentPersistenceRememberMe) {
    return;
  }
  try {
    await setPersistence(auth, rememberMe ? browserLocalPersistence : inMemoryPersistence);
    currentPersistenceRememberMe = rememberMe;
  } catch {
    // Ignore if persistence is restricted by environment
  }
}

export const authPersistenceReady: Promise<void> = Promise.resolve();

// Standard Google Sign-In provider (no restricted Drive scopes)
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.addScope('email');
googleAuthProvider.addScope('profile');
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

// Extended Google provider with Drive scopes (used strictly for Google Drive access)
export const googleProvider = new GoogleAuthProvider();
DRIVE_SCOPES.forEach((scope) => {
  googleProvider.addScope(scope);
});
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export function getCurrentAuthHostname(): string {
  if (typeof window === 'undefined') return '';
  return window.location.hostname || '';
}

export function getFirebaseProjectId(): string {
  const raw = String(firebaseConfig.projectId || '').trim();
  return /^[a-z0-9-]+$/i.test(raw) ? raw : '';
}

export function getFirebaseAuthorizedDomainsUrl(): string {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    return 'https://console.firebase.google.com/';
  }
  return `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/authentication/settings`;
}

export function extractFirebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || '');
  }
  return '';
}

export function formatFirebaseAuthError(error: unknown): string {
  const code = extractFirebaseErrorCode(error);
  const rawMessage = error instanceof Error ? error.message : String(error || '');

  switch (code) {
    case 'auth/popup-blocked':
      return 'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les fenêtres pop-up pour ce site puis réessayez.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'La fenêtre de connexion Google a été fermée avant la fin de l’authentification.';
    case 'auth/unauthorized-domain':
      return `Ce domaine (${getCurrentAuthHostname()}) n’est pas encore autorisé dans Firebase Auth → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'La connexion Google n’est pas activée dans Firebase Authentication → Sign-in method.';
    case 'auth/account-exists-with-different-credential':
      return 'Un compte existe déjà avec cette adresse e-mail via une autre méthode de connexion.';
    case 'auth/user-disabled':
      return 'Ce compte Google a été désactivé dans Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Impossible de joindre les serveurs Google. Vérifiez votre connexion Internet.';
    default:
      return rawMessage || 'Impossible de finaliser la connexion avec Google.';
  }
}

export class FirebaseAuthServiceError extends Error {
  code: string;
  hostname: string;
  projectId: string;
  consoleAuthUrl: string;

  constructor(originalError: unknown) {
    super(formatFirebaseAuthError(originalError));
    this.name = 'FirebaseAuthServiceError';
    this.code = extractFirebaseErrorCode(originalError);
    this.hostname = getCurrentAuthHostname();
    this.projectId = getFirebaseProjectId();
    this.consoleAuthUrl = getFirebaseAuthorizedDomainsUrl();
  }
}

export async function googleAccountSignIn(rememberMe = false): Promise<{
  user: FirebaseUser;
  accessToken: string | null;
}> {
  try {
    await configureFirebaseAuthPersistence(rememberMe);
    const result = await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    return {
      user: result.user,
      accessToken: credential?.accessToken ?? null,
    };
  } catch (error) {
    if (error instanceof FirebaseAuthServiceError) {
      throw error;
    }
    throw new FirebaseAuthServiceError(error);
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();
