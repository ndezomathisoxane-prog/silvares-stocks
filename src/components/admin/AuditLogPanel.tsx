import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { AuditActionType, AuditLogEntry, AuditSeverity } from '../../types';
import {
  ShieldAlert,
  Search,
  Download,
  RotateCcw,
  Tag,
  Package,
  ClipboardCheck,
  Wallet,
  Receipt,
  UserCog,
  Trash2,
} from 'lucide-react';

const ACTION_TYPE_LABELS: Record<AuditActionType, string> = {
  SALE_RETURN: 'Annulation / Retour vente',
  PRICE_CHANGE: 'Modification de prix',
  STOCK_ADJUSTMENT: 'Ajustement / Transfert stock',
  INVENTORY_REGULARIZATION: 'Régularisation inventaire',
  SHIFT_CLOSURE_DISCREPANCY: 'Clôture & Écart caisse',
  EXPENSE_MODERATION: 'Modération dépense',
  USER_ROLE_ACCESS: 'Rôles & Accès utilisateurs',
  PRODUCT_DELETE: 'Suppression produit',
  SETTLEMENT_RECORDED: 'Règlement client / fournisseur',
  COMMERCIAL_DOCUMENT: 'Pièce gestion commerciale',
};

const SEVERITY_CONFIG: Record<
  AuditSeverity,
  { label: string; badgeClass: string; dotClass: string }
> = {
  CRITICAL: {
    label: 'Critique',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    dotClass: 'bg-rose-400',
  },
  WARNING: {
    label: 'Sensible',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    dotClass: 'bg-amber-400',
  },
  INFO: {
    label: 'Normal',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    dotClass: 'bg-emerald-400',
  },
};

const getActionIcon = (type: AuditActionType) => {
  switch (type) {
    case 'SALE_RETURN':
      return RotateCcw;
    case 'PRICE_CHANGE':
      return Tag;
    case 'STOCK_ADJUSTMENT':
      return Package;
    case 'INVENTORY_REGULARIZATION':
      return ClipboardCheck;
    case 'SHIFT_CLOSURE_DISCREPANCY':
      return Wallet;
    case 'EXPENSE_MODERATION':
      return Receipt;
    case 'USER_ROLE_ACCESS':
      return UserCog;
    case 'PRODUCT_DELETE':
      return Trash2;
    case 'SETTLEMENT_RECORDED':
      return Wallet;
    case 'COMMERCIAL_DOCUMENT':
      return Receipt;
  }
};

