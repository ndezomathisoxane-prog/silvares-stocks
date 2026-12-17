import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InventorySession, Product, StockMovement, StockMovementType } from '../../types';
import {
  Plus,
  ArrowRightLeft,
  ClipboardCheck,
  Search,
  Edit2,
  Trash2,
  ArrowDownRight,
  ArrowUpRight,
  Layers,
  FileText,
  Printer,
  Calculator,
  History,
  ChevronDown,
  ChevronRight,
  ArrowLeftRight,
} from 'lucide-react';
import { ProductModal } from './ProductModal';
import { StockAdjustmentModal } from './StockAdjustmentModal';
import { StockTransferModal } from './StockTransferModal';
import { InventoryCountModal } from './InventoryCountModal';
import { InventoryPrintModal } from './InventoryPrintModal';
import { PriceCalculatorModal } from './PriceCalculatorModal';
import { getProductDisplayRef, matchesProductSearch } from '../../utils/productReference';

const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  ENTREE_STOCK: 'Entrée manuelle',
  RECEPTION_FOURNISSEUR: 'Réception fournisseur',
  RETOUR_CLIENT: 'Retour client',
  RETOUR_FOURNISSEUR: 'Retour fournisseur',
  TRANSFERT_ENTRANT: 'Transfert entrant',
  SORTIE_STOCK: 'Sortie manuelle',
  CASSE_PERTE: 'Casse / Perte',
  VENTE: 'Vente caisse',
  TRANSFERT_SORTANT: 'Transfert sortant',
  AJUSTEMENT_INVENTAIRE: 'Régularisation inventaire',
};

const getMovementDirection = (m: StockMovement): 'ENTREE' | 'SORTIE' => {
  if (m.direction) return m.direction;
  if (
    m.type === 'ENTREE_STOCK' ||
    m.type === 'RECEPTION_FOURNISSEUR' ||
    m.type === 'RETOUR_CLIENT' ||
    m.type === 'TRANSFERT_ENTRANT'
  ) {
    return 'ENTREE';
  }
  if (m.type === 'AJUSTEMENT_INVENTAIRE') {
    return m.quantity >= 0 ? 'ENTREE' : 'SORTIE';
  }
  return 'SORTIE';
};

