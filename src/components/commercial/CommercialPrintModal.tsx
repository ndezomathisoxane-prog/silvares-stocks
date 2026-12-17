import React from 'react';
import { useApp } from '../../context/AppContext';
import { CommercialDocStatus, CommercialDocType, CommercialDocument } from '../../types';
import { X, Printer, FileDown } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { isSafeOrganizationLogoUrl, loadLogoForPdf } from '../../utils/organizationLogo';

const sanitizePdfText = (value: string): string => value.replace(/[\u00A0\u202F]/g, ' ');

export const COMMERCIAL_DOC_TYPE_TITLES: Record<CommercialDocType, string> = {
  DEVIS: 'DEVIS COMMERCIAL',
  COMMANDE: 'BON DE COMMANDE',
  BON_LIVRAISON: 'BON DE LIVRAISON',
  FACTURE: 'FACTURE COMMERCIALE',
  AVOIR: 'FACTURE D’AVOIR',
  RETOUR_CLIENT: 'BON DE RETOUR CLIENT',
  RETOUR_FOURNISSEUR: 'BON DE RETOUR FOURNISSEUR',
};

export const COMMERCIAL_STATUS_LABELS: Record<CommercialDocStatus, string> = {
  BROUILLON: 'Brouillon',
  A_COMPTABILISER: 'À comptabiliser',
  VALIDEE: 'Validée',
  COMPTABILISEE: 'Comptabilisée',
  ANNULEE: 'Annulée',
};

interface CommercialPrintModalProps {
  document: CommercialDocument;
  onClose: () => void;
}

