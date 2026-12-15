import React from 'react';
import {
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useSubscription } from '../../context/SubscriptionContext';
import { SubscriptionCheckoutForm } from '../subscription/SubscriptionModal';

export const SubscriptionPanel: React.FC = () => {
  const { status, isLoading, refreshStatus, autoActivatedNotice } = useSubscription();

  const isPro = status.plan === 'ANNUAL_PRO';
  const usagePct = Math.min(100, Math.round((status.operationsUsed / status.freeLimit) * 100));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left column: Current plan & quota meter */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <span>Statut de votre Abonnement</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                50 premières opérations gratuites, puis 25 000 FCFA/an par SasPay Mobile Money.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshStatus()}
              disabled={isLoading}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
              title="Actualiser le quota"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Formule</span>
              <span
                className={`text-xs font-extrabold uppercase tracking-wide ${
                  isPro ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {isPro ? 'Annuel Pro (Illimité)' : 'Gratuit (50 opérations)'}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Opérations comptabilisées</span>
              <span className="font-mono font-bold text-white tabular-nums">
                {isPro
                  ? `${status.operationsUsed} (illimité)`
                  : `${status.operationsUsed} / ${status.freeLimit}`}
              </span>
            </div>

            {!isPro && (
              <>
                <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      status.quotaExceeded ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${usagePct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Restant gratuit : {status.remainingFree} op(s)</span>
                  <span className="font-mono">{usagePct}%</span>
                </div>
              </>
            )}

            {isPro && (
              <div className="pt-2 border-t border-slate-800 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Activé le :</span>
                  <span className="font-mono text-slate-200">
                    {status.activatedAt
                      ? new Date(status.activatedAt).toLocaleDateString('fr-FR')
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Expire le :</span>
                  <span className="font-mono text-emerald-400 font-semibold">
                    {status.expiresAt
                      ? new Date(status.expiresAt).toLocaleDateString('fr-FR')
                      : '—'}
                  </span>
                </div>
                {status.lastPaymentRef && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Référence paiement :</span>
                    <span className="font-mono text-slate-300">{status.lastPaymentRef}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2 text-xs text-slate-300">
            <div className="font-semibold text-white">Opérations incluses dans le suivi :</div>
            <ul className="space-y-1.5 text-[11px] text-slate-400">
              <li className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Ventes caisse POS et retours clients</span>
              </li>
              <li className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Création de produits, ajustements et transferts de stock</span>
              </li>
              <li className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Bons de commande, réceptions fournisseurs et dépenses</span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Right column: Upgrade / Plan details */}
      <div className="lg:col-span-7">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
          {isPro ? (
            <div className="space-y-4">
              {autoActivatedNotice && (
                <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{autoActivatedNotice}</span>
                </div>
              )}
              <div className="p-5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Votre licence Annuelle Pro est active
                  </h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    Toutes les opérations de votre organisation (caisse POS, multi-boutiques,
                    mouvements de stock, achats et dépenses) sont débloquées sans plafond pendant 1 an.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400">Tarif annuel</div>
                  <div className="text-base font-extrabold font-mono text-white mt-1">
                    {status.annualPrice.toLocaleString('fr-FR')} {status.currency} / an
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400">Passerelle Mobile Money</div>
                  <div className="text-xs font-semibold text-emerald-400 mt-1 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {status.lastPaymentProvider === 'saspay'
                        ? 'SasPay Mobile Money vérifié (SUCCESS)'
                        : status.gatewayConfigured
                        ? 'SasPay API active'
                        : 'Validation SasPay active'}
                    </span>
                  </div>
                  {(status.lastChargedAmount || status.lastNetAmount) && (
                    <div className="text-[11px] font-mono text-slate-400 mt-1">
                      Débité : {status.lastChargedAmount || '—'} · Net : {status.lastNetAmount || '—'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="pb-3 border-b border-slate-800 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <span>Activer l’abonnement Annuel Pro (25 000 FCFA / an)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Débloquez les opérations illimitées dès maintenant ou à l’issue de vos 50 opérations gratuites.
                  </p>
                </div>
              </div>

              <SubscriptionCheckoutForm />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
