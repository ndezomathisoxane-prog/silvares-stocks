export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  hasMinLength: boolean;
  hasUppercase: boolean;
  hasDigit: boolean;
  hasSpecial: boolean;
  isValid: boolean;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'L’adresse e-mail est obligatoire.';
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Veuillez saisir une adresse e-mail valide (ex. nom@entreprise.cm).';
  }
  return null;
}

export function validateLoginIdentifier(identifier: string): string | null {
  const trimmed = identifier.trim();
  if (!trimmed) {
    return 'Veuillez saisir votre e-mail ou nom d’utilisateur.';
  }
  if (trimmed.includes('@')) {
    return validateEmail(trimmed);
  }
  if (trimmed.length < 3) {
    return 'Le nom d’utilisateur doit contenir au moins 3 caractères.';
  }
  return null;
}

export function validatePhone(phone: string, required = true): string | null {
  const trimmed = phone.trim();
  if (!trimmed) {
    return required ? 'Le numéro de téléphone est obligatoire.' : null;
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8) {
    return 'Veuillez saisir un numéro de téléphone valide (au moins 8 chiffres).';
  }
  return null;
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (password.length > 0) {
    const checks = [hasMinLength, hasUppercase, hasDigit, hasSpecial].filter(Boolean).length;
    if (checks <= 1) score = 1;
    else if (checks === 2) score = 2;
    else if (checks === 3) score = 3;
    else score = 4;
  }

  const labels: Record<PasswordStrength['score'], string> = {
    0: 'Non renseigné',
    1: 'Très faible',
    2: 'Moyen',
    3: 'Fort',
    4: 'Très fort',
  };

  return {
    score,
    label: labels[score],
    hasMinLength,
    hasUppercase,
    hasDigit,
    hasSpecial,
    isValid: hasMinLength && hasUppercase && hasDigit,
  };
}

export function validatePasswordForRegistration(password: string): string | null {
  if (!password) {
    return 'Le mot de passe est obligatoire.';
  }
  const strength = evaluatePasswordStrength(password);
  if (!strength.hasMinLength) {
    return 'Le mot de passe doit contenir au moins 8 caractères.';
  }
  if (!strength.hasUppercase) {
    return 'Le mot de passe doit contenir au moins une lettre majuscule.';
  }
  if (!strength.hasDigit) {
    return 'Le mot de passe doit contenir au moins un chiffre.';
  }
  return null;
}

export interface JwtPayload {
  sub?: string;
  email?: string;
  role?: string;
  organisationId?: string;
  exp?: number;
  iat?: number;
}

export function decodeJwtPayload(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join('')
    );
    return JSON.parse(json) as JwtPayload;
  } catch {
    return null;
  }
}

export function isValidJwtToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const payload = decodeJwtPayload(token);
  if (!payload) return false;
  if (typeof payload.exp === 'number') {
    const nowInSeconds = Math.floor(Date.now() / 1000);
    if (payload.exp <= nowInSeconds) {
      return false;
    }
  }
  return true;
}
