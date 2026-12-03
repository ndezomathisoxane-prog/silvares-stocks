import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail, Send } from 'lucide-react';
import { useBrandConfig } from '../../config/brand.config';
import { useAuth } from '../../context/AuthContext';
import { validateEmail } from '../../utils/authValidation';

interface ForgotPasswordFormProps {
  initialEmail?: string;
  onBackToLogin: () => void;
}

export const ForgotPasswordForm: React.FC<ForgotPasswordFormProps> = ({
  initialEmail = '',
  onBackToLogin,
}) => {
  const { forgotPassword, isLoading } = useAuth();
  const brand = useBrandConfig();
  const [email, setEmail] = useState(initialEmail);
  const [touched, setTouched] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const emailError = touched ? validateEmail(email) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    setTouched(true);
    setSubmitError(null);
    setSuccessMessage(null);

    const validationErr = validateEmail(email);
    if (validationErr) {
      setSubmitError(validationErr);
      return;
    }

    const res = await forgotPassword(email);
    if (!res.ok) {
      setSubmitError(res.error || 'Une erreur est survenue lors de l’envoi.');
      return;
    }

    setSuccessMessage(
      res.message ||
        'Un lien de réinitialisation a été envoyé à votre adresse e-mail.'
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={onBackToLogin}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors mb-4 focus-visible:outline-none focus-visible:ring-2 rounded px-1 py-0.5"
          style={{ ['--tw-ring-color' as string]: brand.colors.primary }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Retour à la connexion</span>
        </button>

        <h2 className="text-xl font-extrabold tracking-tight text-white">
          Mot de passe oublié ?
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
          Indiquez votre adresse e-mail professionnelle pour recevoir les instructions de réinitialisation.
        </p>
      </div>

      {submitError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-200 flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-white">Demande enregistrée</p>
            <p>{successMessage}</p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label
            htmlFor="forgot-email"
            className="block text-xs font-semibold text-slate-200 mb-1.5"
          >
            Adresse e-mail
          </label>
          <div className="relative">
            <Mail
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="forgot-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onBlur={() => setTouched(true)}
              onChange={(e) => {
                setEmail(e.target.value);
                if (submitError) setSubmitError(null);
              }}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? 'forgot-email-error' : undefined}
              placeholder="nom@entreprise.cm"
              className={`w-full pl-10 pr-4 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 transition-colors ${
                emailError
                  ? 'border-rose-500/70 focus:ring-rose-500/40'
                  : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
              }`}
            />
          </div>
          {emailError && (
            <p id="forgot-email-error" className="text-xs text-rose-400 mt-1.5">
              {emailError}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="w-full min-h-[46px] py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-sm disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
          style={{
            backgroundColor: brand.colors.primary,
            color: brand.colors.primaryContrast,
          }}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Envoi en cours...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>Envoyer le lien de réinitialisation</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
};
