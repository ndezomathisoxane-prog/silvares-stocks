import React, { useMemo, useState } from 'react';
import { Product } from '../../types';
import {
  findExactProductMatch,
  getProductDisplayRef,
  matchesProductSearch,
} from '../../utils/productReference';
import { Check, Plus, Search, Tag, X } from 'lucide-react';

interface ProductSearchPickerProps {
  products: Product[];
  onSelectProduct: (product: Product) => void;
  getAvailableStock?: (productId: string) => number;
  addedProductIds?: string[];
  placeholder?: string;
  actionLabel?: string;
  emptyMessage?: string;
  formatPrice?: (amount: number) => string;
  showPrice?: boolean;
  unitSuffix?: string;
}

export const ProductSearchPicker: React.FC<ProductSearchPickerProps> = ({
  products,
  onSelectProduct,
  getAvailableStock,
  addedProductIds = [],
  placeholder = 'Rechercher par référence (ex: REF-0001), nom, SKU ou code-barres...',
  actionLabel = 'Ajouter',
  emptyMessage = 'Aucun produit trouvé pour cette référence ou recherche.',
  formatPrice,
  showPrice = false,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [lastAddedName, setLastAddedName] = useState<string | null>(null);

  const addedSet = useMemo(() => new Set(addedProductIds), [addedProductIds]);

  const filtered = useMemo(() => {
    if (!query.trim()) return products.slice(0, 12);
    return products.filter((p) => matchesProductSearch(p, query));
  }, [products, query]);

  const handleSelect = (product: Product) => {
    onSelectProduct(product);
    setLastAddedName(`${getProductDisplayRef(product)} · ${product.name}`);
    setQuery('');
    setIsOpen(false);
    setTimeout(() => {
      setLastAddedName((prev) =>
        prev === `${getProductDisplayRef(product)} · ${product.name}` ? null : prev
      );
    }, 2500);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!query.trim()) return;
    const exact = findExactProductMatch(products, query);
    if (exact) {
      handleSelect(exact);
      return;
    }
    if (filtered.length === 1) {
      handleSelect(filtered[0]);
    }
  };

  const showDropdown = isOpen || query.trim().length > 0;

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-orange-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full pl-9 pr-24 py-2 bg-slate-900 border border-white/15 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setIsOpen(false);
              }}
              className="p-1 text-slate-400 hover:text-white rounded"
              title="Effacer la recherche"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-white/10 text-[10px] font-semibold text-slate-300"
          >
            {showDropdown ? 'Masquer' : 'Parcourir'}
          </button>
        </div>
      </div>

      {lastAddedName && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium">
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>Ajouté au bordereau : {lastAddedName}</span>
        </div>
      )}

      {showDropdown && (
        <div className="max-h-44 overflow-y-auto divide-y divide-white/5 border border-white/15 rounded-lg bg-slate-900/95 shadow-lg">
          {filtered.length === 0 ? (
            <div className="p-3 text-center text-[11px] text-slate-400">{emptyMessage}</div>
          ) : (
            filtered.map((p) => {
              const displayRef = getProductDisplayRef(p);
              const stock = getAvailableStock ? getAvailableStock(p.id) : null;
              const isAlreadyAdded = addedSet.has(p.id);

              return (
                <div
                  key={p.id}
                  className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-slate-800/60 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-[10px] font-mono font-bold text-orange-400 shrink-0">
                        <Tag className="w-2.5 h-2.5" />
                        {displayRef}
                      </span>
                      <span className="text-xs font-medium text-white truncate">{p.name}</span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                      <span>SKU: {p.sku}</span>
                      {stock !== null && (
                        <>
                          <span>·</span>
                          <span className={stock <= p.minThreshold ? 'text-amber-400 font-semibold' : ''}>
                            Stock: {stock} {p.unit}
                          </span>
                        </>
                      )}
                      {showPrice && formatPrice && (
                        <>
                          <span>·</span>
                          <span className="text-slate-300">PA: {formatPrice(p.purchasePrice)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelect(p)}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isAlreadyAdded
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                        : 'bg-slate-950 hover:bg-emerald-500 hover:text-slate-950 text-slate-200 border border-white/15'
                    }`}
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isAlreadyAdded ? '+1' : actionLabel}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
