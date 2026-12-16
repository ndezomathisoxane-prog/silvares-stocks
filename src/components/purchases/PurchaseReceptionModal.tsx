import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { PurchaseItem, PurchaseOrder } from '../../types';
import { isSafeOrganizationLogoUrl } from '../../utils/organizationLogo';
import { X, PackageCheck, Trash2, AlertTriangle } from 'lucide-react';

interface PurchaseReceptionModalProps {
  order: PurchaseOrder;
  onClose: () => void;
}

interface ReceptionLine extends PurchaseItem {
  orderedQuantity: number;
}

export const PurchaseReceptionModal: React.FC<PurchaseReceptionModalProps> = ({
  order,
  onClose,
}) => {
  const { boutiques, formatMoney, receivePurchaseOrder, organization, currentUser } = useApp();

  const [lines, setLines] = useState<ReceptionLine[]>(() =>
    order.items.map((item) => ({
      ...item,
      orderedQuantity: item.quantity,
    }))
  );

  const destBoutique = boutiques.find((b) => b.id === order.boutiqueId);

  const handleReceivedQtyChange = (index: number, qty: number) => {
    const safeQty = Math.max(0, qty);
    setLines((prev) =>
      prev.map((line, idx) =>
        idx === index
          ? {
              ...line,
              quantity: safeQty,
              total: Math.round(safeQty * line.unitCost),
            }
          : line
      )
    );
  };

  const handleUnitCostChange = (index: number, cost: number) => {
    const safeCost = Math.max(0, cost);
    setLines((prev) =>
      prev.map((line, idx) =>
        idx === index
          ? {
              ...line,
              unitCost: safeCost,
              total: Math.round(line.quantity * safeCost),
            }
          : line
      )
    );
  };

  const handleRemoveLine = (index: number) => {
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const activeLines = lines.filter((l) => l.quantity > 0);
  const subtotalHT = Math.round(activeLines.reduce((sum, l) => sum + l.total, 0));
  const vatAmount = Math.round(
    activeLines.reduce((sum, l) => sum + (l.total * l.vatRate) / 100, 0)
  );
  const totalTTC = subtotalHT + vatAmount;
  const hasDiscrepancy =
    lines.length !== order.items.length ||
    lines.some((l) => l.quantity !== l.orderedQuantity);

  const handleConfirmReception = () => {
    if (activeLines.length === 0) return;
    const finalItems: PurchaseItem[] = activeLines.map(
      ({ orderedQuantity: _ordered, ...rest }) => rest
    );
    const ok = receivePurchaseOrder(order.id, finalItems);
    if (!ok) return;
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-white/15 rounded-xl max-w-4xl w-full shadow-2xl overflow-hidden my-6 flex flex-col max-h-[90vh]">
        {/* Top Bar */}
        <div className="px-5 py-3 border-b border-white/10 bg-slate-950 flex items-center justify-between">
          <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
            Validation d&apos;Entrée Marchandises sur Bordereau d&apos;Achat
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {/* Official Bordereau Header */}
          <div className="p-4 bg-slate-950 border border-white/15 rounded-xl flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {organization.logoUrl && isSafeOrganizationLogoUrl(organization.logoUrl) && (
                <div className="bg-white rounded-md p-1.5 shrink-0">
                  <img
                    src={organization.logoUrl}
                    alt={`Logo ${organization.tradeName}`}
                    className="h-10 max-w-[100px] object-contain"
                  />
                </div>
              )}
              <div className="space-y-0.5">
                <div className="text-sm font-extrabold uppercase tracking-tight text-white">
                  {organization.tradeName}
                </div>
                <div className="text-[11px] text-slate-400">
                  {organization.name} · {organization.city}
                </div>
                <div className="text-[11px] text-slate-500">
                  Réceptionnaire :{' '}
                  <span className="text-slate-200 font-medium">{currentUser.name}</span>
                </div>
              </div>
            </div>

            <div className="text-right space-y-1">
              <div className="inline-block px-3 py-1 rounded text-[11px] font-extrabold uppercase tracking-wider bg-emerald-500 text-slate-950">
                Bordereau de Réception Achat
              </div>
              <div className="font-mono text-sm font-bold text-white">
                Réf. {order.orderNumber}
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Date : {new Date().toLocaleDateString('fr-FR')}
              </div>
            </div>
          </div>

          {/* Cartouche */}
          <div className="grid grid-cols-1 sm:grid-cols-2 border border-white/15 rounded-xl bg-slate-950/60 divide-y sm:divide-y-0 sm:divide-x divide-white/10">
            <div className="p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Fournisseur Expéditeur
              </div>
              <div className="font-bold text-white mt-0.5">{order.supplierName}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Dépôt / Boutique d&apos;Entrée en Stock
              </div>
              <div className="font-bold text-emerald-400 mt-0.5">
                {destBoutique?.name || 'Dépôt'} ({destBoutique?.city})
              </div>
            </div>
          </div>

          {lines.length === 0 ? (
            <div className="p-8 border border-dashed border-white/15 rounded-lg text-center text-slate-400">
              Tous les produits ont été retirés de la réception. Fermez cette fenêtre si vous souhaitez annuler le bordereau.
            </div>
          ) : (
            <div className="border border-white/15 rounded-xl overflow-x-auto bg-slate-950/40">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 bg-slate-900/70 text-[10px] uppercase text-slate-400 font-semibold">
                    <th className="py-2.5 px-3 w-10 text-center">N°</th>
                    <th className="py-2.5 px-3">Article &amp; SKU</th>
                    <th className="py-2.5 px-2 text-center">Qté Commandée</th>
                    <th className="py-2.5 px-2 text-center">Qté Reçue</th>
                    <th className="py-2.5 px-2 text-right">P.U. HT</th>
                    <th className="py-2.5 px-3 text-right">Total HT</th>
                    <th className="py-2.5 px-2 text-center w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {lines.map((line, idx) => {
                    const diff = line.quantity - line.orderedQuantity;
                    return (
                      <tr key={line.productId + idx} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 text-center font-mono text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-white">{line.productName}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {line.productReference ? (
                              <span className="text-orange-400 font-bold mr-1.5">
                                {line.productReference}
                              </span>
                            ) : null}
                            {line.sku}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono tabular-nums text-slate-400">
                          {line.orderedQuantity} {line.unit}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <input
                              type="number"
                              min={0}
                              value={line.quantity}
                              onChange={(e) =>
                                handleReceivedQtyChange(idx, Number(e.target.value) || 0)
                              }
                              className="w-20 px-2 py-1 bg-slate-900 border border-white/15 rounded text-center font-mono font-bold text-white"
                            />
                            {diff !== 0 && (
                              <span
                                className={`text-[10px] font-mono font-semibold ${
                                  diff < 0 ? 'text-amber-400' : 'text-emerald-400'
                                }`}
                              >
                                {diff > 0 ? `+${diff}` : diff} {line.unit}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={line.unitCost}
                            onChange={(e) =>
                              handleUnitCostChange(idx, Number(e.target.value) || 0)
                            }
                            className="w-28 px-2 py-1 bg-slate-900 border border-white/15 rounded text-right font-mono text-white"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-white tabular-nums">
                          {formatMoney(line.total)}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(idx)}
                            className="p-1 text-slate-400 hover:text-rose-400 transition-colors"
                            title="Retirer cette ligne"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {hasDiscrepancy && activeLines.length > 0 && (
            <div className="p-3 bg-amber-950/20 border border-amber-500/30 rounded-lg flex items-center gap-2 text-amber-300">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Écart constaté par rapport au bordereau initial : seules les quantités reçues ci-dessus seront portées en stock et facturées.
              </span>
            </div>
          )}

          {/* Summary & Visas */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6 p-3.5 bg-slate-950 border border-white/10 rounded-xl grid grid-cols-2 gap-3 text-[11px]">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Visa Réceptionnaire
                </div>
                <div className="text-white font-semibold mt-1">{currentUser.name}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Visa Magasinier
                </div>
                <div className="text-slate-400 mt-1">{destBoutique?.code || 'DEPOT'}</div>
              </div>
            </div>

            <div className="md:col-span-6 p-3.5 bg-slate-950 border border-white/15 rounded-xl space-y-1.5">
              <div className="flex justify-between text-slate-400">
                <span>Montant initial commandé (TTC)</span>
                <span className="font-mono tabular-nums">{formatMoney(order.totalTTC)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Sous-total HT réceptionné</span>
                <span className="font-mono tabular-nums">{formatMoney(subtotalHT)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>TVA déductible</span>
                <span className="font-mono tabular-nums">{formatMoney(vatAmount)}</span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-white/10">
                <span className="font-bold text-white">Total Réceptionné TTC</span>
                <span className="text-base font-extrabold font-mono text-emerald-400 tabular-nums">
                  {formatMoney(totalTTC)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/10 bg-slate-950 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-lg transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={activeLines.length === 0}
            onClick={handleConfirmReception}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 rounded-lg transition-colors shadow-sm whitespace-nowrap"
          >
            <PackageCheck className="w-4 h-4" />
            <span>Valider le Bordereau de Réception</span>
          </button>
        </div>
      </div>
    </div>
  );
};
