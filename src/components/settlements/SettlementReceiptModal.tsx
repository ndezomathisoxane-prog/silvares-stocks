import React from 'react';
import { useApp } from '../../context/AppContext';
import { Settlement } from '../../types';
import { X, Printer, FileDown } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { isSafeOrganizationLogoUrl, loadLogoForPdf } from '../../utils/organizationLogo';
import { SETTLEMENT_METHOD_LABELS } from './SettlementModal';

const sanitizePdfText = (value: string): string => value.replace(/[\u00A0\u202F]/g, ' ');

interface SettlementReceiptModalProps {
  settlement: Settlement;
  onClose: () => void;
}

export const SettlementReceiptModal: React.FC<SettlementReceiptModalProps> = ({
  settlement,
  onClose,
}) => {
  const { organization, boutiques, customers, suppliers, formatMoney } = useApp();

  const boutique = boutiques.find((b) => b.id === settlement.boutiqueId);
  const party =
    settlement.direction === 'CLIENT'
      ? customers.find((c) => c.id === settlement.partyId)
      : suppliers.find((s) => s.id === settlement.partyId);

  const isClient = settlement.direction === 'CLIENT';
  const docTitle = isClient
    ? "REÇU D'ENCAISSEMENT CLIENT"
    : 'BORDEREAU DE RÈGLEMENT FOURNISSEUR';

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 14;

    doc.setFillColor(15, 23, 42);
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
    doc.text(sanitizePdfText(`${docTitle} · ${settlement.reference}`), textStartX, 18);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(
      sanitizePdfText(`${organization.name} · NINEA : ${organization.taxId || '-'}`),
      textStartX,
      25
    );
    doc.text(
      sanitizePdfText(`Date : ${new Date(settlement.date).toLocaleDateString('fr-FR')}`),
      pageWidth - margin,
      12,
      { align: 'right' }
    );
    doc.text(
      sanitizePdfText(`Site : ${boutique?.name || 'Siège'}`),
      pageWidth - margin,
      18,
      { align: 'right' }
    );

    autoTable(doc, {
      startY: 38,
      head: [[isClient ? 'Client Payeur' : 'Fournisseur Bénéficiaire', 'Détails du Paiement']],
      body: [
        [
          sanitizePdfText(
            `${settlement.partyName}\nTél : ${party?.phone || '-'}\n${
              party?.city ? `Ville : ${party.city}` : ''
            }`
          ),
          sanitizePdfText(
            `Mode : ${SETTLEMENT_METHOD_LABELS[settlement.method]}\nRéf. Pièce : ${
              settlement.paymentReference || 'Non précisée'
            }\nImputation : ${settlement.targetReference || 'Compte global'}\nEnregistré par : ${
              settlement.recordedBy
            }`
          ),
        ],
      ],
      theme: 'grid',
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
      margin: { left: margin, right: margin },
    });

    const afterMetaY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 72;

    const rows: [string, string][] = [];
    if (settlement.balanceBefore !== undefined) {
      rows.push([
        isClient ? 'Encours client avant règlement' : 'Solde dû avant règlement',
        sanitizePdfText(formatMoney(settlement.balanceBefore)),
      ]);
    }
    rows.push(['Montant réglé', sanitizePdfText(formatMoney(settlement.amount))]);
    if (settlement.balanceAfter !== undefined) {
      rows.push([
        'Nouveau solde restant',
        sanitizePdfText(formatMoney(settlement.balanceAfter)),
      ]);
    }

    autoTable(doc, {
      startY: afterMetaY + 8,
      head: [['Libellé Financier', 'Montant']],
      body: rows,
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 9 },
      bodyStyles: { fontSize: 9.5, textColor: [15, 23, 42] },
      columnStyles: {
        1: { halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: margin, right: margin },
    });

    const afterSummaryY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120;

    if (settlement.notes) {
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(sanitizePdfText(`Observations : ${settlement.notes}`), margin, afterSummaryY + 10);
    }

    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Visa Caissier / Comptable', margin + 15, afterSummaryY + 26);
    doc.text(
      isClient ? 'Signature Client' : 'Cachet & Signature Fournisseur',
      pageWidth - margin - 55,
      afterSummaryY + 26
    );
    doc.line(margin, afterSummaryY + 42, margin + 65, afterSummaryY + 42);
    doc.line(pageWidth - margin - 65, afterSummaryY + 42, pageWidth - margin, afterSummaryY + 42);

    doc.save(`reglement-${settlement.reference}.pdf`);
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full shadow-2xl overflow-hidden my-6">
        <div className="no-print p-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">
              Justificatif de Règlement · {settlement.reference}
            </h3>
            <p className="text-xs text-slate-400">
              Document officiel avec logo de l&apos;organisation
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-white transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimer</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-xs transition-colors"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Télécharger PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-4 sm:p-6 bg-slate-950/60">
          <div
            id="printable-settlement-receipt"
            className="bg-white text-slate-900 rounded-xl p-6 sm:p-8 shadow-lg space-y-6 text-xs"
          >
            {/* Company Header with Organization Logo */}
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
              <div className="flex items-center gap-3.5">
                {isSafeOrganizationLogoUrl(organization.logoUrl) && (
                  <img
                    src={organization.logoUrl}
                    alt={`Logo ${organization.tradeName}`}
                    className="h-14 w-auto max-w-[140px] object-contain rounded border border-slate-200 p-1 bg-white"
                  />
                )}
                <div>
                  <div className="text-base font-extrabold text-slate-900 tracking-tight uppercase">
                    {organization.tradeName}
                  </div>
                  <div className="text-[11px] text-slate-600">{organization.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {organization.address} · {organization.city} · Tél : {organization.phone}
                  </div>
                  {organization.taxId && (
                    <div className="text-[10px] font-mono text-slate-500">
                      NINEA / NIF : {organization.taxId}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-right">
                <div className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                  {docTitle}
                </div>
                <div className="text-base font-mono font-extrabold text-slate-900 mt-0.5">
                  {settlement.reference}
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  Date : {new Date(settlement.date).toLocaleDateString('fr-FR')}
                </div>
                <div className="text-[11px] text-slate-500">
                  Site : {boutique?.name || 'Siège'}
                </div>
              </div>
            </div>

            {/* Party & Payment Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  {isClient ? 'Reçu de (Client)' : 'Versé à (Fournisseur)'}
                </div>
                <div className="text-sm font-bold text-slate-900">{settlement.partyName}</div>
                {party?.phone && (
                  <div className="text-[11px] font-mono text-slate-600">Tél : {party.phone}</div>
                )}
                {party?.city && (
                  <div className="text-[11px] text-slate-600">Ville : {party.city}</div>
                )}
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Modalités de paiement
                </div>
                <div className="font-semibold text-slate-900">
                  {SETTLEMENT_METHOD_LABELS[settlement.method]}
                </div>
                {settlement.paymentReference && (
                  <div className="text-[11px] font-mono text-slate-700">
                    Réf. pièce : {settlement.paymentReference}
                  </div>
                )}
                {settlement.targetReference && (
                  <div className="text-[11px] text-slate-700">
                    Imputation : <span className="font-mono font-semibold">{settlement.targetReference}</span>
                  </div>
                )}
                <div className="text-[11px] text-slate-500">
                  Enregistré par : {settlement.recordedBy}
                </div>
              </div>
            </div>

            {/* Financial Table */}
            <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
              <thead>
                <tr className="bg-slate-900 text-white text-[11px]">
                  <th className="py-2.5 px-4 text-left">Détail financier du règlement</th>
                  <th className="py-2.5 px-4 text-right">Montant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {settlement.balanceBefore !== undefined && (
                  <tr>
                    <td className="py-2.5 px-4 text-slate-600">
                      {isClient ? 'Encours client avant opération' : 'Solde dû avant opération'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                      {formatMoney(settlement.balanceBefore)}
                    </td>
                  </tr>
                )}
                <tr className="bg-emerald-50/60">
                  <td className="py-3 px-4 font-bold text-slate-900">
                    Montant du présent règlement
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-extrabold text-sm tabular-nums text-emerald-700">
                    {formatMoney(settlement.amount)}
                  </td>
                </tr>
                {settlement.balanceAfter !== undefined && (
                  <tr>
                    <td className="py-2.5 px-4 font-semibold text-slate-800">
                      Nouveau solde restant dû
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                      {formatMoney(settlement.balanceAfter)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {settlement.notes && (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-700">
                <span className="font-semibold">Observations :</span> {settlement.notes}
              </div>
            )}

            {/* Signatures */}
            <div className="grid grid-cols-2 gap-8 pt-6">
              <div className="text-center space-y-10">
                <div className="text-[11px] font-semibold text-slate-700">
                  Visa Caisse / Direction
                </div>
                <div className="border-t border-slate-300 pt-1 text-[10px] text-slate-400">
                  Signature &amp; cachet
                </div>
              </div>
              <div className="text-center space-y-10">
                <div className="text-[11px] font-semibold text-slate-700">
                  {isClient ? 'Signature du Client' : 'Acquit du Fournisseur'}
                </div>
                <div className="border-t border-slate-300 pt-1 text-[10px] text-slate-400">
                  Pour acquit
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
