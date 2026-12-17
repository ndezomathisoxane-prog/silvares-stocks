import React, { useMemo, useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Settlement, SettlementDirection, SettlementMethod } from '../../types';
import { X, Wallet, Users, Truck, Check, AlertCircle } from 'lucide-react';

export const SETTLEMENT_METHOD_LABELS: Record<SettlementMethod, string> = {
  ESPECES: 'Espèces (Caisse)',
  VIREMENT: 'Virement bancaire',
  CHEQUE: 'Chèque',
  WAVE: 'Wave',
  ORANGE_MONEY: 'Orange Money',
  MTN_MOMO: 'MTN MoMo',
  SASPAY_MOMO: 'SasPay Mobile Money',
};

interface SettlementModalProps {
  initialDirection?: SettlementDirection;
  initialPartyId?: string;
  initialOrderId?: string;
  lockDirection?: boolean;
  onClose: () => void;
  onRecorded?: (settlement: Settlement) => void;
}

export const SettlementModal: React.FC<SettlementModalProps> = ({
  initialDirection = 'CLIENT',
  initialPartyId,
  initialOrderId,
  lockDirection = false,
  onClose,
  onRecorded,
}) => {
  const {
    customers,
    suppliers,
    purchaseOrders,
    sales,
    boutiques,
    selectedBoutiqueId,
    formatMoney,
    recordCustomerSettlement,
    recordSupplierSettlement,
  } = useApp();

  const [direction, setDirection] = useState<SettlementDirection>(initialDirection);
  const [partyId, setPartyId] = useState<string>(initialPartyId || '');
  const [targetOrderId, setTargetOrderId] = useState<string>(initialOrderId || '');
  const [targetSaleId, setTargetSaleId] = useState<string>('');
  const [boutiqueId, setBoutiqueId] = useState<string>(
    selectedBoutiqueId === 'all' ? boutiques[0]?.id || 'b1' : selectedBoutiqueId
  );
  const [method, setMethod] = useState<SettlementMethod>('ESPECES');
  const [paymentReference, setPaymentReference] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  // Fournisseur : commandes non soldées
  const supplierDebtMap = useMemo(() => {
    const map = new Map<string, number>();
    purchaseOrders.forEach((po) => {
      if (po.status === 'ANNULE') return;
      const rem = Math.max(0, po.totalTTC - po.amountPaid);
      if (rem > 0) {
        map.set(po.supplierId, (map.get(po.supplierId) || 0) + rem);
      }
    });
    return map;
  }, [purchaseOrders]);

  // Sélection automatique d'un tiers pertinent si aucun n'est choisi
  useEffect(() => {
    if (direction === 'CLIENT') {
      if (partyId && customers.some((c) => c.id === partyId)) return;
      const firstDebtor = customers.find((c) => c.currentDebt > 0) || customers[0];
      setPartyId(firstDebtor?.id || '');
      setTargetOrderId('');
      setTargetSaleId('');
    } else {
      if (partyId && suppliers.some((s) => s.id === partyId)) return;
      const firstSupplierWithDebt =
        suppliers.find((s) => (supplierDebtMap.get(s.id) || 0) > 0) || suppliers[0];
      setPartyId(firstSupplierWithDebt?.id || '');
      setTargetSaleId('');
    }
  }, [direction, partyId, customers, suppliers, supplierDebtMap]);

  const selectedCustomer = useMemo(
    () => (direction === 'CLIENT' ? customers.find((c) => c.id === partyId) || null : null),
    [direction, customers, partyId]
  );

  const selectedSupplier = useMemo(
    () => (direction === 'FOURNISSEUR' ? suppliers.find((s) => s.id === partyId) || null : null),
    [direction, suppliers, partyId]
  );

  const supplierUnpaidOrders = useMemo(() => {
    if (direction !== 'FOURNISSEUR' || !selectedSupplier) return [];
    return purchaseOrders
      .filter(
        (po) =>
          po.supplierId === selectedSupplier.id &&
          po.status !== 'ANNULE' &&
          po.totalTTC - po.amountPaid > 0
      )
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [direction, selectedSupplier, purchaseOrders]);

  const customerCreditSales = useMemo(() => {
    if (direction !== 'CLIENT' || !selectedCustomer) return [];
    return sales
      .filter(
        (s) =>
          s.customerId === selectedCustomer.id &&
          s.status !== 'RETURNED' &&
          s.payments.some((p) => p.method === 'CREDIT_CLIENT')
      )
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 20);
  }, [direction, selectedCustomer, sales]);

  const currentMaxBalance = useMemo(() => {
    if (direction === 'CLIENT') {
      return selectedCustomer?.currentDebt || 0;
    }
    if (targetOrderId) {
      const ord = supplierUnpaidOrders.find((o) => o.id === targetOrderId);
      return ord ? Math.max(0, ord.totalTTC - ord.amountPaid) : 0;
    }
    return supplierDebtMap.get(partyId) || 0;
  }, [direction, selectedCustomer, targetOrderId, supplierUnpaidOrders, supplierDebtMap, partyId]);

  useEffect(() => {
    setAmount(currentMaxBalance > 0 ? currentMaxBalance : 0);
    setError(null);
  }, [partyId, direction, targetOrderId, currentMaxBalance]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!partyId) {
      setError(
        direction === 'CLIENT'
          ? 'Sélectionnez un client.'
          : 'Sélectionnez un fournisseur.'
      );
      return;
    }

    if (amount <= 0) {
      setError('Saisissez un montant de règlement supérieur à 0.');
      return;
    }

    if (direction === 'CLIENT') {
      const res = recordCustomerSettlement({
        customerId: partyId,
        boutiqueId,
        amount,
        method,
        paymentReference,
        saleId: targetSaleId || undefined,
        notes,
        date,
      });
      if (!res.ok || !res.settlement) {
        setError(res.error || 'Impossible d’enregistrer le règlement client.');
        return;
      }
      if (onRecorded) onRecorded(res.settlement);
      onClose();
    } else {
      const res = recordSupplierSettlement({
        supplierId: partyId,
        orderId: targetOrderId || undefined,
        boutiqueId,
        amount,
        method,
        paymentReference,
        notes,
        date,
      });
      if (!res.ok || !res.settlement) {
        setError(res.error || 'Impossible d’enregistrer le règlement fournisseur.');
        return;
      }
      if (onRecorded) onRecorded(res.settlement);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full shadow-2xl overflow-hidden my-6">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-400">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                {direction === 'CLIENT'
                  ? 'Encaisser un Règlement Client'
                  : 'Enregistrer un Règlement Fournisseur'}
              </h2>
              <p className="text-xs text-slate-400">
                {direction === 'CLIENT'
                  ? 'Apurement de créance et génération d’un reçu comptable'
                  : 'Paiement total ou partiel de dettes fournisseurs'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {!lockDirection && (
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setDirection('CLIENT');
                  setPartyId('');
                  setTargetOrderId('');
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md font-semibold transition-colors ${
                  direction === 'CLIENT'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Règlement Client</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDirection('FOURNISSEUR');
                  setPartyId('');
                  setTargetSaleId('');
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-md font-semibold transition-colors ${
                  direction === 'FOURNISSEUR'
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Règlement Fournisseur</span>
              </button>
            </div>
          )}

          {/* Tiers & Boutique */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-medium mb-1">
                {direction === 'CLIENT' ? 'Client concerné *' : 'Fournisseur concerné *'}
              </label>
              <select
                value={partyId}
                onChange={(e) => {
                  setPartyId(e.target.value);
                  setTargetOrderId('');
                  setTargetSaleId('');
                }}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
              >
                {direction === 'CLIENT' ? (
                  customers.length === 0 ? (
                    <option value="">Aucun client enregistré</option>
                  ) : (
                    customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}{' '}
                        {c.currentDebt > 0
                          ? `(Dû : ${formatMoney(c.currentDebt)})`
                          : '(À jour)'}
                      </option>
                    ))
                  )
                ) : suppliers.length === 0 ? (
                  <option value="">Aucun fournisseur enregistré</option>
                ) : (
                  suppliers.map((s) => {
                    const rem = supplierDebtMap.get(s.id) || 0;
                    return (
                      <option key={s.id} value={s.id}>
                        {s.name} {rem > 0 ? `(Dû : ${formatMoney(rem)})` : '(Soldé)'}
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1">Site / Boutique</label>
              <select
                value={boutiqueId}
                onChange={(e) => setBoutiqueId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
              >
                {boutiques.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Pièce imputée optionnelle */}
          {direction === 'FOURNISSEUR' && supplierUnpaidOrders.length > 0 && (
            <div>
              <label className="block text-slate-300 font-medium mb-1">
                Affecter à un bon d&apos;achat spécifique
              </label>
              <select
                value={targetOrderId}
                onChange={(e) => setTargetOrderId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">
                  Imputation chronologique automatique ({supplierUnpaidOrders.length} bon(s) ouvert(s))
                </option>
                {supplierUnpaidOrders.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.orderNumber} · {new Date(po.date).toLocaleDateString('fr-FR')} · Reste{' '}
                    {formatMoney(Math.max(0, po.totalTTC - po.amountPaid))}
                  </option>
                ))}
              </select>
            </div>
          )}

          {direction === 'CLIENT' && customerCreditSales.length > 0 && (
            <div>
              <label className="block text-slate-300 font-medium mb-1">
                Ticket / Facture crédit de référence (optionnel)
              </label>
              <select
                value={targetSaleId}
                onChange={(e) => setTargetSaleId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">Apurement global du compte client</option>
                {customerCreditSales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.ticketNumber} · {new Date(s.date).toLocaleDateString('fr-FR')} ·{' '}
                    {formatMoney(s.total)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Solde résumé */}
          <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">
                {direction === 'CLIENT' ? 'Créance client actuelle :' : 'Solde dû fournisseur :'}
              </span>
              <span
                className={`font-mono font-bold text-sm tabular-nums ${
                  currentMaxBalance > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {formatMoney(currentMaxBalance)}
              </span>
            </div>
            {currentMaxBalance > 0 && amount > 0 && (
              <div className="flex justify-between items-center text-[11px] pt-1 border-t border-slate-800/80">
                <span className="text-slate-400">Solde restant après règlement :</span>
                <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                  {formatMoney(Math.max(0, currentMaxBalance - amount))}
                </span>
              </div>
            )}
          </div>

          {/* Montant + Boutons rapides */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-300 font-medium">Montant réglé (FCFA) *</label>
                {currentMaxBalance > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAmount(Math.max(1, Math.round(currentMaxBalance / 2)))}
                      className="text-[10px] px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded font-mono"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      onClick={() => setAmount(currentMaxBalance)}
                      className="text-[10px] px-1.5 py-0.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 rounded font-semibold"
                    >
                      Solder
                    </button>
                  </div>
                )}
              </div>
              <input
                type="number"
                min={1}
                max={Math.max(1, currentMaxBalance)}
                required
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1">Date du règlement</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-medium mb-1">Mode de règlement</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as SettlementMethod)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
              >
                {(Object.keys(SETTLEMENT_METHOD_LABELS) as SettlementMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {SETTLEMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">
                N° Pièce / Réf. transaction
              </label>
              <input
                type="text"
                placeholder="Ex: CHQ-8412, VIR-021, ID MoMo..."
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-300 font-medium mb-1">Observations</label>
            <input
              type="text"
              placeholder="Note de caisse ou justificatif..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          {error && (
            <div className="p-2.5 bg-rose-950/50 border border-rose-500/40 rounded-lg text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg font-medium transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={currentMaxBalance <= 0}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-bold rounded-lg transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Valider le règlement</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
