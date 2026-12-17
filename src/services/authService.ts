import {
  API_URL,
  AUTH_ENDPOINTS,
  AUTH_STORAGE_KEYS,
  DEMO_MODE,
} from '../config/auth.config';
import { BusinessSector, CurrencyCode, UserRole } from '../types';
import { sanitizeUsername } from '../utils/authValidation';
import { hashPassword, verifyPassword } from '../utils/passwordCrypto';

export type AuthRole = 'Administrateur' | 'Gérant' | 'Comptable' | 'Vendeur';

export interface AuthUser {
  id: string;
  nom: string;
  email: string;
  username?: string;
  role: AuthRole;
  telephone?: string;
  avatarUrl?: string;
}

export interface AuthOrganisation {
  id: string;
  nom: string;
  secteur?: BusinessSector;
  pays?: string;
  ville?: string;
  telephone?: string;
  devise?: CurrencyCode;
}

export interface AuthApiResponse {
  token: string;
  user: AuthUser;
  organisation: AuthOrganisation;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterOrganizationPayload {
  organisation: {
    nom: string;
    secteur: BusinessSector;
    pays: string;
    ville: string;
    telephone: string;
    devise: CurrencyCode;
  };
  admin: {
    nom: string;
    email: string;
    telephone: string;
    password: string;
  };
}

export interface ForgotPasswordPayload {
  email: string;
}

interface DemoAccountRecord {
  id: string;
  nom: string;
  email: string;
  username: string;
  password?: string; // Rétrocompatibilité uniquement (supprimé à la migration)
  passwordHash?: string;
  role: AuthRole;
  isActive: boolean;
  organisationId: string;
  telephone?: string;
}

interface DemoDirectory {
  organisations: AuthOrganisation[];
  accounts: DemoAccountRecord[];
}

const SEED_DEMO_DIRECTORY: DemoDirectory = {
  organisations: [],
  accounts: [],
};

const LEGACY_DEFAULT_ACCOUNT_IDS = new Set([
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

function encodeBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createDemoJwt(user: AuthUser, org: AuthOrganisation): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = encodeBase64Url(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      nom: user.nom,
      role: user.role,
      organisationId: org.id,
      organisationNom: org.nom,
      iat: nowSec,
      exp: nowSec + 60 * 60 * 24 * 7, // 7 jours
    })
  );
  const signature = encodeBase64Url(`demo-sig-${user.id}-${org.id}`);
  return `${header}.${payload}.${signature}`;
}

function getDemoDirectory(): DemoDirectory {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEYS.demoDirectory);
    if (!raw) {
      localStorage.setItem(AUTH_STORAGE_KEYS.demoDirectory, JSON.stringify(SEED_DEMO_DIRECTORY));
      return { organisations: [], accounts: [] };
    }
    const parsed = JSON.parse(raw) as DemoDirectory;
    const cleanedAccounts = (parsed.accounts || []).filter(
      (a) => !LEGACY_DEFAULT_ACCOUNT_IDS.has(a.id)
    );
    const cleanedOrgs = (parsed.organisations || []).filter(
      (o) => o.id !== 'org-demo-cm' && o.id !== 'org-silvares-01'
    );
    const cleaned: DemoDirectory = {
      organisations: cleanedOrgs,
      accounts: cleanedAccounts,
    };
    if (
      cleanedAccounts.length !== (parsed.accounts || []).length ||
      cleanedOrgs.length !== (parsed.organisations || []).length
    ) {
      localStorage.setItem(AUTH_STORAGE_KEYS.demoDirectory, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return { organisations: [], accounts: [] };
  }
}

