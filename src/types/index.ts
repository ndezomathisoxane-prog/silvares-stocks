export type CurrencyCode = 'XAF' | 'XOF' | 'EUR' | 'USD' | 'GNF';

export type UserRole = 'DIRECTRICE' | 'GERANT' | 'VENDEUR' | 'COMPTABLE';

export type BusinessSector =
  | 'Alimentation'
  | 'Boissons'
  | 'Boutique/Vêtements'
  | 'Pharmacie'
  | 'Quincaillerie'
  | 'Autre'
  | 'Commerce Général & Supérette'
  | 'Mode & Prêt-à-porter'
  | 'Quincaillerie & Brico'
  | 'Grossiste Multi-sites'
  | 'Électronique & Services';

export interface HoldInvoiceSettings {
  enabled: boolean;
  maxHeldPerBoutique: number;
  requireReferenceOrCustomer: boolean;
  autoExpireHours: number; // 0 = sans expiration
  reserveStockOnHold: boolean;
}

export interface Organization {
  id: string;
  name: string; // Raison sociale (ex: Silvares Distribution SARL)
  tradeName: string; // Enseigne / Nom commercial (ex: Silvares Stocks)
  sector: BusinessSector;
  country: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  taxId: string; // NINEA / NIF / SIRET
  tradeRegister: string; // RCCM / RC
  logoUrl?: string; // Logo de l'entreprise (Data URL ou URL https://) pour les bordereaux imprimés
  defaultCurrency: CurrencyCode;
  defaultVatRate: number;
  receiptFooter: string;
  allowNegativeStock: boolean;
  loginSettings: {
    allowEmailPassword: boolean;
    allowPinLogin: boolean;
    allowGoogleLogin?: boolean;
    showQuickDemoProfiles: boolean;
    requirePinForReturns: boolean;
    welcomeTitle: string;
    welcomeSubtitle: string;
    sessionTimeoutMinutes: number;
  };
  holdInvoiceSettings?: HoldInvoiceSettings;
  productCategories?: ProductCategory[];
  createdAt: string;
}

export interface HeldInvoiceItem {
  productId: string;
  productName: string;
  productReference?: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  discountPercent: number;
  total: number;
}

export interface HeldInvoice {
  id: string;
  holdNumber: string;
  boutiqueId: string;
  sellerId: string;
  sellerName: string;
  customerId?: string;
  customerName?: string;
  referenceNote: string;
  items: HeldInvoiceItem[];
  total: number;
  createdAt: string;
  expiresAt?: string;
}

export interface User {
  id: string;
  name: string;
  username?: string; // Identifiant court pour la connexion à l'espace de travail
  email: string;
  role: UserRole;
  boutiqueId: string; // 'all' or boutique id
  avatarUrl?: string;
  phone?: string;
  jobTitle?: string;
  password?: string; // Transitoire uniquement lors de la saisie (jamais persisté en clair)
  passwordHash?: string; // Empreinte PBKDF2-SHA256 salée
  pinCode?: string; // 4-digit PIN for POS quick access
  isActive: boolean;
  lastLogin?: string;
}

export interface Boutique {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  phone: string;
  managerName: string;
  isDepot?: boolean;
}

export type ProductCategory = string;

export interface ProductStock {
  boutiqueId: string;
  quantity: number;
}

export interface Product {
  id: string;
  reference?: string; // Référence produit courte et unique (ex: REF-0001)
  sku: string;
  barcode: string;
  name: string;
  category: ProductCategory;
  unit: 'pièce' | 'carton' | 'kg' | 'litre' | 'paquet' | 'boîte';
  purchasePrice: number; // Prix d'achat HT
  sellingPrice: number; // Prix de vente TTC
  vatRate: number; // e.g. 18 for 18% or 0
  minThreshold: number; // Seuil d'alerte critique
  supplier: string;
  stocks: ProductStock[]; // stock per boutique
  imageUrl?: string;
  isFavorite?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
  customPrice?: number;
  discountPercent?: number; // 0 to 100
}

