import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Copy,
  EyeOff,
  Headphones,
  PackageMinus,
  RefreshCw,
  Tag,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DexieVenteRow, SyncAlertStatut, SyncAlertType } from '../../db/boutiqueDb';
import { useDexieSyncState } from '../../hooks/useDexieSyncState';

export const SyncAlertsScreen: React.FC = () => {
  const {
    formatMoney,
    boutiques,
    organization,
    retryErrorSale,
    updateSyncAlertStatus,
    syncPendingOfflineData,
    syncRuntime,
  } = useApp();
  const { alertes, errorSales } = useDexieSyncState();

  const [typeFilter, setTypeFilter] = useState<'ALL' | SyncAlertType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SyncAlertStatut>('ALL');
  const [retryingSaleId, setRetryingSaleId] = useState<string | null>(null);
  const [supportSale, setSupportSale] = useState<DexieVenteRow | null>(null);
  const [copiedSupport, setCopiedSupport] = useState(false);

  const filteredAlerts = useMemo(() => {
    return alertes.filter((a) => {
      if (typeFilter !== 'ALL' && a.type !== typeFilter) return false;
      if (statusFilter !== 'ALL' && a.statut !== statusFilter) return false;
      return true;
    });
  }, [alertes, typeFilter, statusFilter]);

  const newAlertsCount = alertes.filter((a) => a.statut === 'NOUVELLE').length;
  const stockAlertsCount = alertes.filter((a) => a.type === 'ECART_STOCK' && a.statut === 'NOUVELLE').length;
  const priceAlertsCount = alertes.filter((a) => a.type === 'ECART_PRIX' && a.statut === 'NOUVELLE').length;

  const handleRetrySale = async (saleId: string) => {
    setRetryingSaleId(saleId);
    try {
      await retryErrorSale(saleId);
    } finally {
      setRetryingSaleId(null);
    }
  };

  const buildSupportDiagnostic = (sale: DexieVenteRow): string => {
    const bName = boutiques.find((b) => b.id === sale.boutique_id)?.name || sale.boutique_id;
    return [
      `Organisation: ${organization.tradeName} (${organization.id})`,
      `Vente ID (UUID): ${sale.id}`,
      `Ticket: ${sale.ticket_number}`,
      `Boutique: ${bName}`,
      `Vendeur: ${sale.vendeur_nom}`,
      `Date création: ${sale.created_at}`,
      `Total: ${formatMoney(sale.total)}`,
      `Erreur serveur: ${sale.error_message || 'Erreur de validation'}`,
    ].join('\n');
  };

  const handleCopySupportDiagnostic = async () => {
    if (!supportSale) return;
    try {
      await navigator.clipboard.writeText(buildSupportDiagnostic(supportSale));
      setCopiedSupport(true);
      window.setTimeout(() => setCopiedSupport(false), 2500);
    } catch {
      setCopiedSupport(false);
    }
  };

  const typeBadge = (type: SyncAlertType) => {
    switch (type) {
      case 'ECART_STOCK':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold">
            <PackageMinus className="w-3 h-3" />
            Écart de stock
          </span>
        );
      case 'ECART_PRIX':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-semibold">
            <Tag className="w-3 h-3" />
            Écart de prix
          </span>
        );
      case 'ERREUR_VALIDATION':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-semibold">
            <AlertOctagon className="w-3 h-3" />
            Erreur validation
          </span>
        );
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            Alertes de Synchronisation &amp; Conflits
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Supervision gérant/direction : écarts de stock hors ligne, changements de prix catalogue et ventes à corriger.
          </p>
        </div>

        <button
          type="button"
          disabled={syncRuntime.isSyncInProgress}
          onClick={() => void syncPendingOfflineData({ forceIgnoreBackoff: true })}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncRuntime.isSyncInProgress ? 'animate-spin' : ''}`} />
          <span>Synchroniser maintenant</span>
        </button>
      </div>

      {/* Cartes KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Alertes actives</div>
          <div className="text-2xl font-bold font-mono text-white mt-1 tabular-nums">
            {newAlertsCount}
          </div>
        </div>
        <div className="bg-slate-900 border border-amber-500/20 rounded-xl p-4">
          <div className="text-xs text-amber-300/80">Écarts de stock</div>
          <div className="text-2xl font-bold font-mono text-amber-400 mt-1 tabular-nums">
            {stockAlertsCount}
          </div>
        </div>
        <div className="bg-slate-900 border border-sky-500/20 rounded-xl p-4">
          <div className="text-xs text-sky-300/80">Écarts de prix</div>
          <div className="text-2xl font-bold font-mono text-sky-400 mt-1 tabular-nums">
            {priceAlertsCount}
          </div>
        </div>
        <div className="bg-slate-900 border border-rose-500/20 rounded-xl p-4">
          <div className="text-xs text-rose-300/80">Ventes à corriger</div>
          <div className="text-2xl font-bold font-mono text-rose-400 mt-1 tabular-nums">
            {errorSales.length}
          </div>
        </div>
      </div>

      {/* Liste "À corriger" : ventes refusées par le serveur (jamais supprimées) */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertOctagon className="w-4 h-4 text-rose-400" />
            <div>
              <h3 className="text-sm font-bold text-white">À corriger — Ventes refusées</h3>
              <p className="text-[11px] text-slate-400">
                Ces tickets restent conservés localement sans perte de données. Réessayez l&apos;envoi ou contactez le support.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 font-mono text-xs font-bold">
            {errorSales.length}
          </span>
        </div>

        {errorSales.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-400">
            Aucune vente refusée en erreur. Tous les tickets encaissés sont valides.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {errorSales.map((sale) => {
              const bName = boutiques.find((b) => b.id === sale.boutique_id)?.name || sale.boutique_id;
              return (
                <div
                  key={sale.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-white">
                        {sale.ticket_number}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        · {bName} · {sale.vendeur_nom}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-400 font-semibold">
                        {formatMoney(sale.total)}
                      </span>
                    </div>
                    <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-1.5">
                      {sale.error_message || 'Validation serveur refusée'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      UUID : {sale.id} · {new Date(sale.created_at).toLocaleString('fr-FR')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={retryingSaleId === sale.id}
                      onClick={() => void handleRetrySale(sale.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition-colors"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${retryingSaleId === sale.id ? 'animate-spin' : ''}`}
                      />
                      <span>Réessayer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSupportSale(sale);
                        setCopiedSupport(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                    >
                      <Headphones className="w-3.5 h-3.5 text-amber-400" />
                      <span>Contacter le support</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Journal des alertes_sync */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">Alertes de synchronisation (`alertes_sync`)</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | SyncAlertType)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="ALL">Tous types</option>
              <option value="ECART_STOCK">Écart de stock</option>
              <option value="ECART_PRIX">Écart de prix</option>
              <option value="ERREUR_VALIDATION">Erreur de validation</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | SyncAlertStatut)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="ALL">Tous statuts</option>
              <option value="NOUVELLE">Nouvelles</option>
              <option value="RESOLUE">Résolues</option>
              <option value="IGNOREE">Ignorées</option>
            </select>
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-400">
            Aucune alerte correspondant aux filtres sélectionnés.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {typeBadge(alert.type)}
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        alert.statut === 'NOUVELLE'
                          ? 'bg-rose-500/20 text-rose-300'
                          : alert.statut === 'RESOLUE'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {alert.statut === 'NOUVELLE'
                        ? 'Nouvelle'
                        : alert.statut === 'RESOLUE'
                        ? 'Résolue'
                        : 'Ignorée'}
                    </span>
                    {alert.vente_ticket && (
                      <span className="text-[11px] font-mono text-slate-300">
                        Ticket {alert.vente_ticket}
                      </span>
                    )}
                    {alert.produit_nom && (
                      <span className="text-[11px] font-semibold text-white">
                        · {alert.produit_nom}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{alert.message}</p>
                  <div className="text-[10px] font-mono text-slate-500">
                    {new Date(alert.date).toLocaleString('fr-FR')}
                  </div>
                </div>

                {alert.statut === 'NOUVELLE' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void updateSyncAlertStatus(alert.id, 'RESOLUE')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Résolue</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateSyncAlertStatus(alert.id, 'IGNOREE')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-medium transition-colors"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ignorer</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modale Support Technique */}
      {supportSale && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Headphones className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Contacter le support technique</h3>
                  <p className="text-[11px] text-slate-400">
                    Transmettez ce diagnostic complet pour débloquer le ticket {supportSale.ticket_number}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSupportSale(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-all">
              {buildSupportDiagnostic(supportSale)}
            </pre>

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">
                Support : {organization.email || 'support@silvares-stocks.com'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopySupportDiagnostic()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedSupport ? 'Copié !' : 'Copier le diagnostic'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSupportSale(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
