import {
  API_URL,
  AUTH_ENDPOINTS,
  AUTH_STORAGE_KEYS,
  DEMO_MODE,
} from '../config/auth.config';
import { BusinessSector, CurrencyCode } from '../types';

export type AuthRole = 'Administrateur' | 'Gérant' | 'Vendeur';

export interface AuthUser {
  id: string;
  nom: string;
  email: string;
  username?: string;
  role: AuthRole;
  telephone?: string;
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
  password: string;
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
  organisations: [
    {
      id: 'org-demo-cm',
      nom: 'Distribution Cameroun SARL',
      secteur: 'Alimentation',
      pays: 'Cameroun',
      ville: 'Douala',
      telephone: '+237 6 90 12 34 56',
      devise: 'XAF',
    },
    {
      id: 'org-silvares-01',
      nom: 'Silvares Distribution SARL',
      secteur: 'Commerce Général & Supérette',
      pays: 'Sénégal',
      ville: 'Dakar',
      telephone: '+221 33 821 45 90',
      devise: 'XOF',
    },
  ],
  accounts: [
    {
      id: 'u-demo-admin',
      nom: 'Jean-Paul Mbarga',
      email: 'admin@demo.cm',
      username: 'admin.mbarga',
      password: 'Demo1234',
      role: 'Administrateur',
      isActive: true,
      organisationId: 'org-demo-cm',
      telephone: '+237 6 99 00 11 22',
    },
    {
      id: 'u-demo-gerant',
      nom: 'Nadège Fotso',
      email: 'gerant@demo.cm',
      username: 'gerant.fotso',
      password: 'Demo1234',
      role: 'Gérant',
      isActive: true,
      organisationId: 'org-demo-cm',
      telephone: '+237 6 77 22 33 44',
    },
    {
      id: 'u-demo-vendeur',
      nom: 'Samuel Nkono',
      email: 'vendeur@demo.cm',
      username: 'vendeur.nkono',
      password: 'Demo1234',
      role: 'Vendeur',
      isActive: true,
      organisationId: 'org-demo-cm',
      telephone: '+237 6 55 44 55 66',
    },
    {
      id: 'u-demo-suspendu',
      nom: 'Compte Suspendu',
      email: 'suspendu@demo.cm',
      username: 'suspendu',
      password: 'Demo1234',
      role: 'Vendeur',
      isActive: false,
      organisationId: 'org-demo-cm',
    },
    {
      id: 'u1',
      nom: 'Aïda Silvares',
      email: 'aida.silvares@silvares-stocks.com',
      username: 'aida.silvares',
      password: 'admin',
      role: 'Administrateur',
      isActive: true,
      organisationId: 'org-silvares-01',
    },
    {
      id: 'u2',
      nom: 'Mamadou Diop',
      email: 'm.diop@silvares-stocks.com',
      username: 'm.diop',
      password: 'admin',
      role: 'Gérant',
      isActive: true,
      organisationId: 'org-silvares-01',
    },
    {
      id: 'u3',
      nom: 'Fatou Ndiaye',
      email: 'f.ndiaye@silvares-stocks.com',
      username: 'f.ndiaye',
      password: 'admin',
      role: 'Vendeur',
      isActive: true,
      organisationId: 'org-silvares-01',
    },
  ],
};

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
      return SEED_DEMO_DIRECTORY;
    }
    return JSON.parse(raw) as DemoDirectory;
  } catch {
    return SEED_DEMO_DIRECTORY;
  }
}

function saveDemoDirectory(dir: DemoDirectory): void {
  try {
    localStorage.setItem(AUTH_STORAGE_KEYS.demoDirectory, JSON.stringify(dir));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    await delay(450);
    const identifier = payload.email.trim().toLowerCase();
    const pwd = payload.password;

    if (!identifier || !pwd) {
      throw new Error('Veuillez saisir votre identifiant et votre mot de passe.');
    }

    const dir = getDemoDirectory();
    const account = dir.accounts.find(
      (a) => a.email.toLowerCase() === identifier || a.username.toLowerCase() === identifier
    );

    if (!account || account.password !== pwd) {
      throw new Error('Identifiants incorrects. Vérifiez votre e-mail et votre mot de passe.');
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
    await delay(550);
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
      username: normalizedEmail.split('@')[0],
      password: payload.admin.password,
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
    await delay(450);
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