export type PaymentMethod = 'ESPECES' | 'SASPAY_MOMO' | 'WAVE' | 'ORANGE_MONEY' | 'MTN_MOMO' | 'CREDIT_CLIENT' | 'MIXTE';

export interface PaymentDetail {
  method: PaymentMethod;
  amount: number;
  reference?: string;
}

export interface Customer {
  id: string;
  code?: string;
  name: string;
  phone: string;
  email?: string;
  city?: string;
  address?: string;
  taxId?: string;
  notes?: string;
  currentDebt: number; // Encours client (crédit)
  maxCredit: number; // Plafond autorisé
  createdAt?: string;
}

export type SettlementDirection = 'CLIENT' | 'FOURNISSEUR';

export type SettlementMethod =
  | 'ESPECES'
  | 'VIREMENT'
  | 'CHEQUE'
  | 'WAVE'
  | 'ORANGE_MONEY'
  | 'MTN_MOMO'
  | 'SASPAY_MOMO';

export interface Settlement {
  id: string;
  reference: string;
  direction: SettlementDirection;
  partyId: string;
  partyName: string;
  boutiqueId: string;
  date: string;
  amount: number;
  method: SettlementMethod;
  paymentReference?: string;
  targetId?: string;
  targetReference?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  notes?: string;
  recordedBy: string;
}

export interface SaleItem {
  productId: string;
  productName: string;
  productReference?: string;
  sku: string;
  unitPrice: number;
  purchasePrice: number;
  quantity: number;
  discountPercent: number;
  total: number;
}

export interface Sale {
  id: string;
  ticketNumber: string;
  boutiqueId: string;
  sellerId: string;
  sellerName: string;
  customerId?: string;
  customerName?: string;
  date: string; // ISO string
  items: SaleItem[];
  subtotal: number;
  discountAmount: number;
  vatAmount: number;
  total: number;
  payments: PaymentDetail[];
  amountPaid: number;
  changeReturned: number;
  status: 'COMPLETED' | 'RETURNED' | 'PARTIALLY_RETURNED';
  returnReason?: string;
  returnedAt?: string;
}

export interface ShiftClosure {
  id: string;
  boutiqueId: string;
  sellerId: string;
  sellerName: string;
  date: string;
  type: 'X' | 'Z'; // X = Provisoire, Z = Clôture définitive
  openingCash: number; // Fond de caisse initial
  expectedCash: number; // Espèces théoriques enregistrées
  countedCash: number; // Espèces physiques comptées
  variance: number; // countedCash - expectedCash (négatif = manquant, positif = surplus)
  totalSales: number;
  totalWave: number;
  totalOrange: number;
  totalMomo: number;
  totalSaspayMomo?: number;
  totalCredit: number;
  totalCashExpenses?: number; // Dépenses déduites de la caisse
  notes?: string;
}

export type ExpenseCategory = 
  | 'Loyer & Charges Locatives'
  | 'Salaires & Primes'
  | 'Transport & Logistique'
  | 'Eau, Électricité & Internet'
  | 'Fournitures & Emballages'
  | 'Maintenance & Entretien'
  | 'Taxes & Frais Administratifs';

export type ExpenseStatus = 'BROUILLON' | 'EN_ATTENTE' | 'VALIDE' | 'REJETE';

export type ExpensePaymentSource = 'CAISSE' | 'BANQUE' | 'MOBILE_MONEY';

export interface Expense {
  id: string;
  reference: string;
  boutiqueId: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  date: string;
  status: ExpenseStatus;
  paymentSource?: ExpensePaymentSource;
  requestedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  receiptNumber?: string;
}

