import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Settlement, SettlementDirection, SettlementMethod } from '../../types';
import {
  Wallet,
  Plus,
  Search,
  Users,
  Truck,
  ArrowDownLeft,
  ArrowUpRight,
  FileDown,
  Trash2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { SettlementModal, SETTLEMENT_METHOD_LABELS } from './SettlementModal';
import { SettlementReceiptModal } from './SettlementReceiptModal';

export const SettlementsScreen: React.FC = () => {
  const {
    settlements,
    customers,
    suppliers,
    purchaseOrders,
    boutiques,
    selectedBoutiqueId,
    formatMoney,
    deleteSettlement,
    currentUser,
  } = useApp();

  const [subTab, setSubTab] = useState<'ledger' | 'receivables' | 'payables'>('ledger');
  const [directionFilter, setDirectionFilter] = useState<'all' | SettlementDirection>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | SettlementMethod>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [modalConfig, setModalConfig] = useState<{
    direction: SettlementDirection;
    partyId?: string;
    orderId?: string;
    lockDirection?: boolean;
  } | null>(null);

  const [receiptSettlement, setReceiptSettlement] = useState<Settlement | null>(null);
  const [confirmCancelSettlement, setConfirmCancelSettlement] = useState<Settlement | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const scopedSettlements = useMemo(() => {
    return [...settlements]
      .filter((s) => selectedBoutiqueId === 'all' || s.boutiqueId === selectedBoutiqueId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [settlements, selectedBoutiqueId]);

  const filteredSettlements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedSettlements.filter((s) => {
      if (directionFilter !== 'all' && s.direction !== directionFilter) return false;
      if (methodFilter !== 'all' && s.method !== methodFilter) return false;
      if (!q) return true;
      return (
        s.reference.toLowerCase().includes(q) ||
        s.partyName.toLowerCase().includes(q) ||
        (s.targetReference || '').toLowerCase().includes(q) ||
        (s.paymentReference || '').toLowerCase().includes(q) ||
        s.recordedBy.toLowerCase().includes(q)
      );
    });
  }, [scopedSettlements, directionFilter, methodFilter, searchQuery]);

  // Créances clients ouvertes
  const debtorCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers
      .filter((c) => c.currentDebt > 0)
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.code || '').toLowerCase().includes(q)
      )
      .sort((a, b) => b.currentDebt - a.currentDebt);
  }, [customers, searchQuery]);

  // Dettes fournisseurs ouvertes
  const supplierPayables = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return suppliers
      .map((sup) => {
        const openOrders = purchaseOrders.filter(
          (po) =>
            po.supplierId === sup.id &&
            po.status !== 'ANNULE' &&
            (selectedBoutiqueId === 'all' || po.boutiqueId === selectedBoutiqueId) &&
            po.totalTTC - po.amountPaid > 0
        );
        const remaining = openOrders.reduce(
          (sum, po) => sum + Math.max(0, po.totalTTC - po.amountPaid),
          0
        );
        const totalTTC = openOrders.reduce((sum, po) => sum + po.totalTTC, 0);
        return { supplier: sup, openOrders, remaining, totalTTC };
      })
      .filter((entry) => entry.remaining > 0)
      .filter(
        (entry) =>
          !q ||
          entry.supplier.name.toLowerCase().includes(q) ||
          entry.supplier.code.toLowerCase().includes(q) ||
          entry.supplier.phone.toLowerCase().includes(q)
      )
      .sort((a, b) => b.remaining - a.remaining);
  }, [suppliers, purchaseOrders, selectedBoutiqueId, searchQuery]);

  // KPIs
  const totalClientIn = scopedSettlements
    .filter((s) => s.direction === 'CLIENT')
    .reduce((sum, s) => sum + s.amount, 0);
  const totalSupplierOut = scopedSettlements
    .filter((s) => s.direction === 'FOURNISSEUR')
    .reduce((sum, s) => sum + s.amount, 0);
  const totalReceivables = customers.reduce((sum, c) => sum + Math.max(0, c.currentDebt), 0);
  const totalPayables = supplierPayables.reduce((sum, entry) => sum + entry.remaining, 0);

  const canCancelSettlement = currentUser.role !== 'VENDEUR';

  const handleConfirmCancel = () => {
    if (!confirmCancelSettlement) return;
    setActionError(null);
    const res = deleteSettlement(confirmCancelSettlement.id);
    if (!res.ok) {
      setActionError(res.error || 'Impossible d’annuler ce règlement.');
    }
    setConfirmCancelSettlement(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white">
            Gestion des Règlements &amp; Trésorerie Tiers
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Suivi centralisé des encaissements clients, décaissements fournisseurs et justificatifs imprimables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setModalConfig({ direction: 'FOURNISSEUR' })}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700/80 border border-slate-700 rounded-lg text-xs font-semibold text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap"
          >
            <Truck className="w-3.5 h-3.5 text-amber-400" />
            <span>Régler un Fournisseur</span>
          </button>

          <button
            type="button"
            onClick={() => setModalConfig({ direction: 'CLIENT' })}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-xs transition-colors shadow-sm whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Encaisser un Client</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-xs text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-300 hover:text-white font-semibold"
          >
            Fermer
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Encaissements Clients</span>
          <div className="text-lg font-bold font-mono text-emerald-400 tabular-nums mt-0.5">
            +{formatMoney(totalClientIn)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {scopedSettlements.filter((s) => s.direction === 'CLIENT').length} règlement(s) reçu(s)
          </div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Décaissements Fournisseurs</span>
          <div className="text-lg font-bold font-mono text-white tabular-nums mt-0.5">
            -{formatMoney(totalSupplierOut)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {scopedSettlements.filter((s) => s.direction === 'FOURNISSEUR').length} paiement(s) émis
          </div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Créances Clients Ouvertes</span>
          <div
            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
              totalReceivables > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {formatMoney(totalReceivables)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {debtorCustomers.length} client(s) à encaisser
          </div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Dettes Fournisseurs Ouvertes</span>
          <div
            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
              totalPayables > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {formatMoney(totalPayables)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {supplierPayables.length} fournisseur(s) à solder
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setSubTab('ledger')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'ledger'
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>Journal des Règlements ({scopedSettlements.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('receivables')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'receivables'
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Créances Clients ({debtorCustomers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('payables')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'payables'
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Dettes Fournisseurs ({supplierPayables.length})</span>
        </button>
      </div>

      {/* Main Content Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        {/* Search & Filters */}
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-900/50">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Rechercher par référence, client, fournisseur ou pièce..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {subTab === 'ledger' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 text-xs">
                {(
                  [
                    { id: 'all', label: 'Tous' },
                    { id: 'CLIENT', label: 'Clients' },
                    { id: 'FOURNISSEUR', label: 'Fournisseurs' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDirectionFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      directionFilter === tab.id
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as 'all' | SettlementMethod)}
                className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="all">Tous modes</option>
                {(Object.keys(SETTLEMENT_METHOD_LABELS) as SettlementMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {SETTLEMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {subTab === 'ledger' &&
          (filteredSettlements.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Wallet className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-xs text-slate-400">
                Aucun règlement enregistré pour ces critères.
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalConfig({ direction: 'CLIENT' })}
                  className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
                >
                  Encaisser un client
                </button>
                <button
                  type="button"
                  onClick={() => setModalConfig({ direction: 'FOURNISSEUR' })}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs rounded-lg transition-colors"
                >
                  Régler un fournisseur
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-semibold bg-slate-900/60">
                    <th className="py-2.5 px-4">Référence &amp; Date</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Tiers</th>
                    <th className="py-2.5 px-3">Mode &amp; Pièce</th>
                    <th className="py-2.5 px-3 text-right">Solde après</th>
                    <th className="py-2.5 px-3 text-right">Montant</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredSettlements.map((st) => {
                    const isClient = st.direction === 'CLIENT';
                    const bName = boutiques.find((b) => b.id === st.boutiqueId)?.name || 'Siège';
                    return (
                      <tr key={st.id} className="hover:bg-slate-800/35 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-white">{st.reference}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {new Date(st.date).toLocaleDateString('fr-FR')} · {bName}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {isClient ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold">
                              <ArrowDownLeft className="w-3 h-3" />
                              Client
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[11px] font-semibold">
                              <ArrowUpRight className="w-3 h-3" />
                              Fournisseur
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-100">{st.partyName}</div>
                          {st.targetReference && (
                            <div className="text-[11px] font-mono text-slate-400">
                              Réf : {st.targetReference}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-slate-200">{SETTLEMENT_METHOD_LABELS[st.method]}</div>
                          {st.paymentReference && (
                            <div className="text-[11px] font-mono text-slate-400">
                              Pièce : {st.paymentReference}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-400 tabular-nums whitespace-nowrap">
                          {st.balanceAfter !== undefined ? formatMoney(st.balanceAfter) : '-'}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            isClient ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {isClient ? '+' : '-'}
                          {formatMoney(st.amount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setReceiptSettlement(st)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-[11px] font-semibold text-white transition-colors"
                              title="Imprimer / PDF"
                            >
                              <FileDown className="w-3 h-3 text-emerald-400" />
                              <span>Reçu</span>
                            </button>
                            {canCancelSettlement && (
                              <button
                                type="button"
                                onClick={() => setConfirmCancelSettlement(st)}
                                className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded transition-colors"
                                title="Annuler ce règlement"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}

        {subTab === 'receivables' &&
          (debtorCustomers.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <div className="text-xs font-semibold text-slate-200">
                Aucune créance client en cours.
              </div>
              <div className="text-[11px] text-slate-500">
                Tous vos clients sont à jour de leurs règlements.
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-semibold bg-slate-900/60">
                    <th className="py-2.5 px-4">Client</th>
                    <th className="py-2.5 px-3">Téléphone</th>
                    <th className="py-2.5 px-3 text-right">Plafond Autorisé</th>
                    <th className="py-2.5 px-3 text-right">Encours à Encaisser</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {debtorCustomers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-800/35">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{c.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{c.code || '-'}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">{c.phone || '-'}</td>
                      <td className="py-3 px-3 text-right font-mono text-slate-400 tabular-nums">
                        {formatMoney(c.maxCredit)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-amber-400 tabular-nums">
                        {formatMoney(c.currentDebt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setModalConfig({
                              direction: 'CLIENT',
                              partyId: c.id,
                              lockDirection: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-[11px] transition-colors"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>Encaisser</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {subTab === 'payables' &&
          (supplierPayables.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <div className="text-xs font-semibold text-slate-200">
                Aucune dette fournisseur en attente.
              </div>
              <div className="text-[11px] text-slate-500">
                Tous vos bons d&apos;achat fournisseurs sont soldés.
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-semibold bg-slate-900/60">
                    <th className="py-2.5 px-4">Fournisseur</th>
                    <th className="py-2.5 px-3">Bons ouverts</th>
                    <th className="py-2.5 px-3 text-right">Total Commandes TTC</th>
                    <th className="py-2.5 px-3 text-right">Reste à Payer</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {supplierPayables.map(({ supplier, openOrders, remaining, totalTTC }) => (
                    <tr key={supplier.id} className="hover:bg-slate-800/35">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{supplier.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {supplier.code} · Délai : {supplier.paymentTerms}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {openOrders.map((po) => po.orderNumber).join(', ')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-400 tabular-nums">
                        {formatMoney(totalTTC)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-rose-400 tabular-nums">
                        {formatMoney(remaining)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setModalConfig({
                              direction: 'FOURNISSEUR',
                              partyId: supplier.id,
                              lockDirection: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-lg text-[11px] transition-colors"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>Régler</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </div>

      {modalConfig && (
        <SettlementModal
          initialDirection={modalConfig.direction}
          initialPartyId={modalConfig.partyId}
          initialOrderId={modalConfig.orderId}
          lockDirection={modalConfig.lockDirection}
          onClose={() => setModalConfig(null)}
          onRecorded={(st) => setReceiptSettlement(st)}
        />
      )}

      {receiptSettlement && (
        <SettlementReceiptModal
          settlement={receiptSettlement}
          onClose={() => setReceiptSettlement(null)}
        />
      )}

      {confirmCancelSettlement && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 max-w-md w-full shadow-2xl space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  Annuler le règlement {confirmCancelSettlement.reference} ?
                </h3>
                <p className="text-slate-400 mt-1">
                  Le montant de{' '}
                  <span className="font-mono font-bold text-white">
                    {formatMoney(confirmCancelSettlement.amount)}
                  </span>{' '}
                  sera réintégré au solde dû de{' '}
                  <span className="text-slate-200 font-medium">
                    {confirmCancelSettlement.partyName}
                  </span>
                  .
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmCancelSettlement(null)}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg font-medium transition-colors"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg transition-colors"
              >
                Confirmer l&apos;annulation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
