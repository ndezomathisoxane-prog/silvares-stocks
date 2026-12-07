import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
} from 'lucide-react';
import { AUTH_STORAGE_KEYS } from '../../config/auth.config';
import { useBrandConfig } from '../../config/brand.config';
import { useAuth } from '../../context/AuthContext';
import { validateLoginIdentifier } from '../../utils/authValidation';
import { GoogleSignInButton } from '../drive/GoogleSignInButton';
import { FirebaseAuthErrorBanner } from './FirebaseAuthErrorBanner';

interface LoginFormProps {
  onGoToRegister: () => void;
  onGoToForgotPassword: (currentEmail: string) => void;
}

export const LoginForm: React.FC<LoginFormProps> = ({
  onGoToRegister,
  onGoToForgotPassword,
}) => {
  const { login, loginWithGoogle, isLoading } = useAuth();
  const brand = useBrandConfig();

  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(AUTH_STORAGE_KEYS.rememberedEmail) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [touchedEmail, setTouchedEmail] = useState(false);
  const [touchedPassword, setTouchedPassword] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverErrorCode, setServerErrorCode] = useState<string | null>(null);

  const emailError = touchedEmail ? validateLoginIdentifier(email) : null;
  const passwordError =
    touchedPassword && !password.trim() ? 'Le mot de passe est obligatoire.' : null;

  const handleGoogleLogin = async () => {
    if (isLoading || isGoogleLoading) return;
    setServerError(null);
    setServerErrorCode(null);
    setIsGoogleLoading(true);
    try {
      const res = await loginWithGoogle();
      if (!res.ok) {
        setServerError(res.error || 'Échec de connexion avec Google.');
        setServerErrorCode(res.errorCode || null);
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || isGoogleLoading) return; // Empêche la double soumission

    setTouchedEmail(true);
    setTouchedPassword(true);
    setServerError(null);
    setServerErrorCode(null);

    const idErr = validateLoginIdentifier(email);
    const pwdErr = !password.trim() ? 'Le mot de passe est obligatoire.' : null;

    if (idErr || pwdErr) {
      setServerError(idErr || pwdErr);
      return;
    }

    const res = await login(email, password, rememberMe);
    if (!res.ok) {
      setServerError(res.error || 'Identifiants incorrects.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
          Connexion à votre espace
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Saisissez vos identifiants ou connectez-vous directement avec votre compte Google.
        </p>
      </div>

      {serverError && (
        <FirebaseAuthErrorBanner
          message={serverError}
          errorCode={serverErrorCode}
          onRetry={() => void handleGoogleLogin()}
          isRetrying={isGoogleLoading}
        />
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="login-identifier"
            className="block text-xs font-semibold text-slate-200 mb-1.5"
          >
            Email ou nom d&apos;utilisateur
          </label>
          <div className="relative">
            <Mail
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="login-identifier"
              name="email"
              type="text"
              autoComplete="username"
              required
              value={email}
              onBlur={() => setTouchedEmail(true)}
              onChange={(e) => {
                setEmail(e.target.value);
                if (serverError) setServerError(null);
              }}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? 'login-identifier-error' : undefined}
              placeholder="nom@entreprise.cm ou identifiant"
              className={`w-full pl-10 pr-4 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 transition-colors ${
                emailError
                  ? 'border-rose-500/70 focus:ring-rose-500/40'
                  : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
              }`}
            />
          </div>
          {emailError && (
            <p id="login-identifier-error" className="text-xs text-rose-400 mt-1.5">
              {emailError}
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-slate-200"
            >
              Mot de passe
            </label>
            <button
              type="button"
              onClick={() => onGoToForgotPassword(email)}
              className="text-xs font-semibold text-white hover:underline focus-visible:outline-none focus-visible:ring-2 rounded px-1"
              style={{ color: brand.colors.primaryHover }}
            >
              Mot de passe oublié ?
            </button>
          </div>
          <div className="relative">
            <Lock
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onBlur={() => setTouchedPassword(true)}
              onChange={(e) => {
                setPassword(e.target.value);
                if (serverError) setServerError(null);
              }}
              aria-invalid={Boolean(passwordError)}
              aria-describedby={passwordError ? 'login-password-error' : undefined}
              placeholder="Votre mot de passe"
              className={`w-full pl-10 pr-11 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 transition-colors ${
                passwordError
                  ? 'border-rose-500/70 focus:ring-rose-500/40'
                  : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white rounded-lg focus-visible:outline-none focus-visible:ring-2"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {passwordError && (
            <p id="login-password-error" className="text-xs text-rose-400 mt-1.5">
              {passwordError}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between pt-0.5">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded bg-slate-950 border-slate-700 accent-orange-500 focus:ring-2 focus:ring-emerald-500/40"
            />
            <span className="text-xs sm:text-sm text-slate-200">Se souvenir de moi</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isLoading || isGoogleLoading}
          className="w-full min-h-[48px] py-3 px-4 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition-all shadow-md hover:opacity-95 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
          style={{
            backgroundColor: brand.colors.primary,
            color: brand.colors.primaryContrast,
          }}
        >
          {isLoading && !isGoogleLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Connexion en cours...</span>
            </>
          ) : (
            <>
              <LogIn className="w-4 h-4" />
              <span>Se connecter</span>
            </>
          )}
        </button>
      </form>

      <div className="space-y-3">
        <div className="relative flex items-center justify-center">
          <div className="border-t border-slate-800 w-full" />
          <span className="px-3 bg-slate-900 text-[11px] text-slate-500 whitespace-nowrap">
            ou connexion rapide
          </span>
          <div className="border-t border-slate-800 w-full" />
        </div>
        <div className="flex justify-center">
          <GoogleSignInButton
            isLoading={isGoogleLoading}
            label="Se connecter avec Google"
            onClick={() => void handleGoogleLogin()}
          />
        </div>
      </div>

      <div className="pt-4 border-t border-slate-800 text-center">
        <p className="text-xs sm:text-sm text-slate-400">
          Pas encore d&apos;organisation ?{' '}
          <button
            type="button"
            onClick={onGoToRegister}
            className="font-bold hover:underline focus-visible:outline-none focus-visible:ring-2 rounded px-1 py-0.5"
            style={{ color: brand.colors.primary }}
          >
            Créer mon organisation
          </button>
        </p>
      </div>
    </div>
  );
};
