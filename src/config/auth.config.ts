/**
 * Configuration de connexion au backend d'authentification.
 * Passez DEMO_MODE à `false` pour exécuter les appels réels vers API_URL.
 */
export const API_URL: string = import.meta.env.VITE_API_URL || '';

export const DEMO_MODE: boolean = true;

export const AUTH_ENDPOINTS = {
  login: '/api/auth/login',
  registerOrganization: '/api/auth/register-organization',
  forgotPassword: '/api/auth/forgot-password',
} as const;

export const AUTH_STORAGE_KEYS = {
  token: 'saas_auth_jwt_token',
  session: 'saas_auth_session_meta',
  rememberedEmail: 'saas_auth_remembered_email',
  secureSession: 'saas_auth_secure_session_v1',
  rememberFlag: 'saas_auth_remember_enabled',
  demoDirectory: 'saas_auth_demo_directory_v1',
} as const;