export const StockScreen: React.FC = () => {
  const {
    products,
    deleteProduct,
    selectedBoutiqueId,
    boutiques,
    formatMoney,
    getProductStockInBoutique,
    transferNotes,
    stockMovements,
    inventoryHistory,
    productCategories,
  } = useApp();

  // Search & Filters (Catalog)
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'in_stock' | 'normal' | 'alert' | 'out'
  >('all');
  const [activeSubTab, setActiveSubTab] = useState<
    'catalog' | 'movements' | 'inventories' | 'transfers'
  >('catalog');

  // Filters (Movements)
  const [movementSearch, setMovementSearch] = useState('');
  const [movementDirectionFilter, setMovementDirectionFilter] = useState<'all' | 'ENTREE' | 'SORTIE'>('all');
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>('all');

  // Expanded Inventory Session state (undefined = auto-expand latest session)
  const [expandedInventoryId, setExpandedInventoryId] = useState<string | null | undefined>(undefined);

  // Modals state
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
  const [adjustmentProductId, setAdjustmentProductId] = useState<string | undefined>();
  const [adjustmentDirection, setAdjustmentDirection] = useState<'ENTREE' | 'SORTIE'>('ENTREE');
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showInventoryModal, setShowInventoryModal] = useState(false);
  const [editingInventorySession, setEditingInventorySession] =
    useState<InventorySession | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showPriceCalculator, setShowPriceCalculator] = useState(false);
  const [calculatorProduct, setCalculatorProduct] = useState<Product | null>(null);

  // Active boutique label
  const activeBoutique = boutiques.find((b) => b.id === selectedBoutiqueId);
  const boutiqueLabel =
    selectedBoutiqueId === 'all' ? 'Tout le Réseau (Toutes Boutiques)' : activeBoutique?.name;

  const availableCategories = useMemo(
    () =>
      Array.from(
        new Set([...productCategories, ...products.map((p) => p.category).filter(Boolean)])
      ),
    [productCategories, products]
  );

  // Filtered products list
  const filteredProducts = products.filter((p) => {
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;

    const currentQty = getProductStockInBoutique(p.id, selectedBoutiqueId);
    if (statusFilter === 'in_stock' && currentQty <= 0) return false;
    if (statusFilter === 'out' && currentQty > 0) return false;
    if (statusFilter === 'alert' && (currentQty > p.minThreshold || currentQty === 0)) return false;
    if (statusFilter === 'normal' && currentQty <= p.minThreshold) return false;

    return matchesProductSearch(p, searchQuery);
  });

  // Calculate stock valuations for active scope
  let totalStockUnits = 0;
  let totalPurchaseValuation = 0;
  let totalSellingValuation = 0;
  let alertCount = 0;
  let outOfStockCount = 0;

  products.forEach((p) => {
    const qty = getProductStockInBoutique(p.id, selectedBoutiqueId);
    totalStockUnits += qty;
    totalPurchaseValuation += qty * p.purchasePrice;
    totalSellingValuation += qty * p.sellingPrice;
    if (qty === 0) outOfStockCount++;
    else if (qty <= p.minThreshold) alertCount++;
  });

  const inStockCount = products.length - outOfStockCount;

  const dormantGrossMargin = Math.max(0, totalSellingValuation - totalPurchaseValuation);

  // Scoped movements & KPI calculations
  const scopedMovements = useMemo(() => {
    return stockMovements.filter(
      (m) => selectedBoutiqueId === 'all' || m.boutiqueId === selectedBoutiqueId
    );
  }, [stockMovements, selectedBoutiqueId]);

  const productRefById = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => {
      if (p.reference) map.set(p.id, p.reference);
    });
    return map;
  }, [products]);

  const filteredMovements = useMemo(() => {
    const q = movementSearch.trim().toLowerCase();
    return scopedMovements.filter((m) => {
      const dir = getMovementDirection(m);
      if (movementDirectionFilter !== 'all' && dir !== movementDirectionFilter) return false;
      if (movementTypeFilter !== 'all' && m.type !== movementTypeFilter) return false;
      if (!q) return true;
      const prodRef = m.productReference || productRefById.get(m.productId) || '';
      return (
        m.productName.toLowerCase().includes(q) ||
        prodRef.toLowerCase().includes(q) ||
        (m.sku || '').toLowerCase().includes(q) ||
        m.reference.toLowerCase().includes(q) ||
        (m.reason || '').toLowerCase().includes(q) ||
        m.userName.toLowerCase().includes(q)
      );
    });
  }, [scopedMovements, movementSearch, movementDirectionFilter, movementTypeFilter, productRefById]);

  const movementStats = useMemo(() => {
    let entriesUnits = 0;
    let entriesValue = 0;
    let exitsUnits = 0;
    let exitsValue = 0;

    filteredMovements.forEach((m) => {
      const dir = getMovementDirection(m);
      const absQty = Math.abs(m.quantity);
      const val = absQty * m.unitCost;
      if (dir === 'ENTREE') {
        entriesUnits += absQty;
        entriesValue += val;
      } else {
        exitsUnits += absQty;
        exitsValue += val;
      }
    });

    return {
      entriesUnits,
      entriesValue,
      exitsUnits,
      exitsValue,
      netUnits: entriesUnits - exitsUnits,
      netValue: entriesValue - exitsValue,
    };
  }, [filteredMovements]);

  // Scoped inventory sessions
  const scopedInventories = useMemo(() => {
    return inventoryHistory.filter(
      (s) => selectedBoutiqueId === 'all' || s.boutiqueId === selectedBoutiqueId
    );
  }, [inventoryHistory, selectedBoutiqueId]);

  const effectiveExpandedId =
    expandedInventoryId === undefined ? scopedInventories[0]?.id ?? null : expandedInventoryId;

  const handleEdit = (p: Product) => {
    setEditingProduct(p);
    setShowProductModal(true);
  };

  const openMovementModal = (dir: 'ENTREE' | 'SORTIE', prodId?: string) => {
    setAdjustmentDirection(dir);
    setAdjustmentProductId(prodId);
    setShowAdjustmentModal(true);
  };

  const handleDelete = (p: Product) => {
    if (window.confirm(`Confirmez-vous la suppression de l'article "${p.name}" ?`)) {
      deleteProduct(p.id);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Title & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white flex items-center gap-2">
            Gestion des Stocks &amp; Entrepôts
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Périmètre actif : <span className="text-emerald-400 font-medium">{boutiqueLabel}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCalculatorProduct(null);
              setShowPriceCalculator(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-lg text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5 text-emerald-400" />
            <span>Calculateur de Prix</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-lg text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-slate-300" />
            <span>Imprimer Inventaire</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingInventorySession(null);
              setShowInventoryModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-lg text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Inventaire Physique</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTransferModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-lg text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-amber-400" />
            <span>Transfert</span>
          </button>

          <button
            type="button"
            onClick={() => openMovementModal('ENTREE')}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 rounded-lg text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
          >
            <ArrowDownRight className="w-3.5 h-3.5" />
            <span>Bordereau Entrée / Sortie</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setShowProductModal(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-xs transition-colors shadow-sm whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nouveau Produit</span>
          </button>
        </div>
      </div>

      {/* Stock Valuation KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
        <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Total Références</span>
          <div className="text-lg font-bold font-mono text-white tabular-nums mt-0.5">
            {products.length} réf.
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">{totalStockUnits} unités en rayon</div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Valeur d&apos;Achat HT</span>
          <div className="text-lg font-bold font-mono text-emerald-400 tabular-nums mt-0.5">
            {formatMoney(totalPurchaseValuation)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Coût d&apos;acquisition immobilisé</div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Valeur Vente Estimée</span>
          <div className="text-lg font-bold font-mono text-white tabular-nums mt-0.5">
            {formatMoney(totalSellingValuation)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Chiffre d&apos;affaires potentiel</div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl">
          <span className="text-[11px] font-medium text-slate-400">Marge Brute Dormante</span>
          <div className="text-lg font-bold font-mono text-amber-400 tabular-nums mt-0.5">
            {formatMoney(dormantGrossMargin)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Bénéfice brut prévisionnel</div>
        </div>

        <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl col-span-2 sm:col-span-4 lg:col-span-1">
          <span className="text-[11px] font-medium text-slate-400">Alertes Rupture</span>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-lg font-bold font-mono text-rose-400 tabular-nums">
              {outOfStockCount}
            </span>
            <span className="text-xs text-slate-500">rupture(s) /</span>
            <span className="text-lg font-bold font-mono text-amber-400 tabular-nums">
              {alertCount}
            </span>
            <span className="text-xs text-slate-500">faible(s)</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Besoin de réapprovisionnement</div>
        </div>
      </div>

      {/* Sub-tabs: Catalog | Movements | Inventories | Transfers */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('catalog')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            activeSubTab === 'catalog'
              ? 'bg-emerald-500 text-slate-950 font-bold'
              : 'text-slate-400 hover:text-white hover:bg-slate-900'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Catalogue &amp; Stocks ({products.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('movements')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            activeSubTab === 'movements'
              ? 'bg-emerald-500 text-slate-950 font-bold'
              : 'text-slate-400 hover:text-white hover:bg-slate-900'
          }`}
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>Mouvements : Entrées &amp; Sorties ({scopedMovements.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('inventories')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            activeSubTab === 'inventories'
              ? 'bg-emerald-500 text-slate-950 font-bold'
              : 'text-slate-400 hover:text-white hover:bg-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Historique des Inventaires ({scopedInventories.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('transfers')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            activeSubTab === 'transfers'
              ? 'bg-emerald-500 text-slate-950 font-bold'
              : 'text-slate-400 hover:text-white hover:bg-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Bons de Transferts ({transferNotes.length})</span>
        </button>
      </div>

      {/* TAB 1: CATALOG */}
      {activeSubTab === 'catalog' && (
        <div className="bg-slate-900 border border-white/10 rounded-xl overflow-hidden shadow-sm">
          {/* Filters Bar */}
          <div className="p-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-slate-950/40">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Rechercher par référence (REF-0001), nom, SKU, code-barres ou fournisseur..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-white/15 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-1.5 bg-slate-950 border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="all">Toutes les catégories</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap items-center bg-slate-950 p-0.5 rounded-lg border border-white/15 text-xs">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === 'all'
                      ? 'bg-white text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Tous
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('in_stock')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === 'in_stock'
                      ? 'bg-cyan-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  En stock ({inStockCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('normal')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === 'normal'
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('alert')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === 'alert'
                      ? 'bg-amber-500/20 text-amber-400 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Critique ({alertCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('out')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === 'out'
                      ? 'bg-rose-500/20 text-rose-400 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Rupture ({outOfStockCount})
                </button>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] text-slate-400 uppercase font-semibold">
                  <th className="py-3 px-4">Article</th>
                  <th className="py-3 px-4">Catégorie</th>
                  <th className="py-3 px-4 text-center">Stock Dispo</th>
                  <th className="py-3 px-4 text-right">Prix Achat (HT)</th>
                  <th className="py-3 px-4 text-right">Prix Vente (TTC)</th>
                  <th className="py-3 px-4 text-right">Marge Brute</th>
                  <th className="py-3 px-4 text-right">Valeur Stock</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-medium">
                {filteredProducts.map((product) => {
                  const currentStock = getProductStockInBoutique(product.id, selectedBoutiqueId);
                  const isLow = currentStock <= product.minThreshold && currentStock > 0;
                  const isOut = currentStock <= 0;
                  const marginAmt = product.sellingPrice - product.purchasePrice;
                  const marginPct = product.sellingPrice > 0 ? (marginAmt / product.sellingPrice) * 100 : 0;
                  const lineValuation = currentStock * product.purchasePrice;

                  return (
                    <tr key={product.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-[10px] font-mono font-bold text-orange-400 shrink-0">
                            {getProductDisplayRef(product)}
                          </span>
                          <span className="font-semibold text-white">{product.name}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                          {product.sku} · EAN: {product.barcode}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-slate-300">
                        <span>{product.category.split(' & ')[0]}</span>
                        <div className="text-[10px] text-slate-500">{product.supplier}</div>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span
                          className={`font-mono tabular-nums text-xs font-bold px-2 py-0.5 rounded ${
                            isOut
                              ? 'text-rose-400 bg-rose-950/40 border border-rose-900/30'
                              : isLow
                              ? 'text-amber-400 bg-amber-950/40 border border-amber-900/30'
                              : 'text-emerald-400 bg-emerald-950/40 border border-emerald-900/30'
                          }`}
                        >
                          {currentStock} {product.unit}
                        </span>
                        <div className="text-[9px] text-slate-500 mt-0.5 font-mono tabular-nums">
                          Seuil min: {product.minThreshold}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {formatMoney(product.purchasePrice)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-white">
                        {formatMoney(product.sellingPrice)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-bold text-emerald-400">{formatMoney(marginAmt)}</div>
                        <div className="text-[10px] text-slate-400">{marginPct.toFixed(0)}%</div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 font-semibold">
                        {formatMoney(lineValuation)}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openMovementModal('ENTREE', product.id)}
                            className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-slate-800 rounded transition-colors"
                            title="Entrée rapide de stock (+)"
                          >
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openMovementModal('SORTIE', product.id)}
                            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors"
                            title="Sortie rapide de stock (-)"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCalculatorProduct(product);
                              setShowPriceCalculator(true);
                            }}
                            className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-slate-800 rounded transition-colors"
                            title="Calculer le prix de vente conseillé"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(product)}
                            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors"
                            title="Modifier fiche produit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(product)}
                            className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded transition-colors"
                            title="Supprimer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filteredProducts.length === 0 && (
            <div className="p-8 text-center text-slate-400 text-xs space-y-3">
              <p>
                {products.length === 0
                  ? 'Votre catalogue est vide. Ajoutez vos premiers articles pour démarrer.'
                  : 'Aucun produit ne correspond à ces critères de recherche.'}
              </p>
              {products.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setShowProductModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ajouter mon premier produit</span>
                </button>
              )}
            </div>
          )}

          {/* Footer count summary */}
          <div className="p-3 border-t border-white/10 text-[11px] text-slate-400 flex justify-between items-center bg-slate-950/40">
            <span>Affichage de {filteredProducts.length} sur {products.length} références</span>
            <span>
              Valorisation totale affichée :{' '}
              <strong className="text-emerald-400 font-mono tabular-nums">
                {formatMoney(totalPurchaseValuation)}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* TAB 2: STOCK MOVEMENTS (ENTREES & SORTIES) */}
      {activeSubTab === 'movements' && (
        <div className="space-y-4">
          {/* Movements KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl">
              <div className="text-[11px] font-medium text-slate-400">Total Entrées (+)</div>
              <div className="text-lg font-bold font-mono text-emerald-400 tabular-nums mt-0.5">
                +{movementStats.entriesUnits} unités
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                {formatMoney(movementStats.entriesValue)}
              </div>
            </div>

            <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl">
              <div className="text-[11px] font-medium text-slate-400">Total Sorties (-)</div>
              <div className="text-lg font-bold font-mono text-white tabular-nums mt-0.5">
                -{movementStats.exitsUnits} unités
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                {formatMoney(movementStats.exitsValue)}
              </div>
            </div>

            <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl">
              <div className="text-[11px] font-medium text-slate-400">Variation Nette</div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                  movementStats.netUnits > 0
                    ? 'text-emerald-400'
                    : movementStats.netUnits < 0
                    ? 'text-rose-400'
                    : 'text-white'
                }`}
              >
                {movementStats.netUnits > 0 ? `+${movementStats.netUnits}` : movementStats.netUnits}{' '}
                unités
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                {formatMoney(movementStats.netValue)}
              </div>
            </div>

            <div className="p-3.5 bg-slate-900 border border-white/10 rounded-xl">
              <div className="text-[11px] font-medium text-slate-400">Mouvements Tracés</div>
              <div className="text-lg font-bold font-mono text-white tabular-nums mt-0.5">
                {filteredMovements.length}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                sur {scopedMovements.length} dans le périmètre
              </div>
            </div>
          </div>

          <div className="bg-slate-900 border border-white/10 rounded-xl overflow-hidden shadow-sm">
            {/* Movements Toolbar */}
            <div className="p-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-slate-950/40">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filtrer par réf. produit, article, SKU, N° pièce, motif..."
                    value={movementSearch}
                    onChange={(e) => setMovementSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-white/15 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Direction Filter */}
                <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-white/15 text-xs">
                  <button
                    type="button"
                    onClick={() => setMovementDirectionFilter('all')}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      movementDirectionFilter === 'all'
                        ? 'bg-white text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Tous
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovementDirectionFilter('ENTREE')}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      movementDirectionFilter === 'ENTREE'
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Entrées (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovementDirectionFilter('SORTIE')}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      movementDirectionFilter === 'SORTIE'
                        ? 'bg-white text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Sorties (-)
                  </button>
                </div>

                <select
                  value={movementTypeFilter}
                  onChange={(e) => setMovementTypeFilter(e.target.value)}
                  className="px-3 py-1.5 bg-slate-950 border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">Tous les types</option>
                  <option value="ENTREE_STOCK">Entrée manuelle</option>
                  <option value="RECEPTION_FOURNISSEUR">Réception fournisseur</option>
                  <option value="SORTIE_STOCK">Sortie manuelle</option>
                  <option value="CASSE_PERTE">Casse / Perte</option>
                  <option value="VENTE">Vente caisse</option>
                  <option value="RETOUR_CLIENT">Retour client</option>
                  <option value="RETOUR_FOURNISSEUR">Retour fournisseur</option>
                  <option value="TRANSFERT_ENTRANT">Transfert entrant</option>
                  <option value="TRANSFERT_SORTANT">Transfert sortant</option>
                  <option value="AJUSTEMENT_INVENTAIRE">Régularisation inventaire</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openMovementModal('ENTREE')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors whitespace-nowrap"
                >
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  <span>Bordereau d&apos;Entrée (+)</span>
                </button>
                <button
                  type="button"
                  onClick={() => openMovementModal('SORTIE')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-200 text-slate-950 font-bold text-xs rounded-lg transition-colors whitespace-nowrap"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Bordereau de Sortie (-)</span>
                </button>
              </div>
            </div>

            {/* Movements Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] text-slate-400 uppercase font-semibold">
                    <th className="py-3 px-4">Date &amp; Heure</th>
                    <th className="py-3 px-4">Sens</th>
                    <th className="py-3 px-4">Nature &amp; Pièce</th>
                    <th className="py-3 px-4">Article &amp; SKU</th>
                    <th className="py-3 px-4">Boutique</th>
                    <th className="py-3 px-4 text-right">Variation</th>
                    <th className="py-3 px-4 text-right">Avant → Après</th>
                    <th className="py-3 px-4 text-right">Valeur</th>
                    <th className="py-3 px-4">Motif &amp; Opérateur</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-medium">
                  {filteredMovements.map((m) => {
                    const dir = getMovementDirection(m);
                    const isEntry = dir === 'ENTREE';
                    const absQty = Math.abs(m.quantity);
                    const val = absQty * m.unitCost;
                    const boutiqueName =
                      m.boutiqueName || boutiques.find((b) => b.id === m.boutiqueId)?.name || m.boutiqueId;
                    const hasBeforeAfter =
                      typeof m.previousStock === 'number' && typeof m.newStock === 'number';

                    return (
                      <tr key={m.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-300 whitespace-nowrap">
                          <div>{new Date(m.date).toLocaleDateString('fr-FR')}</div>
                          <div className="text-[10px] text-slate-500">
                            {new Date(m.date).toLocaleTimeString('fr-FR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                              isEntry
                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                : 'bg-white/10 text-white border border-white/20'
                            }`}
                          >
                            {isEntry ? (
                              <ArrowDownRight className="w-3 h-3" />
                            ) : (
                              <ArrowUpRight className="w-3 h-3" />
                            )}
                            {isEntry ? 'Entrée' : 'Sortie'}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <div className="text-white font-semibold">
                            {MOVEMENT_TYPE_LABELS[m.type] || m.type}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">{m.reference}</div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            {(m.productReference || productRefById.get(m.productId)) && (
                              <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-[10px] font-mono font-bold text-orange-400 shrink-0">
                                {m.productReference || productRefById.get(m.productId)}
                              </span>
                            )}
                            <span className="text-white font-semibold">{m.productName}</span>
                          </div>
                          {m.sku && <div className="text-[10px] font-mono text-slate-500 mt-0.5">{m.sku}</div>}
                        </td>

                        <td className="py-3 px-4 text-slate-300">{boutiqueName}</td>

                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            isEntry ? 'text-emerald-400' : 'text-white'
                          }`}
                        >
                          {isEntry ? `+${absQty}` : `-${absQty}`}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {hasBeforeAfter ? `${m.previousStock} → ${m.newStock}` : '—'}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {formatMoney(val)}
                        </td>

                        <td className="py-3 px-4">
                          <div className="text-slate-300 text-[11px]">{m.reason || '—'}</div>
                          <div className="text-[10px] text-slate-500">Par {m.userName}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredMovements.length === 0 && (
              <div className="p-8 text-center text-slate-400 text-xs space-y-3">
                <p>
                  {scopedMovements.length === 0
                    ? 'Aucun mouvement d’entrée ou de sortie enregistré pour ce périmètre.'
                    : 'Aucun mouvement ne correspond à vos filtres.'}
                </p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openMovementModal('ENTREE')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
                  >
                    <ArrowDownRight className="w-4 h-4" />
                    <span>Créer un bordereau d&apos;entrée</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openMovementModal('SORTIE')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-200 text-slate-950 font-bold text-xs rounded-lg transition-colors"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                    <span>Créer un bordereau de sortie</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: INVENTORY MODIFICATION HISTORY */}
      {activeSubTab === 'inventories' && (
        <div className="bg-slate-900 border border-white/10 rounded-xl overflow-hidden shadow-sm p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div>
              <h2 className="text-sm font-bold text-white">
                Historique des Inventaires &amp; Modifications de Stock
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Chaque session d&apos;inventaire conserve la trace exacte des articles contrôlés, des écarts et des valeurs avant/après.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingInventorySession(null);
                setShowInventoryModal(true);
              }}
              className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Démarrer un Inventaire</span>
            </button>
          </div>

          {scopedInventories.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs space-y-3">
              <p>
                Aucun inventaire physique n&apos;a encore été validé sur ce périmètre. Lancez un comptage pour archiver vos modifications.
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingInventorySession(null);
                  setShowInventoryModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Démarrer un inventaire physique</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {scopedInventories.map((session) => {
                const isExpanded = effectiveExpandedId === session.id;
                const modCount = session.modificationHistory?.length || 0;

                return (
                  <div
                    key={session.id}
                    className="bg-slate-950/60 border border-white/10 rounded-xl overflow-hidden"
                  >
                    {/* Session Summary Header */}
                    <div className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedInventoryId(isExpanded ? null : session.id)
                        }
                        className="flex-1 min-w-[260px] flex flex-wrap items-center justify-between gap-4 text-left"
                      >
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 text-emerald-400">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </div>
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-emerald-400">
                                {session.reference}
                              </span>
                              <span className="text-xs font-semibold text-white">
                                {session.boutiqueName}
                              </span>
                              <span className="text-xs text-slate-500">·</span>
                              <span className="text-xs font-mono text-slate-400">
                                {new Date(session.date).toLocaleDateString('fr-FR')} à{' '}
                                {new Date(session.date).toLocaleTimeString('fr-FR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              {modCount > 0 && (
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-semibold text-amber-300">
                                  Modifié {modCount}×
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Opérateur : <span className="text-slate-200">{session.performedBy}</span>
                              {session.notes ? ` · Note : ${session.notes}` : ''}
                              {session.lastModifiedAt
                                ? ` · Rectifié le ${new Date(
                                    session.lastModifiedAt
                                  ).toLocaleDateString('fr-FR')} par ${
                                    session.lastModifiedBy || session.performedBy
                                  }`
                                : ''}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-right">
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase">Modifiés</div>
                            <div className="text-xs font-mono font-bold text-white tabular-nums">
                              {session.modifiedCount} / {session.totalProductsChecked} réf.
                              {(session.priceModifiedCount ?? 0) > 0 && (
                                <span className="ml-1 text-[10px] text-cyan-400 font-semibold">
                                  ({session.priceModifiedCount} prix)
                                </span>
                              )}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase">Théo → Compté</div>
                            <div className="text-xs font-mono font-semibold text-slate-200 tabular-nums">
                              {session.totalTheoreticalUnits} → {session.totalCountedUnits}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase">Écart Net</div>
                            <div
                              className={`text-xs font-mono font-bold tabular-nums ${
                                session.netUnitVariance > 0
                                  ? 'text-emerald-400'
                                  : session.netUnitVariance < 0
                                  ? 'text-rose-400'
                                  : 'text-slate-300'
                              }`}
                            >
                              {session.netUnitVariance > 0
                                ? `+${session.netUnitVariance}`
                                : session.netUnitVariance}{' '}
                              u.
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase">Impact Valeur</div>
                            <div
                              className={`text-xs font-mono font-bold tabular-nums ${
                                session.netFinancialImpact > 0
                                  ? 'text-emerald-400'
                                  : session.netFinancialImpact < 0
                                  ? 'text-rose-400'
                                  : 'text-slate-300'
                              }`}
                            >
                              {formatMoney(session.netFinancialImpact)}
                            </div>
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingInventorySession(session);
                          setShowInventoryModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold transition-colors shrink-0 whitespace-nowrap"
                        title="Modifier ou rectifier cet inventaire après régularisation"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Modifier</span>
                      </button>
                    </div>

                    {/* Session Detailed Changes Table */}
                    {isExpanded && (
                      <div className="border-t border-white/10 bg-slate-900/70">
                        {session.changes.length === 0 ? (
                          <div className="p-4 text-xs text-slate-300">
                            Inventaire 100% conforme — aucune quantité de stock n&apos;a été modifiée lors de cette session.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-white/10 text-[10px] text-slate-400 uppercase font-semibold bg-slate-950/50">
                                  <th className="py-2.5 px-4">Article Modifié &amp; SKU</th>
                                  <th className="py-2.5 px-4 text-right">Stock Avant</th>
                                  <th className="py-2.5 px-4 text-right">Stock Compté</th>
                                  <th className="py-2.5 px-4 text-right">Écart Appliqué</th>
                                  <th className="py-2.5 px-4 text-right">Coût Unitaire</th>
                                  <th className="py-2.5 px-4 text-right">Impact Financier</th>
                                  <th className="py-2.5 px-4">Motif</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/5 font-medium">
                                {session.changes.map((c) => (
                                  <tr key={c.productId} className="hover:bg-slate-800/30">
                                    <td className="py-2.5 px-4">
                                      <div className="flex items-center gap-1.5">
                                        {(c.productReference || productRefById.get(c.productId)) && (
                                          <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-[10px] font-mono font-bold text-orange-400 shrink-0">
                                            {c.productReference || productRefById.get(c.productId)}
                                          </span>
                                        )}
                                        <span className="text-white font-semibold">{c.productName}</span>
                                      </div>
                                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">{c.sku}</div>
                                    </td>
                                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                                      {c.previousQuantity} {c.unit}
                                    </td>
                                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-white">
                                      {c.countedQuantity} {c.unit}
                                    </td>
                                    <td
                                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                                        c.delta > 0
                                          ? 'text-emerald-400'
                                          : c.delta < 0
                                          ? 'text-rose-400'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      {c.delta > 0 ? `+${c.delta}` : c.delta} {c.unit}
                                    </td>
                                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">
                                      <div>{formatMoney(c.unitCost)}</div>
                                      {c.newSellingPrice !== undefined &&
                                        c.newSellingPrice !== c.previousSellingPrice && (
                                          <div className="text-[10px] text-cyan-400">
                                            PV {formatMoney(c.newSellingPrice)}
                                          </div>
                                        )}
                                    </td>
                                    <td
                                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                                        c.financialImpact > 0
                                          ? 'text-emerald-400'
                                          : c.financialImpact < 0
                                          ? 'text-rose-400'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      {formatMoney(c.financialImpact)}
                                    </td>
                                    <td className="py-2.5 px-4 text-slate-300 text-[11px]">
                                      {c.reason}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {session.modificationHistory && session.modificationHistory.length > 0 && (
                          <div className="p-4 border-t border-white/10 bg-slate-950/60 space-y-2.5">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                              Journal des modifications après régularisation ({session.modificationHistory.length})
                            </div>
                            <div className="space-y-2">
                              {session.modificationHistory.map((mod) => (
                                <div
                                  key={mod.id}
                                  className="p-3 rounded-lg bg-slate-900 border border-amber-500/20 text-xs space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-mono text-[11px] text-amber-300 font-semibold">
                                        {new Date(mod.modifiedAt).toLocaleDateString('fr-FR')} à{' '}
                                        {new Date(mod.modifiedAt).toLocaleTimeString('fr-FR', {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}
                                      </span>
                                      <span className="text-slate-500">·</span>
                                      <span className="text-slate-200 font-medium">
                                        Par {mod.modifiedBy}
                                      </span>
                                      {mod.reason && (
                                        <>
                                          <span className="text-slate-500">·</span>
                                          <span className="text-slate-400 italic">{mod.reason}</span>
                                        </>
                                      )}
                                    </div>
                                    <span className="font-mono text-[11px] text-slate-300">
                                      {mod.itemsModifiedCount} article(s) ·{' '}
                                      {mod.netAdjustmentUnits > 0
                                        ? `+${mod.netAdjustmentUnits}`
                                        : mod.netAdjustmentUnits}{' '}
                                      u. ({formatMoney(mod.netAdjustmentValue)})
                                    </span>
                                  </div>
                                  {mod.changes.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                      {mod.changes.map((mc) => (
                                        <span
                                          key={mc.productId}
                                          className="px-2 py-0.5 rounded bg-slate-950 border border-white/10 text-[11px] font-mono text-slate-300"
                                        >
                                          {mc.productReference ? `[${mc.productReference}] ` : ''}
                                          {mc.productName} : {mc.previousCounted} → {mc.newCounted}{' '}
                                          {mc.unit} (
                                          <span
                                            className={
                                              mc.deltaAdjustment > 0
                                                ? 'text-emerald-400'
                                                : mc.deltaAdjustment < 0
                                                ? 'text-rose-400'
                                                : 'text-slate-400'
                                            }
                                          >
                                            {mc.deltaAdjustment > 0
                                              ? `+${mc.deltaAdjustment}`
                                              : mc.deltaAdjustment}
                                          </span>
                                          )
                                          {(mc.newPurchasePrice !== undefined ||
                                            mc.newSellingPrice !== undefined) && (
                                            <span className="text-cyan-400 ml-1.5">
                                              · Tarif{mc.newPurchasePrice !== undefined ? ` PA ${formatMoney(mc.newPurchasePrice)}` : ''}
                                              {mc.newSellingPrice !== undefined ? ` PV ${formatMoney(mc.newSellingPrice)}` : ''}
                                            </span>
                                          )}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TRANSFER NOTES */}
      {activeSubTab === 'transfers' && (
        <div className="bg-slate-900 border border-white/10 rounded-xl overflow-hidden shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div>
              <h2 className="text-sm font-bold text-white">Historique des Bons de Transfert</h2>
              <div className="text-xs text-slate-400">
                Expéditions et réceptions de stock entre boutiques et dépôts
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowTransferModal(true)}
              className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouveau Bon de Transfert</span>
            </button>
          </div>

          <div className="space-y-3">
            {transferNotes.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Aucun bon de transfert enregistré pour le moment.
              </div>
            ) : (
              transferNotes.map((note) => {
                const src = boutiques.find((b) => b.id === note.sourceBoutiqueId);
                const dst = boutiques.find((b) => b.id === note.destinationBoutiqueId);

                return (
                  <div
                    key={note.id}
                    className="p-4 bg-slate-950/50 border border-white/10 rounded-lg space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-bold text-white">
                          {note.transferNumber}
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          {new Date(note.date).toLocaleDateString('fr-FR')}{' '}
                          {new Date(note.date).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span className="text-xs text-slate-500">·</span>
                        <span className="text-xs text-slate-300">Émis par : {note.createdBy}</span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                        {note.status}
                      </span>
                    </div>

                    <div className="text-xs text-slate-300 flex items-center gap-2">
                      <span className="font-semibold text-amber-400">{src?.name}</span>
                      <span>→</span>
                      <span className="font-semibold text-emerald-400">{dst?.name}</span>
                    </div>

                    <div className="text-xs text-slate-300 bg-slate-900 p-2 rounded border border-white/5">
                      {note.items
                        .map(
                          (i) =>
                            `${i.quantity}x ${i.productReference ? `[${i.productReference}] ` : ''}${i.productName}`
                        )
                        .join(' · ')}
                    </div>

                    {note.notes && (
                      <div className="text-[11px] text-slate-400 italic">Note : {note.notes}</div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Product Modal */}
      {showProductModal && (
        <ProductModal
          product={editingProduct}
          onClose={() => {
            setShowProductModal(false);
            setEditingProduct(null);
          }}
        />
      )}

      {/* Stock Adjustment Modal (Entrée / Sortie) */}
      {showAdjustmentModal && (
        <StockAdjustmentModal
          defaultProductId={adjustmentProductId}
          defaultDirection={adjustmentDirection}
          onClose={() => {
            setShowAdjustmentModal(false);
            setAdjustmentProductId(undefined);
          }}
        />
      )}

      {/* Transfer Modal */}
      {showTransferModal && (
        <StockTransferModal onClose={() => setShowTransferModal(false)} />
      )}

      {/* Inventory Count Modal */}
      {showInventoryModal && (
        <InventoryCountModal
          editingSession={editingInventorySession}
          onClose={() => {
            setShowInventoryModal(false);
            setEditingInventorySession(null);
          }}
          onViewHistory={() => {
            setExpandedInventoryId(undefined);
            setActiveSubTab('inventories');
          }}
        />
      )}

      {/* Inventory Print Modal */}
      {showPrintModal && (
        <InventoryPrintModal
          filteredProducts={filteredProducts}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {/* Selling Price Calculator Modal */}
      {showPriceCalculator && (
        <PriceCalculatorModal
          initialProduct={calculatorProduct}
          onClose={() => {
            setShowPriceCalculator(false);
            setCalculatorProduct(null);
          }}
        />
      )}
    </div>
  );
};
