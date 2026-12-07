import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AUTH_STORAGE_KEYS, DEMO_MODE } from '../config/auth.config';
import {
  AuthOrganisation,
  AuthUser,
  forgotPasswordRequest,
  loginRequest,
  registerOrganizationRequest,
  RegisterOrganizationPayload,
} from '../services/authService';
import {
  extractFirebaseErrorCode,
  formatFirebaseAuthError,
  googleAccountSignIn,
} from '../services/firebase';
import { googleDriveSignOut } from '../services/googleDriveService';
import { ensureUserProfilesInFirestore } from '../services/firestoreSyncService';
import { isValidJwtToken } from '../utils/authValidation';

interface StoredSessionMeta {
  user: AuthUser;
  organisation: AuthOrganisation;
}

export interface AuthContextType {
  token: string | null;
  user: AuthUser | null;
  organisation: AuthOrganisation | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isDemoMode: boolean;
  lastRegistration: RegisterOrganizationPayload | null;
  login: (
    email: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  loginWithGoogle: () => Promise<{ ok: boolean; error?: string; errorCode?: string }>;
  registerOrganization: (
    payload: RegisterOrganizationPayload
  ) => Promise<{ ok: boolean; error?: string }>;
  forgotPassword: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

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

function loadInitialSession(): { token: string | null; meta: StoredSessionMeta | null } {
  const stores: Storage[] = [localStorage, sessionStorage];
  for (const store of stores) {
    try {
      const savedToken = store.getItem(AUTH_STORAGE_KEYS.token);
      const savedMetaRaw = store.getItem(AUTH_STORAGE_KEYS.session);
      if (savedToken && savedMetaRaw && isValidJwtToken(savedToken)) {
        const meta = JSON.parse(savedMetaRaw) as StoredSessionMeta;
        if (
          meta?.user?.id &&
          meta?.organisation?.id &&
          !(DEMO_MODE && LEGACY_DEMO_USER_IDS.has(meta.user.id))
        ) {
          return { token: savedToken, meta };
        }
      }
      store.removeItem(AUTH_STORAGE_KEYS.token);
      store.removeItem(AUTH_STORAGE_KEYS.session);
    } catch {
      store.removeItem(AUTH_STORAGE_KEYS.token);
      store.removeItem(AUTH_STORAGE_KEYS.session);
    }
  }
  return { token: null, meta: null };
}

function persistSession(
  token: string,
  meta: StoredSessionMeta,
  rememberMe: boolean
): void {
  const target = rememberMe ? localStorage : sessionStorage;
  const other = rememberMe ? sessionStorage : localStorage;

  other.removeItem(AUTH_STORAGE_KEYS.token);
  other.removeItem(AUTH_STORAGE_KEYS.session);

  target.setItem(AUTH_STORAGE_KEYS.token, token);
  target.setItem(AUTH_STORAGE_KEYS.session, JSON.stringify(meta));
}

function clearPersistedSession(): void {
  localStorage.removeItem(AUTH_STORAGE_KEYS.token);
  localStorage.removeItem(AUTH_STORAGE_KEYS.session);
  sessionStorage.removeItem(AUTH_STORAGE_KEYS.token);
  sessionStorage.removeItem(AUTH_STORAGE_KEYS.session);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = loadInitialSession();
  const [token, setToken] = useState<string | null>(initial.token);
  const [user, setUser] = useState<AuthUser | null>(initial.meta?.user || null);
  const [organisation, setOrganisation] = useState<AuthOrganisation | null>(
    initial.meta?.organisation || null
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [lastRegistration, setLastRegistration] = useState<RegisterOrganizationPayload | null>(null);

  const isAuthenticated = Boolean(token && user && organisation && isValidJwtToken(token));

  const logout = useCallback(() => {
    clearPersistedSession();
    void googleDriveSignOut().catch(() => {
      // Ignore if not signed in to Firebase
    });
    setToken(null);
    setUser(null);
    setOrganisation(null);
    setLastRegistration(null);
  }, []);

  // Re-verify JWT validity periodically so expired tokens cleanly lock the session
  useEffect(() => {
    if (!token) return;
    if (!isValidJwtToken(token)) {
      logout();
    }
  }, [token, logout]);

  const login: AuthContextType['login'] = async (email, password, rememberMe = true) => {
    setIsLoading(true);
    try {
      const response = await loginRequest({ email, password });
      if (!isValidJwtToken(response.token)) {
        return { ok: false, error: 'Jeton d’authentification invalide reçu du serveur.' };
      }
      persistSession(
        response.token,
        { user: response.user, organisation: response.organisation },
        rememberMe
      );
      if (rememberMe) {
        localStorage.setItem(AUTH_STORAGE_KEYS.rememberedEmail, email.trim());
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEYS.rememberedEmail);
      }
      setLastRegistration(null);
      setToken(response.token);
      setUser(response.user);
      setOrganisation(response.organisation);
      return { ok: true };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erreur inattendue lors de la connexion.';
      return { ok: false, error: message };
    } finally {
      setIsLoading(false);
    }
  };

  const registerOrganization: AuthContextType['registerOrganization'] = async (payload) => {
    setIsLoading(true);
    try {
      const response = await registerOrganizationRequest(payload);
      if (!isValidJwtToken(response.token)) {
        return { ok: false, error: 'Jeton d’authentification invalide reçu du serveur.' };
      }
      persistSession(
        response.token,
        { user: response.user, organisation: response.organisation },
        true
      );
      localStorage.setItem(AUTH_STORAGE_KEYS.rememberedEmail, payload.admin.email.trim());
      setLastRegistration(payload);
      setToken(response.token);
      setUser(response.user);
      setOrganisation(response.organisation);
      return { ok: true };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erreur lors de la création de l’organisation.';
      return { ok: false, error: message };
    } finally {
      setIsLoading(false);
    }
  };

  const forgotPassword: AuthContextType['forgotPassword'] = async (email) => {
    setIsLoading(true);
    try {
      const res = await forgotPasswordRequest({ email });
      return { ok: true, message: res.message };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erreur lors de l’envoi de la demande.';
      return { ok: false, error: message };
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithGoogle: AuthContextType['loginWithGoogle'] = async () => {
    setIsLoading(true);
    try {
      const { user: fbUser } = await googleAccountSignIn();
      const orgId = `ws_${fbUser.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28)}`;

      try {
        await ensureUserProfilesInFirestore(fbUser, orgId);
      } catch (syncErr) {
        console.warn('Synchronisation profil Firestore différée :', syncErr);
      }

      const email = (fbUser.email || `${fbUser.uid}@google.user`).toLowerCase();
      const displayName = fbUser.displayName || email.split('@')[0] || 'Administrateur Google';
      const authUser: AuthUser = {
        id: fbUser.uid,
        nom: displayName,
        email,
        username: email.split('@')[0],
        role: 'Administrateur',
        telephone: fbUser.phoneNumber || '',
        avatarUrl: fbUser.photoURL || undefined,
      };
      const authOrg: AuthOrganisation = {
        id: orgId,
        nom: `Organisation de ${displayName}`,
        devise: 'XAF',
      };

      const encodeB64 = (v: string) => {
        const bytes = new TextEncoder().encode(v);
        let bin = '';
        bytes.forEach((b) => {
          bin += String.fromCharCode(b);
        });
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      };
      const nowSec = Math.floor(Date.now() / 1000);
      const sessionToken = `${encodeB64(
        JSON.stringify({ alg: 'HS256', typ: 'JWT' })
      )}.${encodeB64(
        JSON.stringify({
          sub: authUser.id,
          email: authUser.email,
          nom: authUser.nom,
          role: authUser.role,
          organisationId: authOrg.id,
          organisationNom: authOrg.nom,
          iat: nowSec,
          exp: nowSec + 60 * 60 * 24 * 7,
        })
      )}.${encodeB64(`firebase-${authUser.id}`)}`;

      persistSession(sessionToken, { user: authUser, organisation: authOrg }, true);
      localStorage.setItem(AUTH_STORAGE_KEYS.rememberedEmail, email);
      setLastRegistration(null);
      setToken(sessionToken);
      setUser(authUser);
      setOrganisation(authOrg);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: formatFirebaseAuthError(err),
        errorCode: extractFirebaseErrorCode(err),
      };
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        organisation,
        isAuthenticated,
        isLoading,
        isDemoMode: DEMO_MODE,
        lastRegistration,
        login,
        loginWithGoogle,
        registerOrganization,
        forgotPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé à l’intérieur de AuthProvider.');
  }
  return ctx;
};
