import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Product, TransferNote } from '../../types';
import { getProductDisplayRef } from '../../utils/productReference';
import { ProductSearchPicker } from './ProductSearchPicker';
import { isSafeOrganizationLogoUrl } from '../../utils/organizationLogo';
import { X, Plus, Trash2, Printer, CheckCircle } from 'lucide-react';

interface StockTransferModalProps {
  onClose: () => void;
}

export const StockTransferModal: React.FC<StockTransferModalProps> = ({ onClose }) => {
  const {
    boutiques,
    products,
    transferStock,
    transferNotes,
    getProductStockInBoutique,
    organization,
    currentUser,
  } = useApp();

  const [sourceId, setSourceId] = useState<string>(
    boutiques.find((b) => b.isDepot)?.id || boutiques[0]?.id || 'b3'
  );
  const [destId, setDestId] = useState<string>(
    boutiques.find((b) => !b.isDepot)?.id || boutiques[1]?.id || boutiques[0]?.id || 'b1'
  );
  const [transferItems, setTransferItems] = useState<{ productId: string; quantity: number }[]>([
    { productId: products[0]?.id || '', quantity: 10 },
  ]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [createdNote, setCreatedNote] = useState<TransferNote | null>(null);

  const previewRef = `TRF-${new Date().getFullYear()}-${String(transferNotes.length + 1).padStart(3, '0')}`;

  const addItemRow = () => {
    setTransferItems((prev) => [...prev, { productId: products[0]?.id || '', quantity: 5 }]);
  };

  const handleSelectPickerProduct = (prod: Product) => {
    setTransferItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.productId === prod.id);
      if (existingIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { productId: prod.id, quantity: 1 }];
    });
    setError(null);
  };

  const removeItemRow = (idx: number) => {
    setTransferItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateItemRow = (idx: number, field: 'productId' | 'quantity', value: string | number) => {
    setTransferItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (sourceId === destId) {
      setError('La boutique source et la boutique destination doivent être différentes.');
      return;
    }

    if (transferItems.length === 0 || transferItems.some((i) => !i.productId || i.quantity <= 0)) {
      setError('Vérifiez que chaque ligne possède un article et une quantité positive.');
      return;
    }

    const note = transferStock(sourceId, destId, transferItems, notes);
    if (!note) {
      setError('Impossible de valider le bordereau de transfert.');
      return;
    }
    setCreatedNote(note);
  };

  const sourceBoutique = boutiques.find((b) => b.id === sourceId);
  const destBoutique = boutiques.find((b) => b.id === destId);

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-white/15 rounded-xl max-w-3xl w-full shadow-2xl overflow-hidden my-6 flex flex-col max-h-[92vh]">
        {/* Top Modal Bar */}
        <div className="no-print px-5 py-3 border-b border-white/10 bg-slate-950 flex items-center justify-between">
          <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
            Bordereau de Transfert Inter-Magasins (Sortie Source + Entrée Destination)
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

        {createdNote ? (
          <div className="p-6 space-y-4 overflow-y-auto">
            <div className="no-print flex items-center gap-2 p-3 bg-emerald-500/15 border border-emerald-500/30 rounded-lg text-emerald-300 text-xs">
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Bordereau validé ! Le stock expéditeur a été sorti et le stock destinataire a été entré.
              </span>
            </div>

            {/* Bordereau de Transfert Preview */}
            <div
              id="printable-transfer-slip"
              className="bg-white text-slate-950 p-6 rounded-lg font-mono text-xs shadow-md border border-slate-200 space-y-4"
            >
              <div className="text-center pb-3 border-b-2 border-slate-900">
                {organization.logoUrl && isSafeOrganizationLogoUrl(organization.logoUrl) && (
                  <img
                    src={organization.logoUrl}
                    alt={`Logo ${organization.tradeName}`}
                    className="h-12 max-w-[140px] object-contain mx-auto mb-2"
                  />
                )}
                <h3 className="font-extrabold text-sm uppercase">{organization.tradeName}</h3>
                <div className="text-[11px] font-bold text-slate-800 mt-0.5">
                  BORDEREAU DE TRANSFERT INTER-MAGASINS N° {createdNote.transferNumber}
                </div>
                <div className="text-[10px] text-slate-600">
                  Date : {new Date(createdNote.date).toLocaleString('fr-FR')} · Opérateur :{' '}
                  {createdNote.createdBy}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 py-2 border-b border-slate-300 text-[11px]">
                <div>
                  <div className="font-bold text-slate-700">SORTIE EXPÉDITEUR (DÉPART) :</div>
                  <div className="font-semibold text-slate-900">{sourceBoutique?.name}</div>
                  <div className="text-slate-600">{sourceBoutique?.city}</div>
                </div>
                <div>
                  <div className="font-bold text-slate-700">ENTRÉE DESTINATAIRE (ARRIVÉE) :</div>
                  <div className="font-semibold text-slate-900">{destBoutique?.name}</div>
                  <div className="text-slate-600">{destBoutique?.city}</div>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="py-1.5 px-2 border border-slate-800 w-10 text-center">N°</th>
                    <th className="py-1.5 px-2 border border-slate-800">DÉSIGNATION ARTICLE</th>
                    <th className="py-1.5 px-2 border border-slate-800 text-right">
                      QUANTITÉ TRANSFÉRÉE
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {createdNote.items.map((item, idx) => (
                    <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                      <td className="py-1.5 px-2 border border-slate-300 text-center">{idx + 1}</td>
                      <td className="py-1.5 px-2 border border-slate-300">
                        {item.productReference ? `[${item.productReference}] ` : ''}
                        {item.productName}
                      </td>
                      <td className="py-1.5 px-2 border border-slate-300 text-right font-bold tabular-nums">
                        {item.quantity} unités
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {createdNote.notes && (
                <div className="py-1 text-[10px] text-slate-600 italic">
                  Observation : {createdNote.notes}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 pt-4 text-[10px] text-slate-700 border-t border-slate-300">
                <div>Visa Magasinier Expéditeur : __________________</div>
                <div>Visa Gérant Réceptionnaire : __________________</div>
              </div>
            </div>

            <div className="no-print flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer le Bordereau</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-lg"
              >
                Terminer
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {/* Official Bordereau Document Header */}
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
                      Établi par :{' '}
                      <span className="text-slate-200 font-medium">{currentUser.name}</span>
                    </div>
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <div className="inline-block px-3 py-1 rounded text-[11px] font-extrabold uppercase tracking-wider bg-emerald-500 text-slate-950">
                    Bordereau de Transfert
                  </div>
                  <div className="font-mono text-sm font-bold text-white">N° {previewRef}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Date : {new Date().toLocaleDateString('fr-FR')}
                  </div>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                  {error}
                </div>
              )}

              {/* Cartouche Origin & Destination */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-white/15 rounded-xl bg-slate-950/60 divide-y sm:divide-y-0 sm:divide-x divide-white/10">
                <div className="p-3.5 space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    1. Sortie : Boutique / Dépôt Source *
                  </label>
                  <select
                    value={sourceId}
                    onChange={(e) => {
                      setSourceId(e.target.value);
                      setError(null);
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500 font-medium"
                  >
                    {boutiques.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city}) {b.isDepot ? '· Dépôt' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-3.5 space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    2. Entrée : Boutique Destinataire *
                  </label>
                  <select
                    value={destId}
                    onChange={(e) => {
                      setDestId(e.target.value);
                      setError(null);
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500 font-medium"
                  >
                    {boutiques.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Quick Search by Product Reference */}
              {products.length > 0 && (
                <div className="p-3.5 bg-slate-950/60 border border-white/10 rounded-xl space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Rechercher un Article par Référence (Stock Source)
                  </div>
                  <ProductSearchPicker
                    products={products}
                    onSelectProduct={handleSelectPickerProduct}
                    getAvailableStock={(id) => getProductStockInBoutique(id, sourceId)}
                    addedProductIds={transferItems.map((i) => i.productId)}
                  />
                </div>
              )}

              {/* Numbered Transfer Lines Table */}
              <div className="border border-white/15 rounded-xl overflow-hidden bg-slate-950/40">
                <div className="px-4 py-2.5 border-b border-white/10 bg-slate-950 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Lignes du Bordereau de Transfert ({transferItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={addItemRow}
                    className="flex items-center gap-1 px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] rounded-md transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter une ligne</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 bg-slate-900/70 text-[10px] uppercase text-slate-400 font-semibold">
                        <th className="py-2.5 px-3 w-10 text-center">N°</th>
                        <th className="py-2.5 px-3">Article &amp; Dispo Source</th>
                        <th className="py-2.5 px-3 text-right w-28">Quantité</th>
                        <th className="py-2.5 px-2 w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {transferItems.map((item, idx) => {
                        const availableInSource = getProductStockInBoutique(item.productId, sourceId);
                        const isExceeded = item.quantity > availableInSource;

                        return (
                          <tr key={idx} className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-3 text-center font-mono text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3">
                              <select
                                value={item.productId}
                                onChange={(e) => updateItemRow(idx, 'productId', e.target.value)}
                                className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/15 rounded text-xs text-white"
                              >
                                {products.map((p) => {
                                  const stockCount = getProductStockInBoutique(p.id, sourceId);
                                  return (
                                    <option key={p.id} value={p.id}>
                                      [{getProductDisplayRef(p)}] {p.name} (Dispo source : {stockCount} {p.unit})
                                    </option>
                                  );
                                })}
                              </select>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) =>
                                  updateItemRow(idx, 'quantity', Number(e.target.value) || 1)
                                }
                                className={`w-24 px-2 py-1.5 bg-slate-900 border rounded text-xs font-mono font-bold text-white text-right ${
                                  isExceeded ? 'border-rose-500 text-rose-400' : 'border-white/15'
                                }`}
                              />
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeItemRow(idx)}
                                disabled={transferItems.length === 1}
                                className="text-slate-500 hover:text-rose-400 p-1 disabled:opacity-30"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Observations / Motif de Transfert
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Réapprovisionnement avant rush du weekend - Transporteur..."
                  className="w-full px-3 py-2 bg-slate-950 border border-white/15 rounded-lg text-xs text-white"
                />
              </div>
            </div>

            {/* Actions */}
            <div className="p-4 border-t border-white/10 bg-slate-950 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-lg transition-colors"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-lg transition-colors shadow-sm"
              >
                Valider le Bordereau de Transfert
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