export const CommercialPrintModal: React.FC<CommercialPrintModalProps> = ({
  document: commercialDoc,
  onClose,
}) => {
  const { organization, boutiques, customers, suppliers, formatMoney } = useApp();

  const boutique = boutiques.find((b) => b.id === commercialDoc.boutiqueId);
  const customer = commercialDoc.customerId
    ? customers.find((c) => c.id === commercialDoc.customerId)
    : undefined;
  const supplier = commercialDoc.supplierId
    ? suppliers.find((s) => s.id === commercialDoc.supplierId)
    : undefined;

  const docTitle = COMMERCIAL_DOC_TYPE_TITLES[commercialDoc.docType];
  const remainingDue = Math.max(0, commercialDoc.totalTTC - commercialDoc.amountPaid);
  const isSupplierReturn =
    commercialDoc.docType === 'RETOUR_FOURNISSEUR' || commercialDoc.billingMode === 'FOURNISSEUR';
  const isReturnDoc =
    commercialDoc.docType === 'RETOUR_CLIENT' ||
    commercialDoc.docType === 'RETOUR_FOURNISSEUR' ||
    commercialDoc.docType === 'AVOIR';

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 14;

    pdf.setFillColor(15, 23, 42);
    pdf.rect(0, 0, pageWidth, 32, 'F');

    let textStartX = margin;
    const pdfLogo = await loadLogoForPdf(organization.logoUrl);
    if (pdfLogo) {
      const maxH = 20;
      const maxW = 34;
      const ratio = Math.min(maxW / pdfLogo.width, maxH / pdfLogo.height);
      const drawW = pdfLogo.width * ratio;
      const drawH = pdfLogo.height * ratio;
      const drawY = 6 + (maxH - drawH) / 2;
      pdf.setFillColor(255, 255, 255);
      pdf.roundedRect(margin, 5, drawW + 3, maxH + 2, 1.5, 1.5, 'F');
      pdf.addImage(pdfLogo.dataUrl, pdfLogo.format, margin + 1.5, drawY, drawW, drawH);
      textStartX = margin + drawW + 7;
    }

    pdf.setTextColor(249, 115, 22);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text(sanitizePdfText(organization.tradeName.toUpperCase()), textStartX, 11);

    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(11);
    pdf.text(sanitizePdfText(`${docTitle} N° ${commercialDoc.docNumber}`), textStartX, 18);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(203, 213, 225);
    pdf.text(
      sanitizePdfText(
        `${organization.name} · NINEA : ${organization.taxId || '-'} · Site : ${
          boutique?.name || 'Siège'
        }`
      ),
      textStartX,
      25
    );

    pdf.text(
      sanitizePdfText(`Date : ${new Date(commercialDoc.date).toLocaleDateString('fr-FR')}`),
      pageWidth - margin,
      12,
      { align: 'right' }
    );
    pdf.text(
      sanitizePdfText(`Statut : ${COMMERCIAL_STATUS_LABELS[commercialDoc.status]}`),
      pageWidth - margin,
      18,
      { align: 'right' }
    );
    if (commercialDoc.deliveryDate) {
      pdf.text(
        sanitizePdfText(
          `Livraison : ${new Date(commercialDoc.deliveryDate).toLocaleDateString('fr-FR')}`
        ),
        pageWidth - margin,
        24,
        { align: 'right' }
      );
    }

    const partyLines = [
      isSupplierReturn
        ? `Fournisseur : ${commercialDoc.supplierName || commercialDoc.customerName}`
        : commercialDoc.billingMode === 'COMMERCIAL'
          ? `Commercial facturé : ${commercialDoc.customerName}`
          : `Client : ${commercialDoc.customerName}`,
      commercialDoc.customerCode ? `Code : ${commercialDoc.customerCode}` : '',
      supplier?.phone ? `Tél : ${supplier.phone}` : customer?.phone ? `Tél : ${customer.phone}` : '',
      commercialDoc.destination ? `Destination : ${commercialDoc.destination}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const commercialMetaLines = [
      commercialDoc.representativeName
        ? `Représentant : ${commercialDoc.representativeName}`
        : '',
      commercialDoc.returnReason ? `Motif retour : ${commercialDoc.returnReason}` : '',
      commercialDoc.sourceDocNumber ? `Pièce d'origine : ${commercialDoc.sourceDocNumber}` : '',
      commercialDoc.affaire ? `Affaire : ${commercialDoc.affaire}` : '',
      commercialDoc.reference ? `Référence : ${commercialDoc.reference}` : '',
      commercialDoc.shippingMethod ? `Expédition : ${commercialDoc.shippingMethod}` : '',
      commercialDoc.performedBy ? `Effectué par : ${commercialDoc.performedBy}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    autoTable(pdf, {
      startY: 38,
      head: [['Destinataire / Facturation', 'Informations Commerciales & Logistiques']],
      body: [[sanitizePdfText(partyLines), sanitizePdfText(commercialMetaLines || '-')]],
      theme: 'grid',
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
      margin: { left: margin, right: margin },
    });

    let cursorY =
      ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 72) + 5;

    if (commercialDoc.headerNote) {
      pdf.setFontSize(8.5);
      pdf.setTextColor(51, 65, 85);
      pdf.text(sanitizePdfText(`Entête : ${commercialDoc.headerNote}`), margin, cursorY);
      cursorY += 5;
    }

    autoTable(pdf, {
      startY: cursorY,
      head: [['Réf.', 'Désignation', 'Qté', 'P.U. HT', 'Rem. %', 'TVA %', 'Montant HT', 'Total TTC']],
      body: commercialDoc.items.map((item) => [
        sanitizePdfText(item.productReference || item.sku || '-'),
        sanitizePdfText(item.designation),
        `${item.quantity} ${item.unit}`,
        sanitizePdfText(formatMoney(item.unitPriceHT)),
        `${item.discountPercent.toFixed(0)}%`,
        `${item.vatRate.toFixed(1)}%`,
        sanitizePdfText(formatMoney(item.totalHT)),
        sanitizePdfText(formatMoney(item.totalTTC)),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [15, 23, 42] },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'center' },
        5: { halign: 'center' },
        6: { halign: 'right' },
        7: { halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: margin, right: margin },
    });

    const afterItemsY =
      ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 130) + 6;

    const summaryRows: [string, string][] = [
      ['Total HT', sanitizePdfText(formatMoney(commercialDoc.subtotalHT))],
    ];
    if (commercialDoc.discountAmount > 0) {
      summaryRows.push([
        `Remise globale (${commercialDoc.globalDiscountPercent}%)`,
        sanitizePdfText(`-${formatMoney(commercialDoc.discountAmount)}`),
      ]);
    }
    summaryRows.push(['Total TVA', sanitizePdfText(formatMoney(commercialDoc.vatAmount))]);
    summaryRows.push(['Total TTC', sanitizePdfText(formatMoney(commercialDoc.totalTTC))]);
    if (commercialDoc.amountPaid > 0) {
      summaryRows.push(['Acompte / Montant réglé', sanitizePdfText(formatMoney(commercialDoc.amountPaid))]);
    }
    summaryRows.push(['Net à payer', sanitizePdfText(formatMoney(remainingDue))]);

    autoTable(pdf, {
      startY: afterItemsY,
      head: [['Récapitulatif Financier', 'Montant']],
      body: summaryRows,
      theme: 'grid',
      headStyles: { fillColor: [249, 115, 22], textColor: [10, 10, 14], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
      columnStyles: {
        1: { halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: pageWidth - margin - 88, right: margin },
    });

    const afterSummaryY = Math.min(
      pageHeight - 36,
      ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 180) + 8
    );

    if (commercialDoc.footerNote || organization.receiptFooter) {
      pdf.setFontSize(8);
      pdf.setTextColor(71, 85, 105);
      pdf.text(
        sanitizePdfText(commercialDoc.footerNote || organization.receiptFooter),
        margin,
        afterSummaryY
      );
    }

    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Visa Direction / Commercial', margin + 12, afterSummaryY + 12);
    pdf.text('Cachet & Signature Client / Réceptionnaire', pageWidth - margin - 68, afterSummaryY + 12);
    pdf.line(margin, afterSummaryY + 26, margin + 65, afterSummaryY + 26);
    pdf.line(pageWidth - margin - 68, afterSummaryY + 26, pageWidth - margin, afterSummaryY + 26);

    pdf.save(`${commercialDoc.docNumber}.pdf`);
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full shadow-2xl overflow-hidden my-6">
        <div className="no-print p-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">
              Aperçu &amp; Impression · {commercialDoc.docNumber}
            </h3>
            <p className="text-xs text-slate-400">
              {docTitle} · {COMMERCIAL_STATUS_LABELS[commercialDoc.status]}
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
              onClick={() => void handleDownloadPdf()}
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
        <div className="p-4 sm:p-6 bg-slate-950/60 max-h-[82vh] overflow-y-auto">
          <div
            id="printable-commercial-doc"
            className="bg-white text-slate-900 rounded-xl p-6 sm:p-8 shadow-lg space-y-5 text-xs"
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
                  N° {commercialDoc.docNumber}
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  Date : {new Date(commercialDoc.date).toLocaleDateString('fr-FR')}
                </div>
                <div className="text-[11px] text-slate-600">
                  Statut : <span className="font-semibold">{COMMERCIAL_STATUS_LABELS[commercialDoc.status]}</span>
                </div>
                {commercialDoc.deliveryDate && (
                  <div className="text-[11px] text-slate-500">
                    Livraison ({commercialDoc.deliveryDateMode || 'Prévues'}) :{' '}
                    {new Date(commercialDoc.deliveryDate).toLocaleDateString('fr-FR')}
                  </div>
                )}
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  {isSupplierReturn
                    ? 'Fournisseur Destinataire'
                    : commercialDoc.billingMode === 'COMMERCIAL'
                      ? 'Commercial Facturé'
                      : 'Client Destinataire'}
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {commercialDoc.supplierName || commercialDoc.customerName}
                </div>
                {commercialDoc.customerCode && (
                  <div className="text-[11px] font-mono text-slate-600">
                    Code : {commercialDoc.customerCode}
                  </div>
                )}
                {(supplier?.phone || customer?.phone) && (
                  <div className="text-[11px] font-mono text-slate-600">
                    Tél : {supplier?.phone || customer?.phone}
                  </div>
                )}
                {commercialDoc.destination && (
                  <div className="text-[11px] text-slate-600">
                    Destination : {commercialDoc.destination}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  {isReturnDoc
                    ? 'Suivi du Retour & Expédition'
                    : 'Suivi Commercial & Expédition'}
                </div>
                <div className="text-[11px] text-slate-700">
                  Représentant :{' '}
                  <span className="font-semibold text-slate-900">
                    {commercialDoc.representativeName || 'Non affecté'}
                  </span>
                </div>
                {commercialDoc.returnReason && (
                  <div className="text-[11px] text-amber-700 font-semibold">
                    Motif : {commercialDoc.returnReason}
                  </div>
                )}
                {commercialDoc.sourceDocNumber && (
                  <div className="text-[11px] font-mono text-slate-700">
                    Pièce d&apos;origine : {commercialDoc.sourceDocNumber}
                  </div>
                )}
                {commercialDoc.affaire && (
                  <div className="text-[11px] text-slate-700">
                    Affaire : <span className="font-semibold">{commercialDoc.affaire}</span>
                  </div>
                )}
                {commercialDoc.reference && (
                  <div className="text-[11px] font-mono text-slate-700">
                    Référence : {commercialDoc.reference}
                  </div>
                )}
                <div className="text-[11px] text-slate-600">
                  Expédition : {commercialDoc.shippingMethod || 'Standard'} · Effectué par :{' '}
                  {commercialDoc.performedBy || commercialDoc.createdBy}
                </div>
                <div className="text-[11px] text-slate-500">
                  Site : {boutique?.name || 'Siège'}
                </div>
              </div>
            </div>

            {commercialDoc.headerNote && (
              <div className="p-2.5 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-700">
                <span className="font-semibold">Entête :</span> {commercialDoc.headerNote}
              </div>
            )}

            {/* Items Table */}
            <table className="w-full border border-slate-200 rounded-lg overflow-hidden">
              <thead>
                <tr className="bg-slate-900 text-white text-[11px]">
                  <th className="py-2 px-3 text-left">Référence</th>
                  <th className="py-2 px-3 text-left">Désignation</th>
                  <th className="py-2 px-3 text-right">Qté</th>
                  <th className="py-2 px-3 text-right">P.U. HT</th>
                  <th className="py-2 px-3 text-center">Rem.</th>
                  <th className="py-2 px-3 text-center">TVA</th>
                  <th className="py-2 px-3 text-right">Montant HT</th>
                  <th className="py-2 px-3 text-right">Total TTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {commercialDoc.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                      {item.productReference || item.sku || '-'}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900">{item.designation}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatMoney(item.unitPriceHT)}
                    </td>
                    <td className="py-2 px-3 text-center font-mono tabular-nums">
                      {item.discountPercent}%
                    </td>
                    <td className="py-2 px-3 text-center font-mono tabular-nums">
                      {item.vatRate}%
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatMoney(item.totalHT)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                      {formatMoney(item.totalTTC)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals & Weights */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>Poids net estimé :</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {commercialDoc.netWeight} kg
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Poids brut estimé :</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {commercialDoc.grossWeight} kg
                  </span>
                </div>
                {commercialDoc.tariffGrid && (
                  <div className="flex justify-between">
                    <span>Barème appliqué :</span>
                    <span className="font-semibold text-slate-800">{commercialDoc.tariffGrid}</span>
                  </div>
                )}
                {commercialDoc.transformedFromNumber && (
                  <div className="flex justify-between">
                    <span>Issu de la pièce :</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {commercialDoc.transformedFromNumber}
                    </span>
                  </div>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="flex justify-between px-4 py-2 border-b border-slate-200">
                  <span className="text-slate-600">Total HT</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(commercialDoc.subtotalHT)}
                  </span>
                </div>
                {commercialDoc.discountAmount > 0 && (
                  <div className="flex justify-between px-4 py-2 border-b border-slate-200 text-rose-700">
                    <span>Remise globale ({commercialDoc.globalDiscountPercent}%)</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{formatMoney(commercialDoc.discountAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between px-4 py-2 border-b border-slate-200">
                  <span className="text-slate-600">Total TVA</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(commercialDoc.vatAmount)}
                  </span>
                </div>
                <div className="flex justify-between px-4 py-2.5 bg-slate-900 text-white font-bold">
                  <span>TOTAL TTC</span>
                  <span className="font-mono text-sm tabular-nums">
                    {formatMoney(commercialDoc.totalTTC)}
                  </span>
                </div>
                {commercialDoc.amountPaid > 0 && (
                  <div className="flex justify-between px-4 py-2 border-t border-slate-200 text-emerald-700">
                    <span>Acompte / Montant réglé</span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatMoney(commercialDoc.amountPaid)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between px-4 py-2 bg-orange-50 border-t border-orange-200 font-extrabold text-slate-900">
                  <span>Net à payer</span>
                  <span className="font-mono tabular-nums">{formatMoney(remainingDue)}</span>
                </div>
              </div>
            </div>

            {(commercialDoc.footerNote || organization.receiptFooter) && (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                <span className="font-semibold text-slate-800">Pied de pièce :</span>{' '}
                {commercialDoc.footerNote || organization.receiptFooter}
              </div>
            )}

            {/* Signatures */}
            <div className="grid grid-cols-2 gap-8 pt-6">
              <div className="text-center space-y-10">
                <div className="text-[11px] font-semibold text-slate-700">
                  Visa Commercial / Émetteur
                </div>
                <div className="border-t border-slate-300 pt-1 text-[10px] text-slate-400">
                  Signature &amp; cachet
                </div>
              </div>
              <div className="text-center space-y-10">
                <div className="text-[11px] font-semibold text-slate-700">
                  Visa Client / Réceptionnaire
                </div>
                <div className="border-t border-slate-300 pt-1 text-[10px] text-slate-400">
                  Bon pour accord / réception
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
