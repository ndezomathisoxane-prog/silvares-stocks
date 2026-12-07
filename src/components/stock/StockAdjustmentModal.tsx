import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { AlertCircle, ArrowDownRight, ArrowUpRight, CheckCircle2, X } from 'lucide-react';

interface StockAdjustmentModalProps {
  onClose: () => void;
  defaultProductId?: string;
  defaultDirection?: 'ENTREE' | 'SORTIE';
}

type EntrySubType = 'ENTREE_STOCK' | 'RECEPTION_FOURNISSEUR';
type ExitSubType = 'SORTIE_STOCK' | 'CASSE_PERTE';

export const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
  onClose,
  defaultProductId,
  defaultDirection = 'ENTREE',
}) => {
  const {
    products,
    boutiques,
    selectedBoutiqueId,
    recordStockAdjustment,
    getProductStockInBoutique,
    organization,
    formatMoney,
  } = useApp();

  const [direction, setDirection] = useState<'ENTREE' | 'SORTIE'>(defaultDirection);
  const [entrySubType, setEntrySubType] = useState<EntrySubType>('ENTREE_STOCK');
  const [exitSubType, setExitSubType] = useState<ExitSubType>('SORTIE_STOCK');
  const [productId, setProductId] = useState<string>(defaultProductId || (products[0]?.id ?? ''));
  const [boutiqueId, setBoutiqueId] = useState<string>(
    selectedBoutiqueId === 'all' ? (boutiques[0]?.id ?? 'b1') : selectedBoutiqueId
  );
  const [quantity, setQuantity] = useState<number>(10);
  const [unitCost, setUnitCost] = useState<number>(() => {
    const p = products.find((prod) => prod.id === (defaultProductId || products[0]?.id));
    return p ? p.purchasePrice : 1000;
  });
  const [reference, setReference] = useState(
    defaultDirection === 'ENTREE' ? 'ENT-MANUEL-' : 'SRT-MANUEL-'
  );
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const selectedProduct = products.find((p) => p.id === productId);
  const currentStock = selectedProduct
    ? getProductStockInBoutique(selectedProduct.id, boutiqueId)
    : 0;
  const projectedStock =
    direction === 'ENTREE'
      ? currentStock + Math.max(0, quantity)
      : organization.allowNegativeStock
      ? currentStock - Math.max(0, quantity)
      : Math.max(0, currentStock - Math.max(0, quantity));

  const effectiveType = direction === 'ENTREE' ? entrySubType : exitSubType;

  const handleDirectionSwitch = (nextDir: 'ENTREE' | 'SORTIE') => {
    setDirection(nextDir);
    setError(null);
    if (nextDir === 'ENTREE' && reference.startsWith('SRT-')) {
      setReference('ENT-MANUEL-');
    } else if (nextDir === 'SORTIE' && (reference.startsWith('ENT-') || reference.startsWith('BL-'))) {
      setReference('SRT-MANUEL-');
    }
  };

  const handleProductChange = (id: string) => {
    setProductId(id);
    setError(null);
    const p = products.find((prod) => prod.id === id);
    if (p) setUnitCost(p.purchasePrice);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!productId || quantity <= 0) {
      setError('Veuillez sélectionner un produit et saisir une quantité strictement positive.');
      return;
    }

    if (direction === 'SORTIE' && !organization.allowNegativeStock && quantity > currentStock) {
      setError(
        `Stock insuffisant dans ce point de vente (${currentStock} ${selectedProduct?.unit || ''} disponible(s)).`
      );
      return;
    }

    const defaultRef =
      effectiveType === 'RECEPTION_FOURNISSEUR'
        ? `BL-${Date.now().toString().slice(-5)}`
        : effectiveType === 'ENTREE_STOCK'
        ? `ENT-${Date.now().toString().slice(-5)}`
        : effectiveType === 'CASSE_PERTE'
        ? `CAS-${Date.now().toString().slice(-5)}`
        : `SRT-${Date.now().toString().slice(-5)}`;

    const ok = recordStockAdjustment({
      productId,
      boutiqueId,
      type: effectiveType,
      quantity,
      unitCost: direction === 'ENTREE' ? unitCost : selectedProduct?.purchasePrice,
      reference: reference.trim() || defaultRef,
      reason:
        reason.trim() ||
        (effectiveType === 'RECEPTION_FOURNISSEUR'
          ? 'Réception fournisseur'
          : effectiveType === 'ENTREE_STOCK'
          ? 'Entrée manuelle de stock'
          : effectiveType === 'CASSE_PERTE'
          ? 'Sortie pour casse / perte'
          : 'Sortie manuelle de stock'),
    });

    if (!ok) {
      setError('Impossible d’enregistrer ce mouvement (quota atteint ou stock insuffisant).');
      return;
    }

    setSubmitted(true);
    setTimeout(() => {
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-white/10 rounded-xl max-w-lg w-full shadow-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">
              {direction === 'ENTREE'
                ? 'Enregistrer une Entrée de Stock'
                : 'Enregistrer une Sortie de Stock'}
            </h2>
            <p className="text-[11px] text-slate-400">
              Traçabilité complète du mouvement et mise à jour immédiate du niveau de stock.
            </p>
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

        {submitted ? (
          <div className="p-8 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h3 className="text-base font-bold text-white">Mouvement enregistré !</h3>
            <p className="text-xs text-slate-300">
              Le journal des entrées et sorties ainsi que le niveau de stock ont été mis à jour.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {/* Direction Toggle: Entrée vs Sortie */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 border border-white/10 rounded-lg">
              <button
                type="button"
                onClick={() => handleDirectionSwitch('ENTREE')}
                className={`py-2 text-xs font-bold rounded-md flex items-center justify-center gap-1.5 transition-all ${
                  direction === 'ENTREE'
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ArrowDownRight className="w-4 h-4" />
                <span>Entrée de stock (+)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDirectionSwitch('SORTIE')}
                className={`py-2 text-xs font-bold rounded-md flex items-center justify-center gap-1.5 transition-all ${
                  direction === 'SORTIE'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>Sortie de stock (-)</span>
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Sub-category of movement */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Nature du mouvement :
              </label>
              {direction === 'ENTREE' ? (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setEntrySubType('ENTREE_STOCK')}
                    className={`px-3 py-2 rounded-lg border font-medium text-left transition-colors ${
                      entrySubType === 'ENTREE_STOCK'
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300 font-semibold'
                        : 'bg-slate-950 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    Entrée manuelle / Dotation
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntrySubType('RECEPTION_FOURNISSEUR')}
                    className={`px-3 py-2 rounded-lg border font-medium text-left transition-colors ${
                      entrySubType === 'RECEPTION_FOURNISSEUR'
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300 font-semibold'
                        : 'bg-slate-950 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    Réception fournisseur (BL)
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setExitSubType('SORTIE_STOCK')}
                    className={`px-3 py-2 rounded-lg border font-medium text-left transition-colors ${
                      exitSubType === 'SORTIE_STOCK'
                        ? 'bg-white/15 border-white text-white font-semibold'
                        : 'bg-slate-950 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    Sortie manuelle / Usage interne
                  </button>
                  <button
                    type="button"
                    onClick={() => setExitSubType('CASSE_PERTE')}
                    className={`px-3 py-2 rounded-lg border font-medium text-left transition-colors ${
                      exitSubType === 'CASSE_PERTE'
                        ? 'bg-rose-500/15 border-rose-500 text-rose-300 font-semibold'
                        : 'bg-slate-950 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    Casse / Perte / Péremption
                  </button>
                </div>
              )}
            </div>

            {/* Product & Boutique */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Article concerné :
                </label>
                <select
                  value={productId}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {products.length === 0 ? (
                    <option value="">Aucun produit dans le catalogue</option>
                  ) : (
                    products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Point de vente ou Dépôt :
                </label>
                <select
                  value={boutiqueId}
                  onChange={(e) => {
                    setBoutiqueId(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-3 py-2 bg-slate-950 border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  {boutiques.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.city})
                    </option>
                  ))}
                </select>
              </div>

              {/* Live stock before -> after bar */}
              {selectedProduct && (
                <div className="px-3 py-2 rounded-lg bg-slate-950 border border-white/10 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Impact sur le stock boutique :</span>
                  <div className="font-mono tabular-nums flex items-center gap-2">
                    <span className="text-slate-300">{currentStock}</span>
                    <span className="text-slate-500">→</span>
                    <span
                      className={`font-bold ${
                        direction === 'ENTREE' ? 'text-emerald-400' : 'text-white'
                      }`}
                    >
                      {projectedStock} {selectedProduct.unit}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Quantité {direction === 'ENTREE' ? 'à entrer' : 'à sortir'} :
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      required
                      value={quantity}
                      onChange={(e) => {
                        setQuantity(Number(e.target.value) || 0);
                        setError(null);
                      }}
                      className="w-full px-3 py-2 bg-slate-950 border border-white/15 rounded-lg text-xs font-mono text-white"
                    />
                    <span className="text-xs text-slate-400 font-mono">
                      {selectedProduct?.unit || ''}
                    </span>
                  </div>
                </div>

                {direction === 'ENTREE' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Coût unitaire d&apos;achat (CUMP) :
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={unitCost}
                      onChange={(e) => setUnitCost(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-slate-950 border border-white/15 rounded-lg text-xs font-mono text-white"
                    />
                  </div>
                )}
              </div>

              {direction === 'ENTREE' && (
                <div className="p-3 bg-slate-950 rounded-lg border border-white/10 text-[11px] text-slate-300 flex justify-between">
                  <span>Valorisation totale de l&apos;entrée :</span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    {formatMoney(quantity * unitCost)}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Référence / N° de pièce :
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder={
                    direction === 'ENTREE' ? 'Ex: BL-FOURN-204' : 'Ex: SRT-INTERNE-012'
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-white/15 rounded-lg text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Motif / Observation :
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    direction === 'ENTREE'
                      ? 'Ex: Réapprovisionnement direct ou ajustement d’entrée'
                      : 'Ex: Consommation interne, échantillon client ou casse rayon'
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-white/15 rounded-lg text-xs text-white"
                />
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-lg transition-colors"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={!selectedProduct}
                className={`px-5 py-2 text-xs font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 ${
                  direction === 'ENTREE'
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-white hover:bg-slate-200 text-slate-950'
                }`}
              >
                {direction === 'ENTREE' ? 'Valider l’entrée (+)' : 'Valider la sortie (-)'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
