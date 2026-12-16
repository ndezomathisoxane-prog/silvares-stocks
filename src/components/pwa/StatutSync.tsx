import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useDexieSyncState } from '../../hooks/useDexieSyncState';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

function formatSyncTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export const StatutSync: React.FC = () => {
  const { syncRuntime, syncPendingOfflineData, setActiveTab, canAccessTab } = useApp();
  const { ventesEnAttenteCount, ventesErreurCount, unsyncedTotalCount } = useDexieSyncState();
  const browserOnline = useOnlineStatus();

  const isReallyOnline = browserOnline && syncRuntime.serverReachable;
  const formattedTime = formatSyncTime(syncRuntime.lastSyncedAt);
  const hasError = Boolean(syncRuntime.lastSyncError) && !syncRuntime.isSyncInProgress;

  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      {/* Pastille En ligne / Hors ligne (navigator.onLine + test réel Firestore) */}
      <div
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
          isReallyOnline
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
        }`}
        title={
          isReallyOnline
            ? 'Connexion réseau et accès serveur Cloud actifs'
            : 'Hors ligne ou serveur inaccessible — les ventes restent enregistrées en local'
        }
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isReallyOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
          }`}
        />
        {isReallyOnline ? (
          <Wifi className="w-3 h-3 hidden sm:inline shrink-0" />
        ) : (
          <WifiOff className="w-3 h-3 hidden sm:inline shrink-0" />
        )}
        <span>{isReallyOnline ? 'En ligne' : 'Hors ligne'}</span>
      </div>

      {/* Compteur en temps réel des ventes non synchronisées */}
      {unsyncedTotalCount > 0 && (
        <button
          type="button"
          onClick={() => {
            if (ventesErreurCount > 0 && canAccessTab('alerts')) {
              setActiveTab('alerts');
            } else {
              void syncPendingOfflineData({ forceIgnoreBackoff: true });
            }
          }}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap transition-colors ${
            ventesErreurCount > 0
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
          }`}
          title={`${ventesEnAttenteCount} en attente, ${ventesErreurCount} en erreur`}
        >
          <span className="font-mono tabular-nums">{unsyncedTotalCount}</span>
          <span className="hidden md:inline">
            vente{unsyncedTotalCount > 1 ? 's' : ''} non synchronisée{unsyncedTotalCount > 1 ? 's' : ''}
          </span>
        </button>
      )}

      {/* État de la synchronisation + bouton Réessayer si erreur */}
      <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] whitespace-nowrap">
        {syncRuntime.isSyncInProgress ? (
          <span className="flex items-center gap-1.5 text-emerald-300 font-medium">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Synchronisation en cours...</span>
          </span>
        ) : hasError ? (
          <div className="flex items-center gap-2 text-rose-300">
            <span className="font-medium">Erreur de synchronisation</span>
            <button
              type="button"
              onClick={() => void syncPendingOfflineData({ forceIgnoreBackoff: true })}
              className="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-[10px] font-bold text-rose-200 transition-colors"
            >
              Réessayer
            </button>
          </div>
        ) : formattedTime ? (
          <span className="text-slate-400 font-medium">Synchronisé à {formattedTime}</span>
        ) : (
          <span className="text-slate-500 font-medium">Prêt à synchroniser</span>
        )}
      </div>

      {/* Bouton manuel "Synchroniser maintenant" */}
      <button
        type="button"
        disabled={syncRuntime.isSyncInProgress || !browserOnline}
        onClick={() => void syncPendingOfflineData({ forceIgnoreBackoff: true })}
        title="Synchroniser maintenant"
        aria-label="Synchroniser maintenant"
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed border border-slate-700 text-[11px] font-semibold text-slate-200 transition-colors whitespace-nowrap"
      >
        <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${syncRuntime.isSyncInProgress ? 'animate-spin' : ''}`} />
        <span className="hidden xl:inline">Synchroniser maintenant</span>
      </button>
    </div>
  );
};

export const StatutSyncBanners: React.FC = () => {
  const { syncRuntime, syncPendingOfflineData, setActiveTab, canAccessTab } = useApp();
  const { hasPendingOver24h, ventesEnAttenteCount, ventesErreurCount } = useDexieSyncState();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const lastShownCycleRef = useRef<number>(syncRuntime.lastSuccessfulCycleAtMs);

  // Toast de confirmation après une synchro réussie
  useEffect(() => {
    if (
      syncRuntime.lastSuccessfulCycleAtMs > 0 &&
      syncRuntime.lastSuccessfulCycleAtMs !== lastShownCycleRef.current
    ) {
      lastShownCycleRef.current = syncRuntime.lastSuccessfulCycleAtMs;
      const count = syncRuntime.lastSyncedSalesCount;
      const msg =
        count > 0
          ? `Synchronisation réussie (${count} vente${count > 1 ? 's' : ''} envoyée${count > 1 ? 's' : ''}).`
          : 'Synchronisation serveur à jour.';
      setToastMessage(msg);
      const timer = window.setTimeout(() => setToastMessage(null), 4000);
      return () => window.clearTimeout(timer);
    }
  }, [syncRuntime.lastSuccessfulCycleAtMs, syncRuntime.lastSyncedSalesCount]);

  return (
    <>
      {/* Barre de progression lors du premier téléchargement complet */}
      {syncRuntime.isInitialDownload && syncRuntime.isSyncInProgress && (
        <div className="no-print bg-slate-900 border-b border-emerald-500/30 px-4 sm:px-6 lg:px-8 py-2">
          <div className="max-w-7xl mx-auto space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-emerald-300 font-semibold flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {syncRuntime.progressLabel || 'Premier téléchargement des données...'}
              </span>
              <span className="font-mono text-emerald-400 font-bold">
                {syncRuntime.progressPercent}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(5, syncRuntime.progressPercent))}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Bannière orange si des ventes sont en attente depuis plus de 24 h */}
      {hasPendingOver24h && (
        <div
          role="alert"
          className="no-print bg-amber-500/15 border-b border-amber-500/40 px-4 sm:px-6 lg:px-8 py-2.5 text-xs text-amber-200"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong className="text-amber-300">Attention :</strong> {ventesEnAttenteCount} vente
                {ventesEnAttenteCount > 1 ? 's' : ''} en attente de synchronisation depuis plus de 24 heures.
                Connectez l&apos;appareil au réseau pour éviter tout écart de caisse.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void syncPendingOfflineData({ forceIgnoreBackoff: true })}
              className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition-colors shrink-0"
            >
              Synchroniser maintenant
            </button>
          </div>
        </div>
      )}

      {/* Bannière discrète si des ventes sont en erreur de validation */}
      {ventesErreurCount > 0 && canAccessTab('alerts') && (
        <div
          role="alert"
          className="no-print bg-rose-950/50 border-b border-rose-500/40 px-4 sm:px-6 lg:px-8 py-2 text-xs text-rose-200"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                {ventesErreurCount} vente{ventesErreurCount > 1 ? 's' : ''} en erreur à corriger avant synchronisation.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-semibold transition-colors"
            >
              Voir les ventes à corriger
            </button>
          </div>
        </div>
      )}

      {/* Toast de confirmation après une synchro réussie */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 right-4 z-50 flex items-center gap-2.5 rounded-xl bg-slate-900 border border-emerald-500/40 px-4 py-2.5 text-xs font-semibold text-emerald-300 shadow-2xl"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-1"
            aria-label="Fermer la notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
