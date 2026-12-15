import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { useSubscription } from '../../context/SubscriptionContext';
import { useAuth } from '../../context/AuthContext';
import {
  confirmSaspayOtp,
  fetchSaspayConfig,
  generateIdempotencyKey,
  retrySaspayPayment,
  SaspayConfigResponse,
} from '../../services/saspayService';

const FALLBACK_SASPAY_URL = 'https://link.saspay.me/tgca56tziak';

const DEFAULT_COUNTRIES = [
  { code: 'CM', name: 'Cameroun', currency: 'XAF' },
  { code: 'SN', name: 'Sénégal', currency: 'XOF' },
  { code: 'CI', name: "Côte d'Ivoire", currency: 'XOF' },
  { code: 'BJ', name: 'Bénin', currency: 'XOF' },
  { code: 'TG', name: 'Togo', currency: 'XOF' },
];

const DEFAULT_NETWORKS = [
  { code: 'mtn_cm', name: 'MTN Mobile Money (Cameroun)', country: 'CM', currency: 'XAF', otpRequired: false },
  { code: 'orange_cm', name: 'Orange Money (Cameroun)', country: 'CM', currency: 'XAF', otpRequired: false },
  { code: 'wave_sn', name: 'Wave (Sénégal)', country: 'SN', currency: 'XOF', otpRequired: false },
  { code: 'orange_sn', name: 'Orange Money (Sénégal)', country: 'SN', currency: 'XOF', otpRequired: true },
  { code: 'orange_ci', name: "Orange Money (Côte d'Ivoire)", country: 'CI', currency: 'XOF', otpRequired: true },
  { code: 'mtn_ci', name: "MTN MoMo (Côte d'Ivoire)", country: 'CI', currency: 'XOF', otpRequired: false },
  { code: 'wave_ci', name: "Wave (Côte d'Ivoire)", country: 'CI', currency: 'XOF', otpRequired: false },
  { code: 'mtn_bj', name: 'MTN MoMo (Bénin)', country: 'BJ', currency: 'XOF', otpRequired: false },
  { code: 'tmoney_tg', name: 'Mixx by Yas / TMoney (Togo)', country: 'TG', currency: 'XOF', otpRequired: false },
];

function isSafeHttpsUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const SubscriptionCheckoutForm: React.FC<{
  onActivated?: () => void;
}> = ({ onActivated }) => {
  const { user, token } = useAuth();
  const {
    status,
    pendingCheckout,
    isAutoDetecting,
    autoActivatedNotice,
    startAnnualCheckout,
    verifyAnnualPayment,
    checkPaymentStatus,
    clearPendingCheckout,
    clearAutoActivatedNotice,
  } = useSubscription();

  const [saspayConfig, setSaspayConfig] = useState<SaspayConfigResponse | null>(null);
  const [country, setCountry] = useState('CM');
  const [network, setNetwork] = useState('mtn_cm');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.telephone || '');
  const [prepaymentOtp, setPrepaymentOtp] = useState('');
  const [postPushOtp, setPostPushOtp] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [showManualRef, setShowManualRef] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void fetchSaspayConfig(token).then((cfg) => {
      if (!active || !cfg) return;
      setSaspayConfig(cfg);
      if (cfg.networks.length > 0) {
        const firstForCountry = cfg.networks.find((n) => n.country === country) || cfg.networks[0];
        if (firstForCountry) {
          setCountry(firstForCountry.country);
          setNetwork(firstForCountry.code);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (user?.email && !email) setEmail(user.email);
    if (user?.telephone && !phone) setPhone(user.telephone);
  }, [user, email, phone]);

  useEffect(() => {
    if (status.plan === 'ANNUAL_PRO' && autoActivatedNotice) {
      setNotice(autoActivatedNotice);
    }
  }, [status.plan, autoActivatedNotice]);

  const countries = saspayConfig?.countries?.length ? saspayConfig.countries : DEFAULT_COUNTRIES;
  const allNetworks = saspayConfig?.networks?.length ? saspayConfig.networks : DEFAULT_NETWORKS;
  const countryNetworks = useMemo(() => {
    const filtered = allNetworks.filter((n) => n.country === country);
    return filtered.length > 0 ? filtered : allNetworks;
  }, [allNetworks, country]);

  const selectedNetworkObj = useMemo(
    () => countryNetworks.find((n) => n.code === network) || countryNetworks[0],
    [countryNetworks, network]
  );

  useEffect(() => {
    if (countryNetworks.length > 0 && !countryNetworks.some((n) => n.code === network)) {
      setNetwork(countryNetworks[0].code);
    }
  }, [countryNetworks, network]);

  const directSaspayUrl = isSafeHttpsUrl(status.paymentLinkUrl)
    ? status.paymentLinkUrl
    : FALLBACK_SASPAY_URL;

  const activeCheckoutUrl = isSafeHttpsUrl(pendingCheckout?.checkoutUrl)
    ? pendingCheckout.checkoutUrl
    : pendingCheckout?.mode === 'link'
    ? directSaspayUrl
    : null;

  const handleInitiateSoftpay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    clearAutoActivatedNotice();
    setIsSubmitting(true);
    try {
      const idempotencyKey = generateIdempotencyKey();
      const res = await startAnnualCheckout({
        provider: 'saspay',
        email: email.trim(),
        phone: phone.trim(),
        customerName: user?.nom || 'Administrateur',
        country,
        network: selectedNetworkObj?.code || network,
        otp: selectedNetworkObj?.otpRequired && prepaymentOtp.trim() ? prepaymentOtp.trim() : undefined,
        idempotencyKey,
      });
      if (!res.ok || !res.reference) {
        setError(res.error || 'Impossible de préparer le paiement SasPay Mobile Money.');
        return;
      }
      setNotice(
        res.message ||
          'Paiement SasPay Mobile Money initialisé. La détection automatique vérifie le statut SUCCESS.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDirectSaspayLinkClick = () => {
    if (!pendingCheckout && !isSubmitting) {
      void startAnnualCheckout({
        provider: 'saspay',
        email: email.trim(),
        phone: phone.trim(),
        customerName: user?.nom || 'Administrateur',
        country,
      });
    }
  };

  const handleConfirmPostPushOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !pendingCheckout?.gatewayTxId || !postPushOtp.trim()) return;
    setError(null);
    setIsVerifying(true);
    try {
      const res = await confirmSaspayOtp(token, pendingCheckout.gatewayTxId, postPushOtp.trim());
      if (!res.ok) {
        setError(res.error || 'Code OTP invalide.');
        return;
      }
      setPostPushOtp('');
      setNotice(res.message || 'Code OTP envoyé. Vérification du statut en cours...');
      await checkPaymentStatus(pendingCheckout.reference, pendingCheckout.gatewayTxId);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleRetrySoftpay = async () => {
    if (!token || !pendingCheckout?.gatewayTxId) return;
    setError(null);
    setIsRetrying(true);
    try {
      const res = await retrySaspayPayment(
        token,
        pendingCheckout.gatewayTxId,
        pendingCheckout.idempotencyKey
      );
      if (!res.ok) {
        setError(res.error || 'Impossible de relancer le paiement SasPay.');
        return;
      }
      setNotice('Demande Mobile Money relancée avec la même clé d’idempotence.');
    } finally {
      setIsRetrying(false);
    }
  };

  const handleManualCheckNow = async () => {
    if (!pendingCheckout) return;
    setError(null);
    setIsVerifying(true);
    try {
      const res = await checkPaymentStatus(pendingCheckout.reference, pendingCheckout.gatewayTxId);
      if (res.paid && res.activated) {
        setNotice('Paiement SasPay Mobile Money confirmé (SUCCESS) ! Abonnement activé.');
        onActivated?.();
      } else {
        setNotice(
          'Paiement en attente (PENDING). Dès réception du statut SUCCESS, l’abonnement sera activé automatiquement.'
        );
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerifyPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingCheckout) return;
    if (!status.gatewayConfigured && externalRef.trim().length < 6) {
      setError(
        'Veuillez saisir l’identifiant de transaction SasPay reçu après votre paiement Mobile Money (min. 6 caractères).'
      );
      return;
    }
    setError(null);
    setNotice(null);
    setIsVerifying(true);
    try {
      const res = await verifyAnnualPayment(
        pendingCheckout.reference,
        externalRef.trim() || undefined
      );
      if (!res.ok) {
        setError(res.error || 'Le paiement n’est pas encore au statut SUCCESS.');
        return;
      }
      setExternalRef('');
      setShowManualRef(false);
      setNotice('Abonnement Annuel Pro activé pour 12 mois via SasPay Mobile Money !');
      onActivated?.();
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-white flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <span>Offre Annuelle Pro · SasPay Mobile Money</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Opérations illimitées pendant 1 an. Règlement exclusif par Mobile Money via SasPay.
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-lg font-extrabold font-mono text-emerald-400 tabular-nums">
            {status.annualPrice.toLocaleString('fr-FR')} {status.currency}
          </div>
          <div className="text-[11px] text-slate-400">par an (facturation annuelle)</div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {!pendingCheckout ? (
        <form onSubmit={handleInitiateSoftpay} className="space-y-3">
          <div className="p-3 rounded-lg bg-slate-950 border border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-white min-w-0">
              <div className="font-semibold flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                <span>Lien officiel SasPay Mobile Money</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono truncate max-w-[260px] sm:max-w-xs">
                {directSaspayUrl}
              </div>
            </div>
            <a
              href={directSaspayUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleDirectSaspayLinkClick}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-200 text-slate-950 font-bold text-[11px] transition-colors shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Ouvrir et payer</span>
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Pays Mobile Money
              </label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.currency})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Opérateur Mobile Money SasPay
              </label>
              <select
                value={selectedNetworkObj?.code || network}
                onChange={(e) => setNetwork(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                {countryNetworks.map((n) => (
                  <option key={n.code} value={n.code}>
                    {n.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Téléphone Mobile Money *
              </label>
              <input
                type="tel"
                required={status.gatewayConfigured}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+237 6XX XX XX XX"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                E-mail de reçu
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="direction@entreprise.cm"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {selectedNetworkObj?.otpRequired && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Code OTP pré-paiement (requis par {selectedNetworkObj.name})
              </label>
              <input
                type="text"
                value={prepaymentOtp}
                onChange={(e) => setPrepaymentOtp(e.target.value)}
                placeholder="Code OTP généré via votre menu Mobile Money"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            <Smartphone className="w-4 h-4" />
            <span>
              {isSubmitting
                ? 'Initialisation SasPay Mobile Money...'
                : status.gatewayConfigured
                ? `Payer ${status.annualPrice.toLocaleString('fr-FR')} ${status.currency} par Mobile Money`
                : `Activer le suivi SasPay — ${status.annualPrice.toLocaleString('fr-FR')} ${status.currency} / an`}
            </span>
          </button>
        </form>
      ) : (
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Dossier de suivi :</span>
            <span className="font-mono font-bold text-white">{pendingCheckout.reference}</span>
          </div>

          <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/35 flex items-start gap-2.5 text-xs">
            <Radio className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-white">
              <div className="font-semibold">
                Vérification SasPay Mobile Money active (statut SUCCESS requis)
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {pendingCheckout.checkoutUrl
                  ? 'Cliquez sur le bouton ci-dessous pour finaliser le paiement sur la page SasPay Mobile Money. Votre abonnement sera activé automatiquement après confirmation.'
                  : status.gatewayConfigured || status.webhookConfigured
                  ? 'Confirmez la demande Mobile Money sur votre téléphone : dès réception du statut SUCCESS, votre abonnement Annuel Pro sera activé.'
                  : 'Réglez 25 000 FCFA sur SasPay Mobile Money puis saisissez votre ID de transaction ou patientez si le webhook est actif.'}
              </p>
            </div>
          </div>

          {activeCheckoutUrl && (
            <a
              href={activeCheckoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 bg-white hover:bg-slate-200 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Continuer sur SasPay Mobile Money</span>
            </a>
          )}

          {pendingCheckout.requiresOtpConfirmation && pendingCheckout.gatewayTxId && (
            <form onSubmit={handleConfirmPostPushOtp} className="space-y-2 pt-1">
              <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
                <span>Confirmer le code OTP reçu après la demande Mobile Money :</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={postPushOtp}
                  onChange={(e) => setPostPushOtp(e.target.value)}
                  placeholder="Code OTP"
                  className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={isVerifying}
                  className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg transition-colors shrink-0"
                >
                  Confirmer OTP
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleManualCheckNow}
              disabled={isVerifying || isAutoDetecting}
              className="flex-1 py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isVerifying || isAutoDetecting ? 'animate-spin' : ''}`}
              />
              <span>
                {isVerifying || isAutoDetecting
                  ? 'Vérification SasPay...'
                  : 'Vérifier le paiement'}
              </span>
            </button>

            {pendingCheckout.mode === 'softpay' && pendingCheckout.gatewayTxId && (
              <button
                type="button"
                onClick={handleRetrySoftpay}
                disabled={isRetrying}
                className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium rounded-lg flex items-center gap-1.5"
                title="Relancer la même transaction avec la clé d'idempotence"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                <span>Relancer</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                clearPendingCheckout();
                setExternalRef('');
                setShowManualRef(false);
              }}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-lg"
            >
              Annuler
            </button>
          </div>

          <div className="pt-2 border-t border-slate-800/80">
            {!showManualRef && status.gatewayConfigured ? (
              <button
                type="button"
                onClick={() => setShowManualRef(true)}
                className="text-[11px] text-slate-400 hover:text-white underline underline-offset-2"
              >
                Déjà payé ? Vérifier avec l’ID de transaction SasPay
              </button>
            ) : (
              <form onSubmit={handleVerifyPayment} className="space-y-2 pt-1">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Validation par ID de transaction SasPay{' '}
                  {status.gatewayConfigured ? '(optionnel)' : '*'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required={!status.gatewayConfigured}
                    value={externalRef}
                    onChange={(e) => setExternalRef(e.target.value)}
                    placeholder="Ex: pay_... ou SP-..."
                    className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={isVerifying}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-semibold rounded-lg transition-colors shrink-0"
                  >
                    Valider
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
        <span>
          SasPay Mobile Money uniquement · Validation serveur stricte sur statut SUCCESS ·{' '}
          {status.annualPrice.toLocaleString('fr-FR')} {status.currency}/an
        </span>
      </div>
    </div>
  );
};

export const SubscriptionModal: React.FC = () => {
  const {
    status,
    isUpgradeModalOpen,
    limitAlertReason,
    autoActivatedNotice,
    closeUpgradeModal,
  } = useSubscription();

  if (!isUpgradeModalOpen) return null;

  const isPro = status.plan === 'ANNUAL_PRO';
  const pct = Math.min(100, Math.round((status.operationsUsed / status.freeLimit) * 100));

  return (
    <div
      className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-modal-title"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden my-6">
        <div className="p-5 border-b border-slate-800 flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              Abonnement · SasPay Mobile Money
            </div>
            <h2 id="subscription-modal-title" className="text-base font-extrabold text-white mt-0.5">
              {isPro
                ? 'Abonnement Annuel Pro actif'
                : status.quotaExceeded
                ? 'Limite des 50 opérations gratuites atteinte'
                : 'Passez à l’abonnement Annuel Pro'}
            </h2>
          </div>
          <button
            type="button"
            onClick={closeUpgradeModal}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {isPro && autoActivatedNotice && (
            <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{autoActivatedNotice}</span>
            </div>
          )}

          {limitAlertReason && !isPro && (
            <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{limitAlertReason}</span>
            </div>
          )}

          {/* Quota Summary */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Formule actuelle</span>
              <span
                className={`font-bold ${isPro ? 'text-emerald-400' : 'text-amber-300'}`}
              >
                {isPro ? 'Annuel Pro (Illimité)' : 'Découverte Gratuit (50 ops)'}
              </span>
            </div>

            {!isPro ? (
              <>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Opérations utilisées</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {status.operationsUsed} / {status.freeLimit}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      status.quotaExceeded ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  {status.remainingFree > 0
                    ? `Il vous reste ${status.remainingFree} opération(s) gratuite(s) avant l’activation annuelle requise.`
                    : 'Quota gratuit épuisé. Activez l’abonnement annuel de 25 000 FCFA/an par SasPay Mobile Money.'}
                </p>
              </>
            ) : (
              <div className="text-xs text-emerald-300 flex items-center gap-2 pt-1">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Actif jusqu’au{' '}
                  {status.expiresAt
                    ? new Date(status.expiresAt).toLocaleDateString('fr-FR')
                    : 'renouvellement annuel'}
                  . Opérations effectuées : {status.operationsUsed}.
                </span>
              </div>
            )}
          </div>

          {!isPro && <SubscriptionCheckoutForm onActivated={closeUpgradeModal} />}
        </div>
      </div>
    </div>
  );
};
