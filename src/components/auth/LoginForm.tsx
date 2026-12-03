import React, { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  UserCheck,
} from 'lucide-react';
import { AUTH_STORAGE_KEYS } from '../../config/auth.config';
import { brandConfig } from '../../config/brand.config';
import { useAuth } from '../../context/AuthContext';
import { validateLoginIdentifier } from '../../utils/authValidation';

interface LoginFormProps {
  onGoToRegister: () => void;
  onGoToForgotPassword: (currentEmail: string) => void;
}

const DEMO_TEST_ACCOUNTS = [
  { label: 'Administrateur', email: 'admin@demo.cm', pwd: 'Demo1234', org: 'Distribution Cameroun SARL' },
  { label: 'Gérant', email: 'gerant@demo.cm', pwd: 'Demo1234', org: 'Distribution Cameroun SARL' },
  { label: 'Vendeur', email: 'vendeur@demo.cm', pwd: 'Demo1234', org: 'Distribution Cameroun SARL' },
];

export const LoginForm: React.FC<LoginFormProps> = ({
  onGoToRegister,
  onGoToForgotPassword,
}) => {
  const { login, isLoading, isDemoMode } = useAuth();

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
  const [serverError, setServerError] = useState<string | null>(null);

  const emailError = touchedEmail ? validateLoginIdentifier(email) : null;
  const passwordError =
    touchedPassword && !password.trim() ? 'Le mot de passe est obligatoire.' : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return; // Empêche la double soumission

    setTouchedEmail(true);
    setTouchedPassword(true);
    setServerError(null);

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

  const handleQuickFillDemo = (demoEmail: string, demoPwd: string) => {
    setEmail(demoEmail);
    setPassword(demoPwd);
    setTouchedEmail(false);
    setTouchedPassword(false);
    setServerError(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
          Connexion à votre espace
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Saisissez vos identifiants pour accéder à votre organisation.
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{serverError}</span>
        </div>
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
              className="text-xs font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 rounded px-1"
              style={{ color: brandConfig.colors.secondary }}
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
              className="w-4 h-4 rounded bg-slate-950 border-slate-700 text-emerald-500 focus:ring-2 focus:ring-emerald-500/40"
            />
            <span className="text-xs sm:text-sm text-slate-300">Se souvenir de moi</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="w-full min-h-[48px] py-3 px-4 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition-all shadow-md hover:opacity-95 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
          style={{
            backgroundColor: brandConfig.colors.primary,
            color: brandConfig.colors.primaryContrast,
          }}
        >
          {isLoading ? (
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

      {isDemoMode && (
        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-semibold text-slate-300 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" style={{ color: brandConfig.colors.primary }} />
              Mode démo actif — Comptes de test
            </span>
            <span className="font-mono text-slate-500">Demo1234</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {DEMO_TEST_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => handleQuickFillDemo(acc.email, acc.pwd)}
                className="text-left px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2"
              >
                <div className="text-xs font-semibold text-white">{acc.label}</div>
                <div className="text-[10px] font-mono text-slate-400 truncate">{acc.email}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="pt-4 border-t border-slate-800 text-center">
        <p className="text-xs sm:text-sm text-slate-400">
          Pas encore d&apos;organisation ?{' '}
          <button
            type="button"
            onClick={onGoToRegister}
            className="font-bold hover:underline focus-visible:outline-none focus-visible:ring-2 rounded px-1 py-0.5"
            style={{ color: brandConfig.colors.primary }}
          >
            Créer mon organisation
          </button>
        </p>
      </div>
    </div>
  );
};
