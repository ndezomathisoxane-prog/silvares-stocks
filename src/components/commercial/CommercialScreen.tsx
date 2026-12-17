import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  CommercialBillingMode,
  CommercialDocStatus,
  CommercialDocType,
  CommercialDocument,
  SettlementMethod,
} from '../../types';
import {
  COMMERCIAL_DOC_TYPE_TITLES,
  COMMERCIAL_STATUS_LABELS,
  CommercialPrintModal,
} from './CommercialPrintModal';
import {
  CommercialDocumentModal,
  DOC_STATUS_OPTIONS,
  DOC_TYPE_OPTIONS,
} from './CommercialDocumentModal';
import { SETTLEMENT_METHOD_LABELS } from '../settlements/SettlementModal';
import {
  ArrowRightLeft,
  Briefcase,
  CheckCircle2,
  CreditCard,
  Edit3,
  FileCheck2,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

export const CommercialScreen: React.FC = () => {
  const {
    commercialDocuments,
    users,
    sales,
    salesRepGoals,
    selectedBoutiqueId,
    formatMoney,
    pendingCommercialRepId,
    clearPendingCommercialRepId,
    validateCommercialDocument,
    postCommercialDocument,
    transformCommercialDocument,
    recordCommercialDocumentPayment,
    deleteCommercialDocument,
  } = useApp();

  const [subTab, setSubTab] = useState<'documents' | 'returns' | 'commercials'>('documents');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CommercialDocType>('all');
  const [returnPartyFilter, setReturnPartyFilter] = useState<
    'all' | 'CLIENT' | 'FOURNISSEUR'
  >('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CommercialDocStatus>('all');
  const [repFilter, setRepFilter] = useState<string>('all');

  // Editor modal state
  const [showDocModal, setShowDocModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<CommercialDocument | null>(null);
  const [modalInitialRepId, setModalInitialRepId] = useState<string | null>(null);
  const [modalInitialDocType, setModalInitialDocType] =
    useState<CommercialDocType>('FACTURE');
  const [modalInitialBillingMode, setModalInitialBillingMode] =
    useState<CommercialBillingMode>('CLIENT');

  // Print modal
  const [printingDoc, setPrintingDoc] = useState<CommercialDocument | null>(null);

  // Payment modal
  const [payingDoc, setPayingDoc] = useState<CommercialDocument | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<SettlementMethod>('ESPECES');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [actionNotice, setActionNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setActionNotice({ type, text });
    window.setTimeout(() => setActionNotice(null), 3500);
  };

  // Handle shortcut arrival from SalesRepsScreen
  useEffect(() => {
    if (pendingCommercialRepId) {
      setEditingDoc(null);
      setModalInitialRepId(pendingCommercialRepId);
      setModalInitialDocType('FACTURE');
      setModalInitialBillingMode('COMMERCIAL');
      setShowDocModal(true);
      clearPendingCommercialRepId();
    }
  }, [pendingCommercialRepId, clearPendingCommercialRepId]);

  const activeReps = useMemo(
    () =>
      users.filter(
        (u) =>
          u.isActive &&
          (u.role === 'VENDEUR' || u.role === 'GERANT' || u.role === 'DIRECTRICE')
      ),
    [users]
  );

  const scopedDocs = useMemo(
    () =>
      commercialDocuments.filter(
        (d) => selectedBoutiqueId === 'all' || d.boutiqueId === selectedBoutiqueId
      ),
    [commercialDocuments, selectedBoutiqueId]
  );

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedDocs.filter((doc) => {
      if (typeFilter !== 'all' && doc.docType !== typeFilter) return false;
      if (statusFilter !== 'all' && doc.status !== statusFilter) return false;
      if (repFilter !== 'all' && doc.representativeId !== repFilter) return false;
      if (!q) return true;
      return (
        doc.docNumber.toLowerCase().includes(q) ||
        doc.customerName.toLowerCase().includes(q) ||
        (doc.representativeName || '').toLowerCase().includes(q) ||
        (doc.affaire || '').toLowerCase().includes(q) ||
        (doc.reference || '').toLowerCase().includes(q) ||
        (doc.destination || '').toLowerCase().includes(q)
      );
    });
  }, [scopedDocs, searchQuery, typeFilter, statusFilter, repFilter]);

  const returnDocs = useMemo(
    () =>
      scopedDocs.filter(
        (d) =>
          d.docType === 'RETOUR_CLIENT' ||
          d.docType === 'RETOUR_FOURNISSEUR' ||
          d.docType === 'AVOIR'
      ),
    [scopedDocs]
  );

  const filteredReturnDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return returnDocs.filter((doc) => {
      if (
        returnPartyFilter === 'CLIENT' &&
        doc.docType !== 'RETOUR_CLIENT' &&
        doc.docType !== 'AVOIR'
      ) {
        return false;
      }
      if (returnPartyFilter === 'FOURNISSEUR' && doc.docType !== 'RETOUR_FOURNISSEUR') {
        return false;
      }
      if (statusFilter !== 'all' && doc.status !== statusFilter) return false;
      if (!q) return true;
      return (
        doc.docNumber.toLowerCase().includes(q) ||
        doc.customerName.toLowerCase().includes(q) ||
        (doc.supplierName || '').toLowerCase().includes(q) ||
        (doc.returnReason || '').toLowerCase().includes(q) ||
        (doc.sourceDocNumber || '').toLowerCase().includes(q)
      );
    });
  }, [returnDocs, searchQuery, returnPartyFilter, statusFilter]);

  const kpis = useMemo(() => {
    const activeInvoices = scopedDocs.filter(
      (d) => d.docType === 'FACTURE' && d.status !== 'ANNULEE'
    );
    const totalBilled = activeInvoices.reduce((sum, d) => sum + d.totalTTC, 0);
    const totalPaid = activeInvoices.reduce((sum, d) => sum + d.amountPaid, 0);
    const remainingDue = Math.max(0, totalBilled - totalPaid);
    const pendingPostCount = scopedDocs.filter(
      (d) => d.status === 'A_COMPTABILISER' || d.status === 'BROUILLON'
    ).length;
    const commercialDirectBilled = activeInvoices
      .filter((d) => d.billingMode === 'COMMERCIAL')
      .reduce((sum, d) => sum + d.totalTTC, 0);

    const activeClientReturns = returnDocs.filter(
      (d) => (d.docType === 'RETOUR_CLIENT' || d.docType === 'AVOIR') && d.status !== 'ANNULEE'
    );
    const activeSupplierReturns = returnDocs.filter(
      (d) => d.docType === 'RETOUR_FOURNISSEUR' && d.status !== 'ANNULEE'
    );

    return {
      totalDocs: scopedDocs.length,
      totalBilled,
      totalPaid,
      remainingDue,
      pendingPostCount,
      commercialDirectBilled,
      clientReturnsCount: activeClientReturns.length,
      clientReturnsAmount: activeClientReturns.reduce((sum, d) => sum + d.totalTTC, 0),
      supplierReturnsCount: activeSupplierReturns.length,
      supplierReturnsAmount: activeSupplierReturns.reduce((sum, d) => sum + d.totalTTC, 0),
      pendingReturnsCount: returnDocs.filter(
        (d) => d.status === 'BROUILLON' || d.status === 'A_COMPTABILISER'
      ).length,
    };
  }, [scopedDocs, returnDocs]);

  const commercialSummaryByRep = useMemo(() => {
    return activeReps.map((rep) => {
      const repDocs = scopedDocs.filter(
        (d) => d.representativeId === rep.id && d.status !== 'ANNULEE'
      );
      const repInvoices = repDocs.filter((d) => d.docType === 'FACTURE');
      const totalBilled = repInvoices.reduce((sum, d) => sum + d.totalTTC, 0);
      const totalPaid = repInvoices.reduce((sum, d) => sum + d.amountPaid, 0);
      const balanceDue = Math.max(0, totalBilled - totalPaid);
      const directCommercialDocs = repInvoices.filter(
        (d) => d.billingMode === 'COMMERCIAL'
      ).length;

      const repPosCa = sales
        .filter((s) => s.sellerId === rep.id && s.status === 'COMPLETED')
        .reduce((sum, s) => sum + s.total, 0);

      const goal = salesRepGoals.find((g) => g.sellerId === rep.id);
      const commRate = goal?.commissionRate ?? 2.5;
      const estimatedCommission = Math.round(((totalBilled + repPosCa) * commRate) / 100);

      return {
        rep,
        docsCount: repDocs.length,
        invoicesCount: repInvoices.length,
        directCommercialDocs,
        totalBilled,
        totalPaid,
        balanceDue,
        commRate,
        estimatedCommission,
      };
    });
  }, [activeReps, scopedDocs, sales, salesRepGoals]);

  const handleOpenNewDoc = (options?: {
    docType?: CommercialDocType;
    repId?: string;
    billingMode?: CommercialBillingMode;
  }) => {
    setEditingDoc(null);
    setModalInitialDocType(options?.docType || 'FACTURE');
    setModalInitialRepId(options?.repId || null);
    setModalInitialBillingMode(options?.billingMode || 'CLIENT');
    setShowDocModal(true);
  };

  const handleOpenEditDoc = (doc: CommercialDocument) => {
    setEditingDoc(doc);
    setModalInitialRepId(null);
    setShowDocModal(true);
  };

  const handleQuickValidate = (doc: CommercialDocument) => {
    const res = validateCommercialDocument(doc.id);
    if (res.ok) {
      showNotice('ok', `Pièce ${doc.docNumber} validée.`);
    } else {
      showNotice('err', res.error || 'Validation impossible.');
    }
  };

  const handleQuickPost = (doc: CommercialDocument) => {
    const res = postCommercialDocument(doc.id);
    if (res.ok) {
      showNotice('ok', `Pièce ${doc.docNumber} comptabilisée.`);
    } else {
      showNotice('err', res.error || 'Comptabilisation impossible.');
    }
  };

  const handleQuickTransformToInvoice = (doc: CommercialDocument) => {
    const res = transformCommercialDocument(doc.id, 'FACTURE');
    if (res.ok && res.document) {
      showNotice('ok', `Transformée en facture ${res.document.docNumber}.`);
      setEditingDoc(res.document);
      setShowDocModal(true);
    } else {
      showNotice('err', res.error || 'Transformation impossible.');
    }
  };

  const handleQuickCreateReturnFromDoc = (doc: CommercialDocument) => {
    const res = transformCommercialDocument(doc.id, 'RETOUR_CLIENT');
    if (res.ok && res.document) {
      showNotice('ok', `Bon de retour ${res.document.docNumber} préparé depuis ${doc.docNumber}.`);
      setEditingDoc(res.document);
      setShowDocModal(true);
    } else {
      showNotice('err', res.error || 'Création du retour impossible.');
    }
  };

  const handleOpenPayment = (doc: CommercialDocument) => {
    const rem = Math.max(0, doc.totalTTC - doc.amountPaid);
    setPayingDoc(doc);
    setPayAmount(rem);
    setPayMethod('ESPECES');
    setPayReference('');
    setPayNotes('');
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingDoc) return;
    const res = recordCommercialDocumentPayment({
      docId: payingDoc.id,
      amount: payAmount,
      method: payMethod,
      paymentReference: payReference,
      notes: payNotes,
    });
    if (res.ok) {
      showNotice('ok', `Règlement enregistré sur ${payingDoc.docNumber}.`);
      setPayingDoc(null);
    } else {
      showNotice('err', res.error || 'Erreur lors du règlement.');
    }
  };

  const handleDeleteDoc = (doc: CommercialDocument) => {
    const res = deleteCommercialDocument(doc.id);
    if (res.ok) {
      showNotice('ok', `Pièce ${doc.docNumber} supprimée.`);
    } else {
      showNotice('err', res.error || 'Suppression refusée.');
    }
  };

  const statusToneClass = (st: CommercialDocStatus) => {
    switch (st) {
      case 'COMPTABILISEE':
        return 'text-emerald-400';
      case 'VALIDEE':
        return 'text-cyan-400';
      case 'A_COMPTABILISER':
        return 'text-amber-400';
      case 'ANNULEE':
        return 'text-rose-400';
      default:
        return 'text-slate-400';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-emerald-400" />
            <span>Gestion Commerciale &amp; Facturation Commerciaux</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Devis, bons de commande, bons de livraison, factures clients et facturation directe des commerciaux.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              handleOpenNewDoc({ docType: 'RETOUR_CLIENT', billingMode: 'CLIENT' })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retour Client</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleOpenNewDoc({ docType: 'RETOUR_FOURNISSEUR', billingMode: 'FOURNISSEUR' })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap"
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Retour Fournisseur</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleOpenNewDoc({ docType: 'FACTURE', billingMode: 'COMMERCIAL' })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-emerald-500/40 text-xs font-bold text-emerald-300 transition-colors whitespace-nowrap"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Facturer un Commercial</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewDoc({ docType: 'FACTURE', billingMode: 'CLIENT' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors shadow-sm whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nouvelle Pièce Commerciale</span>
          </button>
        </div>
      </div>

      {actionNotice && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
            actionNotice.type === 'ok'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
          }`}
        >
          <span>{actionNotice.text}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="text-xs text-slate-400">Volume Facturé (TTC)</div>
          <div className="text-xl font-extrabold font-mono text-white tabular-nums mt-1">
            {formatMoney(kpis.totalBilled)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {kpis.totalDocs} pièce(s) enregistrée(s)
          </div>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="text-xs text-slate-400">Encaissé / Reste à régler</div>
          <div className="text-xl font-extrabold font-mono text-emerald-400 tabular-nums mt-1">
            {formatMoney(kpis.totalPaid)}
          </div>
          <div className="text-[11px] text-amber-400 font-mono mt-1">
            Solde dû : {formatMoney(kpis.remainingDue)}
          </div>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="text-xs text-slate-400">Facturation Directe Commerciaux</div>
          <div className="text-xl font-extrabold font-mono text-cyan-400 tabular-nums mt-1">
            {formatMoney(kpis.commercialDirectBilled)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Dotations &amp; ventes représentants
          </div>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="text-xs text-slate-400">Pièces à valider / comptabiliser</div>
          <div className="text-xl font-extrabold font-mono text-amber-400 tabular-nums mt-1">
            {kpis.pendingPostCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Brouillons &amp; en attente
          </div>
        </div>
      </div>

      {/* Sub-tabs Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-slate-900 border border-slate-800 p-1 rounded-xl text-xs gap-1">
          <button
            type="button"
            onClick={() => setSubTab('documents')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
              subTab === 'documents'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Pièces Commerciales ({scopedDocs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('returns')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
              subTab === 'returns'
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retours Clients &amp; Fournisseurs ({returnDocs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('commercials')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
              subTab === 'commercials'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Facturation Commerciaux ({commercialSummaryByRep.length})</span>
          </button>
        </div>
      </div>

      {subTab === 'documents' ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          {/* Filters Toolbar */}
          <div className="p-4 border-b border-slate-800 flex flex-wrap items-center gap-2.5 bg-slate-950/30">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher par N° pièce, client, représentant, affaire, destination..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | CommercialDocType)}
              className="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
            >
              <option value="all">Tous types de pièces</option>
              {DOC_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | CommercialDocStatus)}
              className="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
            >
              <option value="all">Tous les statuts</option>
              {DOC_STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>

            <select
              value={repFilter}
              onChange={(e) => setRepFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
            >
              <option value="all">Tous les commerciaux</option>
              {activeReps.map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.name}
                </option>
              ))}
            </select>
          </div>

          {/* Documents Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] text-slate-400 uppercase font-semibold">
                  <th className="py-3 px-4">N° Pièce &amp; Type</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Client / Destinataire</th>
                  <th className="py-3 px-4">Représentant &amp; Affaire</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Total TTC</th>
                  <th className="py-3 px-4 text-right">Reste à payer</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredDocs.map((doc) => {
                  const remaining = Math.max(0, doc.totalTTC - doc.amountPaid);
                  return (
                    <tr key={doc.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenEditDoc(doc)}
                          className="font-mono font-bold text-white hover:text-emerald-400 transition-colors"
                        >
                          {doc.docNumber}
                        </button>
                        <div className="text-[10px] text-slate-400">
                          {COMMERCIAL_DOC_TYPE_TITLES[doc.docType]}
                          {doc.transformedFromNumber ? ` · issu de ${doc.transformedFromNumber}` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        <div>{new Date(doc.date).toLocaleDateString('fr-FR')}</div>
                        {doc.deliveryDate && (
                          <div className="text-[10px] text-slate-500">
                            Liv. {new Date(doc.deliveryDate).toLocaleDateString('fr-FR')}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">
                          {doc.supplierName || doc.customerName}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {doc.billingMode === 'COMMERCIAL'
                            ? 'Facturation Commercial'
                            : doc.billingMode === 'FOURNISSEUR'
                              ? 'Fournisseur'
                              : 'Client'}
                          {doc.destination ? ` · ${doc.destination}` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="text-emerald-400 font-medium">
                          {doc.representativeName || '—'}
                        </div>
                        {doc.affaire && (
                          <div className="text-[10px] text-slate-400 truncate max-w-[180px]">
                            {doc.affaire}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`font-semibold ${statusToneClass(doc.status)}`}>
                          {COMMERCIAL_STATUS_LABELS[doc.status]}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-white whitespace-nowrap">
                        {formatMoney(doc.totalTTC)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            remaining > 0 ? 'text-amber-400 font-bold' : 'text-emerald-400'
                          }
                        >
                          {remaining > 0 ? formatMoney(remaining) : 'Soldé'}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditDoc(doc)}
                            title="Ouvrir / Modifier la pièce"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintingDoc(doc)}
                            title="Imprimer / PDF"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {(doc.status === 'BROUILLON' || doc.status === 'A_COMPTABILISER') && (
                            <button
                              type="button"
                              onClick={() => handleQuickValidate(doc)}
                              title="Valider la pièce"
                              className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {doc.status === 'VALIDEE' && (
                            <button
                              type="button"
                              onClick={() => handleQuickPost(doc)}
                              title="Comptabiliser"
                              className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {doc.docType !== 'FACTURE' &&
                            doc.docType !== 'AVOIR' &&
                            doc.docType !== 'RETOUR_CLIENT' &&
                            doc.docType !== 'RETOUR_FOURNISSEUR' && (
                              <button
                                type="button"
                                onClick={() => handleQuickTransformToInvoice(doc)}
                                title="Transformer en Facture"
                                className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                              </button>
                            )}
                          {(doc.docType === 'FACTURE' || doc.docType === 'BON_LIVRAISON') &&
                            doc.status !== 'ANNULEE' && (
                              <button
                                type="button"
                                onClick={() => handleQuickCreateReturnFromDoc(doc)}
                                title="Créer un Retour Client depuis cette pièce"
                                className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          {doc.docType === 'FACTURE' && remaining > 0 && doc.status !== 'ANNULEE' && (
                            <button
                              type="button"
                              onClick={() => handleOpenPayment(doc)}
                              title="Enregistrer un règlement"
                              className="p-1.5 rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteDoc(doc)}
                            title="Supprimer"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400"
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

            {filteredDocs.length === 0 && (
              <div className="py-12 px-4 text-center space-y-3">
                <div className="text-sm font-semibold text-slate-300">
                  Aucune pièce commerciale trouvée.
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Créez une facture, un devis ou un bon de livraison, ou facturez directement un commercial pour suivre son chiffre d&apos;affaires et ses encaissements.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenNewDoc({ docType: 'FACTURE', billingMode: 'COMMERCIAL' })
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-emerald-500/40 text-xs font-semibold text-emerald-300"
                  >
                    Facturer un Commercial
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenNewDoc({ docType: 'FACTURE', billingMode: 'CLIENT' })}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950"
                  >
                    Créer une Facture Client
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : subTab === 'returns' ? (
        /* Retours Clients & Fournisseurs View */
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
              <div className="text-xs text-slate-400">Retours Clients &amp; Avoirs</div>
              <div className="text-lg font-extrabold font-mono text-emerald-400 tabular-nums mt-1">
                {formatMoney(kpis.clientReturnsAmount)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {kpis.clientReturnsCount} dossier(s) · Réintégration stock (+)
              </div>
            </div>

            <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
              <div className="text-xs text-slate-400">Retours Fournisseurs</div>
              <div className="text-lg font-extrabold font-mono text-amber-400 tabular-nums mt-1">
                {formatMoney(kpis.supplierReturnsAmount)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {kpis.supplierReturnsCount} dossier(s) · Sortie stock (-) &amp; Avoir
              </div>
            </div>

            <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
              <div className="text-xs text-slate-400">Retours à valider</div>
              <div className="text-lg font-extrabold font-mono text-white tabular-nums mt-1">
                {kpis.pendingReturnsCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Validez pour impacter stock et comptes tiers
              </div>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5 bg-slate-950/30">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher retour par N°, client, fournisseur, motif, pièce d'origine..."
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="inline-flex bg-slate-950 border border-slate-700 rounded-lg p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setReturnPartyFilter('all')}
                    className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                      returnPartyFilter === 'all'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Tous
                  </button>
                  <button
                    type="button"
                    onClick={() => setReturnPartyFilter('CLIENT')}
                    className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                      returnPartyFilter === 'CLIENT'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Clients
                  </button>
                  <button
                    type="button"
                    onClick={() => setReturnPartyFilter('FOURNISSEUR')}
                    className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                      returnPartyFilter === 'FOURNISSEUR'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Fournisseurs
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleOpenNewDoc({ docType: 'RETOUR_CLIENT', billingMode: 'CLIENT' })
                  }
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-emerald-500/40 text-xs font-semibold text-emerald-300 whitespace-nowrap"
                >
                  + Retour Client
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleOpenNewDoc({
                      docType: 'RETOUR_FOURNISSEUR',
                      billingMode: 'FOURNISSEUR',
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-xs font-bold text-slate-950 whitespace-nowrap"
                >
                  + Retour Fournisseur
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] text-slate-400 uppercase font-semibold">
                    <th className="py-3 px-4">N° Retour &amp; Type</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Client / Fournisseur</th>
                    <th className="py-3 px-4">Motif &amp; Origine</th>
                    <th className="py-3 px-4">Impact Stock</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-right">Montant TTC</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredReturnDocs.map((doc) => {
                    const isSup = doc.docType === 'RETOUR_FOURNISSEUR';
                    const totalQty = doc.items.reduce((s, i) => s + i.quantity, 0);
                    return (
                      <tr key={doc.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenEditDoc(doc)}
                            className="font-mono font-bold text-white hover:text-amber-300"
                          >
                            {doc.docNumber}
                          </button>
                          <div
                            className={`text-[10px] font-semibold ${
                              isSup ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            {COMMERCIAL_DOC_TYPE_TITLES[doc.docType]}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {new Date(doc.date).toLocaleDateString('fr-FR')}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">
                            {doc.supplierName || doc.customerName}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {isSup ? 'Fournisseur' : 'Client'}
                            {doc.destination ? ` · ${doc.destination}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-200">
                            {doc.returnReason || 'Non précisé'}
                          </div>
                          {doc.sourceDocNumber && (
                            <div className="text-[10px] font-mono text-slate-400">
                              Origine : {doc.sourceDocNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums">
                          {doc.restockOnValidation === false ? (
                            <span className="text-slate-500">Sans mouvement</span>
                          ) : isSup ? (
                            <span className="text-rose-400 font-semibold">
                              -{totalQty} u. (Sortie)
                            </span>
                          ) : (
                            <span className="text-emerald-400 font-semibold">
                              +{totalQty} u. (Entrée)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`font-semibold ${statusToneClass(doc.status)}`}>
                            {COMMERCIAL_STATUS_LABELS[doc.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-white whitespace-nowrap">
                          {formatMoney(doc.totalTTC)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditDoc(doc)}
                              title="Ouvrir / Modifier"
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPrintingDoc(doc)}
                              title="Imprimer / PDF"
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {(doc.status === 'BROUILLON' || doc.status === 'A_COMPTABILISER') && (
                              <button
                                type="button"
                                onClick={() => handleQuickValidate(doc)}
                                title="Valider et appliquer l'impact stock/avoir"
                                className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {doc.status === 'VALIDEE' && (
                              <button
                                type="button"
                                onClick={() => handleQuickPost(doc)}
                                title="Comptabiliser"
                                className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300"
                              >
                                <FileCheck2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(doc)}
                              title="Supprimer"
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400"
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

              {filteredReturnDocs.length === 0 && (
                <div className="py-12 px-4 text-center space-y-3">
                  <div className="text-sm font-semibold text-slate-300">
                    Aucun retour client ou fournisseur enregistré.
                  </div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Enregistrez les retours clients (réintégration stock &amp; avoir client) et les retours fournisseurs (sortie stock &amp; imputation avoir sur commandes).
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Facturation Commerciaux Dedicated Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {commercialSummaryByRep.map((entry) => (
            <div
              key={entry.rep.id}
              className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">{entry.rep.name}</h3>
                    <div className="text-[11px] font-mono text-emerald-400">
                      {entry.rep.role}
                      {entry.rep.username ? ` · @${entry.rep.username}` : ''}
                    </div>
                    {entry.rep.phone && (
                      <div className="text-[11px] text-slate-500">{entry.rep.phone}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRepFilter(entry.rep.id);
                      setSubTab('documents');
                    }}
                    className="text-[11px] text-slate-400 hover:text-white underline underline-offset-2"
                  >
                    Voir pièces ({entry.docsCount})
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-400">Total facturé</div>
                    <div className="font-mono font-bold text-white tabular-nums">
                      {formatMoney(entry.totalBilled)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Reste à régler</div>
                    <div
                      className={`font-mono font-bold tabular-nums ${
                        entry.balanceDue > 0 ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {formatMoney(entry.balanceDue)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Factures directes</div>
                    <div className="font-mono font-semibold text-cyan-400 tabular-nums">
                      {entry.directCommercialDocs} / {entry.invoicesCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">
                      Commission ({entry.commRate}%)
                    </div>
                    <div className="font-mono font-semibold text-emerald-400 tabular-nums">
                      {formatMoney(entry.estimatedCommission)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    handleOpenNewDoc({
                      docType: 'FACTURE',
                      repId: entry.rep.id,
                      billingMode: 'COMMERCIAL',
                    })
                  }
                  className="px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors"
                >
                  Facturer ce commercial
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleOpenNewDoc({
                      docType: 'FACTURE',
                      repId: entry.rep.id,
                      billingMode: 'CLIENT',
                    })
                  }
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs transition-colors"
                >
                  Facture Client via Rep
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Commercial Document Editor Modal */}
      {showDocModal && (
        <CommercialDocumentModal
          existingDoc={editingDoc}
          initialRepId={modalInitialRepId}
          initialDocType={modalInitialDocType}
          initialBillingMode={modalInitialBillingMode}
          onClose={() => setShowDocModal(false)}
          onSaved={(saved) => setEditingDoc(saved)}
          onOpenPrint={(docToPrint) => {
            setShowDocModal(false);
            setPrintingDoc(docToPrint);
          }}
        />
      )}

      {/* Printable Preview Modal */}
      {printingDoc && (
        <CommercialPrintModal document={printingDoc} onClose={() => setPrintingDoc(null)} />
      )}

      {/* Quick Payment Modal */}
      {payingDoc && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitPayment}
            className="bg-slate-900 border border-slate-800 rounded-xl p-5 max-w-md w-full shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Régler la pièce {payingDoc.docNumber}
                </h3>
                <div className="text-[11px] text-slate-400">
                  {payingDoc.customerName} · Reste dû :{' '}
                  <span className="font-mono font-bold text-amber-400">
                    {formatMoney(Math.max(0, payingDoc.totalTTC - payingDoc.amountPaid))}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPayingDoc(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Montant encaissé</label>
              <input
                type="number"
                required
                min={1}
                max={Math.max(1, payingDoc.totalTTC - payingDoc.amountPaid)}
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg font-mono font-bold text-emerald-400"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Mode de règlement</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as SettlementMethod)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
              >
                {(Object.keys(SETTLEMENT_METHOD_LABELS) as SettlementMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {SETTLEMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Référence pièce / Bordereau (optionnel)
              </label>
              <input
                type="text"
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="Ex : CHQ-4021 / Wave..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Observation</label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Notes sur le règlement..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPayingDoc(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg font-medium"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg"
              >
                Enregistrer le règlement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
