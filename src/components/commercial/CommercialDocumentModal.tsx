import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  CommercialBillingMode,
  CommercialDocItem,
  CommercialDocStatus,
  CommercialDocType,
  CommercialDocument,
  Product,
} from '../../types';
import {
  findExactProductMatch,
  getProductDisplayRef,
  matchesProductSearch,
} from '../../utils/productReference';
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  CornerDownLeft,
  FileCheck2,
  FileText,
  Info,
  Keyboard,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';

export const DOC_TYPE_OPTIONS: { value: CommercialDocType; label: string; short: string }[] = [
  { value: 'FACTURE', label: 'Facture', short: 'FA' },
  { value: 'BON_LIVRAISON', label: 'Bon de livraison', short: 'BL' },
  { value: 'COMMANDE', label: 'Bon de commande', short: 'BC' },
  { value: 'DEVIS', label: 'Devis / Proforma', short: 'DV' },
  { value: 'AVOIR', label: 'Facture d’avoir', short: 'AV' },
  { value: 'RETOUR_CLIENT', label: 'Retour client', short: 'RC' },
  { value: 'RETOUR_FOURNISSEUR', label: 'Retour fournisseur', short: 'RF' },
];

export const DOC_STATUS_OPTIONS: { value: CommercialDocStatus; label: string }[] = [
  { value: 'BROUILLON', label: 'Brouillon' },
  { value: 'A_COMPTABILISER', label: 'À comptabiliser' },
  { value: 'VALIDEE', label: 'Validée' },
  { value: 'COMPTABILISEE', label: 'Comptabilisée' },
  { value: 'ANNULEE', label: 'Annulée' },
];

const SHIPPING_OPTIONS = [
  'Livraison directe client',
  'Enlèvement commercial / Dépôt',
  'Retrait comptoir boutique',
  'Transporteur express',
  'Tournée véhicule société',
  'Retour dépôt / SAV',
];

const TARIFF_GRID_OPTIONS = [
  'Tarif Standard',
  'Tarif Commercial / Revendeur (-5%)',
  'Tarif Grossiste (-10%)',
  'Tarif VIP / Grand Compte (-15%)',
];

const RETURN_REASONS = [
  'Produit défectueux / Endommagé',
  'Erreur de référence ou quantité',
  'Produit périmé / Proche DLC',
  'Invendu / Reprise commerciale',
  'Avarie transport',
  'Non conforme au bon de commande',
];

interface InlineProductPickerProps {
  productId: string;
  productReference?: string;
  products: Product[];
  onSelect: (productId: string) => void;
}

const InlineProductPicker: React.FC<InlineProductPickerProps> = ({
  productId,
  productReference,
  products,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId),
    [products, productId]
  );

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return products.slice(0, 14);
    return products.filter((p) => matchesProductSearch(p, q)).slice(0, 14);
  }, [products, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
          window.setTimeout(() => inputRef.current?.focus(), 0);
        }}
        title="Cliquer ou tabuler pour changer d'article au clavier"
        className="w-full px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-emerald-500/50 rounded text-[11px] font-mono text-left flex items-center justify-between gap-1 transition-colors"
      >
        <span className="truncate text-emerald-300">
          {selectedProduct
            ? getProductDisplayRef(selectedProduct)
            : productReference || 'Libre / Manuel'}
        </span>
        <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
      </button>
    );
  }

  return (
    <div ref={containerRef} className="relative" onClick={(e) => e.stopPropagation()}>
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((prev) => Math.max(0, prev - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const exact = findExactProductMatch(products, query);
            const target = exact || filtered[activeIndex];
            if (target) {
              onSelect(target.id);
              setOpen(false);
              setQuery('');
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
            setQuery('');
          }
        }}
        placeholder="Réf / Nom..."
        className="w-full px-2 py-1 bg-slate-950 border border-emerald-500 rounded text-[11px] font-mono text-white focus:outline-none"
      />
      <div className="absolute left-0 top-full mt-1 w-72 max-h-56 overflow-y-auto bg-slate-950 border border-slate-700 rounded-lg shadow-2xl z-40 divide-y divide-slate-800/70">
        <button
          type="button"
          onClick={() => {
            onSelect('');
            setOpen(false);
            setQuery('');
          }}
          className="w-full text-left px-2.5 py-1.5 text-[11px] text-slate-400 hover:bg-slate-800"
        >
          Ligne libre / Saisie manuelle
        </button>
        {filtered.map((p, idx) => (
          <button
            key={p.id}
            type="button"
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={() => {
              onSelect(p.id);
              setOpen(false);
              setQuery('');
            }}
            className={`w-full text-left px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 transition-colors ${
              idx === activeIndex ? 'bg-emerald-500/20 text-white' : 'text-slate-200 hover:bg-slate-800/70'
            }`}
          >
            <span className="truncate font-medium">{p.name}</span>
            <span className="font-mono text-[10px] text-emerald-400 shrink-0">
              {getProductDisplayRef(p)}
            </span>
          </button>
        ))}
        {filtered.length === 0 && (
          <div className="px-3 py-2 text-[11px] text-slate-500">Aucun article trouvé</div>
        )}
      </div>
    </div>
  );
};

interface CommercialDocumentModalProps {
  existingDoc?: CommercialDocument | null;
  initialRepId?: string | null;
  initialDocType?: CommercialDocType;
  initialBillingMode?: CommercialBillingMode;
  onClose: () => void;
  onSaved?: (doc: CommercialDocument) => void;
  onOpenPrint: (doc: CommercialDocument) => void;
}

