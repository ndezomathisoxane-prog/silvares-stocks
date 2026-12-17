import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InventorySession } from '../../types';
import { getProductDisplayRef, matchesProductSearch } from '../../utils/productReference';
import { isSafeOrganizationLogoUrl } from '../../utils/organizationLogo';
import {
  X,
  ClipboardCheck,
  AlertTriangle,
  CheckCircle,
  Search,
  Printer,
  History,
  Edit2,
} from 'lucide-react';

interface InventoryCountModalProps {
  onClose: () => void;
  onViewHistory?: () => void;
  editingSession?: InventorySession | null;
}

export const InventoryCountModal: React.FC<InventoryCountModalProps> = ({
  onClose,
  onViewHistory,
  editingSession = null,
}) => {
  const {
    products,
    boutiques,
    selectedBoutiqueId,
    recordInventorySession,
    updateInventorySession,
    getProductStockInBoutique,
    formatMoney,
    organization,
    currentUser,
  } = useApp();

  const [activeEditSession, setActiveEditSession] = useState<InventorySession | null>(
    editingSession
  );
  const [activeBoutiqueId, setActiveBoutiqueId] = useState<string>(
    editingSession?.boutiqueId ||
      (selectedBoutiqueId === 'all' ? boutiques[0]?.id || 'b1' : selectedBoutiqueId)
  );
  const [searchFilter, setSearchFilter] = useState('');
  const [sessionNotes, setSessionNotes] = useState(editingSession?.notes || '');
  const [modificationReason, setModificationReason] = useState('');
  const [completedSession, setCompletedSession] = useState<InventorySession | null>(null);

  const getBaselineTheo = (session: InventorySession, productId: string, bId: string): number => {
    if (session.theoreticalSnapshot?.[productId] !== undefined) {
      return session.theoreticalSnapshot[productId];
    }
    const change = session.changes.find((c) => c.productId === productId);
    if (change) return change.previousQuantity;
    return getProductStockInBoutique(productId, bId);
  };

  const getOldCounted = (session: InventorySession, productId: string, bId: string): number => {
    if (session.countedSnapshot?.[productId] !== undefined) {
      return session.countedSnapshot[productId];
    }
    const change = session.changes.find((c) => c.productId === productId);
    if (change) return change.countedQuantity;
    return getProductStockInBoutique(productId, bId);
  };

  const buildCountedMapForSession = (session: InventorySession | null, bId: string) => {
    const map: { [productId: string]: number } = {};
    products.forEach((p) => {
      map[p.id] = session
        ? getOldCounted(session, p.id, session.boutiqueId)
        : getProductStockInBoutique(p.id, bId);
    });
    return map;
  };

  const buildPriceMapFromCatalog = () => {
    const map: { [productId: string]: { purchasePrice: number; sellingPrice: number } } = {};
    products.forEach((p) => {
      map[p.id] = {
        purchasePrice: p.purchasePrice,
        sellingPrice: p.sellingPrice,
      };
    });
    return map;
  };

  // Map of counted stock: productId -> countedQty
  const [countedMap, setCountedMap] = useState<{ [productId: string]: number }>(() =>
    buildCountedMapForSession(editingSession, activeBoutiqueId)
  );
  // Map of unit prices: productId -> { purchasePrice, sellingPrice }
  const [priceMap, setPriceMap] = useState<{
    [productId: string]: { purchasePrice: number; sellingPrice: number };
  }>(() => buildPriceMapFromCatalog());

  const handleBoutiqueChange = (bId: string) => {
    if (activeEditSession) return;
    setActiveBoutiqueId(bId);
    setCountedMap(buildCountedMapForSession(null, bId));
  };

  const handleCountChange = (productId: string, val: number) => {
    setCountedMap((prev) => ({
      ...prev,
      [productId]: Math.max(0, val),
    }));
  };

  const handlePriceChange = (
    productId: string,
    field: 'purchasePrice' | 'sellingPrice',
    val: number
  ) => {
    const product = products.find((item) => item.id === productId);
    const safeVal = Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
    setPriceMap((prev) => {
      const current = prev[productId] || {
        purchasePrice: product?.purchasePrice ?? 0,
        sellingPrice: product?.sellingPrice ?? 0,
      };
      return {
        ...prev,
        [productId]: {
          ...current,
          [field]: safeVal,
        },
      };
    });
  };

  const handleEnterEditMode = (session: InventorySession) => {
    setActiveEditSession(session);
    setActiveBoutiqueId(session.boutiqueId);
    setSessionNotes(session.notes || '');
    setModificationReason('');
    setCountedMap(buildCountedMapForSession(session, session.boutiqueId));
    setPriceMap(buildPriceMapFromCatalog());
    setCompletedSession(null);
  };

  const filteredProducts = products.filter((p) => matchesProductSearch(p, searchFilter));

  const isEditMode = Boolean(activeEditSession);

  // Calculate totals
  let totalTheoreticalUnits = 0;
  let totalCountedUnits = 0;
  let totalNetFinancialVariance = 0;
  let itemsWithVarianceCount = 0;
  let itemsRectifiedCount = 0;
  let totalRectificationFinancial = 0;
  let pricesModifiedCount = 0;

  products.forEach((p) => {
    const theo = activeEditSession
      ? getBaselineTheo(activeEditSession, p.id, activeBoutiqueId)
      : getProductStockInBoutique(p.id, activeBoutiqueId);
    const oldCounted = activeEditSession
      ? getOldCounted(activeEditSession, p.id, activeBoutiqueId)
      : theo;
    const counted = countedMap[p.id] ?? oldCounted;
    const diff = counted - theo;
    const rectDiff = counted - oldCounted;

    const currentPrices = priceMap[p.id] || {
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
    };
    const isPriceModified =
      currentPrices.purchasePrice !== p.purchasePrice ||
      currentPrices.sellingPrice !== p.sellingPrice;

    totalTheoreticalUnits += theo;
    totalCountedUnits += counted;
    totalNetFinancialVariance += diff * currentPrices.purchasePrice;
    totalRectificationFinancial += rectDiff * currentPrices.purchasePrice;

    if (diff !== 0) itemsWithVarianceCount++;
    if (rectDiff !== 0) itemsRectifiedCount++;
    if (isPriceModified) pricesModifiedCount++;
  });

  const handleApplyAdjustment = () => {
    if (activeEditSession) {
      const updated = updateInventorySession({
        sessionId: activeEditSession.id,
        countedMap,
        priceMap,
        notes: sessionNotes,
        modificationReason,
      });
      if (!updated) return;
      setActiveEditSession(updated);
      setCompletedSession(updated);
      return;
    }

    const session = recordInventorySession({
      boutiqueId: activeBoutiqueId,
      countedMap,
      priceMap,
      notes: sessionNotes,
    });
    if (!session) return;
    setCompletedSession(session);
  };

  const targetBoutique = boutiques.find((b) => b.id === activeBoutiqueId);

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div
        id="printable-inventory-session"
        className="bg-slate-900 border border-white/10 rounded-xl max-w-6xl w-full shadow-2xl overflow-hidden my-6 flex flex-col max-h-[90vh]"
      >
        {/* Formal Print-Only Header */}
        <div className="hidden print:flex items-start justify-between border-b-2 border-slate-800 pb-3 mb-3">
          <div className="flex items-start gap-3">
            {organization.logoUrl && isSafeOrganizationLogoUrl(organization.logoUrl) && (
              <img
                src={organization.logoUrl}
                alt={`Logo ${organization.tradeName}`}
                className="h-12 max-w-[130px] object-contain shrink-0"
              />
            )}
            <div>
              <div className="text-base font-extrabold uppercase">{organization.tradeName}</div>
              <div className="text-xs font-semibold">{organization.name}</div>
              <div className="text-[10px]">
                {organization.address}, {organization.city} · Tél : {organization.phone}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-extrabold uppercase">
              {isEditMode
                ? `Rectification Inventaire (${activeEditSession?.reference})`
                : 'Fiche d’Écarts d’Inventaire Physique'}
            </div>
            <div className="text-xs font-semibold">
              Boutique : {targetBoutique?.name} ({targetBoutique?.city})
            </div>
            <div className="text-[10px]">
              Édité le {new Date().toLocaleDateString('fr-FR')} à{' '}
              {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} ·{' '}
              Par {currentUser?.name || 'Administrateur'}
            </div>
          </div>
        </div>

        {/* Header */}
        <div className="no-print p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-lg ${
                isEditMode
                  ? 'bg-amber-500/15 text-amber-400'
                  : 'bg-emerald-500/15 text-emerald-400'
              }`}
            >
              {isEditMode ? (
                <Edit2 className="w-5 h-5" />
              ) : (
                <ClipboardCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <span>
                  {isEditMode
                    ? `Modification après Régularisation · ${activeEditSession?.reference}`
                    : "Session d'Inventaire Physique Périodique"}
                </span>
              </h2>
              <div className="text-xs text-slate-400">
                {isEditMode
                  ? 'Corrigez les quantités comptées ou les tarifs : les écarts ajusteront le stock et le catalogue avec traçabilité.'
                  : "Pointage des stocks réels, ajustement des prix si nécessaire et archivage automatique dans l'historique"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!completedSession && (
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 text-white rounded-lg text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-emerald-400" />
                <span>Imprimer Fiche</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {completedSession ? (
          <div className="p-8 sm:p-10 text-center space-y-5 overflow-y-auto">
            <CheckCircle className="w-14 h-14 text-emerald-400 mx-auto" />
            <div className="space-y-1.5">
              <div className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider">
                {completedSession.lastModifiedAt
                  ? `Session rectifiée · ${completedSession.reference}`
                  : `Session archivée · ${completedSession.reference}`}
              </div>
              <h3 className="text-base font-bold text-white">
                {completedSession.lastModifiedAt
                  ? `Modifications enregistrées pour ${completedSession.boutiqueName}`
                  : `Inventaire enregistré avec succès pour ${completedSession.boutiqueName}`}
              </h3>
              <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
                {completedSession.lastModifiedAt
                  ? `La rectification post-régularisation a été appliquée au stock${
                      (completedSession.priceModifiedCount ?? 0) > 0
                        ? ` et ${completedSession.priceModifiedCount} tarif(s) produit ont été actualisés`
                        : ''
                    } (${completedSession.modificationHistory?.length || 1} révision(s)).`
                  : completedSession.modifiedCount > 0
                  ? `${completedSession.modifiedCount} produit(s) ont été régularisés${
                      (completedSession.priceModifiedCount ?? 0) > 0
                        ? ` (dont ${completedSession.priceModifiedCount} tarif(s) mis à jour)`
                        : ''
                    }. Chaque écart et modification avant/après a été sauvegardé dans l’historique et le journal d'audit.`
                  : 'Aucun écart constaté : l’inventaire conforme a été horodaté et archivé dans l’historique.'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 max-w-lg mx-auto text-left">
              <div className="p-3 bg-slate-950 border border-white/10 rounded-lg">
                <div className="text-[11px] text-slate-400">Articles modifiés</div>
                <div className="text-sm font-bold font-mono text-white tabular-nums mt-0.5">
                  {completedSession.modifiedCount} / {completedSession.totalProductsChecked}
                </div>
                {(completedSession.priceModifiedCount ?? 0) > 0 && (
                  <div className="text-[10px] text-amber-400 font-medium mt-0.5">
                    {completedSession.priceModifiedCount} tarif(s) mis à jour
                  </div>
                )}
              </div>
              <div className="p-3 bg-slate-950 border border-white/10 rounded-lg">
                <div className="text-[11px] text-slate-400">Écart net unités</div>
                <div
                  className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                    completedSession.netUnitVariance > 0
                      ? 'text-emerald-400'
                      : completedSession.netUnitVariance < 0
                      ? 'text-rose-400'
                      : 'text-white'
                  }`}
                >
                  {completedSession.netUnitVariance > 0
                    ? `+${completedSession.netUnitVariance}`
                    : completedSession.netUnitVariance}
                </div>
              </div>
              <div className="p-3 bg-slate-950 border border-white/10 rounded-lg">
                <div className="text-[11px] text-slate-400">Impact financier</div>
                <div className="text-sm font-bold font-mono text-white tabular-nums mt-0.5">
                  {formatMoney(completedSession.netFinancialImpact)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleEnterEditMode(completedSession)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 rounded-lg transition-colors"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Modifier après régularisation</span>
              </button>
              {onViewHistory && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewHistory();
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-white hover:bg-slate-200 text-slate-950 rounded-lg transition-colors"
                >
                  <History className="w-4 h-4" />
                  <span>Voir l&apos;historique des modifications</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg transition-colors"
              >
                Fermer la session
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top Toolbar: Boutique Picker, Notes & Quick Search */}
            <div className="no-print p-4 border-b border-white/10 bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-300">Boutique :</span>
                  {isEditMode ? (
                    <span className="px-3 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs font-semibold text-emerald-400">
                      {targetBoutique?.name || activeEditSession?.boutiqueName}
                    </span>
                  ) : (
                    <select
                      value={activeBoutiqueId}
                      onChange={(e) => handleBoutiqueChange(e.target.value)}
                      className="px-3 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs font-semibold text-white focus:outline-none focus:border-emerald-500"
                    >
                      {boutiques.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.city})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <input
                  type="text"
                  placeholder="Observation (ex: Inventaire mensuel)"
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  className="px-3 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs text-white placeholder-slate-500 w-52"
                />

                {isEditMode && (
                  <input
                    type="text"
                    placeholder="Motif de la rectification (ex: Erreur de comptage)"
                    value={modificationReason}
                    onChange={(e) => setModificationReason(e.target.value)}
                    className="px-3 py-1.5 bg-slate-900 border border-amber-500/35 rounded-lg text-xs text-white placeholder-slate-500 w-64 focus:outline-none focus:border-amber-400"
                  />
                )}
              </div>

              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filtrer par référence, nom, SKU..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs text-white placeholder-slate-500"
                />
              </div>
            </div>

            {/* Financial & Unit Variance KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-900 border-b border-white/10">
              <div className="p-2.5 bg-slate-950 rounded-lg border border-white/10">
                <div className="text-[11px] text-slate-400">
                  {isEditMode ? 'Stock Réf. Initial' : 'Unités Théoriques'}
                </div>
                <div className="text-sm font-bold font-mono text-white tabular-nums">
                  {totalTheoreticalUnits}
                </div>
              </div>
              <div className="p-2.5 bg-slate-950 rounded-lg border border-white/10">
                <div className="text-[11px] text-slate-400">
                  {isEditMode ? 'Nouveau Total Compté' : 'Unités Comptées'}
                </div>
                <div className="text-sm font-bold font-mono text-emerald-400 tabular-nums">
                  {totalCountedUnits}
                </div>
              </div>
              <div className="p-2.5 bg-slate-950 rounded-lg border border-white/10">
                <div className="text-[11px] text-slate-400">
                  {isEditMode ? 'Articles rectifiés' : 'Articles modifiés'}
                </div>
                <div className="flex items-baseline gap-2">
                  <div
                    className={`text-sm font-bold font-mono tabular-nums ${
                      (isEditMode ? itemsRectifiedCount : itemsWithVarianceCount) > 0
                        ? 'text-amber-400'
                        : 'text-white'
                    }`}
                  >
                    {isEditMode ? itemsRectifiedCount : itemsWithVarianceCount} réf.
                  </div>
                  {pricesModifiedCount > 0 && (
                    <span className="text-[11px] font-mono font-semibold text-cyan-400 tabular-nums">
                      · {pricesModifiedCount} prix
                    </span>
                  )}
                </div>
              </div>
              <div className="p-2.5 bg-slate-950 rounded-lg border border-white/10">
                <div className="text-[11px] text-slate-400">
                  {isEditMode ? 'Impact Rectification' : 'Impact Financier Net'}
                </div>
                <div
                  className={`text-sm font-bold font-mono tabular-nums ${
                    (isEditMode ? totalRectificationFinancial : totalNetFinancialVariance) === 0
                      ? 'text-white'
                      : (isEditMode ? totalRectificationFinancial : totalNetFinancialVariance) < 0
                      ? 'text-rose-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {formatMoney(isEditMode ? totalRectificationFinancial : totalNetFinancialVariance)}
                </div>
              </div>
            </div>

            {/* Items Counting Table */}
            <div className="p-4 overflow-y-auto flex-1">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] text-slate-400 uppercase font-semibold">
                      <th className="py-2.5 px-3">Article &amp; SKU</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">
                        {isEditMode ? 'Stock Avant Réf.' : 'Stock Informatique'}
                      </th>
                      {isEditMode && (
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">
                          Déjà Régularisé
                        </th>
                      )}
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">
                        {isEditMode ? 'Nouveau Compté' : 'Stock Physique Compté'}
                      </th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Prix Achat HT</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Prix Vente TTC</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">
                        {isEditMode ? 'Rectification' : 'Écart Unitaire'}
                      </th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Impact Financier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-medium">
                    {filteredProducts.map((p) => {
                      const theo = activeEditSession
                        ? getBaselineTheo(activeEditSession, p.id, activeBoutiqueId)
                        : getProductStockInBoutique(p.id, activeBoutiqueId);
                      const oldCounted = activeEditSession
                        ? getOldCounted(activeEditSession, p.id, activeBoutiqueId)
                        : theo;
                      const counted = countedMap[p.id] ?? oldCounted;
                      const diff = counted - theo;
                      const rectDiff = counted - oldCounted;
                      const displayDiff = isEditMode ? rectDiff : diff;

                      const currentPrices = priceMap[p.id] || {
                        purchasePrice: p.purchasePrice,
                        sellingPrice: p.sellingPrice,
                      };
                      const purchaseModified = currentPrices.purchasePrice !== p.purchasePrice;
                      const sellingModified = currentPrices.sellingPrice !== p.sellingPrice;
                      const varianceMoney = displayDiff * currentPrices.purchasePrice;

                      return (
                        <tr key={p.id} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-[10px] font-mono font-bold text-orange-400 shrink-0">
                                {getProductDisplayRef(p)}
                              </span>
                              <span className="font-semibold text-white">{p.name}</span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                              {p.sku} · {p.category.split(' & ')[0]}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {theo} {p.unit}
                          </td>
                          {isEditMode && (
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                              {oldCounted} {p.unit}
                            </td>
                          )}
                          <td className="py-2.5 px-3 text-center">
                            <div className="inline-flex items-center gap-1 print:hidden">
                              <input
                                type="number"
                                min="0"
                                value={counted}
                                onChange={(e) => handleCountChange(p.id, Number(e.target.value) || 0)}
                                className={`w-20 px-2 py-1 bg-slate-950 border rounded text-center font-mono font-bold text-white text-xs ${
                                  isEditMode && rectDiff !== 0
                                    ? 'border-amber-500/60'
                                    : 'border-white/15'
                                }`}
                              />
                              <span className="text-[10px] text-slate-400 font-mono">{p.unit}</span>
                            </div>
                            <span className="hidden print:inline font-mono font-bold">
                              {counted} {p.unit}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex flex-col items-end print:hidden">
                              <input
                                type="number"
                                min="0"
                                value={currentPrices.purchasePrice}
                                onChange={(e) =>
                                  handlePriceChange(
                                    p.id,
                                    'purchasePrice',
                                    Number(e.target.value) || 0
                                  )
                                }
                                aria-label={`Prix d'achat HT ${p.name}`}
                                className={`w-24 px-2 py-1 bg-slate-950 border rounded text-right font-mono tabular-nums font-semibold text-xs focus:outline-none focus:border-cyan-400 ${
                                  purchaseModified
                                    ? 'border-cyan-500/70 text-cyan-300'
                                    : 'border-white/15 text-slate-200'
                                }`}
                              />
                              {purchaseModified && (
                                <span className="text-[10px] font-mono text-slate-400 mt-0.5">
                                  Avant : {formatMoney(p.purchasePrice)}
                                </span>
                              )}
                            </div>
                            <span className="hidden print:inline font-mono">
                              {formatMoney(currentPrices.purchasePrice)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex flex-col items-end print:hidden">
                              <input
                                type="number"
                                min="0"
                                value={currentPrices.sellingPrice}
                                onChange={(e) =>
                                  handlePriceChange(
                                    p.id,
                                    'sellingPrice',
                                    Number(e.target.value) || 0
                                  )
                                }
                                aria-label={`Prix de vente TTC ${p.name}`}
                                className={`w-24 px-2 py-1 bg-slate-950 border rounded text-right font-mono tabular-nums font-bold text-xs focus:outline-none focus:border-cyan-400 ${
                                  sellingModified
                                    ? 'border-cyan-500/70 text-cyan-300'
                                    : 'border-white/15 text-white'
                                }`}
                              />
                              {sellingModified && (
                                <span className="text-[10px] font-mono text-slate-400 mt-0.5">
                                  Avant : {formatMoney(p.sellingPrice)}
                                </span>
                              )}
                            </div>
                            <span className="hidden print:inline font-mono font-bold">
                              {formatMoney(currentPrices.sellingPrice)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {displayDiff === 0 ? (
                              <span className="text-slate-500 font-medium">0</span>
                            ) : displayDiff > 0 ? (
                              <span className="text-emerald-400 font-bold">+{displayDiff}</span>
                            ) : (
                              <span className="text-rose-400 font-bold">{displayDiff}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                            {varianceMoney === 0 ? (
                              <span className="text-slate-500">-</span>
                            ) : (
                              <span className={varianceMoney > 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {formatMoney(varianceMoney)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Print-Only Signatures Footer */}
            <div className="hidden print:grid grid-cols-3 gap-6 pt-6 mt-4 border-t border-slate-300 text-[11px]">
              <div>
                <div className="font-bold">Visa Inventoriste</div>
                <div className="h-10 border-b border-dashed border-slate-400 mt-2" />
              </div>
              <div>
                <div className="font-bold">Visa Gérant / Contrôle</div>
                <div className="h-10 border-b border-dashed border-slate-400 mt-2" />
              </div>
              <div>
                <div className="font-bold">Date &amp; Cachet</div>
                <div className="h-10 border-b border-dashed border-slate-400 mt-2" />
              </div>
            </div>

            {/* Footer */}
            <div className="no-print p-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 bg-slate-900">
              <div className="text-xs text-slate-400">
                {isEditMode ? (
                  itemsRectifiedCount > 0 || pricesModifiedCount > 0 ? (
                    <span className="text-amber-400 flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {itemsRectifiedCount > 0 && `${itemsRectifiedCount} article(s) rectifié(s) en stock`}
                      {itemsRectifiedCount > 0 && pricesModifiedCount > 0 && ' · '}
                      {pricesModifiedCount > 0 && `${pricesModifiedCount} tarif(s) mis à jour`}
                      {' '}et tracés dans l&apos;historique.
                    </span>
                  ) : (
                    <span className="text-slate-300">
                      Modifiez une quantité, un prix ou les observations pour enregistrer une rectification.
                    </span>
                  )
                ) : itemsWithVarianceCount > 0 || pricesModifiedCount > 0 ? (
                  <span className="text-emerald-400 flex items-center gap-1.5 font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {itemsWithVarianceCount > 0 && `${itemsWithVarianceCount} ajustement(s) de stock`}
                    {itemsWithVarianceCount > 0 && pricesModifiedCount > 0 && ' · '}
                    {pricesModifiedCount > 0 && `${pricesModifiedCount} tarif(s) modifié(s)`}
                    {' '}seront enregistrés dans l&apos;historique.
                  </span>
                ) : (
                  <span className="text-slate-300">
                    Aucun écart constaté. Validez pour archiver l&apos;inventaire conforme.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-lg transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleApplyAdjustment}
                  className={`px-5 py-2 text-xs font-bold text-slate-950 rounded-lg transition-colors shadow-sm ${
                    isEditMode
                      ? 'bg-amber-400 hover:bg-amber-300'
                      : 'bg-emerald-500 hover:bg-emerald-400'
                  }`}
                >
                  {isEditMode
                    ? 'Enregistrer la Modification'
                    : "Valider et Archiver l'Inventaire"}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
