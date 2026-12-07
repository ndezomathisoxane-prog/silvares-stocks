import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  User,
} from 'lucide-react';
import { useBrandConfig } from '../../config/brand.config';
import { useAuth } from '../../context/AuthContext';
import { BusinessSector, CurrencyCode } from '../../types';
import { LegalTab, PrivacyPolicyModal } from '../legal/PrivacyPolicyModal';
import {
  evaluatePasswordStrength,
  validateEmail,
  validatePasswordForRegistration,
  validatePhone,
} from '../../utils/authValidation';
import { GoogleSignInButton } from '../drive/GoogleSignInButton';
import { FirebaseAuthErrorBanner } from './FirebaseAuthErrorBanner';

interface RegisterOrganizationWizardProps {
  onGoToLogin: () => void;
}

const SECTORS: BusinessSector[] = [
  'Alimentation',
  'Boissons',
  'Boutique/Vêtements',
  'Pharmacie',
  'Quincaillerie',
  'Autre',
];

const COUNTRIES = [
  'Cameroun',
  'Sénégal',
  "Côte d'Ivoire",
  'Gabon',
  'République du Congo',
  'Mali',
  'Bénin',
  'Togo',
  'Burkina Faso',
  'Guinée',
  'France',
  'Autre',
];

const CURRENCIES: { code: CurrencyCode; label: string }[] = [
  { code: 'XAF', label: 'XAF — Franc CFA (CEMAC)' },
  { code: 'XOF', label: 'XOF — Franc CFA (UEMOA)' },
  { code: 'EUR', label: 'EUR — Euro (€)' },
  { code: 'USD', label: 'USD — Dollar ($)' },
  { code: 'GNF', label: 'GNF — Franc Guinéen' },
];

