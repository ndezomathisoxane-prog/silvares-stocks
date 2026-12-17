import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Customer, Settlement } from '../../types';
import {
  Users,
  Plus,
  Search,
  Wallet,
  Edit2,
  Trash2,
  Phone,
  Mail,
  MapPin,
  Receipt,
  AlertCircle,
  CheckCircle2,
  FileDown,
} from 'lucide-react';
import { CustomerModal } from './CustomerModal';
import { SettlementModal, SETTLEMENT_METHOD_LABELS } from '../settlements/SettlementModal';
import { SettlementReceiptModal } from '../settlements/SettlementReceiptModal';

export const ClientsScreen: React.FC = () => {
  const {
    customers,
    sales,
    settlements,
    formatMoney,
    deleteCustomer,
    currentUser,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [debtFilter, setDebtFilter] = useState<'all' | 'with_debt' | 'clear' | 'over_limit'>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'sales' | 'settlements'>('sales');

  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState<Customer | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [settlingCustomerId, setSettlingCustomerId] = useState<string | null>(null);
  const [receiptSettlement, setReceiptSettlement] = useState<Settlement | null>(null);

  const customerStats = useMemo(() => {
    const map = new Map<
      string,
      { salesCount: number; totalSpent: number; creditSalesTotal: number; settledTotal: number }
    >();
    customers.forEach((c) => {
      map.set(c.id, { salesCount: 0, totalSpent: 0, creditSalesTotal: 0, settledTotal: 0 });
    });

    sales.forEach((s) => {
      if (!s.customerId || s.status === 'RETURNED') return;
      const entry = map.get(s.customerId);
      if (!entry) return;
      entry.salesCount += 1;
      entry.totalSpent += s.total;
      const creditAmt = s.payments
        .filter((p) => p.method === 'CREDIT_CLIENT')
        .reduce((sum, p) => sum + p.amount, 0);
      entry.creditSalesTotal += creditAmt;
    });

    settlements.forEach((st) => {
      if (st.direction !== 'CLIENT') return;
      const entry = map.get(st.partyId);
      if (!entry) return;
      entry.settledTotal += st.amount;
    });

    return map;
  }, [customers, sales, settlements]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (debtFilter === 'with_debt' && c.currentDebt <= 0) return false;
      if (debtFilter === 'clear' && c.currentDebt > 0) return false;
      if (debtFilter === 'over_limit' && (c.maxCredit <= 0 || c.currentDebt <= c.maxCredit)) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code || '').toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q)
      );
    });
  }, [customers, debtFilter, searchQuery]);

  useEffect(() => {
    if (filteredCustomers.length === 0) {
      setSelectedCustomerId(null);
      return;
    }
    if (!filteredCustomers.some((c) => c.id === selectedCustomerId)) {
      setSelectedCustomerId(filteredCustomers[0].id);
    }
  }, [filteredCustomers, selectedCustomerId]);

  const selectedCustomer = useMemo(
    () => filteredCustomers.find((c) => c.id === selectedCustomerId) || null,
    [filteredCustomers, selectedCustomerId]
  );

  const selectedCustomerSales = useMemo(() => {
    if (!selectedCustomer) return [];
    return [...sales]
      .filter((s) => s.customerId === selectedCustomer.id)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [sales, selectedCustomer]);

  const selectedCustomerSettlements = useMemo(() => {
    if (!selectedCustomer) return [];
    return [...settlements]
      .filter((st) => st.direction === 'CLIENT' && st.partyId === selectedCustomer.id)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [settlements, selectedCustomer]);

  // KPI Metrics
  const totalClients = customers.length;
  const debtorsCount = customers.filter((c) => c.currentDebt > 0).length;
  const totalReceivables = customers.reduce((sum, c) => sum + Math.max(0, c.currentDebt), 0);
  const totalCreditCeiling = customers.reduce((sum, c) => sum + Math.max(0, c.maxCredit), 0);
  const totalRecovered = settlements
    .filter((s) => s.direction === 'CLIENT')
    .reduce((sum, s) => sum + s.amount, 0);

  const handleConfirmDelete = () => {
    if (!confirmDeleteCustomer) return;
    setActionError(null);
    const res = deleteCustomer(confirmDeleteCustomer.id);
    if (!res.ok) {
      setActionError(res.error || 'Impossible de supprimer ce client.');
    }
    setConfirmDeleteCustomer(null);
  };

  const canDeleteCustomers = currentUser.role !== 'VENDEUR';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white">
            Gestion des Clients &amp; Crédits
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Répertoire clients, plafonds de crédit autorisés, encours et relevés d&apos;achats.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {totalReceivables > 0 && (
            <button
              type="button"
              onClick={() => {
                const target =
                  selectedCustomer && selectedCustomer.currentDebt > 0
                    ? selectedCustomer.id
                    : customers.find((c) => c.currentDebt > 0)?.id || '';
                setSettlingCustomerId(target);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700/80 border border-slate-700 rounded-lg text-xs font-semibold text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5 text-amber-400" />
              <span>Encaisser un Règlement</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditingCustomer(null);
              setShowCustomerModal(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-xs transition-colors shadow-sm whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nouveau Client</span>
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
          <span className="text-[11px] font-medium text-slate-400">Clients Enregistrés</span>
          <div className="text-lg font-bold font-mono text-white tabular-nums mt-0.5">
            {totalClients} fiche(s)
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {debtorsCount} client(s) avec encours
          </div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Créances à Recouvrer</span>
          <div
            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
              totalReceivables > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {formatMoney(totalReceivables)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Solde client restant dû</div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Règlements Encaissés</span>
          <div className="text-lg font-bold font-mono text-emerald-400 tabular-nums mt-0.5">
            {formatMoney(totalRecovered)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Total apurements reçus</div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Plafonds Crédit Accordés</span>
          <div className="text-lg font-bold font-mono text-white tabular-nums mt-0.5">
            {formatMoney(totalCreditCeiling)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Capacité crédit globale</div>
        </div>
      </div>

      {/* Main Master-Detail Workspace */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        {/* Search & Filters */}
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-900/50">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Rechercher par nom, code, téléphone, ville ou e-mail..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 text-xs overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'with_debt', label: 'Avec encours' },
                { id: 'clear', label: 'À jour' },
                { id: 'over_limit', label: 'Plafond dépassé' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDebtFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                  debtFilter === tab.id
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Users className="w-8 h-8 text-slate-600 mx-auto" />
            <div className="text-xs text-slate-400">
              {customers.length === 0
                ? 'Aucun client enregistré pour le moment.'
                : 'Aucun client ne correspond à ces critères.'}
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingCustomer(null);
                setShowCustomerModal(true);
              }}
              className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
            >
              Créer une fiche client
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
            {/* Customers Table (7 cols) */}
            <div className="lg:col-span-7 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-semibold bg-slate-900/60">
                    <th className="py-2.5 px-4">Client &amp; Code</th>
                    <th className="py-2.5 px-3">Téléphone &amp; Ville</th>
                    <th className="py-2.5 px-3 text-right">Plafond</th>
                    <th className="py-2.5 px-4 text-right">Encours Dû</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredCustomers.map((c) => {
                    const isSelected = c.id === selectedCustomer?.id;
                    const overLimit = c.maxCredit > 0 && c.currentDebt > c.maxCredit;
                    const stats = customerStats.get(c.id);

                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedCustomerId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div
                            className={`font-semibold ${
                              isSelected ? 'text-emerald-400' : 'text-white'
                            }`}
                          >
                            {c.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {c.code || 'CLI'} · {stats?.salesCount || 0} achat(s)
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-mono text-slate-200">{c.phone || '-'}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-[140px]">
                            {c.city || 'Non précisée'}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                          {formatMoney(c.maxCredit)}
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                          {c.currentDebt > 0 ? (
                            <span className={overLimit ? 'text-rose-400' : 'text-amber-400'}>
                              {formatMoney(c.currentDebt)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              À jour
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Customer Detail Inspector (5 cols) */}
            <div className="lg:col-span-5 p-5 bg-slate-950/30 flex flex-col justify-between space-y-4">
              {selectedCustomer ? (
                <>
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono text-emerald-400">
                          {selectedCustomer.code || 'CLIENT'}
                        </div>
                        <h3 className="text-base font-extrabold text-white truncate mt-0.5">
                          {selectedCustomer.name}
                        </h3>
                        <div className="text-[11px] text-slate-400 space-y-0.5 mt-1.5">
                          <div className="flex items-center gap-1.5 font-mono">
                            <Phone className="w-3 h-3 text-slate-500" />
                            <span>{selectedCustomer.phone || 'Téléphone non renseigné'}</span>
                          </div>
                          {selectedCustomer.email && (
                            <div className="flex items-center gap-1.5">
                              <Mail className="w-3 h-3 text-slate-500" />
                              <span className="truncate">{selectedCustomer.email}</span>
                            </div>
                          )}
                          {(selectedCustomer.city || selectedCustomer.address) && (
                            <div className="flex items-center gap-1.5">
                              <MapPin className="w-3 h-3 text-slate-500" />
                              <span className="truncate">
                                {[selectedCustomer.address, selectedCustomer.city]
                                  .filter(Boolean)
                                  .join(', ')}
                              </span>
                            </div>
                          )}
                          {selectedCustomer.taxId && (
                            <div className="text-[10px] font-mono text-slate-500">
                              NINEA / NIF : {selectedCustomer.taxId}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCustomer(selectedCustomer);
                            setShowCustomerModal(true);
                          }}
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-slate-200 transition-colors"
                          title="Modifier la fiche"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {canDeleteCustomers && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCustomer(selectedCustomer)}
                            className="p-1.5 bg-slate-800 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/40 rounded-lg text-slate-400 hover:text-rose-300 transition-colors"
                            title="Supprimer le client"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Credit Utilization Box */}
                    <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="text-[10px] text-slate-400">Encours / Dette actuelle</div>
                          <div
                            className={`text-sm font-extrabold font-mono tabular-nums mt-0.5 ${
                              selectedCustomer.currentDebt > 0 ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            {formatMoney(selectedCustomer.currentDebt)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400">Crédit disponible</div>
                          <div className="text-sm font-bold font-mono text-slate-200 tabular-nums mt-0.5">
                            {formatMoney(
                              Math.max(0, selectedCustomer.maxCredit - selectedCustomer.currentDebt)
                            )}
                          </div>
                        </div>
                      </div>

                      {selectedCustomer.maxCredit > 0 && (
                        <div>
                          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                selectedCustomer.currentDebt > selectedCustomer.maxCredit
                                  ? 'bg-rose-500'
                                  : selectedCustomer.currentDebt > selectedCustomer.maxCredit * 0.8
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-500'
                              }`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round(
                                    (selectedCustomer.currentDebt / selectedCustomer.maxCredit) * 100
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                          <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
                            <span>
                              Utilisation :{' '}
                              {Math.round(
                                (selectedCustomer.currentDebt / selectedCustomer.maxCredit) * 100
                              )}
                              %
                            </span>
                            <span>Plafond : {formatMoney(selectedCustomer.maxCredit)}</span>
                          </div>
                        </div>
                      )}

                      {selectedCustomer.currentDebt > 0 && (
                        <button
                          type="button"
                          onClick={() => setSettlingCustomerId(selectedCustomer.id)}
                          className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>Encaisser un règlement</span>
                        </button>
                      )}
                    </div>

                    {selectedCustomer.notes && (
                      <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-300">
                        Note : {selectedCustomer.notes}
                      </div>
                    )}

                    {/* History Sub-tabs */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 border-b border-slate-800 pb-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectorTab('sales')}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                            inspectorTab === 'sales'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Ventes ({selectedCustomerSales.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectorTab('settlements')}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                            inspectorTab === 'settlements'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Règlements ({selectedCustomerSettlements.length})
                        </button>
                      </div>

                      {inspectorTab === 'sales' ? (
                        selectedCustomerSales.length === 0 ? (
                          <div className="py-6 text-center text-[11px] text-slate-500">
                            Aucune vente rattachée à ce client.
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-800/60 max-h-56 overflow-y-auto pr-1">
                            {selectedCustomerSales.map((s) => {
                              const hasCredit = s.payments.some(
                                (p) => p.method === 'CREDIT_CLIENT'
                              );
                              return (
                                <div
                                  key={s.id}
                                  className="py-2 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <Receipt className="w-3 h-3 text-slate-500 shrink-0" />
                                      <span className="font-mono font-bold text-slate-200">
                                        {s.ticketNumber}
                                      </span>
                                      {hasCredit && (
                                        <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/15 text-amber-300 rounded font-medium">
                                          Crédit
                                        </span>
                                      )}
                                      {s.status === 'RETURNED' && (
                                        <span className="text-[10px] text-rose-400">Annulé</span>
                                      )}
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                                      {new Date(s.date).toLocaleDateString('fr-FR')} ·{' '}
                                      {s.items.length} réf.
                                    </div>
                                  </div>
                                  <div className="font-mono font-bold text-white tabular-nums shrink-0">
                                    {formatMoney(s.total)}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )
                      ) : selectedCustomerSettlements.length === 0 ? (
                        <div className="py-6 text-center text-[11px] text-slate-500">
                          Aucun règlement encaissé pour ce client.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-800/60 max-h-56 overflow-y-auto pr-1">
                          {selectedCustomerSettlements.map((st) => (
                            <div
                              key={st.id}
                              className="py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-bold text-emerald-400">
                                  {st.reference}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {new Date(st.date).toLocaleDateString('fr-FR')} ·{' '}
                                  {SETTLEMENT_METHOD_LABELS[st.method]}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono font-bold text-white tabular-nums">
                                  {formatMoney(st.amount)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setReceiptSettlement(st)}
                                  className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors"
                                  title="Reçu / PDF"
                                >
                                  <FileDown className="w-3.5 h-3.5 text-emerald-400" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-12 text-center text-xs text-slate-500">
                  Sélectionnez un client pour consulter sa fiche détaillée.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {showCustomerModal && (
        <CustomerModal
          customer={editingCustomer}
          onClose={() => {
            setShowCustomerModal(false);
            setEditingCustomer(null);
          }}
          onCreated={(c) => setSelectedCustomerId(c.id)}
        />
      )}

      {settlingCustomerId !== null && (
        <SettlementModal
          initialDirection="CLIENT"
          initialPartyId={settlingCustomerId || undefined}
          lockDirection
          onClose={() => setSettlingCustomerId(null)}
          onRecorded={(st) => setReceiptSettlement(st)}
        />
      )}

      {receiptSettlement && (
        <SettlementReceiptModal
          settlement={receiptSettlement}
          onClose={() => setReceiptSettlement(null)}
        />
      )}

      {confirmDeleteCustomer && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 max-w-md w-full shadow-2xl space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  Supprimer le client {confirmDeleteCustomer.name} ?
                </h3>
                <p className="text-slate-400 mt-1">
                  Cette action retirera la fiche client du répertoire actif. L&apos;historique des
                  tickets déjà émis est conservé.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteCustomer(null)}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg font-medium transition-colors"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg transition-colors"
              >
                Confirmer la suppression
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