export const AuditLogPanel: React.FC = () => {
  const { auditLogs, users, currentUser, formatMoney, boutiques } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | AuditActionType>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | AuditSeverity>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');

  const scopedLogs = useMemo(() => {
    if (
      currentUser.role === 'GERANT' &&
      currentUser.boutiqueId &&
      currentUser.boutiqueId !== 'all'
    ) {
      return auditLogs.filter(
        (log) => !log.boutiqueId || log.boutiqueId === currentUser.boutiqueId
      );
    }
    return auditLogs;
  }, [auditLogs, currentUser.role, currentUser.boutiqueId]);

  const actorOptions = useMemo(() => {
    const map = new Map<string, string>();
    users.forEach((u) => map.set(u.id, u.name));
    scopedLogs.forEach((l) => {
      if (l.actorId && l.actorName) map.set(l.actorId, l.actorName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [users, scopedLogs]);

  const filteredLogs = useMemo(() => {
    const now = Date.now();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const q = searchQuery.trim().toLowerCase();

    return scopedLogs.filter((log) => {
      if (actionFilter !== 'all' && log.actionType !== actionFilter) return false;
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (actorFilter !== 'all' && log.actorId !== actorFilter) return false;

      if (periodFilter !== 'all') {
        const ts = new Date(log.timestamp).getTime();
        if (periodFilter === 'today' && ts < todayStart.getTime()) return false;
        if (periodFilter === '7d' && now - ts > 7 * 86400 * 1000) return false;
        if (periodFilter === '30d' && now - ts > 30 * 86400 * 1000) return false;
      }

      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.targetLabel.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        (log.reason || '').toLowerCase().includes(q) ||
        (log.beforeValue || '').toLowerCase().includes(q) ||
        (log.afterValue || '').toLowerCase().includes(q) ||
        (log.boutiqueName || '').toLowerCase().includes(q)
      );
    });
  }, [scopedLogs, searchQuery, actionFilter, severityFilter, actorFilter, periodFilter]);

  const stats = useMemo(() => {
    const saleReturns = scopedLogs.filter((l) => l.actionType === 'SALE_RETURN');
    const saleReturnsAmount = saleReturns.reduce(
      (sum, l) => sum + Math.abs(l.financialImpact || 0),
      0
    );
    const priceChanges = scopedLogs.filter((l) => l.actionType === 'PRICE_CHANGE').length;
    const stockAdjustments = scopedLogs.filter(
      (l) =>
        l.actionType === 'STOCK_ADJUSTMENT' ||
        l.actionType === 'INVENTORY_REGULARIZATION'
    ).length;
    const criticalCount = scopedLogs.filter((l) => l.severity === 'CRITICAL').length;
    return {
      total: scopedLogs.length,
      saleReturnsCount: saleReturns.length,
      saleReturnsAmount,
      priceChanges,
      stockAdjustments,
      criticalCount,
    };
  }, [scopedLogs]);

  const handleExportCsv = () => {
    const escapeCsv = (val: string | number | undefined) => {
      const str = String(val ?? '');
      if (str.includes(';') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'Date',
      'Heure',
      'Opérateur',
      'Rôle',
      'Type Action',
      'Gravité',
      'Cible',
      'Site',
      'Résumé',
      'Avant',
      'Après',
      'Impact Financier',
      'Motif',
    ];

    const rows = filteredLogs.map((log: AuditLogEntry) => {
      const d = new Date(log.timestamp);
      return [
        d.toLocaleDateString('fr-FR'),
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        log.actorName,
        log.actorRole,
        ACTION_TYPE_LABELS[log.actionType],
        SEVERITY_CONFIG[log.severity].label,
        log.targetLabel,
        log.boutiqueName || 'Réseau / Global',
        log.summary,
        log.beforeValue || '',
        log.afterValue || '',
        log.financialImpact !== undefined ? log.financialImpact : '',
        log.reason || '',
      ]
        .map(escapeCsv)
        .join(';');
    });

    const csvContent = `\uFEFF${headers.join(';')}\n${rows.join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `journal-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-rose-500/15 border border-rose-500/30 rounded-lg text-rose-400 shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
              <span>Journal d&apos;Audit Anti-Fraude &amp; Contrôle des Écarts</span>
              <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-mono text-emerald-400">
                Traçabilité horodatée
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Qui a fait quoi et quand : annulations de ventes, modifications de prix, ajustements de stock, rectifications d&apos;inventaire et écarts de caisse.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredLogs.length === 0}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors disabled:opacity-40 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-emerald-400" />
          <span>Exporter CSV ({filteredLogs.length})</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-slate-950/50 border-b border-slate-800">
        <div className="p-3 bg-slate-900 border border-slate-800 rounded-lg">
          <div className="text-[11px] text-slate-400">Événements tracés</div>
          <div className="text-base font-bold font-mono text-white tabular-nums mt-0.5">
            {stats.total}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {currentUser.role === 'GERANT' && currentUser.boutiqueId !== 'all'
              ? `Périmètre : ${boutiques.find((b) => b.id === currentUser.boutiqueId)?.name || 'Boutique'}`
              : 'Périmètre : Tout le réseau'}
          </div>
        </div>

        <div className="p-3 bg-slate-900 border border-slate-800 rounded-lg">
          <div className="text-[11px] text-slate-400">Annulations / Retours caisse</div>
          <div className="text-base font-bold font-mono text-rose-400 tabular-nums mt-0.5">
            {stats.saleReturnsCount} ({formatMoney(stats.saleReturnsAmount)})
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Tickets annulés ou retournés</div>
        </div>

        <div className="p-3 bg-slate-900 border border-slate-800 rounded-lg">
          <div className="text-[11px] text-slate-400">Modifications de prix</div>
          <div className="text-base font-bold font-mono text-amber-400 tabular-nums mt-0.5">
            {stats.priceChanges}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Prix de vente &amp; coûts d&apos;achat</div>
        </div>

        <div className="p-3 bg-slate-900 border border-slate-800 rounded-lg">
          <div className="text-[11px] text-slate-400">Alertes critiques &amp; Stock</div>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-base font-bold font-mono text-rose-400 tabular-nums">
              {stats.criticalCount}
            </span>
            <span className="text-[11px] text-slate-400">
              critiques · {stats.stockAdjustments} ajust. stock
            </span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Surveillance anti-fraude active</div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="p-4 border-b border-slate-800 flex flex-wrap items-center gap-2.5 bg-slate-950/30">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher par auteur, produit, ticket, référence ou motif..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as 'all' | AuditActionType)}
          className="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
        >
          <option value="all">Toutes les actions</option>
          <option value="SALE_RETURN">Annulation / Retour vente</option>
          <option value="PRICE_CHANGE">Modification de prix</option>
          <option value="STOCK_ADJUSTMENT">Ajustement / Transfert stock</option>
          <option value="INVENTORY_REGULARIZATION">Régularisation inventaire</option>
          <option value="SHIFT_CLOSURE_DISCREPANCY">Clôture &amp; Écart caisse</option>
          <option value="EXPENSE_MODERATION">Modération dépense</option>
          <option value="USER_ROLE_ACCESS">Rôles &amp; Accès utilisateurs</option>
          <option value="PRODUCT_DELETE">Suppression produit</option>
          <option value="SETTLEMENT_RECORDED">Règlement client / fournisseur</option>
          <option value="COMMERCIAL_DOCUMENT">Pièce gestion commerciale</option>
        </select>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as 'all' | AuditSeverity)}
          className="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
        >
          <option value="all">Toute gravité</option>
          <option value="CRITICAL">Critique uniquement</option>
          <option value="WARNING">Sensible</option>
          <option value="INFO">Normal</option>
        </select>

        <select
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
        >
          <option value="all">Tous les collaborateurs</option>
          {actorOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>

        <select
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value as 'all' | 'today' | '7d' | '30d')}
          className="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
        >
          <option value="all">Tout l&apos;historique</option>
          <option value="today">Aujourd&apos;hui</option>
          <option value="7d">7 derniers jours</option>
          <option value="30d">30 derniers jours</option>
        </select>
      </div>

      {/* Audit Entries Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] text-slate-400 uppercase font-semibold">
              <th className="py-3 px-4">Quand</th>
              <th className="py-3 px-4">Qui (Opérateur)</th>
              <th className="py-3 px-4">Type &amp; Gravité</th>
              <th className="py-3 px-4">Cible &amp; Site</th>
              <th className="py-3 px-4">Quoi (Avant → Après)</th>
              <th className="py-3 px-4 text-right">Impact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {filteredLogs.map((log) => {
              const Icon = getActionIcon(log.actionType);
              const sev = SEVERITY_CONFIG[log.severity];
              const d = new Date(log.timestamp);

              return (
                <tr key={log.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-300 whitespace-nowrap">
                    <div>{d.toLocaleDateString('fr-FR')}</div>
                    <div className="text-[10px] text-slate-500">
                      {d.toLocaleTimeString('fr-FR', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </div>
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-semibold text-white">{log.actorName}</div>
                    <div className="text-[10px] font-mono text-emerald-400">{log.actorRole}</div>
                  </td>

                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                      <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{ACTION_TYPE_LABELS[log.actionType]}</span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded border text-[10px] font-semibold ${sev.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${sev.dotClass}`} />
                      {sev.label}
                    </span>
                  </td>

                  <td className="py-3 px-4">
                    <div className="font-mono font-semibold text-slate-100 text-[11px]">
                      {log.targetLabel}
                    </div>
                    {log.boutiqueName && (
                      <div className="text-[10px] text-slate-400 mt-0.5">{log.boutiqueName}</div>
                    )}
                  </td>

                  <td className="py-3 px-4 max-w-md">
                    <div className="text-slate-200 font-medium">{log.summary}</div>
                    {(log.beforeValue || log.afterValue) && (
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {log.beforeValue && (
                          <span className="text-slate-400">{log.beforeValue}</span>
                        )}
                        {log.beforeValue && log.afterValue && (
                          <span className="mx-1.5 text-slate-500">→</span>
                        )}
                        {log.afterValue && (
                          <span className="text-slate-100 font-semibold">{log.afterValue}</span>
                        )}
                      </div>
                    )}
                    {log.reason && (
                      <div className="text-[11px] text-amber-300/90 italic mt-0.5">
                        Motif : {log.reason}
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap font-semibold">
                    {log.financialImpact === undefined || log.financialImpact === 0 ? (
                      <span className="text-slate-500">—</span>
                    ) : (
                      <span
                        className={
                          log.financialImpact < 0 ? 'text-rose-400' : 'text-emerald-400'
                        }
                      >
                        {log.financialImpact > 0 ? '+' : ''}
                        {formatMoney(log.financialImpact)}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {filteredLogs.length === 0 && (
          <div className="py-10 px-4 text-center text-xs text-slate-400 space-y-1">
            <div className="font-medium text-slate-300">
              {scopedLogs.length === 0
                ? "Aucun événement d'audit enregistré pour le moment."
                : "Aucune trace d'audit ne correspond aux filtres sélectionnés."}
            </div>
            <p className="text-[11px] text-slate-500">
              Toutes les annulations de ventes, modifications de prix, ajustements de stock, clôtures de caisse et changements de rôles apparaîtront automatiquement ici.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