export const RegisterOrganizationWizard: React.FC<RegisterOrganizationWizardProps> = ({
  onGoToLogin,
}) => {
  const { registerOrganization, loginWithGoogle, isLoading } = useAuth();
  const brand = useBrandConfig();
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    if (isLoading || isGoogleLoading) return;
    setSubmitError(null);
    setSubmitErrorCode(null);
    setIsGoogleLoading(true);
    try {
      const res = await loginWithGoogle();
      if (!res.ok) {
        setSubmitError(res.error || 'Échec de connexion avec Google.');
        setSubmitErrorCode(res.errorCode || null);
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  // Étape 1 : Informations de l'organisation
  const [orgName, setOrgName] = useState('');
  const [sector, setSector] = useState<BusinessSector>('Alimentation');
  const [country, setCountry] = useState('Cameroun');
  const [city, setCity] = useState('');
  const [orgPhone, setOrgPhone] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('XAF');
  const [step1Attempted, setStep1Attempted] = useState(false);

  // Étape 2 : Compte administrateur
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const markTouched = (field: string) =>
    setTouched((prev) => ({ ...prev, [field]: true }));

  // Validation Étape 1
  const orgNameError =
    (step1Attempted || touched.orgName) && !orgName.trim()
      ? 'Le nom de l’organisation est obligatoire.'
      : null;
  const cityError =
    (step1Attempted || touched.city) && !city.trim()
      ? 'La ville est obligatoire.'
      : null;
  const orgPhoneError =
    step1Attempted || touched.orgPhone ? validatePhone(orgPhone, true) : null;

  // Validation Étape 2
  const adminNameError =
    touched.adminName && !adminName.trim()
      ? 'Le nom complet est obligatoire.'
      : null;
  const adminEmailError = touched.adminEmail ? validateEmail(adminEmail) : null;
  const adminPhoneError = touched.adminPhone ? validatePhone(adminPhone, true) : null;
  const passwordError = touched.adminPassword
    ? validatePasswordForRegistration(adminPassword)
    : null;
  const confirmError =
    touched.confirmPassword && confirmPassword !== adminPassword
      ? 'Les deux mots de passe ne correspondent pas.'
      : null;
  const termsError =
    touched.acceptTerms && !acceptTerms
      ? 'Vous devez accepter les conditions d’utilisation pour continuer.'
      : null;

  const passwordStrength = evaluatePasswordStrength(adminPassword);

  const handleNextStep = () => {
    setStep1Attempted(true);
    setSubmitError(null);

    const hasOrgName = Boolean(orgName.trim());
    const hasCity = Boolean(city.trim());
    const phoneErr = validatePhone(orgPhone, true);

    if (!hasOrgName || !hasCity || phoneErr) {
      setSubmitError('Veuillez compléter les champs obligatoires de l’organisation.');
      return;
    }

    setStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    setTouched({
      adminName: true,
      adminEmail: true,
      adminPhone: true,
      adminPassword: true,
      confirmPassword: true,
      acceptTerms: true,
    });
    setSubmitError(null);

    const nameErr = !adminName.trim() ? 'Le nom complet est obligatoire.' : null;
    const emailErr = validateEmail(adminEmail);
    const phoneErr = validatePhone(adminPhone, true);
    const pwdErr = validatePasswordForRegistration(adminPassword);
    const matchErr =
      confirmPassword !== adminPassword
        ? 'Les deux mots de passe ne correspondent pas.'
        : null;
    const cguErr = !acceptTerms
      ? 'Vous devez accepter les conditions d’utilisation pour créer votre organisation.'
      : null;

    const firstError = nameErr || emailErr || phoneErr || pwdErr || matchErr || cguErr;
    if (firstError) {
      setSubmitError(firstError);
      return;
    }

    const res = await registerOrganization({
      organisation: {
        nom: orgName.trim(),
        secteur: sector,
        pays: country,
        ville: city.trim(),
        telephone: orgPhone.trim(),
        devise: currency,
      },
      admin: {
        nom: adminName.trim(),
        email: adminEmail.trim().toLowerCase(),
        telephone: adminPhone.trim(),
        password: adminPassword,
      },
    });

    if (!res.ok) {
      setSubmitError(res.error || 'Impossible de créer votre organisation.');
    }
  };

  const strengthBarColors: Record<number, string> = {
    0: 'bg-slate-800',
    1: 'bg-rose-500',
    2: 'bg-amber-400',
    3: 'bg-emerald-400',
    4: 'bg-emerald-500',
  };

  return (
    <div className="space-y-5">
      {/* Header + Progress Bar */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Créer mon organisation
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              {step === 1
                ? 'Étape 1 sur 2 · Informations de l’entreprise'
                : 'Étape 2 sur 2 · Compte administrateur'}
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-slate-300 tabular-nums">
            {step}/2
          </span>
        </div>

        {/* Barre de progression */}
        <div
          className="space-y-2"
          role="progressbar"
          aria-valuenow={step}
          aria-valuemin={1}
          aria-valuemax={2}
          aria-label="Progression de la création d'organisation"
        >
          <div className="h-2 w-full bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: step === 1 ? '50%' : '100%',
                backgroundColor: brand.colors.primary,
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] font-semibold">
            <div
              className={step >= 1 ? 'text-white' : 'text-slate-500'}
            >
              1. Organisation
            </div>
            <div
              className={`text-right ${step === 2 ? 'text-white' : 'text-slate-500'}`}
            >
              2. Compte administrateur
            </div>
          </div>
        </div>
      </div>

      {submitError && (
        <FirebaseAuthErrorBanner
          message={submitError}
          errorCode={submitErrorCode}
          onRetry={() => void handleGoogleLogin()}
          isRetrying={isGoogleLoading}
        />
      )}

      {step === 1 ? (
        <div className="space-y-4">
          <div>
            <label
              htmlFor="org-name"
              className="block text-xs font-semibold text-slate-200 mb-1.5"
            >
              Nom de l&apos;organisation *
            </label>
            <div className="relative">
              <Building2
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="org-name"
                type="text"
                required
                value={orgName}
                onBlur={() => markTouched('orgName')}
                onChange={(e) => {
                  setOrgName(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
                aria-invalid={Boolean(orgNameError)}
                placeholder="Ex: Établissements Douala Distribution"
                className={`w-full pl-10 pr-4 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  orgNameError
                    ? 'border-rose-500/70 focus:ring-rose-500/40'
                    : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
                }`}
              />
            </div>
            {orgNameError && <p className="text-xs text-rose-400 mt-1">{orgNameError}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="org-sector"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                Secteur d&apos;activité *
              </label>
              <select
                id="org-sector"
                value={sector}
                onChange={(e) => setSector(e.target.value as BusinessSector)}
                className="w-full px-3.5 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:border-emerald-400 focus:ring-emerald-500/30"
              >
                {SECTORS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="org-currency"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                Devise *
              </label>
              <select
                id="org-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3.5 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm font-mono text-white focus:outline-none focus:ring-2 focus:border-emerald-400 focus:ring-emerald-500/30"
              >
                {CURRENCIES.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="org-country"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                Pays *
              </label>
              <select
                id="org-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3.5 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:border-emerald-400 focus:ring-emerald-500/30"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="org-city"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                Ville *
              </label>
              <div className="relative">
                <MapPin
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="org-city"
                  type="text"
                  required
                  value={city}
                  onBlur={() => markTouched('city')}
                  onChange={(e) => {
                    setCity(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  aria-invalid={Boolean(cityError)}
                  placeholder="Ex: Douala"
                  className={`w-full pl-10 pr-3.5 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                    cityError
                      ? 'border-rose-500/70 focus:ring-rose-500/40'
                      : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
                  }`}
                />
              </div>
              {cityError && <p className="text-xs text-rose-400 mt-1">{cityError}</p>}
            </div>
          </div>

          <div>
            <label
              htmlFor="org-phone"
              className="block text-xs font-semibold text-slate-200 mb-1.5"
            >
              Téléphone de l&apos;organisation *
            </label>
            <div className="relative">
              <Phone
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="org-phone"
                type="tel"
                required
                value={orgPhone}
                onBlur={() => markTouched('orgPhone')}
                onChange={(e) => {
                  setOrgPhone(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
                aria-invalid={Boolean(orgPhoneError)}
                placeholder="Ex: +237 6 90 12 34 56"
                className={`w-full pl-10 pr-4 py-3 bg-slate-950 border rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  orgPhoneError
                    ? 'border-rose-500/70 focus:ring-rose-500/40'
                    : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
                }`}
              />
            </div>
            {orgPhoneError && (
              <p className="text-xs text-rose-400 mt-1">{orgPhoneError}</p>
            )}
          </div>

          <button
            type="button"
            onClick={handleNextStep}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition-all shadow-md hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
            style={{
              backgroundColor: brand.colors.primary,
              color: brand.colors.primaryContrast,
            }}
          >
            <span>Continuer vers le compte administrateur</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="admin-name"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                Nom complet *
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="admin-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={adminName}
                  onBlur={() => markTouched('adminName')}
                  onChange={(e) => {
                    setAdminName(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  aria-invalid={Boolean(adminNameError)}
                  placeholder="Ex: Marie-Claire Atangana"
                  className={`w-full pl-10 pr-3.5 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                    adminNameError
                      ? 'border-rose-500/70 focus:ring-rose-500/40'
                      : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
                  }`}
                />
              </div>
              {adminNameError && (
                <p className="text-xs text-rose-400 mt-1">{adminNameError}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="admin-phone"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                Téléphone *
              </label>
              <div className="relative">
                <Phone
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="admin-phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={adminPhone}
                  onBlur={() => markTouched('adminPhone')}
                  onChange={(e) => {
                    setAdminPhone(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  aria-invalid={Boolean(adminPhoneError)}
                  placeholder="+237 6 77 00 00 00"
                  className={`w-full pl-10 pr-3.5 py-3 bg-slate-950 border rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                    adminPhoneError
                      ? 'border-rose-500/70 focus:ring-rose-500/40'
                      : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
                  }`}
                />
              </div>
              {adminPhoneError && (
                <p className="text-xs text-rose-400 mt-1">{adminPhoneError}</p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-semibold text-slate-200 mb-1.5"
            >
              Adresse e-mail administrateur *
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                required
                value={adminEmail}
                onBlur={() => markTouched('adminEmail')}
                onChange={(e) => {
                  setAdminEmail(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
                aria-invalid={Boolean(adminEmailError)}
                placeholder="admin@entreprise.cm"
                className={`w-full pl-10 pr-4 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                  adminEmailError
                    ? 'border-rose-500/70 focus:ring-rose-500/40'
                    : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
                }`}
              />
            </div>
            {adminEmailError && (
              <p className="text-xs text-rose-400 mt-1">{adminEmailError}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                Mot de passe *
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={adminPassword}
                  onBlur={() => markTouched('adminPassword')}
                  onChange={(e) => {
                    setAdminPassword(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  aria-invalid={Boolean(passwordError)}
                  placeholder="Min. 8 caractères"
                  className={`w-full pl-10 pr-10 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                    passwordError
                      ? 'border-rose-500/70 focus:ring-rose-500/40'
                      : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white rounded-lg"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {passwordError && (
                <p className="text-xs text-rose-400 mt-1">{passwordError}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-xs font-semibold text-slate-200 mb-1.5"
              >
                Confirmer le mot de passe *
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="admin-password-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onBlur={() => markTouched('confirmPassword')}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  aria-invalid={Boolean(confirmError)}
                  placeholder="Répétez le mot de passe"
                  className={`w-full pl-10 pr-10 py-3 bg-slate-950 border rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                    confirmError
                      ? 'border-rose-500/70 focus:ring-rose-500/40'
                      : 'border-slate-700 focus:border-emerald-400 focus:ring-emerald-500/30'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={
                    showConfirm
                      ? 'Masquer la confirmation du mot de passe'
                      : 'Afficher la confirmation du mot de passe'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white rounded-lg"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmError && (
                <p className="text-xs text-rose-400 mt-1">{confirmError}</p>
              )}
            </div>
          </div>

          {/* Indicateur de force du mot de passe */}
          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Force du mot de passe :</span>
              <span
                className={`font-semibold ${
                  passwordStrength.score >= 3
                    ? 'text-emerald-400'
                    : passwordStrength.score === 2
                    ? 'text-amber-400'
                    : 'text-slate-400'
                }`}
              >
                {passwordStrength.label}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((level) => (
                <div
                  key={level}
                  className={`h-1.5 rounded-full transition-colors ${
                    passwordStrength.score >= level
                      ? strengthBarColors[passwordStrength.score]
                      : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] pt-0.5">
              <span
                className={
                  passwordStrength.hasMinLength ? 'text-emerald-400' : 'text-slate-500'
                }
              >
                • 8 caractères min.
              </span>
              <span
                className={
                  passwordStrength.hasUppercase ? 'text-emerald-400' : 'text-slate-500'
                }
              >
                • 1 majuscule
              </span>
              <span
                className={
                  passwordStrength.hasDigit ? 'text-emerald-400' : 'text-slate-500'
                }
              >
                • 1 chiffre
              </span>
            </div>
          </div>

          {/* Case CGU & Confidentialité obligatoire */}
          <div>
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => {
                  setAcceptTerms(e.target.checked);
                  markTouched('acceptTerms');
                  if (submitError) setSubmitError(null);
                }}
                className="mt-0.5 w-4 h-4 rounded bg-slate-950 border-slate-700 text-emerald-500 focus:ring-2 focus:ring-emerald-500/40"
              />
              <span className="text-xs text-slate-300 leading-relaxed">
                J&apos;accepte les{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setLegalModalTab('terms');
                  }}
                  className="font-semibold underline underline-offset-2 hover:opacity-80"
                  style={{ color: brand.colors.secondary }}
                >
                  conditions d&apos;utilisation
                </button>{' '}
                et la{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setLegalModalTab('privacy');
                  }}
                  className="font-semibold underline underline-offset-2 hover:opacity-80"
                  style={{ color: brand.colors.secondary }}
                >
                  politique de confidentialité
                </button>{' '}
                de {brand.appName}. *
              </span>
            </label>
            {termsError && <p className="text-xs text-rose-400 mt-1">{termsError}</p>}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setSubmitError(null);
                setStep(1);
              }}
              className="sm:w-1/3 min-h-[46px] py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm font-semibold text-slate-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Retour</span>
            </button>

            <button
              type="submit"
              disabled={isLoading}
              className="sm:w-2/3 min-h-[48px] py-3 px-4 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition-all shadow-md hover:opacity-95 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
              style={{
                backgroundColor: brand.colors.primary,
                color: brand.colors.primaryContrast,
              }}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Création en cours...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Créer mon organisation</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3 pt-2">
        <div className="relative flex items-center justify-center">
          <div className="border-t border-slate-800 w-full" />
          <span className="px-3 bg-slate-900 text-[11px] text-slate-500 whitespace-nowrap">
            ou démarrer en 1 clic
          </span>
          <div className="border-t border-slate-800 w-full" />
        </div>
        <div className="flex justify-center">
          <GoogleSignInButton
            isLoading={isGoogleLoading}
            label="Continuer avec Google"
            onClick={() => void handleGoogleLogin()}
          />
        </div>
      </div>

      <div className="pt-4 border-t border-slate-800 text-center">
        <p className="text-xs sm:text-sm text-slate-400">
          Déjà inscrit ?{' '}
          <button
            type="button"
            onClick={onGoToLogin}
            className="font-bold hover:underline focus-visible:outline-none focus-visible:ring-2 rounded px-1 py-0.5"
            style={{ color: brand.colors.primary }}
          >
            Se connecter
          </button>
        </p>
      </div>

      <PrivacyPolicyModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab || 'privacy'}
        onClose={() => setLegalModalTab(null)}
      />
    </div>
  );
};
