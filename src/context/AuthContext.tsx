import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEMO_MODE } from '../config/auth.config';
import {
  AuthOrganisation,
  AuthUser,
  forgotPasswordRequest,
  loginRequest,
  registerOrganizationRequest,
  RegisterOrganizationPayload,
} from '../services/authService';
import {
  configureFirebaseAuthPersistence,
  extractFirebaseErrorCode,
  formatFirebaseAuthError,
  googleAccountSignIn,
} from '../services/firebase';
import { googleDriveSignOut } from '../services/googleDriveService';
import { ensureUserProfilesInFirestore } from '../services/firestoreSyncService';
import {
  clearLegacyPlaintextAuthKeys,
  clearRememberedSession,
  hasRememberedSessionMarker,
  loadRememberedSession,
  saveRememberedSession,
} from '../services/secureLocalAuthStorage';
import { isValidJwtToken } from '../utils/authValidation';

export interface AuthContextType {
  token: string | null;
  user: AuthUser | null;
  organisation: AuthOrganisation | null;
  isAuthenticated: boolean;
  isRestoringSession: boolean;
  isLoading: boolean;
  isDemoMode: boolean;
  lastRegistration: RegisterOrganizationPayload | null;
  login: (
    email: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  loginWithGoogle: (
    rememberMe?: boolean
  ) => Promise<{ ok: boolean; error?: string; errorCode?: string }>;
  registerOrganization: (
    payload: RegisterOrganizationPayload,
    rememberMe?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  forgotPassword: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organisation, setOrganisation] = useState<AuthOrganisation | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState<boolean>(() =>
    hasRememberedSessionMarker()
  );
  const [isActionLoading, setIsActionLoading] = useState<boolean>(false);
  const [lastRegistration, setLastRegistration] = useState<RegisterOrganizationPayload | null>(null);

  const isLoading = isRestoringSession || isActionLoading;
  const isAuthenticated = Boolean(token && user && organisation && isValidJwtToken(token));

  // Restaure la session chiffrée locale au démarrage uniquement si "Se souvenir de moi" était activé
  useEffect(() => {
    let active = true;
    clearLegacyPlaintextAuthKeys();

    if (!hasRememberedSessionMarker()) {
      setIsRestoringSession(false);
      return;
    }

    void loadRememberedSession()
      .then((restored) => {
        if (!active) return;
        if (restored) {
          setToken(restored.token);
          setUser(restored.user);
          setOrganisation(restored.organisation);
        }
      })
      .finally(() => {
        if (active) {
          setIsRestoringSession(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const logout = useCallback(() => {
    void clearRememberedSession();
    void configureFirebaseAuthPersistence(false).then(() => googleDriveSignOut()).catch(() => {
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

  const login: AuthContextType['login'] = async (email, password, rememberMe = false) => {
    setIsActionLoading(true);
    try {
      const response = await loginRequest({ email, password });
      if (!isValidJwtToken(response.token)) {
        return { ok: false, error: 'Jeton d’authentification invalide reçu du serveur.' };
      }
      if (rememberMe) {
        void saveRememberedSession({
          token: response.token,
          user: response.user,
          organisation: response.organisation,
        });
        void configureFirebaseAuthPersistence(true);
      } else {
        if (hasRememberedSessionMarker()) {
          void clearRememberedSession();
        }
        void configureFirebaseAuthPersistence(false);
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
      setIsActionLoading(false);
    }
  };

  const registerOrganization: AuthContextType['registerOrganization'] = async (
    payload,
    rememberMe = false
  ) => {
    setIsActionLoading(true);
    try {
      const response = await registerOrganizationRequest(payload);
      if (!isValidJwtToken(response.token)) {
        return { ok: false, error: 'Jeton d’authentification invalide reçu du serveur.' };
      }
      if (rememberMe) {
        void saveRememberedSession({
          token: response.token,
          user: response.user,
          organisation: response.organisation,
        });
        void configureFirebaseAuthPersistence(true);
      } else {
        if (hasRememberedSessionMarker()) {
          void clearRememberedSession();
        }
        void configureFirebaseAuthPersistence(false);
      }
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
      setIsActionLoading(false);
    }
  };

  const forgotPassword: AuthContextType['forgotPassword'] = async (email) => {
    setIsActionLoading(true);
    try {
      const res = await forgotPasswordRequest({ email });
      return { ok: true, message: res.message };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erreur lors de l’envoi de la demande.';
      return { ok: false, error: message };
    } finally {
      setIsActionLoading(false);
    }
  };

  const loginWithGoogle: AuthContextType['loginWithGoogle'] = async (rememberMe = false) => {
    setIsActionLoading(true);
    try {
      const { user: fbUser } = await googleAccountSignIn(rememberMe);
      const orgId = `ws_${fbUser.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28)}`;

      // Synchronise le profil Firestore en arrière-plan sans bloquer l'accès à l'espace
      void ensureUserProfilesInFirestore(fbUser, orgId).catch((syncErr) => {
        console.warn('Synchronisation profil Firestore différée :', syncErr);
      });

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

      if (rememberMe) {
        void saveRememberedSession({
          token: sessionToken,
          user: authUser,
          organisation: authOrg,
        });
      } else if (hasRememberedSessionMarker()) {
        void clearRememberedSession();
      }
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
      setIsActionLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        organisation,
        isAuthenticated,
        isRestoringSession,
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
