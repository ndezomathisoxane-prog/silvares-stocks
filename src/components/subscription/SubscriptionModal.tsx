import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Lock,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { PaymentProvider, useSubscription } from '../../context/SubscriptionContext';
import { useAuth } from '../../context/AuthContext';

const PROVIDERS: { id: PaymentProvider; label: string; hint: string }[] = [
  { id: 'saspay', label: 'SasPay (Détection automatique & Lien officiel)', hint: 'Mobile Money & Carte bancaire' },
  { id: 'fedapay', label: 'FedaPay (Passerelle API)', hint: 'MTN, Orange, Moov, Visa' },
  { id: 'notchpay', label: 'NotchPay (Cameroun / CEMAC)', hint: 'Orange Money, MTN MoMo, Carte' },
  { id: 'paystack', label: 'Paystack', hint: 'Carte bancaire & Mobile Money' },
  { id: 'stripe', label: 'Stripe', hint: 'Carte bancaire internationale' },
];

const FALLBACK_SASPAY_URL = 'https://link.saspay.me/tgca56tziak';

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
  const { user } = useAuth();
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

  const [provider, setProvider] = useState<PaymentProvider>(status.defaultProvider || 'saspay');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.telephone || '');
  const [externalRef, setExternalRef] = useState('');
  const [showManualRef, setShowManualRef] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setProvider(status.defaultProvider || 'saspay');
  }, [status.defaultProvider]);

  useEffect(() => {
    if (user?.email && !email) setEmail(user.email);
    if (user?.telephone && !phone) setPhone(user.telephone);
  }, [user, email, phone]);

  useEffect(() => {
    if (status.plan === 'ANNUAL_PRO' && autoActivatedNotice) {
      setNotice(autoActivatedNotice);
    }
  }, [status.plan, autoActivatedNotice]);

  const directSaspayUrl = isSafeHttpsUrl(status.paymentLinkUrl)
    ? status.paymentLinkUrl
    : FALLBACK_SASPAY_URL;

  const activeCheckoutUrl = isSafeHttpsUrl(pendingCheckout?.checkoutUrl)
    ? pendingCheckout.checkoutUrl
    : pendingCheckout?.provider === 'saspay'
    ? directSaspayUrl
    : null;

  const handleInitiateCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    clearAutoActivatedNotice();
    setIsSubmitting(true);
    try {
      const res = await startAnnualCheckout({
        provider,
        email: email.trim(),
        phone: phone.trim(),
        customerName: user?.nom || 'Administrateur',
      });
      if (!res.ok || !res.reference) {
        setError(res.error || 'Impossible de préparer le paiement.');
        return;
      }
      setNotice(
        res.message ||
          'Session de paiement prête. Ouvrez SasPay pour régler 25 000 FCFA : la détection est automatique.'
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
      });
    }
  };

  const handleManualCheckNow = async () => {
    if (!pendingCheckout) return;
    setError(null);
    setIsVerifying(true);
    try {
      const res = await checkPaymentStatus(pendingCheckout.reference);
      if (res.paid && res.activated) {
        setNotice('Paiement SasPay détecté ! Abonnement Annuel Pro activé automatiquement.');
        onActivated?.();
      } else {
        setNotice(
          'Paiement SasPay pas encore reçu par le serveur. La détection automatique continue toutes les 4 secondes.'
        );
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerifyPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingCheckout) return;
    const isLinkWithoutGateway =
      pendingCheckout.provider === 'saspay' && !status.gatewayConfigured;
    if (isLinkWithoutGateway && externalRef.trim().length < 6) {
      setError(
        'Veuillez saisir la référence de transaction reçue après votre paiement SasPay (min. 6 caractères).'
      );
      return;
    }
    setError(null);
    setNotice(null);
    setIsVerifying(true);
    try {
      const res = await verifyAnnualPayment(
        pendingCheckout.reference,
        pendingCheckout.provider === 'saspay' ? externalRef.trim() || undefined : undefined
      );
      if (!res.ok) {
        setError(res.error || 'Le paiement n’est pas encore confirmé.');
        return;
      }
      setExternalRef('');
      setShowManualRef(false);
      setNotice('Abonnement Annuel Pro activé pour 12 mois. Opérations illimitées débloquées !');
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
            <span>Offre Annuelle Pro · Opérations illimitées</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Après les 50 opérations gratuites : ventes, stocks, achats et dépenses illimités pendant 1 an.
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-lg font-extrabold font-mono text-emerald-400 tabular-nums">
            {status.annualPrice.toLocaleString('fr-FR')} {status.currency}
          </div>
          <div className="text-[11px] text-slate-400">par an (facturation annuelle)</div>
        </div>
      </div>

      {provider !== 'saspay' && !status.gatewayConfigured && (
        <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
          <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Passerelle API en mode aperçu :</span> pour cette passerelle, ajoutez{' '}
            <code className="px-1 py-0.5 rounded bg-slate-900 font-mono text-amber-300">
              PAYMENT_SECRET_KEY
            </code>{' '}
            dans Settings &rarr; Secrets, ou utilisez directement <span className="font-semibold">SasPay</span> ci-dessous.
          </div>
        </div>
      )}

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
        <form onSubmit={handleInitiateCheckout} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Moyen de paiement
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as PaymentProvider)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} — {p.hint}
                </option>
              ))}
            </select>
          </div>

          {provider === 'saspay' && (
            <div className="p-3 rounded-lg bg-slate-950 border border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-white min-w-0">
                <div className="font-semibold flex items-center gap-1.5">
                  <span>Lien de paiement SasPay officiel</span>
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
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                E-mail de facturation {provider !== 'saspay' ? '*' : '(optionnel)'}
              </label>
              <input
                type="email"
                required={provider !== 'saspay'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="direction@entreprise.cm"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Téléphone Mobile Money
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+237 6XX XX XX XX"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            <CreditCard className="w-4 h-4" />
            <span>
              {isSubmitting
                ? 'Préparation du suivi SasPay...'
                : provider === 'saspay'
                ? `Activer le suivi et payer ${status.annualPrice.toLocaleString('fr-FR')} ${status.currency} / an`
                : `Souscrire — ${status.annualPrice.toLocaleString('fr-FR')} ${status.currency} / an`}
            </span>
          </button>
        </form>
      ) : (
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Dossier de suivi :</span>
            <span className="font-mono font-bold text-white">{pendingCheckout.reference}</span>
          </div>

          {/* Automatic detection live indicator */}
          <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/35 flex items-start gap-2.5 text-xs">
            <Radio className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-white">
              <div className="font-semibold">
                Détection automatique du paiement SasPay active
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {status.gatewayConfigured || status.webhookConfigured
                  ? 'Effectuez le règlement de 25 000 FCFA sur SasPay : dès confirmation, votre abonnement Annuel Pro sera activé automatiquement sans action supplémentaire.'
                  : 'Ouvrez SasPay pour payer 25 000 FCFA. Pour une détection 100 % automatique côté serveur, configurez PAYMENT_SECRET_KEY ou SASPAY_WEBHOOK_SECRET dans Settings -> Secrets (sinon utilisez la saisie de référence ci-dessous).'}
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
              <span>Payer 25 000 FCFA sur SasPay</span>
            </a>
          )}

          <div className="flex items-center gap-2">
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
                  ? 'Détection en cours...'
                  : 'Vérifier automatiquement maintenant'}
              </span>
            </button>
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

          {/* Secondary manual reference fallback */}
          {pendingCheckout.provider === 'saspay' && (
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
                    Validation par référence de transaction SasPay{' '}
                    {status.gatewayConfigured ? '(optionnel)' : '*'}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required={!status.gatewayConfigured}
                      value={externalRef}
                      onChange={(e) => setExternalRef(e.target.value)}
                      placeholder="Ex: SP-20261207-8891"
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
          )}
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
        <span>
          Détection &amp; validation serveur · Montant fixe {status.annualPrice.toLocaleString('fr-FR')} {status.currency}/an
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
              Gestion de l’abonnement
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
                    : 'Quota gratuit épuisé. Activez l’abonnement annuel de 25 000 FCFA/an pour débloquer immédiatement toutes les opérations.'}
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