export type StockMovementType =
  | 'ENTREE_STOCK'
  | 'SORTIE_STOCK'
  | 'VENTE'
  | 'RECEPTION_FOURNISSEUR'
  | 'RETOUR_CLIENT'
  | 'RETOUR_FOURNISSEUR'
  | 'CASSE_PERTE'
  | 'TRANSFERT_SORTANT'
  | 'TRANSFERT_ENTRANT'
  | 'AJUSTEMENT_INVENTAIRE';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  productReference?: string;
  sku?: string;
  boutiqueId: string;
  boutiqueName?: string;
  direction?: 'ENTREE' | 'SORTIE';
  type: StockMovementType;
  quantity: number; // positif (entrée) ou négatif (sortie)
  previousStock?: number;
  newStock?: number;
  unitCost: number;
  date: string;
  reference: string;
  reason?: string;
  userName: string;
}

export interface InventoryItemChange {
  productId: string;
  productName: string;
  productReference?: string;
  sku: string;
  unit: string;
  previousQuantity: number;
  countedQuantity: number;
  delta: number;
  unitCost: number;
  financialImpact: number;
  previousPurchasePrice?: number;
  newPurchasePrice?: number;
  previousSellingPrice?: number;
  newSellingPrice?: number;
  reason: string;
}

export interface InventoryModificationItem {
  productId: string;
  productName: string;
  productReference?: string;
  unit: string;
  previousCounted: number;
  newCounted: number;
  deltaAdjustment: number;
  financialImpact: number;
  previousPurchasePrice?: number;
  newPurchasePrice?: number;
  previousSellingPrice?: number;
  newSellingPrice?: number;
}

export interface InventoryModificationEntry {
  id: string;
  modifiedAt: string;
  modifiedBy: string;
  reason?: string;
  itemsModifiedCount: number;
  netAdjustmentUnits: number;
  netAdjustmentValue: number;
  changes: InventoryModificationItem[];
}

export interface InventorySession {
  id: string;
  reference: string;
  boutiqueId: string;
  boutiqueName: string;
  date: string;
  performedBy: string;
  notes?: string;
  totalProductsChecked: number;
  modifiedCount: number;
  priceModifiedCount?: number;
  totalTheoreticalUnits: number;
  totalCountedUnits: number;
  netUnitVariance: number;
  netFinancialImpact: number;
  changes: InventoryItemChange[];
  countedSnapshot?: Record<string, number>;
  theoreticalSnapshot?: Record<string, number>;
  priceSnapshot?: Record<string, { purchasePrice: number; sellingPrice: number }>;
  lastModifiedAt?: string;
  lastModifiedBy?: string;
  modificationHistory?: InventoryModificationEntry[];
}

export interface TransferNote {
  id: string;
  transferNumber: string;
  sourceBoutiqueId: string;
  destinationBoutiqueId: string;
  date: string;
  status: 'EXPEDIE' | 'RECU' | 'EN_TRANSIT';
  items: {
    productId: string;
    productName: string;
    productReference?: string;
    quantity: number;
  }[];
  notes?: string;
  createdBy: string;
}

export interface SalesRepGoal {
  sellerId: string;
  sellerName: string;
  boutiqueId: string;
  month: string; // e.g. "2026-11"
  monthlyTarget: number; // Objectif en FCFA
  commissionRate: number; // e.g. 2.0 (%)
}

export type SupplierPaymentTerms = 'Comptant' | '15 jours' | '30 jours' | '60 jours';

export interface Supplier {
  id: string;
  code: string;
  name: string;
  contactName: string;
  phone: string;
  email?: string;
  city: string;
  address?: string;
  taxId?: string;
  paymentTerms: SupplierPaymentTerms;
  notes?: string;
}

export type PurchaseOrderStatus = 'BROUILLON' | 'COMMANDE' | 'RECU' | 'ANNULE';
export type PurchasePaymentStatus = 'NON_PAYE' | 'PARTIEL' | 'PAYE';