function saveDemoDirectory(dir: DemoDirectory): void {
  try {
    localStorage.setItem(AUTH_STORAGE_KEYS.demoDirectory, JSON.stringify(dir));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

function mapAppRoleToAuthRole(role: UserRole): AuthRole {
  if (role === 'DIRECTRICE') return 'Administrateur';
  if (role === 'GERANT') return 'Gérant';
  if (role === 'COMPTABLE') return 'Comptable';
  return 'Vendeur';
}

export function syncOrganisationInDemoDirectory(organisation: AuthOrganisation): void {
  if (!DEMO_MODE) return;
  const dir = getDemoDirectory();
  const idx = dir.organisations.findIndex((o) => o.id === organisation.id);
  if (idx >= 0) {
    dir.organisations[idx] = { ...dir.organisations[idx], ...organisation };
  } else {
    dir.organisations.push(organisation);
  }
  saveDemoDirectory(dir);
}

export function syncUserInDemoDirectory(
  organisation: AuthOrganisation,
  user: {
    id: string;
    name: string;
    username?: string;
    email: string;
    password?: string;
    passwordHash?: string;
    role: UserRole;
    isActive: boolean;
    phone?: string;
  }
): void {
  if (!DEMO_MODE) return;
  const dir = getDemoDirectory();
  const orgIdx = dir.organisations.findIndex((o) => o.id === organisation.id);
  if (orgIdx >= 0) {
    dir.organisations[orgIdx] = { ...dir.organisations[orgIdx], ...organisation };
  } else {
    dir.organisations.push(organisation);
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  const existingIdx = dir.accounts.findIndex(
    (a) => a.id === user.id || a.email.toLowerCase() === normalizedEmail
  );
  const existing = existingIdx >= 0 ? dir.accounts[existingIdx] : undefined;
  const fallbackUsername =
    sanitizeUsername(normalizedEmail.split('@')[0]) || `user.${user.id.slice(-4)}`;
  const resolvedUsername =
    sanitizeUsername(user.username || '') || existing?.username || fallbackUsername;

  const resolvedHash = user.passwordHash || existing?.passwordHash;
  const resolvedLegacyPassword = resolvedHash ? undefined : existing?.password;

  const record: DemoAccountRecord = {
    id: user.id,
    nom: user.name.trim(),
    email: normalizedEmail,
    username: resolvedUsername,
    passwordHash: resolvedHash,
    ...(resolvedLegacyPassword ? { password: resolvedLegacyPassword } : {}),
    role: mapAppRoleToAuthRole(user.role),
    isActive: user.isActive,
    organisationId: organisation.id,
    telephone: user.phone,
  };
  if (existingIdx >= 0) {
    dir.accounts[existingIdx] = record;
  } else {
    dir.accounts.push(record);
  }
  saveDemoDirectory(dir);
}

export function syncWorkspaceUsersInDemoDirectory(
  organisation: AuthOrganisation,
  workspaceUsers: Array<{
    id: string;
    name: string;
    username?: string;
    email: string;
    password?: string;
    passwordHash?: string;
    role: UserRole;
    isActive: boolean;
    phone?: string;
  }>
): void {
  if (!DEMO_MODE) return;
  const dir = getDemoDirectory();
  const orgIdx = dir.organisations.findIndex((o) => o.id === organisation.id);
  if (orgIdx >= 0) {
    dir.organisations[orgIdx] = { ...dir.organisations[orgIdx], ...organisation };
  } else {
    dir.organisations.push(organisation);
  }

  workspaceUsers.forEach((user) => {
    const normalizedEmail = user.email.trim().toLowerCase();
    const existingIdx = dir.accounts.findIndex(
      (a) => a.id === user.id || a.email.toLowerCase() === normalizedEmail
    );
    const existing = existingIdx >= 0 ? dir.accounts[existingIdx] : undefined;
    const fallbackUsername =
      sanitizeUsername(normalizedEmail.split('@')[0]) || `user.${user.id.slice(-4)}`;
    const resolvedUsername =
      sanitizeUsername(user.username || '') || existing?.username || fallbackUsername;

    const resolvedHash = user.passwordHash || existing?.passwordHash;
    const resolvedLegacyPassword = resolvedHash ? undefined : existing?.password;

    const record: DemoAccountRecord = {
      id: user.id,
      nom: user.name.trim(),
      email: normalizedEmail,
      username: resolvedUsername,
      passwordHash: resolvedHash,
      ...(resolvedLegacyPassword ? { password: resolvedLegacyPassword } : {}),
      role: mapAppRoleToAuthRole(user.role),
      isActive: user.isActive,
      organisationId: organisation.id,
      telephone: user.phone,
    };
    if (existingIdx >= 0) {
      dir.accounts[existingIdx] = record;
    } else {
      dir.accounts.push(record);
    }
  });

  saveDemoDirectory(dir);
}

export function removeUserFromDemoDirectory(userId: string): void {
  if (!DEMO_MODE) return;
  const dir = getDemoDirectory();
  dir.accounts = dir.accounts.filter((a) => a.id !== userId);
  saveDemoDirectory(dir);
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string; error?: string };
    return data.message || data.error || fallback;
  } catch {
    return fallback;
  }
}

export async function loginRequest(payload: LoginPayload): Promise<AuthApiResponse> {
  if (DEMO_MODE) {
    const identifier = payload.email.trim().toLowerCase();
    const pwd = payload.password;

    if (!identifier || !pwd) {
      throw new Error('Veuillez saisir votre identifiant et votre mot de passe.');
    }

    const dir = getDemoDirectory();
    const accountIndex = dir.accounts.findIndex(
      (a) => a.email.toLowerCase() === identifier || a.username.toLowerCase() === identifier
    );
    const account = accountIndex >= 0 ? dir.accounts[accountIndex] : undefined;

    if (!account) {
      throw new Error(
        'Identifiants incorrects. Vérifiez votre nom d’utilisateur, e-mail et mot de passe.'
      );
    }

    const storedCredential = account.passwordHash || account.password;
    if (!storedCredential) {
      throw new Error(
        'Aucun mot de passe n’est défini pour ce compte. Connectez-vous avec Google puis configurez vos identifiants dans les paramètres de l’organisation.'
      );
    }

    const validPassword = await verifyPassword(pwd, storedCredential);
    if (!validPassword) {
      throw new Error(
        'Identifiants incorrects. Vérifiez votre nom d’utilisateur, e-mail et mot de passe.'
      );
    }

    // Migration automatique d'un éventuel ancien mot de passe en clair vers PBKDF2-SHA256
    if (!account.passwordHash && account.password) {
      try {
        dir.accounts[accountIndex] = {
          ...account,
          passwordHash: await hashPassword(pwd),
          password: undefined,
        };
        saveDemoDirectory(dir);
      } catch {
        // Ignore migration errors
      }
    }

    if (!account.isActive) {
      throw new Error('Ce compte est suspendu. Veuillez contacter votre administrateur.');
    }

    const organisation = dir.organisations.find((o) => o.id === account.organisationId);
    if (!organisation) {
      throw new Error('Organisation introuvable pour ce compte utilisateur.');
    }

    const user: AuthUser = {
      id: account.id,
      nom: account.nom,
      email: account.email,
      username: account.username,
      role: account.role,
      telephone: account.telephone,
    };

    return {
      token: createDemoJwt(user, organisation),
      user,
      organisation,
    };
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${AUTH_ENDPOINTS.login}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: payload.email.trim(),
        password: payload.password,
      }),
    });
  } catch {
    throw new Error('Impossible de joindre le serveur d’authentification. Vérifiez votre connexion.');
  }

  if (!response.ok) {
    const fallback =
      response.status === 401
        ? 'Identifiants incorrects.'
        : response.status === 403
        ? 'Compte suspendu ou accès refusé.'
        : 'Erreur lors de la connexion.';
    throw new Error(await parseErrorMessage(response, fallback));
  }

  return (await response.json()) as AuthApiResponse;
}

