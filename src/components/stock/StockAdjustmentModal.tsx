import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Product, StockMovement } from '../../types';
import { getProductDisplayRef } from '../../utils/productReference';
import { ProductSearchPicker } from './ProductSearchPicker';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  FileDown,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { isSafeOrganizationLogoUrl, loadLogoForPdf } from '../../utils/organizationLogo';

interface StockAdjustmentModalProps {
  onClose: () => void;
  defaultProductId?: string;
  defaultDirection?: 'ENTREE' | 'SORTIE';
}

type EntrySubType = 'ENTREE_STOCK' | 'RECEPTION_FOURNISSEUR';
type ExitSubType = 'SORTIE_STOCK' | 'CASSE_PERTE';

interface BordereauLine {
  productId: string;
  quantity: number;
  unitCost: number;
}

const sanitizePdfText = (value: string): string => value.replace(/[\u00A0\u202F]/g, ' ');

export const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
  onClose,
  defaultProductId,
  defaultDirection = 'ENTREE',
}) => {
  const {
    products,
    boutiques,
    selectedBoutiqueId,
    recordStockBordereau,
    getProductStockInBoutique,
    organization,
    currentUser,
    stockMovements,
    formatMoney,
  } = useApp();

  const initialProduct =
    products.find((p) => p.id === defaultProductId) || products[0] || null;

  const [direction, setDirection] = useState<'ENTREE' | 'SORTIE'>(defaultDirection);
  const [entrySubType, setEntrySubType] = useState<EntrySubType>('ENTREE_STOCK');
  const [exitSubType, setExitSubType] = useState<ExitSubType>('SORTIE_STOCK');
  const [boutiqueId, setBoutiqueId] = useState<string>(
    selectedBoutiqueId === 'all' ? boutiques[0]?.id ?? 'b1' : selectedBoutiqueId
  );
  const [bordereauDate, setBordereauDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );

  const generateNextRef = (dir: 'ENTREE' | 'SORTIE') => {
    const year = new Date().getFullYear();
    const seq = stockMovements.length + 1;
    return `${dir === 'ENTREE' ? 'BE' : 'BS'}-${year}-${String(seq).padStart(3, '0')}`;
  };

  const [reference, setReference] = useState<string>(() => generateNextRef(defaultDirection));
  const [reason, setReason] = useState<string>('');
  const [lines, setLines] = useState<BordereauLine[]>(() =>
    initialProduct
      ? [
          {
            productId: initialProduct.id,
            quantity: 1,
            unitCost: initialProduct.purchasePrice,
          },
        ]
      : []
  );

  const [error, setError] = useState<string | null>(null);
  const [validatedSlip, setValidatedSlip] = useState<{
    reference: string;
    direction: 'ENTREE' | 'SORTIE';
    typeLabel: string;
    boutiqueName: string;
    date: string;
    reason: string;
    movements: StockMovement[];
  } | null>(null);

  const effectiveType = direction === 'ENTREE' ? entrySubType : exitSubType;
  const activeBoutique = boutiques.find((b) => b.id === boutiqueId);

  const typeLabel =
    effectiveType === 'RECEPTION_FOURNISSEUR'
      ? 'Réception directe fournisseur'
      : effectiveType === 'ENTREE_STOCK'
      ? 'Entrée manuelle / Dotation'
      : effectiveType === 'CASSE_PERTE'
      ? 'Sortie pour casse / perte / péremption'
      : 'Sortie manuelle / Usage interne';

  const handleDirectionSwitch = (nextDir: 'ENTREE' | 'SORTIE') => {
    setDirection(nextDir);
    setError(null);
    if (nextDir === 'ENTREE' && reference.startsWith('BS-')) {
      setReference(reference.replace(/^BS-/, 'BE-'));
    } else if (nextDir === 'SORTIE' && reference.startsWith('BE-')) {
      setReference(reference.replace(/^BE-/, 'BS-'));
    }
  };

  const handleAddLine = () => {
    if (products.length === 0) return;
    const unused = products.find((p) => !lines.some((l) => l.productId === p.id)) || products[0];
    setLines((prev) => [
      ...prev,
      {
        productId: unused.id,
        quantity: 1,
        unitCost: unused.purchasePrice,
      },
    ]);
    setError(null);
  };

  const handleSelectPickerProduct = (prod: Product) => {
    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.productId === prod.id);
      if (existingIdx >= 0) {
        return prev.map((l, idx) =>
          idx === existingIdx ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          quantity: 1,
          unitCost: prod.purchasePrice,
        },
      ];
    });
    setError(null);
  };

  const handleRemoveLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
    setError(null);
  };

  const handleLineProductChange = (idx: number, prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    setLines((prev) =>
      prev.map((line, i) =>
        i === idx
          ? {
              ...line,
              productId: prodId,
              unitCost: prod ? prod.purchasePrice : line.unitCost,
            }
          : line
      )
    );
    setError(null);
  };

  const handleLineQtyChange = (idx: number, qty: number) => {
    setLines((prev) =>
      prev.map((line, i) => (i === idx ? { ...line, quantity: Math.max(0, qty) } : line))
    );
    setError(null);
  };

  const handleLineCostChange = (idx: number, cost: number) => {
    setLines((prev) =>
      prev.map((line, i) => (i === idx ? { ...line, unitCost: Math.max(0, cost) } : line))
    );
  };

  const totals = useMemo(() => {
    let totalUnits = 0;
    let totalValue = 0;
    lines.forEach((l) => {
      const q = Math.max(0, l.quantity);
      const prod = products.find((p) => p.id === l.productId);
      const cost = direction === 'ENTREE' ? l.unitCost : prod?.purchasePrice ?? l.unitCost;
      totalUnits += q;
      totalValue += q * cost;
    });
    return { totalUnits, totalValue };
  }, [lines, products, direction]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validLines = lines.filter((l) => l.productId && l.quantity > 0);
    if (validLines.length === 0) {
      setError('Ajoutez au moins une ligne article avec une quantité supérieure à 0.');
      return;
    }

    const finalRef = reference.trim() || generateNextRef(direction);
    const finalReason = reason.trim() || typeLabel;

    const result = recordStockBordereau({
      boutiqueId,
      type: effectiveType,
      reference: finalRef,
      reason: finalReason,
      date: bordereauDate,
      lines: validLines,
    });

    if (!result.ok) {
      setError(result.error || 'Impossible de valider ce bordereau.');
      return;
    }

    setValidatedSlip({
      reference: finalRef,
      direction,
      typeLabel,
      boutiqueName: activeBoutique?.name || 'Point de vente',
      date: bordereauDate,
      reason: finalReason,
      movements: result.movements || [],
    });
  };

  const handleExportSlipPdf = async () => {
    if (!validatedSlip) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 14;

    doc.setFillColor(10, 10, 14);
    doc.rect(0, 0, pageWidth, 30, 'F');

    let textStartX = margin;
    const pdfLogo = await loadLogoForPdf(organization.logoUrl);
    if (pdfLogo) {
      const maxH = 18;
      const maxW = 34;
      const ratio = Math.min(maxW / pdfLogo.width, maxH / pdfLogo.height);
      const drawW = pdfLogo.width * ratio;
      const drawH = pdfLogo.height * ratio;
      const drawY = 6 + (maxH - drawH) / 2;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 5, drawW + 3, maxH + 2, 1.5, 1.5, 'F');
      doc.addImage(pdfLogo.dataUrl, pdfLogo.format, margin + 1.5, drawY, drawW, drawH);
      textStartX = margin + drawW + 7;
    }

    doc.setTextColor(249, 115, 22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(sanitizePdfText(organization.tradeName.toUpperCase()), textStartX, 11);

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(11);
    doc.text(
      validatedSlip.direction === 'ENTREE'
        ? `BORDEREAU D'ENTRÉE DE STOCK · ${validatedSlip.reference}`
        : `BORDEREAU DE SORTIE DE STOCK · ${validatedSlip.reference}`,
      textStartX,
      18
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(
      sanitizePdfText(`${organization.name} · NINEA : ${organization.taxId || '-'}`),
      textStartX,
      25
    );
    doc.text(
      sanitizePdfText(`Date : ${new Date(validatedSlip.date).toLocaleDateString('fr-FR')}`),
      pageWidth - margin,
      12,
      { align: 'right' }
    );
    doc.text(
      sanitizePdfText(`Opérateur : ${currentUser.name}`),
      pageWidth - margin,
      18,
      { align: 'right' }
    );

    autoTable(doc, {
      startY: 36,
      head: [['Site / Dépôt Concerné', 'Nature & Motif du Bordereau']],
      body: [
        [
          sanitizePdfText(`${validatedSlip.boutiqueName}`),
          sanitizePdfText(`${validatedSlip.typeLabel}\nMotif : ${validatedSlip.reason}`),
        ],
      ],
      theme: 'grid',
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
      margin: { left: margin, right: margin },
    });

    const afterMetaY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 64;

    autoTable(doc, {
      startY: afterMetaY + 6,
      head: [['N°', 'Réf. / SKU', 'Désignation Article', 'Avant → Après', 'Qté', 'P.U. HT', 'Montant HT']],
      body: validatedSlip.movements.map((m, idx) => {
        const absQ = Math.abs(m.quantity);
        const refLabel = m.productReference ? `${m.productReference} (${m.sku || '-'})` : m.sku || '-';
        return [
          String(idx + 1),
          refLabel,
          sanitizePdfText(m.productName),
          `${m.previousStock ?? '-'} → ${m.newStock ?? '-'}`,
          `${validatedSlip.direction === 'ENTREE' ? '+' : '-'}${absQ}`,
          sanitizePdfText(formatMoney(m.unitCost)),
          sanitizePdfText(formatMoney(absQ * m.unitCost)),
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: [10, 10, 14], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [15, 23, 42] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        3: { halign: 'center' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: margin, right: margin },
    });

    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 140;

    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Visa Émetteur (${currentUser.name}) : _____________________      Visa Magasinier / Contrôle : _____________________`,
      margin,
      Math.min(275, finalY + 20)
    );

    doc.save(`bordereau-${validatedSlip.reference}.pdf`);
  };

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-white/15 rounded-xl max-w-4xl w-full shadow-2xl overflow-hidden my-6 flex flex-col max-h-[92vh]">
        {/* Top Modal Controls */}
        <div className="no-print px-5 py-3.5 border-b border-white/10 bg-slate-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {!validatedSlip && (
              <div className="flex items-center bg-slate-900 p-1 rounded-lg border border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => handleDirectionSwitch('ENTREE')}
                  className={`px-3 py-1.5 rounded-md font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    direction === 'ENTREE'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  <span>Bordereau d&apos;Entrée (+)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectionSwitch('SORTIE')}
                  className={`px-3 py-1.5 rounded-md font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    direction === 'SORTIE'
                      ? 'bg-white text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Bordereau de Sortie (-)</span>
                </button>
              </div>
            )}
            {validatedSlip && (
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Bordereau validé et archivé dans les mouvements</span>
              </span>
            )}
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

        {validatedSlip ? (
          /* VALIDATED PRINTABLE BORDEREAU SUMMARY */
          <div className="p-6 overflow-y-auto space-y-5">
            <div
              id="printable-stock-slip"
              className="bg-white text-slate-950 rounded-lg border border-slate-300 p-6 space-y-5"
            >
              {/* Document Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-950 pb-4">
                <div className="flex items-start gap-3">
                  {organization.logoUrl && isSafeOrganizationLogoUrl(organization.logoUrl) && (
                    <img
                      src={organization.logoUrl}
                      alt={`Logo ${organization.tradeName}`}
                      className="h-12 max-w-[130px] object-contain shrink-0"
                    />
                  )}
                  <div>
                    <div className="text-base font-extrabold uppercase tracking-tight text-slate-950">
                      {organization.tradeName}
                    </div>
                    <div className="text-xs font-semibold text-slate-700">{organization.name}</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {organization.address}, {organization.city} · Tél : {organization.phone}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className={`inline-block px-3 py-1 rounded text-xs font-extrabold uppercase tracking-wide ${
                      validatedSlip.direction === 'ENTREE'
                        ? 'bg-orange-500 text-slate-950'
                        : 'bg-slate-950 text-white'
                    }`}
                  >
                    {validatedSlip.direction === 'ENTREE'
                      ? 'Bordereau d’Entrée de Stock'
                      : 'Bordereau de Sortie de Stock'}
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-950 mt-1.5">
                    N° {validatedSlip.reference}
                  </div>
                  <div className="text-[11px] font-mono text-slate-600">
                    Date : {new Date(validatedSlip.date).toLocaleDateString('fr-FR')} · Opérateur :{' '}
                    {currentUser.name}
                  </div>
                </div>
              </div>

              {/* Cartouche */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-300 rounded text-xs divide-y sm:divide-y-0 sm:divide-x divide-slate-300">
                <div className="p-3 space-y-0.5">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Site / Dépôt Concerné
                  </div>
                  <div className="font-bold text-slate-950">{validatedSlip.boutiqueName}</div>
                </div>
                <div className="p-3 space-y-0.5">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Nature &amp; Motif
                  </div>
                  <div className="font-semibold text-slate-900">{validatedSlip.typeLabel}</div>
                  <div className="text-slate-600">{validatedSlip.reason}</div>
                </div>
              </div>

              {/* Lines Table */}
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950 text-white text-[10px] uppercase">
                    <th className="py-2 px-2.5 border border-slate-800 w-10 text-center">N°</th>
                    <th className="py-2 px-2.5 border border-slate-800">Article &amp; Référence</th>
                    <th className="py-2 px-2.5 border border-slate-800 text-center">
                      Stock Avant → Après
                    </th>
                    <th className="py-2 px-2.5 border border-slate-800 text-right">Quantité</th>
                    <th className="py-2 px-2.5 border border-slate-800 text-right">P.U. HT</th>
                    <th className="py-2 px-2.5 border border-slate-800 text-right">Montant HT</th>
                  </tr>
                </thead>
                <tbody>
                  {validatedSlip.movements.map((m, idx) => {
                    const absQ = Math.abs(m.quantity);
                    return (
                      <tr key={m.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                        <td className="py-2 px-2.5 border border-slate-300 text-center font-mono">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2.5 border border-slate-300">
                          <div className="font-semibold text-slate-900">{m.productName}</div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {m.productReference ? `${m.productReference} · ` : ''}
                            {m.sku}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 border border-slate-300 text-center font-mono tabular-nums">
                          {m.previousStock ?? '-'} → {m.newStock ?? '-'}
                        </td>
                        <td className="py-2 px-2.5 border border-slate-300 text-right font-mono font-bold tabular-nums">
                          {validatedSlip.direction === 'ENTREE' ? `+${absQ}` : `-${absQ}`}
                        </td>
                        <td className="py-2 px-2.5 border border-slate-300 text-right font-mono tabular-nums">
                          {formatMoney(m.unitCost)}
                        </td>
                        <td className="py-2 px-2.5 border border-slate-300 text-right font-mono font-bold tabular-nums">
                          {formatMoney(absQ * m.unitCost)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Signatures */}
              <div className="grid grid-cols-2 gap-6 pt-4 border-t border-slate-300 text-[11px] text-slate-700">
                <div>
                  <div className="font-bold text-slate-900">
                    Visa Émetteur ({currentUser.name})
                  </div>
                  <div className="h-10 border-b border-dashed border-slate-400 mt-1" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Visa Magasinier / Contrôle</div>
                  <div className="h-10 border-b border-dashed border-slate-400 mt-1" />
                </div>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void handleExportSlipPdf()}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-white/15 text-white text-xs font-semibold rounded-lg transition-colors"
              >
                <FileDown className="w-4 h-4 text-emerald-400" />
                <span>Télécharger Bordereau PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-200 text-slate-950 text-xs font-bold rounded-lg transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimer</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg transition-colors"
              >
                Terminer
              </button>
            </div>
          </div>
        ) : (
          /* EDITABLE BORDEREAU FORM */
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
                      {organization.taxId ? ` · NINEA : ${organization.taxId}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Établi par : <span className="text-slate-200 font-medium">{currentUser.name}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right space-y-1">
                  <div
                    className={`inline-block px-3 py-1 rounded text-[11px] font-extrabold uppercase tracking-wider ${
                      direction === 'ENTREE'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-white text-slate-950'
                    }`}
                  >
                    {direction === 'ENTREE'
                      ? 'Bordereau d’Entrée de Stock'
                      : 'Bordereau de Sortie de Stock'}
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <span className="text-[11px] text-slate-400">N° Bordereau :</span>
                    <input
                      type="text"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      className="w-36 px-2 py-1 bg-slate-900 border border-white/15 rounded text-xs font-mono font-bold text-white text-right focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Cartouche Métadonnées du Bordereau */}
              <div className="grid grid-cols-1 sm:grid-cols-3 border border-white/15 rounded-xl bg-slate-950/60 divide-y sm:divide-y-0 sm:divide-x divide-white/10 text-xs">
                <div className="p-3.5 space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    1. Boutique / Dépôt Concerné *
                  </label>
                  <select
                    value={boutiqueId}
                    onChange={(e) => {
                      setBoutiqueId(e.target.value);
                      setError(null);
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs text-white font-medium focus:outline-none focus:border-emerald-500"
                  >
                    {boutiques.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-3.5 space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    2. Nature de l&apos;Opération *
                  </label>
                  {direction === 'ENTREE' ? (
                    <select
                      value={entrySubType}
                      onChange={(e) => setEntrySubType(e.target.value as EntrySubType)}
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs text-white font-medium focus:outline-none focus:border-emerald-500"
                    >
                      <option value="ENTREE_STOCK">Entrée manuelle / Dotation</option>
                      <option value="RECEPTION_FOURNISSEUR">Réception directe fournisseur (BL)</option>
                    </select>
                  ) : (
                    <select
                      value={exitSubType}
                      onChange={(e) => setExitSubType(e.target.value as ExitSubType)}
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs text-white font-medium focus:outline-none focus:border-emerald-500"
                    >
                      <option value="SORTIE_STOCK">Sortie manuelle / Usage interne</option>
                      <option value="CASSE_PERTE">Casse / Perte / Péremption</option>
                    </select>
                  )}
                </div>

                <div className="p-3.5 space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    3. Date du Bordereau
                  </label>
                  <input
                    type="date"
                    value={bordereauDate}
                    onChange={(e) => setBordereauDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/15 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Quick Search by Product Reference */}
              {products.length > 0 && (
                <div className="p-3.5 bg-slate-950/60 border border-white/10 rounded-xl space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Recherche Rapide par Référence Produit (Entrée pour ajouter)
                  </div>
                  <ProductSearchPicker
                    products={products}
                    onSelectProduct={handleSelectPickerProduct}
                    getAvailableStock={(id) => getProductStockInBoutique(id, boutiqueId)}
                    addedProductIds={lines.map((l) => l.productId)}
                    formatPrice={formatMoney}
                    showPrice
                  />
                </div>
              )}

              {/* Bordereau Lines Table */}
              <div className="border border-white/15 rounded-xl overflow-hidden bg-slate-950/40">
                <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between bg-slate-950">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Détail des Articles du Bordereau ({lines.length} ligne{lines.length > 1 ? 's' : ''})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    disabled={products.length === 0}
                    className="flex items-center gap-1 px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] rounded-md transition-colors disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter une ligne</span>
                  </button>
                </div>

                {lines.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Aucun article dans le catalogue. Créez d&apos;abord un produit dans l&apos;onglet Catalogue.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-[10px] text-slate-400 uppercase font-semibold bg-slate-900/70">
                          <th className="py-2.5 px-3 w-10 text-center">N°</th>
                          <th className="py-2.5 px-3">Désignation &amp; SKU</th>
                          <th className="py-2.5 px-3 text-right">Stock Actuel</th>
                          <th className="py-2.5 px-3 text-center w-28">
                            Qté {direction === 'ENTREE' ? '(+)' : '(-)'}
                          </th>
                          <th className="py-2.5 px-3 text-right">Stock Après</th>
                          <th className="py-2.5 px-3 text-right w-32">P.U. HT (CUMP)</th>
                          <th className="py-2.5 px-3 text-right">Montant HT</th>
                          <th className="py-2.5 px-2 w-10" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {lines.map((line, idx) => {
                          const prod = products.find((p) => p.id === line.productId);
                          const currentStock = prod
                            ? getProductStockInBoutique(prod.id, boutiqueId)
                            : 0;
                          const projected =
                            direction === 'ENTREE'
                              ? currentStock + Math.max(0, line.quantity)
                              : organization.allowNegativeStock
                              ? currentStock - Math.max(0, line.quantity)
                              : Math.max(0, currentStock - Math.max(0, line.quantity));
                          const isInsufficient =
                            direction === 'SORTIE' &&
                            !organization.allowNegativeStock &&
                            line.quantity > currentStock;
                          const effectiveCost =
                            direction === 'ENTREE'
                              ? line.unitCost
                              : prod?.purchasePrice ?? line.unitCost;

                          return (
                            <tr key={idx} className="hover:bg-slate-800/30">
                              <td className="py-2.5 px-3 text-center font-mono text-slate-400">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-3">
                                <select
                                  value={line.productId}
                                  onChange={(e) => handleLineProductChange(idx, e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/15 rounded text-xs text-white focus:outline-none focus:border-emerald-500"
                                >
                                  {products.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      [{getProductDisplayRef(p)}] {p.name} ({p.sku})
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                                {currentStock} {prod?.unit || ''}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="number"
                                  min={1}
                                  required
                                  value={line.quantity}
                                  onChange={(e) =>
                                    handleLineQtyChange(idx, Number(e.target.value) || 0)
                                  }
                                  className={`w-20 px-2 py-1 bg-slate-900 border rounded text-center font-mono font-bold text-white ${
                                    isInsufficient ? 'border-rose-500 text-rose-400' : 'border-white/15'
                                  }`}
                                />
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                                  isInsufficient
                                    ? 'text-rose-400'
                                    : direction === 'ENTREE'
                                    ? 'text-emerald-400'
                                    : 'text-white'
                                }`}
                              >
                                {projected} {prod?.unit || ''}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {direction === 'ENTREE' ? (
                                  <input
                                    type="number"
                                    min={0}
                                    value={line.unitCost}
                                    onChange={(e) =>
                                      handleLineCostChange(idx, Number(e.target.value) || 0)
                                    }
                                    className="w-28 px-2 py-1 bg-slate-900 border border-white/15 rounded text-right font-mono text-white"
                                  />
                                ) : (
                                  <span className="font-mono tabular-nums text-slate-300">
                                    {formatMoney(effectiveCost)}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-white whitespace-nowrap">
                                {formatMoney(Math.max(0, line.quantity) * effectiveCost)}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveLine(idx)}
                                  disabled={lines.length === 1}
                                  className="p-1 text-slate-500 hover:text-rose-400 disabled:opacity-30"
                                  title="Supprimer la ligne"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-white/15 bg-slate-900/90 text-xs font-bold">
                          <td colSpan={3} className="py-2.5 px-3 text-right text-slate-400 uppercase text-[10px]">
                            Totaux Bordereau :
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono tabular-nums text-emerald-400">
                            {direction === 'ENTREE' ? '+' : '-'}
                            {totals.totalUnits} u.
                          </td>
                          <td colSpan={2} className="py-2.5 px-3 text-right text-slate-400 text-[10px] uppercase">
                            Valorisation HT :
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-white">
                            {formatMoney(totals.totalValue)}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              {/* Motif & Visa Block */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-7">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Observations / Motif du Bordereau
                  </label>
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={
                      direction === 'ENTREE'
                        ? 'Ex: Dotation initiale dépôt central, livraison directe BL N°...'
                        : 'Ex: Sortie pour consommation interne, casse rayon ou échantillon...'
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-white/15 rounded-lg text-xs text-white placeholder-slate-500 resize-none focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="md:col-span-5 p-3 bg-slate-950 border border-white/10 rounded-xl grid grid-cols-2 gap-3 text-[11px]">
                  <div>
                    <div className="text-slate-500 uppercase text-[10px] font-bold">Établi par</div>
                    <div className="text-white font-semibold mt-1">{currentUser.name}</div>
                    <div className="text-slate-500 text-[10px] mt-1">Signature électronique</div>
                  </div>
                  <div>
                    <div className="text-slate-500 uppercase text-[10px] font-bold">
                      Visa Contrôle
                    </div>
                    <div className="text-slate-400 mt-1">Validation stock</div>
                    <div className="text-emerald-400 text-[10px] font-mono mt-1">
                      {activeBoutique?.code || 'SITE'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-white/10 bg-slate-950 flex items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400">
                Chaque ligne génère une écriture dans le journal des mouvements avec le N°{' '}
                <span className="font-mono font-bold text-white">{reference}</span>.
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-lg transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={lines.length === 0}
                  className={`px-5 py-2 text-xs font-bold rounded-lg transition-colors shadow-sm disabled:opacity-50 whitespace-nowrap ${
                    direction === 'ENTREE'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-white hover:bg-slate-200 text-slate-950'
                  }`}
                >
                  {direction === 'ENTREE'
                    ? 'Valider le Bordereau d’Entrée'
                    : 'Valider le Bordereau de Sortie'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