export interface PurchaseItem {
  productId: string;
  productName: string;
  productReference?: string;
  sku: string;
  unit: string;
  quantity: number;
  unitCost: number;
  vatRate: number;
  total: number;
}

export interface PurchaseOrder {
  id: string;
  orderNumber: string;
  supplierId: string;
  supplierName: string;
  boutiqueId: string;
  date: string;
  expectedDate?: string;
  receivedAt?: string;
  status: PurchaseOrderStatus;
  paymentStatus: PurchasePaymentStatus;
  amountPaid: number;
  items: PurchaseItem[];
  subtotalHT: number;
  vatAmount: number;
  totalTTC: number;
  notes?: string;
  createdBy: string;
  receivedBy?: string;
}

export type CommercialDocType =
  | 'DEVIS'
  | 'COMMANDE'
  | 'BON_LIVRAISON'
  | 'FACTURE'
  | 'AVOIR'
  | 'RETOUR_CLIENT'
  | 'RETOUR_FOURNISSEUR';

export type CommercialDocStatus =
  | 'BROUILLON'
  | 'A_COMPTABILISER'
  | 'VALIDEE'
  | 'COMPTABILISEE'
  | 'ANNULEE';

export type CommercialBillingMode = 'CLIENT' | 'COMMERCIAL' | 'FOURNISSEUR';

export interface CommercialDocItem {
  id: string;
  productId: string;
  productReference?: string;
  sku?: string;
  designation: string;
  unit: string;
  quantity: number;
  unitPriceHT: number;
  purchasePrice: number;
  discountPercent: number;
  vatRate: number;
  unitWeight?: number;
  totalHT: number;
  vatAmount: number;
  totalTTC: number;
}

export interface CommercialDocument {
  id: string;
  docType: CommercialDocType;
  docNumber: string; // N° Pièce (ex: FA-2026-0001)
  date: string; // YYYY-MM-DD
  deliveryDate?: string; // YYYY-MM-DD
  deliveryDateMode?: 'Prévues' | 'Confirmée';
  status: CommercialDocStatus;
  billingMode: CommercialBillingMode; // CLIENT, COMMERCIAL ou FOURNISSEUR
  customerId?: string;
  customerCode?: string;
  customerName: string;
  supplierId?: string;
  supplierName?: string;
  returnReason?: string;
  restockOnValidation?: boolean;
  sourceDocNumber?: string;
  representativeId?: string;
  representativeName?: string;
  boutiqueId: string;
  reference?: string;
  affaire?: string;
  headerNote?: string; // Entête 1
  shippingMethod?: string; // Expédition
  performedBy?: string; // Effectué par
  destination?: string;
  tariffGrid?: string; // Barèmes
  globalDiscountPercent: number;
  footerNote?: string; // Pied
  items: CommercialDocItem[];
  netWeight: number;
  grossWeight: number;
  subtotalHT: number;
  discountAmount: number;
  vatAmount: number;
  totalTTC: number;
  amountPaid: number;
  linkedSaleId?: string;
  transformedFromId?: string;
  transformedFromNumber?: string;
  createdAt: string;
  updatedAt: string;
  validatedAt?: string;
  postedAt?: string;
  createdBy: string;
}

export type AuditActionType =
  | 'SALE_RETURN'
  | 'PRICE_CHANGE'
  | 'STOCK_ADJUSTMENT'
  | 'INVENTORY_REGULARIZATION'
  | 'SHIFT_CLOSURE_DISCREPANCY'
  | 'EXPENSE_MODERATION'
  | 'USER_ROLE_ACCESS'
  | 'PRODUCT_DELETE'
  | 'SETTLEMENT_RECORDED'
  | 'COMMERCIAL_DOCUMENT';

export type AuditSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  boutiqueId?: string;
  boutiqueName?: string;
  actionType: AuditActionType;
  severity: AuditSeverity;
  targetLabel: string;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
  financialImpact?: number;
  reason?: string;
}