export const CommercialDocumentModal: React.FC<CommercialDocumentModalProps> = ({
  existingDoc,
  initialRepId,
  initialDocType = 'FACTURE',
  initialBillingMode = 'CLIENT',
  onClose,
  onSaved,
  onOpenPrint,
}) => {
  const {
    organization,
    boutiques,
    selectedBoutiqueId,
    customers,
    suppliers,
    users,
    products,
    commercialDocuments,
    purchaseOrders,
    currentUser,
    formatMoney,
    getProductStockInBoutique,
    generateCommercialDocNumber,
    createCommercialDocument,
    updateCommercialDocument,
    validateCommercialDocument,
    postCommercialDocument,
    transformCommercialDocument,
  } = useApp();

  const defaultBoutiqueId =
    selectedBoutiqueId !== 'all' ? selectedBoutiqueId : boutiques[0]?.id || 'b1';

  const activeReps = useMemo(
    () =>
      users.filter(
        (u) =>
          u.isActive &&
          (u.role === 'VENDEUR' || u.role === 'GERANT' || u.role === 'DIRECTRICE')
      ),
    [users]
  );

  const initialRep = useMemo(() => {
    if (existingDoc?.representativeId) {
      return activeReps.find((u) => u.id === existingDoc.representativeId);
    }
    if (initialRepId) {
      return activeReps.find((u) => u.id === initialRepId);
    }
    return undefined;
  }, [existingDoc?.representativeId, initialRepId, activeReps]);

  const resolvedInitialType = existingDoc?.docType || initialDocType;
  const resolvedInitialBillingMode: CommercialBillingMode =
    existingDoc?.billingMode ||
    (resolvedInitialType === 'RETOUR_FOURNISSEUR'
      ? 'FOURNISSEUR'
      : initialRepId
        ? 'COMMERCIAL'
        : initialBillingMode);

  const [docType, setDocType] = useState<CommercialDocType>(resolvedInitialType);
  const [docNumber, setDocNumber] = useState<string>(
    existingDoc?.docNumber || generateCommercialDocNumber(resolvedInitialType)
  );
  const [date, setDate] = useState<string>(
    existingDoc?.date || new Date().toISOString().slice(0, 10)
  );
  const [deliveryDate, setDeliveryDate] = useState<string>(existingDoc?.deliveryDate || '');
  const [deliveryDateMode, setDeliveryDateMode] = useState<'Prévues' | 'Confirmée'>(
    existingDoc?.deliveryDateMode || 'Prévues'
  );
  const [status, setStatus] = useState<CommercialDocStatus>(
    existingDoc?.status ||
      (resolvedInitialType === 'FACTURE' ? 'A_COMPTABILISER' : 'BROUILLON')
  );
  const [billingMode, setBillingMode] = useState<CommercialBillingMode>(resolvedInitialBillingMode);
  const [clientLookupBy, setClientLookupBy] = useState<'Nom' | 'Code'>('Nom');
  const [customerId, setCustomerId] = useState<string>(existingDoc?.customerId || '');
  const [customerCode, setCustomerCode] = useState<string>(existingDoc?.customerCode || '');
  const [customerName, setCustomerName] = useState<string>(
    existingDoc?.customerName ||
      (initialRep ? `Commercial · ${initialRep.name}` : '')
  );
  const [supplierId, setSupplierId] = useState<string>(existingDoc?.supplierId || '');
  const [supplierName, setSupplierName] = useState<string>(existingDoc?.supplierName || '');
  const [returnReason, setReturnReason] = useState<string>(existingDoc?.returnReason || '');
  const [restockOnValidation, setRestockOnValidation] = useState<boolean>(
    existingDoc?.restockOnValidation ?? true
  );
  const [sourceDocNumber, setSourceDocNumber] = useState<string>(
    existingDoc?.sourceDocNumber || existingDoc?.transformedFromNumber || ''
  );
  const [representativeId, setRepresentativeId] = useState<string>(
    existingDoc?.representativeId || initialRep?.id || ''
  );
  const [boutiqueId, setBoutiqueId] = useState<string>(
    existingDoc?.boutiqueId ||
      (initialRep?.boutiqueId && initialRep.boutiqueId !== 'all'
        ? initialRep.boutiqueId
        : defaultBoutiqueId)
  );
  const [reference, setReference] = useState<string>(existingDoc?.reference || '');
  const [affaire, setAffaire] = useState<string>(
    existingDoc?.affaire || (initialRep ? `Tournée ${initialRep.name}` : '')
  );
  const [headerNote, setHeaderNote] = useState<string>(existingDoc?.headerNote || '');
  const [shippingMethod, setShippingMethod] = useState<string>(
    existingDoc?.shippingMethod ||
      (initialRepId
        ? 'Enlèvement commercial / Dépôt'
        : resolvedInitialType === 'RETOUR_CLIENT' || resolvedInitialType === 'RETOUR_FOURNISSEUR'
          ? 'Retour dépôt / SAV'
          : '')
  );
  const [performedBy, setPerformedBy] = useState<string>(
    existingDoc?.performedBy || currentUser.name
  );
  const [destination, setDestination] = useState<string>(existingDoc?.destination || '');
  const [tariffGrid, setTariffGrid] = useState<string>(
    existingDoc?.tariffGrid || 'Tarif Standard'
  );
  const [globalDiscountPercent, setGlobalDiscountPercent] = useState<number>(
    existingDoc?.globalDiscountPercent || 0
  );
  const [footerNote, setFooterNote] = useState<string>(
    existingDoc?.footerNote || organization.receiptFooter || ''
  );
  const [amountPaid, setAmountPaid] = useState<number>(existingDoc?.amountPaid || 0);
  const [items, setItems] = useState<CommercialDocItem[]>(existingDoc?.items || []);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(
    existingDoc?.items[0]?.id || null
  );
  const [manualNetWeight, setManualNetWeight] = useState<number | ''>(
    existingDoc ? existingDoc.netWeight : ''
  );
  const [manualGrossWeight, setManualGrossWeight] = useState<number | ''>(
    existingDoc ? existingDoc.grossWeight : ''
  );

  // Keyboard-first product omnisearch state
  const [productQuery, setProductQuery] = useState('');
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const [highlightedProductIdx, setHighlightedProductIdx] = useState(0);
  const productSearchContainerRef = useRef<HTMLDivElement>(null);
  const productSearchInputRef = useRef<HTMLInputElement>(null);
  const productOptionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const qtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Keyboard-searchable Client / Supplier selector state
  const [partyQuery, setPartyQuery] = useState('');
  const [partyDropdownOpen, setPartyDropdownOpen] = useState(false);
  const [highlightedPartyIdx, setHighlightedPartyIdx] = useState(0);
  const partySearchContainerRef = useRef<HTMLDivElement>(null);

  // Sub-panel drawers triggered by top toolbar
  const [activeToolbarDrawer, setActiveToolbarDrawer] = useState<
    null | 'baremes' | 'informations' | 'pied' | 'functions' | 'transform'
  >(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [currentDocId, setCurrentDocId] = useState<string | undefined>(existingDoc?.id);

  const isReturnDoc =
    docType === 'RETOUR_CLIENT' || docType === 'RETOUR_FOURNISSEUR' || docType === 'AVOIR';
  const isSupplierMode = docType === 'RETOUR_FOURNISSEUR' || billingMode === 'FOURNISSEUR';

  // Auto-refresh docNumber if creating a new piece and docType changes
  useEffect(() => {
    if (!currentDocId) {
      setDocNumber(generateCommercialDocNumber(docType));
      setStatus(docType === 'FACTURE' ? 'A_COMPTABILISER' : 'BROUILLON');
      if (docType === 'RETOUR_FOURNISSEUR' && billingMode !== 'FOURNISSEUR') {
        handleSwitchBillingMode('FOURNISSEUR');
      } else if (docType !== 'RETOUR_FOURNISSEUR' && billingMode === 'FOURNISSEUR') {
        handleSwitchBillingMode('CLIENT');
      }
      if (
        (docType === 'RETOUR_CLIENT' || docType === 'RETOUR_FOURNISSEUR') &&
        !shippingMethod
      ) {
        setShippingMethod('Retour dépôt / SAV');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docType, currentDocId]);

  const filteredQuickProducts = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return products.slice(0, 15);
    return products.filter((p) => matchesProductSearch(p, q)).slice(0, 15);
  }, [products, productQuery]);

  useEffect(() => {
    setHighlightedProductIdx(0);
  }, [productQuery]);

  useEffect(() => {
    const targetEl = productOptionRefs.current[highlightedProductIdx];
    if (productDropdownOpen && targetEl) {
      targetEl.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedProductIdx, productDropdownOpen]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        productSearchContainerRef.current &&
        !productSearchContainerRef.current.contains(e.target as Node)
      ) {
        setProductDropdownOpen(false);
      }
      if (
        partySearchContainerRef.current &&
        !partySearchContainerRef.current.contains(e.target as Node)
      ) {
        setPartyDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filteredParties = useMemo(() => {
    const q = partyQuery.trim().toLowerCase();
    if (isSupplierMode) {
      return suppliers
        .filter(
          (s) =>
            !q ||
            s.name.toLowerCase().includes(q) ||
            s.code.toLowerCase().includes(q) ||
            s.phone.toLowerCase().includes(q) ||
            s.city.toLowerCase().includes(q)
        )
        .slice(0, 12);
    }
    return customers
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          (c.code || '').toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.city || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [isSupplierMode, suppliers, customers, partyQuery]);

  useEffect(() => {
    setHighlightedPartyIdx(0);
  }, [partyQuery, isSupplierMode]);

  const selectedRep = useMemo(
    () => activeReps.find((u) => u.id === representativeId),
    [activeReps, representativeId]
  );

  // Focus product search cleanly on new doc open for rapid keyboard workflow
  useEffect(() => {
    if (!existingDoc) {
      const timer = window.setTimeout(() => {
        productSearchInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [existingDoc]);

  // Global keyboard shortcuts inside modal (F2, /, Alt+N, Ctrl+S, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        productSearchInputRef.current?.focus();
        productSearchInputRef.current?.select();
        setProductDropdownOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveDraft();
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleAddRow('');
        return;
      }
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (e.key === '/' && !isEditable) {
        e.preventDefault();
        productSearchInputRef.current?.focus();
        setProductDropdownOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSelectCustomer = (custId: string) => {
    setCustomerId(custId);
    setSupplierId('');
    setSupplierName('');
    const cust = customers.find((c) => c.id === custId);
    if (cust) {
      setCustomerName(cust.name);
      setCustomerCode(cust.code || '');
      if (!destination && cust.city) {
        setDestination(cust.city);
      }
    }
    setPartyDropdownOpen(false);
    setPartyQuery('');
  };

  const handleSelectSupplier = (supId: string) => {
    setSupplierId(supId);
    setCustomerId('');
    const sup = suppliers.find((s) => s.id === supId);
    if (sup) {
      setSupplierName(sup.name);
      setCustomerName(sup.name);
      setCustomerCode(sup.code || '');
      if (!destination && sup.city) {
        setDestination(sup.city);
      }
    }
    setPartyDropdownOpen(false);
    setPartyQuery('');
  };

  const handleSelectRepresentative = (repId: string) => {
    setRepresentativeId(repId);
    const rep = activeReps.find((u) => u.id === repId);
    if (rep && billingMode === 'COMMERCIAL') {
      setCustomerId('');
      setSupplierId('');
      setSupplierName('');
      setCustomerCode(rep.username ? `@${rep.username}` : '');
      setCustomerName(`Commercial · ${rep.name}`);
      if (!affaire) setAffaire(`Dotation ${rep.name}`);
      if (!destination && rep.boutiqueId !== 'all') {
        const b = boutiques.find((bt) => bt.id === rep.boutiqueId);
        if (b) setDestination(b.city);
      }
    }
  };

  const handleSwitchBillingMode = (mode: CommercialBillingMode) => {
    setBillingMode(mode);
    setErrorMessage('');
    if (mode === 'COMMERCIAL') {
      setCustomerId('');
      setSupplierId('');
      setSupplierName('');
      if (selectedRep) {
        setCustomerName(`Commercial · ${selectedRep.name}`);
        setCustomerCode(selectedRep.username ? `@${selectedRep.username}` : '');
      } else if (activeReps[0]) {
        setRepresentativeId(activeReps[0].id);
        setCustomerName(`Commercial · ${activeReps[0].name}`);
        setCustomerCode(activeReps[0].username ? `@${activeReps[0].username}` : '');
      } else {
        setCustomerName('');
      }
    } else if (mode === 'FOURNISSEUR') {
      if (!currentDocId && docType !== 'RETOUR_FOURNISSEUR') {
        setDocType('RETOUR_FOURNISSEUR');
      }
      setCustomerId('');
      if (suppliers[0]) {
        handleSelectSupplier(suppliers[0].id);
      } else {
        setSupplierId('');
        setSupplierName('');
        setCustomerName('');
        setCustomerCode('');
      }
    } else {
      setSupplierId('');
      setSupplierName('');
      if (customers[0]) {
        handleSelectCustomer(customers[0].id);
      } else {
        setCustomerName('');
        setCustomerCode('');
      }
    }
  };

  const recalculateItem = (item: CommercialDocItem): CommercialDocItem => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const pu = Math.max(0, Number(item.unitPriceHT) || 0);
    const disc = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
    const vat = Math.max(0, Number(item.vatRate) || 0);
    const totalHT = Math.round(qty * pu * (1 - disc / 100));
    const vatAmount = Math.round((totalHT * vat) / 100);
    const totalTTC = totalHT + vatAmount;
    return {
      ...item,
      quantity: qty,
      unitPriceHT: pu,
      discountPercent: disc,
      vatRate: vat,
      totalHT,
      vatAmount,
      totalTTC,
    };
  };

  const getProductUnitPriceHT = (prod: Product): number => {
    if (isSupplierMode) {
      return prod.purchasePrice;
    }
    const vatRate = prod.vatRate ?? organization.defaultVatRate ?? 0;
    return vatRate > 0 ? Math.round(prod.sellingPrice / (1 + vatRate / 100)) : prod.sellingPrice;
  };

  const createLineFromProduct = (productId: string): CommercialDocItem => {
    const prod = products.find((p) => p.id === productId);
    const rowId = `citem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!prod) {
      return {
        id: rowId,
        productId: '',
        productReference: '',
        sku: '',
        designation: '',
        unit: 'pièce',
        quantity: 1,
        unitPriceHT: 0,
        purchasePrice: 0,
        discountPercent: 0,
        vatRate: organization.defaultVatRate || 0,
        unitWeight: 0,
        totalHT: 0,
        vatAmount: 0,
        totalTTC: 0,
      };
    }
    const vatRate = prod.vatRate ?? organization.defaultVatRate ?? 0;
    const unitPriceHT = getProductUnitPriceHT(prod);
    return recalculateItem({
      id: rowId,
      productId: prod.id,
      productReference: getProductDisplayRef(prod),
      sku: prod.sku,
      designation: prod.name,
      unit: prod.unit,
      quantity: 1,
      unitPriceHT,
      purchasePrice: prod.purchasePrice,
      discountPercent: 0,
      vatRate,
      unitWeight: 0,
      totalHT: unitPriceHT,
      vatAmount: 0,
      totalTTC: unitPriceHT,
    });
  };

  const handleAddRow = (productIdToAdd?: string, focusQty = true) => {
    const newLine = createLineFromProduct(productIdToAdd || '');
    setItems((prev) => [...prev, newLine]);
    setSelectedRowId(newLine.id);
    setProductQuery('');
    setProductDropdownOpen(false);
    setErrorMessage('');
    if (focusQty) {
      window.setTimeout(() => {
        const qtyInput = qtyInputRefs.current[newLine.id];
        if (qtyInput) {
          qtyInput.focus();
          qtyInput.select();
        }
      }, 20);
    }
  };

  const handleRemoveSelectedRow = () => {
    if (items.length === 0) return;
    const targetId = selectedRowId || items[items.length - 1].id;
    const next = items.filter((i) => i.id !== targetId);
    setItems(next);
    setSelectedRowId(next[next.length - 1]?.id || null);
  };

  const handleUpdateRow = (rowId: string, patch: Partial<CommercialDocItem>) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== rowId) return item;
        if (patch.productId !== undefined && patch.productId !== item.productId) {
          const prod = products.find((p) => p.id === patch.productId);
          if (prod) {
            const vatRate = prod.vatRate ?? organization.defaultVatRate ?? 0;
            const unitPriceHT = getProductUnitPriceHT(prod);
            return recalculateItem({
              ...item,
              productId: prod.id,
              productReference: getProductDisplayRef(prod),
              sku: prod.sku,
              designation: prod.name,
              unit: prod.unit,
              unitPriceHT,
              purchasePrice: prod.purchasePrice,
              vatRate,
            });
          }
          return recalculateItem({
            ...item,
            productId: '',
            productReference: '',
            sku: '',
          });
        }
        return recalculateItem({ ...item, ...patch });
      })
    );
  };

  // Pre-fill items from an existing source document (Facture / BL / BC Fournisseur)
  const sourceChoices = useMemo(() => {
    if (isSupplierMode) {
      return purchaseOrders
        .filter((po) => po.status !== 'ANNULE')
        .slice(0, 20)
        .map((po) => ({
          id: po.id,
          number: po.orderNumber,
          partyName: po.supplierName,
          date: po.date,
          kind: 'PO' as const,
        }));
    }
    return commercialDocuments
      .filter((d) => d.docType === 'FACTURE' || d.docType === 'BON_LIVRAISON')
      .slice(0, 20)
      .map((d) => ({
        id: d.id,
        number: d.docNumber,
        partyName: d.customerName,
        date: d.date,
        kind: 'CDOC' as const,
      }));
  }, [isSupplierMode, purchaseOrders, commercialDocuments]);

  const handleLoadFromSourceDoc = (sourceNum: string) => {
    setSourceDocNumber(sourceNum);
    if (!sourceNum) return;
    if (isSupplierMode) {
      const po = purchaseOrders.find((p) => p.orderNumber === sourceNum);
      if (po) {
        handleSelectSupplier(po.supplierId);
        setBoutiqueId(po.boutiqueId);
        const loadedItems: CommercialDocItem[] = po.items.map((pi, idx) =>
          recalculateItem({
            id: `citem-${Date.now()}-${idx}`,
            productId: pi.productId,
            productReference: pi.productReference,
            sku: pi.sku,
            designation: pi.productName,
            unit: pi.unit,
            quantity: pi.quantity,
            unitPriceHT: pi.unitCost,
            purchasePrice: pi.unitCost,
            discountPercent: 0,
            vatRate: pi.vatRate,
            unitWeight: 0,
            totalHT: 0,
            vatAmount: 0,
            totalTTC: 0,
          })
        );
        setItems(loadedItems);
        setSelectedRowId(loadedItems[0]?.id || null);
      }
    } else {
      const src = commercialDocuments.find((d) => d.docNumber === sourceNum);
      if (src) {
        if (src.customerId) handleSelectCustomer(src.customerId);
        else setCustomerName(src.customerName);
        if (src.representativeId) setRepresentativeId(src.representativeId);
        setBoutiqueId(src.boutiqueId);
        const loadedItems = src.items.map((it, idx) => ({
          ...it,
          id: `citem-${Date.now()}-${idx}`,
        }));
        setItems(loadedItems);
        setSelectedRowId(loadedItems[0]?.id || null);
      }
    }
  };

  const handleApplyTariffGrid = (grid: string) => {
    setTariffGrid(grid);
    const match = grid.match(/-(\d+)%/);
    const pct = match ? Number(match[1]) : 0;
    setGlobalDiscountPercent(pct);
  };

  const totals = useMemo(() => {
    const rawHT = items.reduce((sum, i) => sum + i.totalHT, 0);
    const rawVat = items.reduce((sum, i) => sum + i.vatAmount, 0);
    const discPct = Math.min(100, Math.max(0, globalDiscountPercent || 0));
    const discountAmount = Math.round((rawHT * discPct) / 100);
    const subtotalHT = Math.max(0, rawHT - discountAmount);
    const vatAmount = Math.round(rawVat * (1 - discPct / 100));
    const totalTTC = subtotalHT + vatAmount;
    const computedWeight = Number(
      items.reduce((sum, i) => sum + (Number(i.unitWeight) || 0) * i.quantity, 0).toFixed(2)
    );
    const netWeight = manualNetWeight === '' ? computedWeight : Number(manualNetWeight) || 0;
    const grossWeight = manualGrossWeight === '' ? computedWeight : Number(manualGrossWeight) || 0;
    return {
      subtotalHT,
      discountAmount,
      vatAmount,
      totalTTC,
      netWeight,
      grossWeight,
      netToPay: Math.max(0, totalTTC - (Number(amountPaid) || 0)),
    };
  }, [items, globalDiscountPercent, manualNetWeight, manualGrossWeight, amountPaid]);

  const persistDocument = (overrideStatus?: CommercialDocStatus): CommercialDocument | null => {
    setErrorMessage('');
    const validItems = items.filter((i) => i.designation.trim() && i.quantity > 0);
    const effectivePartyName = (isSupplierMode ? supplierName || customerName : customerName).trim();
    if (!effectivePartyName) {
      setErrorMessage(
        billingMode === 'COMMERCIAL'
          ? 'Sélectionnez le commercial à facturer.'
          : isSupplierMode
            ? 'Sélectionnez ou saisissez un fournisseur.'
            : 'Sélectionnez ou saisissez un client.'
      );
      return null;
    }
    if (validItems.length === 0) {
      setErrorMessage('Ajoutez au moins un article avec une désignation et une quantité > 0.');
      return null;
    }

    const repName = selectedRep?.name || existingDoc?.representativeName;
    const finalStatus = overrideStatus || status;

    if (currentDocId && existingDoc) {
      const updatedPayload: CommercialDocument = {
        ...existingDoc,
        id: currentDocId,
        docType,
        docNumber,
        date,
        deliveryDate: deliveryDate || undefined,
        deliveryDateMode,
        status: finalStatus,
        billingMode,
        customerId: isSupplierMode ? undefined : customerId || undefined,
        customerCode: customerCode || undefined,
        customerName: effectivePartyName,
        supplierId: isSupplierMode ? supplierId || undefined : undefined,
        supplierName: isSupplierMode ? effectivePartyName : undefined,
        returnReason: isReturnDoc ? returnReason.trim() || undefined : undefined,
        restockOnValidation: isReturnDoc ? restockOnValidation : undefined,
        sourceDocNumber: sourceDocNumber.trim() || undefined,
        representativeId: representativeId || undefined,
        representativeName: repName,
        boutiqueId,
        reference: reference.trim() || undefined,
        affaire: affaire.trim() || undefined,
        headerNote: headerNote.trim() || undefined,
        shippingMethod: shippingMethod.trim() || undefined,
        performedBy: performedBy.trim() || currentUser.name,
        destination: destination.trim() || undefined,
        tariffGrid,
        globalDiscountPercent,
        footerNote: footerNote.trim() || undefined,
        items: validItems,
        netWeight: totals.netWeight,
        grossWeight: totals.grossWeight,
        amountPaid,
      };
      const res = updateCommercialDocument(updatedPayload);
      if (!res.ok || !res.document) {
        setErrorMessage(res.error || 'Erreur lors de la mise à jour.');
        return null;
      }
      setStatus(res.document.status);
      onSaved?.(res.document);
      return res.document;
    }

    const res = createCommercialDocument({
      docType,
      docNumber,
      date,
      deliveryDate: deliveryDate || undefined,
      deliveryDateMode,
      status: finalStatus,
      billingMode,
      customerId: isSupplierMode ? undefined : customerId || undefined,
      customerCode: customerCode || undefined,
      customerName: effectivePartyName,
      supplierId: isSupplierMode ? supplierId || undefined : undefined,
      supplierName: isSupplierMode ? effectivePartyName : undefined,
      returnReason: isReturnDoc ? returnReason.trim() || undefined : undefined,
      restockOnValidation: isReturnDoc ? restockOnValidation : undefined,
      sourceDocNumber: sourceDocNumber.trim() || undefined,
      representativeId: representativeId || undefined,
      representativeName: repName,
      boutiqueId,
      reference: reference.trim() || undefined,
      affaire: affaire.trim() || undefined,
      headerNote: headerNote.trim() || undefined,
      shippingMethod: shippingMethod.trim() || undefined,
      performedBy: performedBy.trim() || currentUser.name,
      destination: destination.trim() || undefined,
      tariffGrid,
      globalDiscountPercent,
      footerNote: footerNote.trim() || undefined,
      items: validItems,
      netWeight: totals.netWeight,
      grossWeight: totals.grossWeight,
      amountPaid,
    });

    if (!res.ok || !res.document) {
      setErrorMessage(res.error || 'Impossible de créer la pièce.');
      return null;
    }
    setCurrentDocId(res.document.id);
    setDocNumber(res.document.docNumber);
    setStatus(res.document.status);
    onSaved?.(res.document);
    return res.document;
  };

  const handleSaveDraft = () => {
    const saved = persistDocument();
    if (saved) {
      setSuccessMessage(`Pièce ${saved.docNumber} enregistrée.`);
      window.setTimeout(() => setSuccessMessage(''), 2500);
    }
  };

  const handleSaveAndClose = () => {
    const saved = persistDocument();
    if (saved) {
      onClose();
    }
  };

  const handleValidate = () => {
    const saved = persistDocument();
    if (!saved) return;
    const res = validateCommercialDocument(saved.id);
    if (!res.ok || !res.document) {
      setErrorMessage(res.error || 'Erreur lors de la validation.');
      return;
    }
    setStatus(res.document.status);
    onSaved?.(res.document);
    setSuccessMessage(
      docType === 'RETOUR_CLIENT'
        ? `Retour client ${res.document.docNumber} validé (stock réintégré).`
        : docType === 'RETOUR_FOURNISSEUR'
          ? `Retour fournisseur ${res.document.docNumber} validé (stock sorti & avoir imputé).`
          : `Pièce ${res.document.docNumber} validée et intégrée au suivi commercial.`
    );
  };

  const handlePost = () => {
    const saved = persistDocument();
    if (!saved) return;
    const res = postCommercialDocument(saved.id);
    if (!res.ok || !res.document) {
      setErrorMessage(res.error || 'Erreur lors de la comptabilisation.');
      return;
    }
    setStatus(res.document.status);
    onSaved?.(res.document);
    setSuccessMessage(`Pièce ${res.document.docNumber} comptabilisée.`);
  };

  const handlePrint = () => {
    const saved = persistDocument();
    if (!saved) return;
    onOpenPrint(saved);
  };

  const handleTransform = (targetType: CommercialDocType) => {
    setActiveToolbarDrawer(null);
    const saved = persistDocument();
    if (!saved) return;
    const res = transformCommercialDocument(saved.id, targetType);
    if (!res.ok || !res.document) {
      setErrorMessage(res.error || 'Transformation impossible.');
      return;
    }
    onSaved?.(res.document);
    setSuccessMessage(
      `Pièce transformée en ${DOC_TYPE_OPTIONS.find((d) => d.value === targetType)?.label} (${res.document.docNumber}).`
    );
  };

  const currentTypeLabel =
    DOC_TYPE_OPTIONS.find((d) => d.value === docType)?.label || 'Facture';
  const currentStatusLabel =
    DOC_STATUS_OPTIONS.find((s) => s.value === status)?.label || status;

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-xl max-w-6xl w-full shadow-2xl overflow-hidden my-4 flex flex-col max-h-[94vh]">
        {/* Window Title Bar */}
        <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isReturnDoc ? (
              <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <h2 className="text-xs sm:text-sm font-bold text-white truncate">
              {currentTypeLabel} : {currentStatusLabel} N° {docNumber}
            </h2>
            <span className="text-[11px] font-mono text-slate-400 hidden lg:inline">
              (
              {billingMode === 'COMMERCIAL'
                ? 'Facturation Commercial'
                : billingMode === 'FOURNISSEUR'
                  ? 'Fournisseur'
                  : 'Client'}
              )
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Mode Toggle */}
            <div className="hidden md:flex items-center bg-slate-900 border border-slate-700 rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => handleSwitchBillingMode('CLIENT')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  billingMode === 'CLIENT'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Client + Représentant
              </button>
              <button
                type="button"
                onClick={() => handleSwitchBillingMode('COMMERCIAL')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  billingMode === 'COMMERCIAL'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Facturer un Commercial
              </button>
              <button
                type="button"
                onClick={() => handleSwitchBillingMode('FOURNISSEUR')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  billingMode === 'FOURNISSEUR'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Retour Fournisseur
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center gap-1.5 text-xs">
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setActiveToolbarDrawer((prev) => (prev === 'functions' ? null : 'functions'))
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium transition-colors"
            >
              <Settings className="w-3.5 h-3.5 text-slate-400" />
              <span>Fonctions</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>
            {activeToolbarDrawer === 'functions' && (
              <div className="absolute left-0 mt-1.5 w-64 bg-slate-950 border border-slate-700 rounded-lg shadow-2xl py-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setItems([]);
                    setActiveToolbarDrawer(null);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
                >
                  Vider les lignes articles
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const topProducts = products.slice(0, 3).map((p) => createLineFromProduct(p.id));
                    if (topProducts.length > 0) setItems((prev) => [...prev, ...topProducts]);
                    setActiveToolbarDrawer(null);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
                >
                  Pré-remplir 3 produits du catalogue
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentDocId) setDocType('RETOUR_CLIENT');
                    handleSwitchBillingMode('CLIENT');
                    setActiveToolbarDrawer(null);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-amber-300 hover:bg-slate-800"
                >
                  Passer en Retour Client (RC)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentDocId) setDocType('RETOUR_FOURNISSEUR');
                    handleSwitchBillingMode('FOURNISSEUR');
                    setActiveToolbarDrawer(null);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-amber-300 hover:bg-slate-800"
                >
                  Passer en Retour Fournisseur (RF)
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              setActiveToolbarDrawer((prev) => (prev === 'baremes' ? null : 'baremes'))
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
              activeToolbarDrawer === 'baremes'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
            }`}
          >
            <Tag className="w-3.5 h-3.5 text-slate-400" />
            <span>Barèmes</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveToolbarDrawer((prev) => (prev === 'informations' ? null : 'informations'))
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
              activeToolbarDrawer === 'informations'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
            }`}
          >
            <Info className="w-3.5 h-3.5 text-slate-400" />
            <span>Informations</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveToolbarDrawer((prev) => (prev === 'pied' ? null : 'pied'))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
              activeToolbarDrawer === 'pied'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>Pied</span>
          </button>

          <div className="h-5 w-px bg-slate-800 mx-0.5 hidden sm:block" />

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium transition-colors"
          >
            <Printer className="w-3.5 h-3.5 text-emerald-400" />
            <span>Imprimer</span>
          </button>

          <button
            type="button"
            onClick={handlePost}
            disabled={status === 'ANNULEE'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-slate-200 font-medium transition-colors"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-cyan-400" />
            <span>Comptabiliser</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setActiveToolbarDrawer((prev) => (prev === 'transform' ? null : 'transform'))
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium transition-colors"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 text-amber-400" />
              <span>Transformer</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>
            {activeToolbarDrawer === 'transform' && (
              <div className="absolute left-0 mt-1.5 w-64 bg-slate-950 border border-slate-700 rounded-lg shadow-2xl py-1 z-30">
                {DOC_TYPE_OPTIONS.filter((opt) => opt.value !== docType).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleTransform(opt.value)}
                    className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 flex items-center justify-between"
                  >
                    <span>Transformer en {opt.label}</span>
                    <span className="font-mono text-[10px] text-emerald-400">{opt.short}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleValidate}
            disabled={status === 'ANNULEE'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Valider</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveToolbarDrawer('informations')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium transition-colors"
          >
            <Truck className="w-3.5 h-3.5 text-white" />
            <span>Expédition</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* Status / Error Alerts */}
          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
          {successMessage && (
            <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Contextual Drawers */}
          {activeToolbarDrawer === 'baremes' && (
            <div className="p-3.5 rounded-lg bg-slate-950 border border-emerald-500/30 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Barème tarifaire appliqué
                </label>
                <select
                  value={tariffGrid}
                  onChange={(e) => handleApplyTariffGrid(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                >
                  {TARIFF_GRID_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Remise globale (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={globalDiscountPercent}
                  onChange={(e) => setGlobalDiscountPercent(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  {isReturnDoc ? 'Remboursement / Avoir versé' : 'Acompte / Montant déjà réglé'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-emerald-400 font-mono font-bold"
                />
              </div>
            </div>
          )}

          {activeToolbarDrawer === 'informations' && (
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Type de pièce commerciale
                </label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as CommercialDocType)}
                  disabled={Boolean(currentDocId)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white disabled:opacity-60"
                >
                  {DOC_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Boutique / Dépôt émetteur
                </label>
                <select
                  value={boutiqueId}
                  onChange={(e) => setBoutiqueId(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                >
                  {boutiques.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.city})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Mode de gestion
                </label>
                <select
                  value={billingMode}
                  onChange={(e) => handleSwitchBillingMode(e.target.value as CommercialBillingMode)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                >
                  <option value="CLIENT">Client (avec Commercial)</option>
                  <option value="COMMERCIAL">Facturation directe au Commercial</option>
                  <option value="FOURNISSEUR">Fournisseur (Retour / Avoir)</option>
                </select>
              </div>
            </div>
          )}

          {activeToolbarDrawer === 'pied' && (
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-700 text-xs space-y-2">
              <label className="block text-[11px] font-semibold text-slate-400">
                Pied de page / Conditions de règlement imprimées sur le document
              </label>
              <textarea
                rows={2}
                value={footerNote}
                onChange={(e) => setFooterNote(e.target.value)}
                placeholder="Ex : Règlement à 15 jours, marchandises livrées conformes..."
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded text-white"
              />
            </div>
          )}

          {/* Document Header Grid (4 Rows x 3 Columns) */}
          <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-x-5 gap-y-2.5 text-xs">
            {/* Row 1 Col 1: Client / Commercial / Fournisseur with Keyboard Search */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">
                {billingMode === 'COMMERCIAL'
                  ? 'Commercial'
                  : isSupplierMode
                    ? 'Fournisseur'
                    : 'Client'}
              </label>
              {billingMode === 'COMMERCIAL' ? (
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nom du commercial facturé"
                  className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-emerald-500/40 rounded text-white font-semibold"
                />
              ) : (
                <div ref={partySearchContainerRef} className="flex-1 relative flex items-center gap-1 min-w-0">
                  <select
                    value={clientLookupBy}
                    onChange={(e) => setClientLookupBy(e.target.value as 'Nom' | 'Code')}
                    className="w-16 shrink-0 px-1 py-1.5 bg-slate-900 border border-slate-700 rounded text-[11px] text-slate-300"
                  >
                    <option value="Nom">Nom</option>
                    <option value="Code">Code</option>
                  </select>
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="text"
                      value={
                        partyDropdownOpen
                          ? partyQuery
                          : isSupplierMode
                            ? supplierName || customerName
                            : customerName
                      }
                      onFocus={() => {
                        setPartyDropdownOpen(true);
                        setPartyQuery('');
                      }}
                      onChange={(e) => {
                        setPartyQuery(e.target.value);
                        setPartyDropdownOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setPartyDropdownOpen(true);
                          setHighlightedPartyIdx((prev) =>
                            Math.min(filteredParties.length - 1, prev + 1)
                          );
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setHighlightedPartyIdx((prev) => Math.max(0, prev - 1));
                        } else if (e.key === 'Enter' && partyDropdownOpen) {
                          e.preventDefault();
                          const target = filteredParties[highlightedPartyIdx];
                          if (target) {
                            if (isSupplierMode) handleSelectSupplier(target.id);
                            else handleSelectCustomer(target.id);
                          }
                        } else if (e.key === 'Escape') {
                          setPartyDropdownOpen(false);
                        }
                      }}
                      placeholder={
                        isSupplierMode
                          ? 'Taper fournisseur (↑↓)...'
                          : 'Taper nom / code client (↑↓)...'
                      }
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded text-white focus:outline-none truncate"
                    />
                    {partyDropdownOpen && (
                      <div className="absolute left-0 right-0 top-full mt-1 max-h-56 overflow-y-auto bg-slate-950 border border-slate-700 rounded-lg shadow-2xl z-40 divide-y divide-slate-800/70">
                        {filteredParties.map((p, idx) => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseEnter={() => setHighlightedPartyIdx(idx)}
                            onClick={() =>
                              isSupplierMode
                                ? handleSelectSupplier(p.id)
                                : handleSelectCustomer(p.id)
                            }
                            className={`w-full text-left px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs ${
                              idx === highlightedPartyIdx
                                ? 'bg-emerald-500/20 text-white'
                                : 'text-slate-200 hover:bg-slate-800/60'
                            }`}
                          >
                            <span className="truncate font-medium">
                              {clientLookupBy === 'Code'
                                ? `${p.code || p.phone} · ${p.name}`
                                : p.name}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {p.city || p.phone}
                            </span>
                          </button>
                        ))}
                        {filteredParties.length === 0 && (
                          <div className="px-3 py-2 text-[11px] text-slate-500">
                            Aucun résultat. Saisissez manuellement ou modifiez le filtre.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Row 1 Col 2: Date */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white font-mono"
              />
            </div>

            {/* Row 1 Col 3: N° document */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">N° document</label>
              <div className="flex-1 flex items-center gap-1 min-w-0">
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as CommercialDocType)}
                  disabled={Boolean(currentDocId)}
                  className="w-28 shrink-0 px-1.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-[11px] text-emerald-400 font-semibold disabled:opacity-60"
                >
                  {DOC_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.short} · {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white font-mono font-bold"
                />
              </div>
            </div>

            {/* Row 2 Col 1: Statut */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">Statut</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CommercialDocStatus)}
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
              >
                {DOC_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 2 Col 2: Date livraison */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">
                {isReturnDoc ? 'Date retour' : 'Date livraison'}
              </label>
              <div className="flex-1 flex items-center gap-1 min-w-0">
                <select
                  value={deliveryDateMode}
                  onChange={(e) =>
                    setDeliveryDateMode(e.target.value as 'Prévues' | 'Confirmée')
                  }
                  className="w-24 shrink-0 px-1.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-[11px] text-slate-300"
                >
                  <option value="Prévues">Prévues</option>
                  <option value="Confirmée">Confirmée</option>
                </select>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-white font-mono"
                />
              </div>
            </div>

            {/* Row 2 Col 3: Référence */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">Référence</label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="N° BC / Réf interne"
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
              />
            </div>

            {/* Row 3 Col 1: Affaire */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">Affaire</label>
              <input
                type="text"
                value={affaire}
                onChange={(e) => setAffaire(e.target.value)}
                placeholder="Dossier / Campagne / Secteur"
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
              />
            </div>

            {/* Row 3 Col 2: Représentant (Commercial) */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-emerald-400">Représentant</label>
              <select
                value={representativeId}
                onChange={(e) => handleSelectRepresentative(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-emerald-500/40 rounded text-white font-medium"
              >
                <option value="">-- Commercial affecté --</option>
                {activeReps.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.name} ({rep.role})
                  </option>
                ))}
              </select>
            </div>

            {/* Row 3 Col 3: Entête 1 */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">Entête 1</label>
              <input
                type="text"
                value={headerNote}
                onChange={(e) => setHeaderNote(e.target.value)}
                placeholder="Mention d'entête"
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
              />
            </div>

            {/* Row 4 Col 1: Expédition */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300">Expédition</label>
              <select
                value={shippingMethod}
                onChange={(e) => setShippingMethod(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
              >
                <option value="">-- Mode d&apos;expédition --</option>
                {SHIPPING_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {/* Row 4 Col 2: EFFECTUE PAR */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300 uppercase text-[11px]">
                Effectué par
              </label>
              <input
                type="text"
                value={performedBy}
                onChange={(e) => setPerformedBy(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
              />
            </div>

            {/* Row 4 Col 3: DESTINATION + Valider button */}
            <div className="flex items-center gap-2">
              <label className="w-24 shrink-0 font-semibold text-slate-300 uppercase text-[11px]">
                Destination
              </label>
              <div className="flex-1 flex items-center gap-1.5 min-w-0">
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Ville / Zone"
                  className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                />
                <button
                  type="button"
                  onClick={handleValidate}
                  disabled={status === 'ANNULEE'}
                  className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold whitespace-nowrap transition-colors"
                >
                  Valider
                </button>
              </div>
            </div>
          </div>

          {/* Dedicated Return Parameters Strip when processing Client or Supplier Return */}
          {isReturnDoc && (
            <div className="p-3.5 bg-amber-950/20 border border-amber-500/30 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-amber-300 mb-1">
                  Motif du retour ({docType === 'RETOUR_FOURNISSEUR' ? 'Fournisseur' : 'Client'})
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={RETURN_REASONS.includes(returnReason) ? returnReason : ''}
                    onChange={(e) => {
                      if (e.target.value) setReturnReason(e.target.value);
                    }}
                    className="w-36 shrink-0 px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-[11px] text-slate-200"
                  >
                    <option value="">Motif rapide...</option>
                    {RETURN_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    placeholder="Préciser le motif..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-amber-300 mb-1">
                  Pièce d&apos;origine (reprise articles auto)
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={sourceDocNumber}
                    onChange={(e) => handleLoadFromSourceDoc(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                  >
                    <option value="">
                      {isSupplierMode
                        ? '-- Importer depuis BC fournisseur --'
                        : '-- Importer depuis Facture / BL --'}
                    </option>
                    {sourceChoices.map((sc) => (
                      <option key={sc.id} value={sc.number}>
                        {sc.number} · {sc.partyName} ({new Date(sc.date).toLocaleDateString('fr-FR')})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 cursor-pointer select-none text-slate-200">
                  <input
                    type="checkbox"
                    checked={restockOnValidation}
                    onChange={(e) => setRestockOnValidation(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>
                    {docType === 'RETOUR_FOURNISSEUR'
                      ? 'Déduire les articles retournés du stock (-)'
                      : 'Réintégrer les articles retournés en stock (+)'}
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Lines Toolbar with Keyboard-First Product Search */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl overflow-visible">
            <div className="px-3.5 py-2.5 bg-slate-900 border-b border-slate-800 rounded-t-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <div
                ref={productSearchContainerRef}
                className="relative flex-1 min-w-[280px] max-w-2xl"
              >
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-emerald-400 absolute left-3 pointer-events-none" />
                  <input
                    ref={productSearchInputRef}
                    type="text"
                    value={productQuery}
                    onFocus={() => setProductDropdownOpen(true)}
                    onChange={(e) => {
                      setProductQuery(e.target.value);
                      setProductDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setProductDropdownOpen(true);
                        setHighlightedProductIdx((prev) =>
                          Math.min(filteredQuickProducts.length - 1, prev + 1)
                        );
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setProductDropdownOpen(true);
                        setHighlightedProductIdx((prev) => Math.max(0, prev - 1));
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        const exact = findExactProductMatch(products, productQuery);
                        const chosen = exact || filteredQuickProducts[highlightedProductIdx];
                        if (chosen) {
                          handleAddRow(chosen.id, true);
                        }
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setProductDropdownOpen(false);
                      }
                    }}
                    placeholder="Rechercher produit au clavier : Réf, Code-barres, Nom... (F2 · ↑↓ · Entrée)"
                    className="w-full pl-8 pr-20 py-2 bg-slate-950 border border-emerald-500/40 focus:border-emerald-400 rounded-lg text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500/40"
                  />
                  <span className="absolute right-2 inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 pointer-events-none">
                    <CornerDownLeft className="w-3 h-3 text-emerald-400" />
                    <span>F2</span>
                  </span>
                </div>

                {productDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1 max-h-72 overflow-y-auto bg-slate-950 border border-emerald-500/40 rounded-lg shadow-2xl z-40 divide-y divide-slate-800/70">
                    {filteredQuickProducts.map((p, idx) => {
                      const stockQty = getProductStockInBoutique(p.id, boutiqueId);
                      const isActive = idx === highlightedProductIdx;
                      const displayPrice = isSupplierMode ? p.purchasePrice : p.sellingPrice;
                      return (
                        <button
                          key={p.id}
                          ref={(el) => {
                            productOptionRefs.current[idx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setHighlightedProductIdx(idx)}
                          onClick={() => handleAddRow(p.id, true)}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between gap-3 transition-colors ${
                            isActive
                              ? 'bg-emerald-500/20 text-white'
                              : 'text-slate-200 hover:bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-[11px] font-bold text-emerald-400 shrink-0">
                              [{getProductDisplayRef(p)}]
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold truncate">{p.name}</div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {p.category}
                                {p.barcode ? ` · CB: ${p.barcode}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums text-[11px]">
                            <span
                              className={
                                stockQty <= 0
                                  ? 'text-rose-400'
                                  : stockQty <= p.minThreshold
                                    ? 'text-amber-400'
                                    : 'text-slate-400'
                              }
                            >
                              Stock: {stockQty} {p.unit}
                            </span>
                            <span className="font-bold text-emerald-300 w-24 text-right">
                              {formatMoney(displayPrice)}
                            </span>
                          </div>
                        </button>
                      );
                    })}

                    {filteredQuickProducts.length === 0 && (
                      <div className="px-3 py-4 text-center text-xs text-slate-500">
                        Aucun article correspondant à &laquo; {productQuery} &raquo;. Appuyez sur Alt+N pour créer une ligne libre.
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddRow('')}
                  title="Ajouter une ligne libre (Alt+N)"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-emerald-500/40 text-emerald-300 font-semibold transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nouveau</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveSelectedRow}
                  disabled={items.length === 0}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/50 disabled:opacity-40 border border-slate-700 text-rose-300 font-medium transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  title="Enregistrer (Ctrl+S)"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-semibold transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Enregistrer</span>
                </button>
              </div>
            </div>

            {/* Editable Lines Table */}
            <div className="overflow-x-auto max-h-72 rounded-b-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-[11px] text-slate-400 uppercase font-semibold z-10">
                  <tr>
                    <th className="py-2 px-3 w-40">Référence article</th>
                    <th className="py-2 px-3 min-w-[200px]">Désignation</th>
                    <th className="py-2 px-2 w-20 text-right">Qté</th>
                    <th className="py-2 px-2 w-28 text-right">
                      {isSupplierMode ? 'P.U. Achat HT' : 'P.U. HT'}
                    </th>
                    <th className="py-2 px-2 w-20 text-right">Rem. %</th>
                    <th className="py-2 px-2 w-20 text-right">TVA %</th>
                    <th className="py-2 px-3 w-28 text-right">Montant HT</th>
                    <th className="py-2 px-3 w-28 text-right">Total TTC</th>
                    <th className="py-2 px-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {items.map((row) => {
                    const isSelected = selectedRowId === row.id;
                    return (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedRowId(row.id)}
                        className={`transition-colors ${
                          isSelected ? 'bg-emerald-500/10' : 'hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-1.5 px-2">
                          <InlineProductPicker
                            productId={row.productId}
                            productReference={row.productReference}
                            products={products}
                            onSelect={(pid) => handleUpdateRow(row.id, { productId: pid })}
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.designation}
                            onChange={(e) =>
                              handleUpdateRow(row.id, { designation: e.target.value })
                            }
                            placeholder="Désignation article ou prestation..."
                            className="w-full px-2 py-1 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded text-white focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            ref={(el) => {
                              qtyInputRefs.current[row.id] = el;
                            }}
                            type="number"
                            min={0}
                            step={1}
                            value={row.quantity}
                            onChange={(e) =>
                              handleUpdateRow(row.id, { quantity: Number(e.target.value) || 0 })
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                productSearchInputRef.current?.focus();
                                setProductDropdownOpen(true);
                              }
                            }}
                            className="w-full px-2 py-1 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded text-right font-mono tabular-nums text-white focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            min={0}
                            value={row.unitPriceHT}
                            onChange={(e) =>
                              handleUpdateRow(row.id, {
                                unitPriceHT: Number(e.target.value) || 0,
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                productSearchInputRef.current?.focus();
                                setProductDropdownOpen(true);
                              }
                            }}
                            className="w-full px-2 py-1 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded text-right font-mono tabular-nums text-white focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            value={row.discountPercent}
                            onChange={(e) =>
                              handleUpdateRow(row.id, {
                                discountPercent: Number(e.target.value) || 0,
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                productSearchInputRef.current?.focus();
                                setProductDropdownOpen(true);
                              }
                            }}
                            className="w-full px-2 py-1 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded text-right font-mono tabular-nums text-amber-300 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            step={0.25}
                            value={row.vatRate}
                            onChange={(e) =>
                              handleUpdateRow(row.id, { vatRate: Number(e.target.value) || 0 })
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                productSearchInputRef.current?.focus();
                                setProductDropdownOpen(true);
                              }
                            }}
                            className="w-full px-2 py-1 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded text-right font-mono tabular-nums text-slate-300 focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-200">
                          {formatMoney(row.totalHT)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono font-bold tabular-nums text-emerald-400">
                          {formatMoney(row.totalTTC)}
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setItems((prev) => prev.filter((i) => i.id !== row.id));
                            }}
                            className="p-1 text-slate-500 hover:text-rose-400 rounded"
                            title="Retirer cette ligne"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {items.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-xs text-slate-500">
                        Tapez une référence, un code-barres ou un nom d&apos;article dans la barre ci-dessus (ou appuyez sur <span className="font-mono text-emerald-400">F2</span>) puis validez avec <span className="font-mono text-emerald-400">Entrée</span>.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Poids net (kg)</label>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={manualNetWeight === '' ? totals.netWeight : manualNetWeight}
                  onChange={(e) =>
                    setManualNetWeight(e.target.value === '' ? '' : Number(e.target.value) || 0)
                  }
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Poids brut (kg)</label>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={manualGrossWeight === '' ? totals.grossWeight : manualGrossWeight}
                  onChange={(e) =>
                    setManualGrossWeight(e.target.value === '' ? '' : Number(e.target.value) || 0)
                  }
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Remise globale (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={globalDiscountPercent}
                  onChange={(e) => setGlobalDiscountPercent(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded font-mono text-amber-300"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {isReturnDoc ? 'Remboursement effectué' : 'Acompte / Réglé'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded font-mono text-emerald-400 font-bold"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
              <div className="flex justify-between items-center text-slate-300">
                <span>Total HT</span>
                <span className="font-mono font-bold tabular-nums text-white">
                  {formatMoney(totals.subtotalHT)}
                </span>
              </div>
              {totals.discountAmount > 0 && (
                <div className="flex justify-between items-center text-amber-300 text-[11px]">
                  <span>Remise globale ({globalDiscountPercent}%)</span>
                  <span className="font-mono tabular-nums">
                    -{formatMoney(totals.discountAmount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center text-slate-300">
                <span>Total TVA</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatMoney(totals.vatAmount)}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-800">
                <span className="font-bold text-white">
                  {isReturnDoc ? 'Total Avoir / Retour TTC' : 'Total TTC'}
                </span>
                <span
                  className={`text-base font-extrabold font-mono tabular-nums ${
                    isReturnDoc ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {formatMoney(totals.totalTTC)}
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px] text-slate-400">
                <span>{isReturnDoc ? 'Solde avoir / à rembourser' : 'Net à payer'}</span>
                <span className="font-mono font-bold text-white tabular-nums">
                  {formatMoney(totals.netToPay)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span>
              {items.length} ligne(s) ·{' '}
              {selectedRep ? `Représentant : ${selectedRep.name}` : 'Aucun commercial affecté'}
            </span>
            <span className="hidden lg:inline-flex items-center gap-1 text-slate-500 font-mono">
              <Keyboard className="w-3.5 h-3.5 text-emerald-500/80" />
              <span>F2 Produit · ↑↓ Choisir · Entrée Ajouter/Qté · Alt+N Libre · Ctrl+S Sauver</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveDraft}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold transition-colors"
            >
              Enregistrer
            </button>
            <button
              type="button"
              onClick={handleSaveAndClose}
              className="inline-flex items-center gap-1.5 px-5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>OK</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium transition-colors"
            >
              Annuler
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