export async function registerOrganizationRequest(
  payload: RegisterOrganizationPayload
): Promise<AuthApiResponse> {
  if (DEMO_MODE) {
    const dir = getDemoDirectory();
    const normalizedEmail = payload.admin.email.trim().toLowerCase();

    if (dir.accounts.some((a) => a.email.toLowerCase() === normalizedEmail)) {
      throw new Error('Un compte utilisateur existe déjà avec cette adresse e-mail.');
    }

    const orgId = `org-${Date.now()}`;
    const userId = `u-${Date.now()}`;

    const newOrg: AuthOrganisation = {
      id: orgId,
      nom: payload.organisation.nom.trim(),
      secteur: payload.organisation.secteur,
      pays: payload.organisation.pays,
      ville: payload.organisation.ville.trim(),
      telephone: payload.organisation.telephone.trim(),
      devise: payload.organisation.devise,
    };

    const newAccount: DemoAccountRecord = {
      id: userId,
      nom: payload.admin.nom.trim(),
      email: normalizedEmail,
      username: sanitizeUsername(normalizedEmail.split('@')[0]) || `admin.${Date.now().toString().slice(-4)}`,
      passwordHash: await hashPassword(payload.admin.password),
      role: 'Administrateur',
      isActive: true,
      organisationId: orgId,
      telephone: payload.admin.telephone.trim(),
    };

    dir.organisations.push(newOrg);
    dir.accounts.push(newAccount);
    saveDemoDirectory(dir);

    const user: AuthUser = {
      id: newAccount.id,
      nom: newAccount.nom,
      email: newAccount.email,
      username: newAccount.username,
      role: newAccount.role,
      telephone: newAccount.telephone,
    };

    return {
      token: createDemoJwt(user, newOrg),
      user,
      organisation: newOrg,
    };
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${AUTH_ENDPOINTS.registerOrganization}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Impossible de joindre le serveur pour créer l’organisation.');
  }

  if (!response.ok) {
    const fallback =
      response.status === 409
        ? 'Cette adresse e-mail ou organisation est déjà enregistrée.'
        : 'Impossible de créer l’organisation pour le moment.';
    throw new Error(await parseErrorMessage(response, fallback));
  }

  return (await response.json()) as AuthApiResponse;
}

export async function forgotPasswordRequest(
  payload: ForgotPasswordPayload
): Promise<{ ok: boolean; message: string }> {
  if (DEMO_MODE) {
    const normalized = payload.email.trim().toLowerCase();
    if (!normalized) {
      throw new Error('Veuillez saisir votre adresse e-mail.');
    }
    return {
      ok: true,
      message: `Si un compte correspond à ${normalized}, un lien de réinitialisation vient d’être envoyé.`,
    };
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${AUTH_ENDPOINTS.forgotPassword}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: payload.email.trim() }),
    });
  } catch {
    throw new Error('Impossible de contacter le serveur pour réinitialiser le mot de passe.');
  }

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        'Impossible d’envoyer l’e-mail de réinitialisation pour le moment.'
      )
    );
  }

  return {
    ok: true,
    message: `Un e-mail de réinitialisation a été envoyé à ${payload.email.trim()}.`,
  };
}
