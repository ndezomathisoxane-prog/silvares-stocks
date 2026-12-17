import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  AuditActionType,
  AuditLogEntry,
  AuditSeverity,
  Boutique,
  BusinessSector,
  CommercialBillingMode,
  CommercialDocItem,
  CommercialDocStatus,
  CommercialDocType,
  CommercialDocument,
  CurrencyCode,
  Customer,
  Expense,
  ExpenseStatus,
  HeldInvoice,
  HeldInvoiceItem,
  HoldInvoiceSettings,
  InventoryItemChange,
  InventoryModificationEntry,
  InventoryModificationItem,
  InventorySession,
  Organization,
  Product,
  ProductCategory,
  PurchaseItem,
  PurchaseOrder,
  PurchaseOrderStatus,
  Sale,
  SalesRepGoal,
  Settlement,
  SettlementMethod,
  ShiftClosure,
  StockMovement,
  StockMovementType,
  Supplier,
  TransferNote,
  User,
  UserRole,
} from '../types';
import {
  DEFAULT_HOLD_INVOICE_SETTINGS,
  DEFAULT_PRODUCT_CATEGORIES,
  INITIAL_BOUTIQUES,
  INITIAL_ORGANIZATION,
  INITIAL_USERS,
} from '../data/initialData';
import { useAuth } from './AuthContext';
import { useSubscription } from './SubscriptionContext';
import { useFirebase } from './FirebaseContext';
import {
  AuthOrganisation,
  AuthRole,
  removeUserFromDemoDirectory,
  syncOrganisationInDemoDirectory,
  syncUserInDemoDirectory,
  syncWorkspaceUsersInDemoDirectory,
} from '../services/authService';
import {
  ensureProductsHaveReferences,
  generateNextProductReference,
} from '../utils/productReference';
import { sanitizeUsername, validateUsername } from '../utils/authValidation';
import { hashPassword, verifyPassword } from '../utils/passwordCrypto';
import {
  DexieAlerteSyncRow,
  SyncAlertStatut,
  clearOperationalDataInDexie,
  enregistrerVenteLocal,
  enqueueSyncOperation,
  generateClientUuid,
  loadOfflineSnapshotFromDexie,
  retryErrorSaleInDexie,
  syncCategoriesToDexie,
  syncCustomersToDexie,
  syncProductsToDexie,
  syncSalesToDexie,
  updateAlertStatusInDexie,
} from '../db/boutiqueDb';
import {
  OfflineSyncRuntimeState,
  getOfflineSyncRuntimeState,
  hydrateSyncMetadataOnBoot,
  resetSyncBackoff,
  subscribeOfflineSyncRuntime,
  synchroniserTout,
} from '../services/offlineSyncService';
import {
  sanitizeFirestoreId,
  softDeleteEntityInFirestore,
  testFirestoreReachability,
  upsertSyncAlertInFirestore,
} from '../services/firestoreSyncService';
import { setServerReachableState } from '../services/offlineSyncService';

export type MainTab =
  | 'pos'
  | 'commercial'
  | 'clients'
  | 'stock'
  | 'purchases'
  | 'settlements'
  | 'analytics'
  | 'sales_reps'
  | 'expenses'
  | 'alerts'
  | 'drive'
  | 'admin';
export type AdminSubTab =
  | 'profile'
  | 'users'
  | 'organization'
  | 'boutiques'
  | 'login_config'
  | 'subscription'
  | 'cloud_sync';

export const isTabAllowedForRole = (tab: MainTab, role: UserRole): boolean => {
  if (role === 'VENDEUR') {
    return tab === 'pos' || tab === 'expenses' || tab === 'clients';
  }
  return true;
};

export interface CreateOrganizationPayload {
  orgName: string;
  tradeName: string;
  sector: BusinessSector;
  country: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  taxId: string;
  defaultCurrency: CurrencyCode;
  defaultVatRate: number;
  boutiqueName: string;
  boutiqueCode: string;
  adminName: string;
  adminEmail: string;
  adminPhone: string;
  adminPassword: string;
  adminPin: string;
  includeSampleCatalog: boolean;
}

interface AppContextType {
  // Organization & Auth
  organization: Organization;
  updateOrganization: (updated: Organization) => void;
  createOrganization: (payload: CreateOrganizationPayload) => void;
  isAuthenticated: boolean;
  loginWithEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  loginWithPin: (pin: string, userId?: string) => { ok: boolean; error?: string };
  switchUserWithPassword: (userId: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;

  // Boutiques
  boutiques: Boutique[];
  selectedBoutiqueId: string;
  setSelectedBoutiqueId: (id: string) => void;
  currentBoutique: Boutique | null;
  addBoutique: (boutique: Omit<Boutique, 'id'>) => Boutique;
  updateBoutique: (boutique: Boutique) => void;
  deleteBoutique: (id: string) => { ok: boolean; error?: string };

  // Users & Profiles
  users: User[];
  currentUser: User;
  addUser: (user: Omit<User, 'id'>) => Promise<{ ok: boolean; user?: User; error?: string }>;
  updateUser: (user: User) => Promise<{ ok: boolean; error?: string }>;
  toggleUserActive: (id: string) => { ok: boolean; error?: string };
  deleteUser: (id: string) => { ok: boolean; error?: string };

  // Navigation & Currency
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  formatMoney: (amountInXOF: number) => string;
  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  canAccessTab: (tab: MainTab) => boolean;
  adminSubTab: AdminSubTab;
  setAdminSubTab: (sub: AdminSubTab) => void;
  openAdminSection: (sub: AdminSubTab) => void;

  // Products & Stock
  productCategories: ProductCategory[];
  addProductCategory: (name: string) => { ok: boolean; error?: string };
  renameProductCategory: (oldName: string, newName: string) => { ok: boolean; error?: string };
  deleteProductCategory: (name: string) => { ok: boolean; error?: string };
  products: Product[];
  addProduct: (product: Omit<Product, 'id'>) => Product | null;
  updateProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  getProductStockInBoutique: (productId: string, boutiqueId: string) => number;
  recordStockAdjustment: (data: {
    productId: string;
    boutiqueId: string;
    type: 'ENTREE_STOCK' | 'SORTIE_STOCK' | 'RECEPTION_FOURNISSEUR' | 'CASSE_PERTE' | 'AJUSTEMENT_INVENTAIRE';
    quantity: number;
    unitCost?: number;
    reference: string;
    reason?: string;
  }) => boolean;
  recordStockBordereau: (data: {
    boutiqueId: string;
    type: 'ENTREE_STOCK' | 'RECEPTION_FOURNISSEUR' | 'SORTIE_STOCK' | 'CASSE_PERTE';
    reference: string;
    reason?: string;
    date?: string;
    lines: { productId: string; quantity: number; unitCost?: number }[];
  }) => { ok: boolean; error?: string; movements?: StockMovement[] };
  recordInventorySession: (data: {
    boutiqueId: string;
    countedMap: Record<string, number>;
    priceMap?: Record<string, { purchasePrice: number; sellingPrice: number }>;
    notes?: string;
  }) => InventorySession | null;
  updateInventorySession: (data: {
    sessionId: string;
    countedMap: Record<string, number>;
    priceMap?: Record<string, { purchasePrice: number; sellingPrice: number }>;
    notes?: string;
    modificationReason?: string;
  }) => InventorySession | null;
  transferStock: (
    sourceId: string,
    destId: string,
    items: { productId: string; quantity: number }[],
    notes?: string
  ) => TransferNote | null;
  transferNotes: TransferNote[];
  stockMovements: StockMovement[];
  inventoryHistory: InventorySession[];

  // Sales & POS
  sales: Sale[];
  recordSale: (saleData: Omit<Sale, 'id' | 'ticketNumber' | 'date' | 'status'>) => Sale | null;
  processReturn: (saleId: string, reason: string, returnedQuantities?: Record<string, number>) => boolean;
  customers: Customer[];
  addCustomer: (customer: Omit<Customer, 'id' | 'currentDebt'>) => Customer;
  updateCustomer: (customer: Customer) => void;
  deleteCustomer: (id: string) => { ok: boolean; error?: string };

  // Held Invoices (Mise en attente des factures)
  holdInvoiceSettings: HoldInvoiceSettings;
  heldInvoices: HeldInvoice[];
  holdCurrentCart: (payload: {
    boutiqueId: string;
    customerId?: string;
    customerName?: string;
    referenceNote: string;
    items: HeldInvoiceItem[];
    total: number;
  }) => { ok: boolean; held?: HeldInvoice; error?: string };
  removeHeldInvoice: (id: string) => void;
  getReservedStockInBoutique: (productId: string, boutiqueId: string) => number;

  // Shifts
  shiftClosures: ShiftClosure[];
  recordShiftClosure: (closure: Omit<ShiftClosure, 'id' | 'date'>) => ShiftClosure;

  // Expenses & Cash Drawer
  expenses: Expense[];
  addExpense: (expense: Omit<Expense, 'id' | 'reference' | 'status'>) => Expense | null;
  updateExpenseStatus: (id: string, status: ExpenseStatus, approvedBy?: string) => void;
  deleteExpense: (id: string) => void;
  getCashRegisterSummary: (boutiqueId: string) => {
    cashSales: number;
    cashExpenses: number;
    netCash: number;
    cashExpenseItems: Expense[];
  };

  // Purchases & Suppliers
  suppliers: Supplier[];
  addSupplier: (supplier: Omit<Supplier, 'id'>) => Supplier;
  updateSupplier: (supplier: Supplier) => void;
  deleteSupplier: (id: string) => { ok: boolean; error?: string };
  purchaseOrders: PurchaseOrder[];
  createPurchaseOrder: (data: {
    supplierId: string;
    boutiqueId: string;
    expectedDate?: string;
    items: PurchaseItem[];
    notes?: string;
    initialStatus?: 'BROUILLON' | 'COMMANDE' | 'RECU';
    initialAmountPaid?: number;
  }) => PurchaseOrder | null;
  updatePurchaseOrder: (
    orderId: string,
    data: {
      supplierId: string;
      boutiqueId: string;
      expectedDate?: string;
      items: PurchaseItem[];
      notes?: string;
    }
  ) => void;
  removePurchaseOrderItem: (orderId: string, itemIndex: number) => void;
  receivePurchaseOrder: (orderId: string, receivedItems?: PurchaseItem[]) => boolean;
  updatePurchaseOrderStatus: (orderId: string, status: PurchaseOrderStatus) => void;
  recordPurchasePayment: (
    orderId: string,
    amount: number,
    method?: SettlementMethod,
    paymentReference?: string,
    notes?: string
  ) => Settlement | null;
  deletePurchaseOrder: (orderId: string, revertStock?: boolean) => void;

  // Settlements (Règlements Clients & Fournisseurs)
  settlements: Settlement[];
  recordCustomerSettlement: (data: {
    customerId: string;
    boutiqueId: string;
    amount: number;
    method: SettlementMethod;
    paymentReference?: string;
    saleId?: string;
    notes?: string;
    date?: string;
  }) => { ok: boolean; settlement?: Settlement; error?: string };
  recordSupplierSettlement: (data: {
    supplierId: string;
    orderId?: string;
    boutiqueId: string;
    amount: number;
    method: SettlementMethod;
    paymentReference?: string;
    notes?: string;
    date?: string;
  }) => { ok: boolean; settlement?: Settlement; error?: string };
  deleteSettlement: (id: string) => { ok: boolean; error?: string };

  // Goals
  salesRepGoals: SalesRepGoal[];
  updateSalesRepGoal: (goal: SalesRepGoal) => void;

  // Gestion Commerciale (Pièces & Facturation Commerciaux)
  commercialDocuments: CommercialDocument[];
  pendingCommercialRepId: string | null;
  openCommercialForRep: (repId: string) => void;
  clearPendingCommercialRepId: () => void;
  generateCommercialDocNumber: (docType: CommercialDocType) => string;
  createCommercialDocument: (data: {
    docType: CommercialDocType;
    docNumber?: string;
    date: string;
    deliveryDate?: string;
    deliveryDateMode?: 'Prévues' | 'Confirmée';
    status?: CommercialDocStatus;
    billingMode: CommercialBillingMode;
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
    headerNote?: string;
    shippingMethod?: string;
    performedBy?: string;
    destination?: string;
    tariffGrid?: string;
    globalDiscountPercent: number;
    footerNote?: string;
    items: CommercialDocItem[];
    netWeight?: number;
    grossWeight?: number;
    amountPaid?: number;
    transformedFromId?: string;
    transformedFromNumber?: string;
  }) => { ok: boolean; document?: CommercialDocument; error?: string };
  updateCommercialDocument: (
    doc: CommercialDocument
  ) => { ok: boolean; document?: CommercialDocument; error?: string };
  validateCommercialDocument: (
    docId: string
  ) => { ok: boolean; document?: CommercialDocument; error?: string };
  postCommercialDocument: (
    docId: string
  ) => { ok: boolean; document?: CommercialDocument; error?: string };
  transformCommercialDocument: (
    docId: string,
    targetType: CommercialDocType
  ) => { ok: boolean; document?: CommercialDocument; error?: string };
  recordCommercialDocumentPayment: (data: {
    docId: string;
    amount: number;
    method: SettlementMethod;
    paymentReference?: string;
    notes?: string;
  }) => { ok: boolean; error?: string };
  deleteCommercialDocument: (docId: string) => { ok: boolean; error?: string };

  // Anti-fraud Audit Log
  auditLogs: AuditLogEntry[];

  // Utilities & Cloud Backup
  syncRuntime: OfflineSyncRuntimeState;
  syncPendingOfflineData: (options?: { forceIgnoreBackoff?: boolean; forceFull?: boolean }) => Promise<number>;
  retryErrorSale: (saleId: string) => Promise<void>;
  updateSyncAlertStatus: (alertId: string, statut: SyncAlertStatut) => Promise<void>;
  exportOrganizationSnapshot: () => Record<string, unknown>;
  restoreOrganizationSnapshot: (raw: unknown) => { ok: boolean; error?: string };
  resetToDefaults: () => void;
}

const AppContext = createContext<AppContextType | null>(null);

const STORAGE_KEY_PREFIX = 'silvares_stocks_v1_';

const LEGACY_DEFAULT_USER_EMAILS = new Set([
  'aida.silvares@silvares-stocks.com',
  'm.diop@silvares-stocks.com',
  'f.ndiaye@silvares-stocks.com',
  'c.sow@silvares-stocks.com',
  'm.ba@silvares-stocks.com',
  'admin@demo.cm',
  'gerant@demo.cm',
  'vendeur@demo.cm',
  'suspendu@demo.cm',
]);

const UNAUTHENTICATED_USER_PLACEHOLDER: User = {
  id: 'unauthenticated',
  name: 'Visiteur',
  email: '',
  role: 'VENDEUR',
  boutiqueId: 'b1',
  isActive: false,
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useAuth();
  const subscription = useSubscription();
  const { firebaseUser } = useFirebase();
  const dexieHydratedRef = useRef(false);
  const isAutoSyncingRef = useRef(false);
  const backoffTimerRef = useRef<number | null>(null);
  const backupSyncTimerRef = useRef<number | null>(null);

  // Navigation & session
  const [activeTab, setActiveTabState] = useState<MainTab>('pos');
  const [adminSubTab, setAdminSubTab] = useState<AdminSubTab>('profile');
  const [pendingCommercialRepId, setPendingCommercialRepId] = useState<string | null>(null);

  const [organization, setOrganization] = useState<Organization>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}organization`);
    if (saved) {
      const parsed = JSON.parse(saved) as Organization;
      return {
        ...parsed,
        holdInvoiceSettings: {
          ...DEFAULT_HOLD_INVOICE_SETTINGS,
          ...(parsed.holdInvoiceSettings || {}),
        },
        productCategories: Array.isArray(parsed.productCategories)
          ? parsed.productCategories
          : DEFAULT_PRODUCT_CATEGORIES,
      };
    }
    return INITIAL_ORGANIZATION;
  });

  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}organization`);
    if (saved) {
      const parsed = JSON.parse(saved) as Organization;
      return parsed.defaultCurrency || 'XAF';
    }
    return INITIAL_ORGANIZATION.defaultCurrency;
  });

  const [boutiques, setBoutiques] = useState<Boutique[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}boutiques`);
    return saved ? JSON.parse(saved) : INITIAL_BOUTIQUES;
  });

  const [users, setUsers] = useState<User[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}users`);
    if (!saved) return INITIAL_USERS;
    try {
      const parsed = JSON.parse(saved) as User[];
      return parsed.filter((u) => !LEGACY_DEFAULT_USER_EMAILS.has((u.email || '').toLowerCase()));
    } catch {
      return INITIAL_USERS;
    }
  });

  const [selectedBoutiqueId, setSelectedBoutiqueId] = useState<string>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}boutiques`);
    if (saved) {
      const parsed = JSON.parse(saved) as Boutique[];
      return parsed[0]?.id || 'b1';
    }
    return 'b1';
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => auth.isAuthenticated);

  const [currentUserId, setCurrentUserId] = useState<string>(() => {
    try {
      localStorage.removeItem(`${STORAGE_KEY_PREFIX}auth_user_id`);
    } catch {
      // Ignore storage access errors
    }
    return auth.user?.id || '';
  });

  const [products, setProducts] = useState<Product[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}products`);
    if (!saved) {
      return [];
    }
    try {
      const parsed = JSON.parse(saved) as Product[];
      return Array.isArray(parsed) ? ensureProductsHaveReferences(parsed).products : [];
    } catch {
      return [];
    }
  });

  const [sales, setSales] = useState<Sale[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}sales`);
    return saved ? JSON.parse(saved) : [];
  });

  const [expenses, setExpenses] = useState<Expense[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}expenses`);
    return saved ? JSON.parse(saved) : [];
  });

  const [customers, setCustomers] = useState<Customer[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}customers`);
    return saved ? JSON.parse(saved) : [];
  });

  const [shiftClosures, setShiftClosures] = useState<ShiftClosure[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}shift_closures`);
    return saved ? JSON.parse(saved) : [];
  });

  const [salesRepGoals, setSalesRepGoals] = useState<SalesRepGoal[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}sales_rep_goals`);
    return saved ? JSON.parse(saved) : [];
  });

  const [transferNotes, setTransferNotes] = useState<TransferNote[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}transfer_notes`);
    return saved ? JSON.parse(saved) : [];
  });

  const [stockMovements, setStockMovements] = useState<StockMovement[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}stock_movements`);
    return saved ? JSON.parse(saved) : [];
  });

  const [inventoryHistory, setInventoryHistory] = useState<InventorySession[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}inventory_history`);
    return saved ? JSON.parse(saved) : [];
  });

  const [suppliers, setSuppliers] = useState<Supplier[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}suppliers`);
    return saved ? JSON.parse(saved) : [];
  });

  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}purchase_orders`);
    return saved ? JSON.parse(saved) : [];
  });

  const [settlements, setSettlements] = useState<Settlement[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}settlements`);
    return saved ? JSON.parse(saved) : [];
  });

  const [heldInvoices, setHeldInvoices] = useState<HeldInvoice[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}held_invoices`);
    if (!saved) return [];
    const parsed = JSON.parse(saved) as HeldInvoice[];
    const now = Date.now();
    return parsed.filter((h) => !h.expiresAt || new Date(h.expiresAt).getTime() > now);
  });

  const [commercialDocuments, setCommercialDocuments] = useState<CommercialDocument[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}commercial_docs`);
    return saved ? JSON.parse(saved) : [];
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY_PREFIX}audit_logs`);
    return saved ? JSON.parse(saved) : [];
  });

  // Sync to localStorage
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}organization`, JSON.stringify(organization));
  }, [organization]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}boutiques`, JSON.stringify(boutiques));
  }, [boutiques]);

  useEffect(() => {
    const sanitizedUsers = users.map(({ password: _transientPassword, ...rest }) => rest);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}users`, JSON.stringify(sanitizedUsers));
  }, [users]);

  // Migration douce : convertir tout ancien mot de passe en clair en empreinte PBKDF2-SHA256
  useEffect(() => {
    const legacyUsers = users.filter((u) => u.password && !u.passwordHash);
    if (legacyUsers.length === 0) return;
    let cancelled = false;
    void Promise.all(
      users.map(async (u) => {
        if (u.password && !u.passwordHash) {
          const passwordHash = await hashPassword(u.password);
          const { password: _p, ...rest } = u;
          return { ...rest, passwordHash };
        }
        return u;
      })
    )
      .then((migrated) => {
        if (!cancelled) {
          setUsers(migrated);
        }
      })
      .catch(() => {
        // Ignore migration failure
      });
    return () => {
      cancelled = true;
    };
  }, [users]);

  useEffect(() => {
    try {
      localStorage.removeItem(`${STORAGE_KEY_PREFIX}auth_user_id`);
    } catch {
      // Ignore storage access errors
    }
  }, [isAuthenticated]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}products`, JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}sales`, JSON.stringify(sales));
  }, [sales]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}expenses`, JSON.stringify(expenses));
  }, [expenses]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}customers`, JSON.stringify(customers));
  }, [customers]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}shift_closures`, JSON.stringify(shiftClosures));
  }, [shiftClosures]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}sales_rep_goals`, JSON.stringify(salesRepGoals));
  }, [salesRepGoals]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}transfer_notes`, JSON.stringify(transferNotes));
  }, [transferNotes]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}stock_movements`, JSON.stringify(stockMovements));
  }, [stockMovements]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}inventory_history`, JSON.stringify(inventoryHistory));
  }, [inventoryHistory]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}suppliers`, JSON.stringify(suppliers));
  }, [suppliers]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}purchase_orders`, JSON.stringify(purchaseOrders));
  }, [purchaseOrders]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}settlements`, JSON.stringify(settlements));
  }, [settlements]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}held_invoices`, JSON.stringify(heldInvoices));
  }, [heldInvoices]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}commercial_docs`, JSON.stringify(commercialDocuments));
  }, [commercialDocuments]);

  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}audit_logs`, JSON.stringify(auditLogs));
  }, [auditLogs]);

  const [syncRuntime, setSyncRuntime] = useState<OfflineSyncRuntimeState>(() =>
    getOfflineSyncRuntimeState()
  );

  useEffect(() => {
    void hydrateSyncMetadataOnBoot();
    return subscribeOfflineSyncRuntime(setSyncRuntime);
  }, []);

  // Hydrate from IndexedDB (Dexie) if localStorage missed data, then keep Dexie synchronized
  useEffect(() => {
    let cancelled = false;
    loadOfflineSnapshotFromDexie()
      .then((snap) => {
        if (cancelled) return;
        const hasLocalProducts = localStorage.getItem(`${STORAGE_KEY_PREFIX}products`) !== null;
        const hasLocalCustomers = localStorage.getItem(`${STORAGE_KEY_PREFIX}customers`) !== null;
        const hasLocalSales = localStorage.getItem(`${STORAGE_KEY_PREFIX}sales`) !== null;

        if (!hasLocalProducts && snap.products.length > 0) {
          setProducts(ensureProductsHaveReferences(snap.products).products);
        }
        if (!hasLocalCustomers && snap.customers.length > 0) {
          setCustomers(snap.customers);
        }
        if (snap.categories.length > 0) {
          setOrganization((prev) => {
            const currentCats = prev.productCategories || [];
            if (currentCats.length > 0) return prev;
            return { ...prev, productCategories: snap.categories };
          });
        }
        if (snap.sales.length > 0) {
          if (!hasLocalSales) {
            setSales(snap.sales);
          } else {
            setSales((prev) => {
              const existingIds = new Set(prev.map((s) => s.id));
              const missing = snap.sales.filter((s) => !existingIds.has(s.id));
              if (missing.length === 0) return prev;
              return [...missing, ...prev].sort(
                (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
              );
            });
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          dexieHydratedRef.current = true;
          void syncProductsToDexie(products, currency, selectedBoutiqueId);
          void syncCustomersToDexie(customers);
          void syncCategoriesToDexie(organization.productCategories || DEFAULT_PRODUCT_CATEGORIES);
          void syncSalesToDexie(sales);
        }
      });

    return () => {
      cancelled = true;
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!dexieHydratedRef.current) return;
    void syncProductsToDexie(products, currency, selectedBoutiqueId);
  }, [products, currency, selectedBoutiqueId]);

  useEffect(() => {
    if (!dexieHydratedRef.current) return;
    void syncCustomersToDexie(customers);
  }, [customers]);

  useEffect(() => {
    if (!dexieHydratedRef.current) return;
    void syncCategoriesToDexie(organization.productCategories || DEFAULT_PRODUCT_CATEGORIES);
  }, [organization.productCategories]);

  useEffect(() => {
    if (!dexieHydratedRef.current) return;
    void syncSalesToDexie(sales);
  }, [sales]);

  const syncPendingOfflineData = useCallback(
    async (options?: { forceIgnoreBackoff?: boolean; forceFull?: boolean }): Promise<number> => {
      if (isAutoSyncingRef.current) return 0;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setServerReachableState(false);
        return 0;
      }
      if (!firebaseUser) {
        return 0;
      }

      isAutoSyncingRef.current = true;
      try {
        const effectiveBoutiqueId =
          selectedBoutiqueId === 'all' ? boutiques[0]?.id || 'b1' : selectedBoutiqueId;

        const result = await synchroniserTout(
          {
            uid: firebaseUser.uid,
            organization,
            boutiques,
            products,
            customers,
            categories: organization.productCategories || DEFAULT_PRODUCT_CATEGORIES,
            sales,
            expenses,
            currency,
            defaultBoutiqueId: effectiveBoutiqueId,
          },
          options
        );

        // Si la synchro descendante a appliqué ou supprimé des enregistrements, réconcilier l'état React depuis Dexie
        if (result.downward && result.downward.success && result.downwardAppliedCount > 0) {
          const snap = await loadOfflineSnapshotFromDexie();
          if (result.downward.appliedProducts > 0 || result.downward.deletedProducts > 0) {
            setProducts(ensureProductsHaveReferences(snap.products).products);
          }
          if (result.downward.appliedCustomers > 0 || result.downward.deletedCustomers > 0) {
            setCustomers(snap.customers);
          }
          if (result.downward.appliedCategories > 0 || result.downward.deletedCategories > 0) {
            if (snap.categories.length > 0) {
              setOrganization((prev) => ({ ...prev, productCategories: snap.categories }));
            }
          }
        }

        if (result.failed && result.retryDelayMs > 0) {
          if (backoffTimerRef.current !== null) {
            window.clearTimeout(backoffTimerRef.current);
          }
          backoffTimerRef.current = window.setTimeout(() => {
            backoffTimerRef.current = null;
            void syncPendingOfflineData();
          }, result.retryDelayMs);
        }

        return result.syncedSalesCount;
      } catch {
        return 0;
      } finally {
        isAutoSyncingRef.current = false;
      }
    },
    [firebaseUser, organization, boutiques, products, customers, sales, expenses, currency, selectedBoutiqueId]
  );

  // Déclencheurs : démarrage de l'app, retour du réseau ('online'), et toutes les 2 minutes quand en ligne
  useEffect(() => {
    if (!firebaseUser) return;

    const handleOnline = () => {
      resetSyncBackoff();
      if (backoffTimerRef.current !== null) {
        window.clearTimeout(backoffTimerRef.current);
        backoffTimerRef.current = null;
      }
      void syncPendingOfflineData({ forceIgnoreBackoff: true });
    };

    const handleOffline = () => {
      setServerReachableState(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (typeof navigator === 'undefined' || navigator.onLine) {
      void syncPendingOfflineData();
    } else {
      setServerReachableState(false);
    }

    // Synchro périodique toutes les 2 minutes quand l'app est ouverte et en ligne
    backupSyncTimerRef.current = window.setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void syncPendingOfflineData();
      } else {
        setServerReachableState(false);
      }
    }, 120_000);

    // Ping léger de joignabilité Firestore toutes les 60 s pour fiabiliser la pastille En ligne / Hors ligne
    const reachabilityInterval = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setServerReachableState(false);
        return;
      }
      void testFirestoreReachability(firebaseUser.uid).then(setServerReachableState);
    }, 60_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (backoffTimerRef.current !== null) {
        window.clearTimeout(backoffTimerRef.current);
        backoffTimerRef.current = null;
      }
      if (backupSyncTimerRef.current !== null) {
        window.clearInterval(backupSyncTimerRef.current);
        backupSyncTimerRef.current = null;
      }
      window.clearInterval(reachabilityInterval);
    };
  }, [firebaseUser, syncPendingOfflineData]);

  // Déclencher la synchro montante puis descendante dès qu'une nouvelle vente est créée en ligne
  useEffect(() => {
    if (!firebaseUser || sales.length === 0) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const t = window.setTimeout(() => {
      void syncPendingOfflineData();
    }, 350);
    return () => window.clearTimeout(t);
  }, [firebaseUser, sales.length, syncPendingOfflineData]);

  const retryErrorSale = useCallback(
    async (saleId: string) => {
      const reopened = await retryErrorSaleInDexie(saleId);
      if (reopened) {
        resetSyncBackoff();
        await syncPendingOfflineData({ forceIgnoreBackoff: true });
      }
    },
    [syncPendingOfflineData]
  );

  const updateSyncAlertStatus = useCallback(
    async (alertId: string, statut: SyncAlertStatut) => {
      await updateAlertStatusInDexie(alertId, statut);
      if (!firebaseUser || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      try {
        const snap = await loadOfflineSnapshotFromDexie();
        const found: DexieAlerteSyncRow | undefined = snap.alerts.find((a) => a.id === alertId);
        if (found) {
          const ownerId = sanitizeFirestoreId(firebaseUser.uid, 'owner');
          const workspaceId = sanitizeFirestoreId(organization.id || `ws_${ownerId}`, 'ws');
          await upsertSyncAlertInFirestore({
            uid: ownerId,
            workspaceId,
            alert: { ...found, statut },
          });
        }
      } catch {
        // La mise à jour locale reste persistée dans Dexie
      }
    },
    [firebaseUser, organization.id]
  );

  const mapAuthRole = (role: AuthRole): UserRole => {
    if (role === 'Administrateur') return 'DIRECTRICE';
    if (role === 'Gérant') return 'GERANT';
    if (role === 'Comptable') return 'COMPTABLE';
    return 'VENDEUR';
  };

  const currentUser: User =
    users.find((u) => u.id === currentUserId) ||
    (auth.isAuthenticated && auth.user
      ? {
          id: auth.user.id,
          name: auth.user.nom,
          username: auth.user.username || sanitizeUsername(auth.user.email.split('@')[0]),
          email: auth.user.email,
          role: mapAuthRole(auth.user.role),
          boutiqueId: auth.user.role === 'Administrateur' ? 'all' : boutiques[0]?.id || 'b1',
          avatarUrl: auth.user.avatarUrl,
          phone: auth.user.telephone,
          jobTitle: auth.user.role,
          isActive: true,
        }
      : users[0] || UNAUTHENTICATED_USER_PLACEHOLDER);
  const currentBoutique = boutiques.find((b) => b.id === selectedBoutiqueId) || null;

  const canAccessTab = (tab: MainTab): boolean => {
    return isTabAllowedForRole(tab, currentUser.role);
  };

  const setActiveTab = (tab: MainTab) => {
    if (!isTabAllowedForRole(tab, currentUser.role)) {
      setActiveTabState('pos');
      return;
    }
    setActiveTabState(tab);
  };

  useEffect(() => {
    if (!isTabAllowedForRole(activeTab, currentUser.role)) {
      setActiveTabState('pos');
    }
  }, [currentUser.role, activeTab]);

  useEffect(() => {
    if (
      currentUser.role === 'VENDEUR' &&
      currentUser.boutiqueId !== 'all' &&
      selectedBoutiqueId !== currentUser.boutiqueId &&
      boutiques.some((b) => b.id === currentUser.boutiqueId)
    ) {
      setSelectedBoutiqueId(currentUser.boutiqueId);
    }
  }, [currentUser.role, currentUser.boutiqueId, selectedBoutiqueId, boutiques]);

  const openAdminSection = (sub: AdminSubTab) => {
    if (currentUser.role === 'VENDEUR') {
      setActiveTabState('pos');
      return;
    }
    setAdminSubTab(sub);
    setActiveTabState('admin');
  };

  const openCommercialForRep = (repId: string) => {
    if (!isTabAllowedForRole('commercial', currentUser.role)) return;
    setPendingCommercialRepId(repId);
    setActiveTabState('commercial');
  };

  const clearPendingCommercialRepId = () => {
    setPendingCommercialRepId(null);
  };

  const clearOperationalDemoData = (preserveProducts = false) => {
    const keysToClear = [
      'sales',
      'expenses',
      'customers',
      'shift_closures',
      'sales_rep_goals',
      'transfer_notes',
      'stock_movements',
      'inventory_history',
      'suppliers',
      'purchase_orders',
      'settlements',
      'held_invoices',
      'commercial_docs',
      'audit_logs',
    ];
    if (!preserveProducts) {
      keysToClear.push('products');
    }
    keysToClear.forEach((key) => localStorage.removeItem(`${STORAGE_KEY_PREFIX}${key}`));

    if (!preserveProducts) {
      setProducts([]);
    }
    setSales([]);
    setExpenses([]);
    setCustomers([]);
    setShiftClosures([]);
    setSalesRepGoals([]);
    setTransferNotes([]);
    setStockMovements([]);
    setInventoryHistory([]);
    setSuppliers([]);
    setPurchaseOrders([]);
    setSettlements([]);
    setHeldInvoices([]);
    setCommercialDocuments([]);
    setAuditLogs([]);
    void clearOperationalDataInDexie(preserveProducts);
  };

  const appendAuditLogs = (
    entries: Array<{
      actionType: AuditActionType;
      severity: AuditSeverity;
      targetLabel: string;
      summary: string;
      boutiqueId?: string;
      boutiqueName?: string;
      beforeValue?: string;
      afterValue?: string;
      financialImpact?: number;
      reason?: string;
    }>
  ) => {
    if (entries.length === 0) return;
    const nowIso = new Date().toISOString();
    const mapped: AuditLogEntry[] = entries.map((e, idx) => ({
      id: `aud-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowIso,
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.role,
      boutiqueId: e.boutiqueId,
      boutiqueName:
        e.boutiqueName ||
        (e.boutiqueId ? boutiques.find((b) => b.id === e.boutiqueId)?.name : undefined),
      actionType: e.actionType,
      severity: e.severity,
      targetLabel: e.targetLabel,
      summary: e.summary,
      beforeValue: e.beforeValue,
      afterValue: e.afterValue,
      financialImpact: e.financialImpact,
      reason: e.reason,
    }));
    setAuditLogs((prev) => [...mapped, ...prev].slice(0, 2000));
  };

  // Sync authenticated AuthContext user & isolated organisation into AppContext
  useEffect(() => {
    if (!auth.isAuthenticated || !auth.user || !auth.organisation) {
      setIsAuthenticated(false);
      return;
    }

    const mapAuthRole = (role: AuthRole): UserRole => {
      if (role === 'Administrateur') return 'DIRECTRICE';
      if (role === 'Gérant') return 'GERANT';
      if (role === 'Comptable') return 'COMPTABLE';
      return 'VENDEUR';
    };

    const mappedRole = mapAuthRole(auth.user.role);
    const targetOrg = auth.organisation;
    const targetUser = auth.user;

    // Newly registered organization from Auth wizard: start with clean empty data
    if (auth.lastRegistration && organization.id !== targetOrg.id) {
      const reg = auth.lastRegistration;
      const firstBoutiqueId = `b-${Date.now()}`;
      const newOrg: Organization = {
        id: targetOrg.id,
        name: reg.organisation.nom,
        tradeName: reg.organisation.nom,
        sector: reg.organisation.secteur,
        country: reg.organisation.pays,
        city: reg.organisation.ville,
        address: reg.organisation.ville,
        phone: reg.organisation.telephone,
        email: reg.admin.email,
        taxId: 'EN COURS',
        tradeRegister: 'EN COURS',
        defaultCurrency: reg.organisation.devise,
        defaultVatRate: 19.25,
        receiptFooter: `Merci pour votre confiance · ${reg.organisation.nom}`,
        allowNegativeStock: false,
        loginSettings: {
          allowEmailPassword: true,
          allowPinLogin: true,
          allowGoogleLogin: true,
          showQuickDemoProfiles: false,
          requirePinForReturns: true,
          welcomeTitle: reg.organisation.nom,
          welcomeSubtitle: 'Portail unifié de caisse, gestion des stocks et pilotage multi-boutiques.',
          sessionTimeoutMinutes: 480,
        },
        holdInvoiceSettings: DEFAULT_HOLD_INVOICE_SETTINGS,
        productCategories: DEFAULT_PRODUCT_CATEGORIES,
        createdAt: new Date().toISOString(),
      };

      const firstBoutique: Boutique = {
        id: firstBoutiqueId,
        name: `Boutique Principale ${reg.organisation.ville}`,
        code: 'POS-01',
        address: reg.organisation.ville,
        city: reg.organisation.ville,
        phone: reg.organisation.telephone,
        managerName: reg.admin.nom,
      };

      const adminUsername =
        sanitizeUsername(reg.admin.email.split('@')[0]) ||
        `admin.${Date.now().toString().slice(-4)}`;
      const adminUser: User = {
        id: targetUser.id,
        name: reg.admin.nom,
        username: adminUsername,
        email: reg.admin.email.toLowerCase(),
        role: 'DIRECTRICE',
        boutiqueId: 'all',
        phone: reg.admin.telephone,
        jobTitle: 'Administrateur',
        pinCode: '0000',
        isActive: true,
        lastLogin: new Date().toISOString(),
      };

      setOrganization(newOrg);
      setCurrency(newOrg.defaultCurrency);
      setBoutiques([firstBoutique]);
      setUsers([adminUser]);
      setSelectedBoutiqueId(firstBoutiqueId);
      setCurrentUserId(adminUser.id);
      clearOperationalDemoData(false);
      setIsAuthenticated(true);
      setActiveTabState('pos');

      if (reg.admin.password) {
        void hashPassword(reg.admin.password).then((passwordHash) => {
          setUsers((prev) =>
            prev.map((u) => (u.id === adminUser.id ? { ...u, passwordHash } : u))
          );
        });
      }
      return;
    }

    // Switching to another / newly provisioned organization (e.g. Google Sign-In): wipe demo data cleanly
    if (organization.id !== targetOrg.id) {
      const nextCurrency: CurrencyCode = targetOrg.devise || 'XAF';
      const cityLabel = targetOrg.ville || 'Siège';
      const nextOrg: Organization = {
        id: targetOrg.id,
        name: targetOrg.nom,
        tradeName: targetOrg.nom,
        sector: targetOrg.secteur || 'Alimentation',
        country: targetOrg.pays || 'Cameroun',
        city: cityLabel,
        address: cityLabel,
        phone: targetOrg.telephone || '',
        email: targetUser.email,
        taxId: 'EN COURS',
        tradeRegister: 'EN COURS',
        defaultCurrency: nextCurrency,
        defaultVatRate: 19.25,
        receiptFooter: `Merci pour votre confiance · ${targetOrg.nom}`,
        allowNegativeStock: false,
        loginSettings: {
          allowEmailPassword: true,
          allowPinLogin: true,
          allowGoogleLogin: true,
          showQuickDemoProfiles: false,
          requirePinForReturns: true,
          welcomeTitle: targetOrg.nom,
          welcomeSubtitle: 'Portail unifié de caisse, gestion des stocks et pilotage multi-boutiques.',
          sessionTimeoutMinutes: 480,
        },
        holdInvoiceSettings: DEFAULT_HOLD_INVOICE_SETTINGS,
        productCategories: DEFAULT_PRODUCT_CATEGORIES,
        createdAt: new Date().toISOString(),
      };
      setOrganization(nextOrg);
      setCurrency(nextCurrency);

      const primaryBoutique: Boutique = {
        id: `${targetOrg.id}-b1`,
        name: `Boutique Principale ${cityLabel}`,
        code: 'POS-01',
        address: cityLabel,
        city: cityLabel,
        phone: targetOrg.telephone || '',
        managerName: targetUser.nom,
      };
      setBoutiques([primaryBoutique]);
      setSelectedBoutiqueId(mappedRole === 'DIRECTRICE' ? 'all' : primaryBoutique.id);
      const fallbackUsername =
        sanitizeUsername(targetUser.username || targetUser.email.split('@')[0]) ||
        `user.${targetUser.id.slice(-4)}`;
      setUsers([
        {
          id: targetUser.id,
          name: targetUser.nom,
          username: fallbackUsername,
          email: targetUser.email,
          role: mappedRole,
          boutiqueId: mappedRole === 'DIRECTRICE' ? 'all' : primaryBoutique.id,
          avatarUrl: targetUser.avatarUrl,
          phone: targetUser.telephone,
          jobTitle: auth.user.role,
          isActive: true,
          lastLogin: new Date().toISOString(),
        },
      ]);
      clearOperationalDemoData(false);
    } else {
      // Same org: ensure authenticated user exists in users list
      const fallbackUsername =
        sanitizeUsername(targetUser.username || targetUser.email.split('@')[0]) ||
        `user.${targetUser.id.slice(-4)}`;
      setUsers((prev) => {
        const exists = prev.some((u) => u.id === targetUser.id);
        if (exists) {
          return prev.map((u) =>
            u.id === targetUser.id
              ? {
                  ...u,
                  name: targetUser.nom,
                  username: u.username || fallbackUsername,
                  email: targetUser.email,
                  role: mappedRole,
                  avatarUrl: targetUser.avatarUrl || u.avatarUrl,
                }
              : u
          );
        }
        return [
          ...prev,
          {
            id: targetUser.id,
            name: targetUser.nom,
            username: fallbackUsername,
            email: targetUser.email,
            role: mappedRole,
            boutiqueId: mappedRole === 'DIRECTRICE' ? 'all' : boutiques[0]?.id || 'b1',
            avatarUrl: targetUser.avatarUrl,
            phone: targetUser.telephone,
            jobTitle: auth.user?.role,
            isActive: true,
            lastLogin: new Date().toISOString(),
          },
        ];
      });
    }

    setCurrentUserId(targetUser.id);
    setIsAuthenticated(true);
    setActiveTabState('pos');
  }, [auth.isAuthenticated, auth.user, auth.organisation, auth.lastRegistration]);

  // Maintenir l'annuaire de connexion synchronisé avec l'organisation et ses utilisateurs
  useEffect(() => {
    if (!isAuthenticated || users.length === 0) return;
    syncWorkspaceUsersInDemoDirectory(
      {
        id: organization.id,
        nom: organization.name,
        secteur: organization.sector,
        pays: organization.country,
        ville: organization.city,
        telephone: organization.phone,
        devise: organization.defaultCurrency,
      },
      users
    );
  }, [
    isAuthenticated,
    organization.id,
    organization.name,
    organization.sector,
    organization.country,
    organization.city,
    organization.phone,
    organization.defaultCurrency,
    users,
  ]);

  // Organization operations
  const updateOrganization = (updated: Organization) => {
    setOrganization(updated);
    setCurrency(updated.defaultCurrency);
    syncOrganisationInDemoDirectory({
      id: updated.id,
      nom: updated.name,
      secteur: updated.sector,
      pays: updated.country,
      ville: updated.city,
      telephone: updated.phone,
      devise: updated.defaultCurrency,
    });
  };

  const createOrganization = (payload: CreateOrganizationPayload) => {
    const newOrgId = `org-${Date.now()}`;
    const firstBoutiqueId = `b-${Date.now()}`;
    const adminUserId = `u-${Date.now()}`;

    const newOrg: Organization = {
      id: newOrgId,
      name: payload.orgName.trim(),
      tradeName: payload.tradeName.trim() || payload.orgName.trim(),
      sector: payload.sector,
      country: payload.country.trim() || 'Sénégal',
      city: payload.city.trim() || 'Dakar',
      address: payload.address.trim() || 'Adresse principale',
      phone: payload.phone.trim(),
      email: payload.email.trim() || payload.adminEmail.trim(),
      taxId: payload.taxId.trim() || 'N/A',
      tradeRegister: 'EN COURS',
      defaultCurrency: payload.defaultCurrency,
      defaultVatRate: payload.defaultVatRate,
      receiptFooter: `Merci pour votre confiance · ${payload.tradeName.trim() || payload.orgName.trim()}`,
      allowNegativeStock: false,
      loginSettings: {
        allowEmailPassword: true,
        allowPinLogin: true,
        showQuickDemoProfiles: false,
        requirePinForReturns: true,
        welcomeTitle: payload.tradeName.trim() || payload.orgName.trim(),
        welcomeSubtitle: 'Portail unifié de caisse, gestion des stocks et pilotage multi-boutiques.',
        sessionTimeoutMinutes: 480,
      },
      holdInvoiceSettings: DEFAULT_HOLD_INVOICE_SETTINGS,
      productCategories: DEFAULT_PRODUCT_CATEGORIES,
      createdAt: new Date().toISOString(),
    };

    const firstBoutique: Boutique = {
      id: firstBoutiqueId,
      name: payload.boutiqueName.trim() || `Boutique Principale ${payload.city}`,
      code: payload.boutiqueCode.trim().toUpperCase() || 'POS-01',
      address: payload.address.trim() || payload.city,
      city: payload.city.trim() || 'Dakar',
      phone: payload.phone.trim(),
      managerName: payload.adminName.trim(),
    };

    const adminUser: User = {
      id: adminUserId,
      name: payload.adminName.trim(),
      email: payload.adminEmail.trim().toLowerCase(),
      role: 'DIRECTRICE',
      boutiqueId: 'all',
      phone: payload.adminPhone.trim(),
      jobTitle: 'Fondatrice / Directrice Générale',
      password: payload.adminPassword || 'admin',
      pinCode: payload.adminPin || '0000',
      isActive: true,
      lastLogin: new Date().toISOString(),
    };

    setOrganization(newOrg);
    setCurrency(newOrg.defaultCurrency);
    setBoutiques([firstBoutique]);
    setUsers([adminUser]);
    syncUserInDemoDirectory(
      {
        id: newOrg.id,
        nom: newOrg.name,
        secteur: newOrg.sector,
        pays: newOrg.country,
        ville: newOrg.city,
        telephone: newOrg.phone,
        devise: newOrg.defaultCurrency,
      },
      adminUser
    );
    setSelectedBoutiqueId(firstBoutiqueId);
    setCurrentUserId(adminUserId);
    setIsAuthenticated(true);

    // Création d'organisation : aucune génération automatique ou aléatoire de produits
    clearOperationalDemoData(false);
    setActiveTab('pos');
  };

  // Auth methods
  const completeLoginForUser = (user: User) => {
    const nowIso = new Date().toISOString();
    setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, lastLogin: nowIso } : u)));
    setCurrentUserId(user.id);
    if (user.boutiqueId !== 'all' && boutiques.some((b) => b.id === user.boutiqueId)) {
      setSelectedBoutiqueId(user.boutiqueId);
    } else if (boutiques.length > 0) {
      setSelectedBoutiqueId(user.role === 'DIRECTRICE' || user.role === 'COMPTABLE' ? 'all' : boutiques[0].id);
    }
    setIsAuthenticated(true);
    setActiveTabState('pos');
  };

  const loginWithEmail = async (
    identifier: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const normalized = identifier.trim().toLowerCase();
    const matched = users.find(
      (u) =>
        u.email.toLowerCase() === normalized ||
        (u.username && u.username.toLowerCase() === normalized)
    );
    if (!matched) {
      return { ok: false, error: 'Aucun compte utilisateur trouvé avec cet identifiant.' };
    }
    if (!matched.isActive) {
      return {
        ok: false,
        error: 'Ce profil utilisateur est suspendu. Contactez votre Direction.',
      };
    }
    const storedSecret = matched.passwordHash || matched.password;
    if (!storedSecret || !(await verifyPassword(password, storedSecret))) {
      return { ok: false, error: 'Mot de passe incorrect.' };
    }
    completeLoginForUser(matched);
    return { ok: true };
  };

  const loginWithPin = (pin: string, userId?: string): { ok: boolean; error?: string } => {
    const matched = userId
      ? users.find((u) => u.id === userId && u.pinCode === pin)
      : users.find((u) => u.pinCode === pin);

    if (!matched) {
      return { ok: false, error: 'Code PIN invalide pour cet utilisateur.' };
    }
    if (!matched.isActive) {
      return {
        ok: false,
        error: 'Ce profil utilisateur est suspendu. Contactez votre Direction.',
      };
    }
    completeLoginForUser(matched);
    return { ok: true };
  };

  const switchUserWithPassword = async (
    userId: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const matched = users.find((u) => u.id === userId);
    if (!matched) {
      return { ok: false, error: 'Profil utilisateur introuvable.' };
    }
    if (!matched.isActive) {
      return {
        ok: false,
        error: 'Ce profil utilisateur est actuellement désactivé.',
      };
    }
    const storedSecret = matched.passwordHash || matched.password;
    if (!storedSecret || !(await verifyPassword(password, storedSecret))) {
      return {
        ok: false,
        error: 'Mot de passe incorrect pour ce profil.',
      };
    }
    completeLoginForUser(matched);
    return { ok: true };
  };

  const logout = () => {
    setIsAuthenticated(false);
    auth.logout();
  };

  // Enforce idle session timeout from organization.loginSettings.sessionTimeoutMinutes
  useEffect(() => {
    if (!isAuthenticated) return;
    const timeoutMinutes = organization.loginSettings?.sessionTimeoutMinutes || 480;
    const timeoutMs = timeoutMinutes * 60 * 1000;
    let lastActivityAt = Date.now();

    const markActivity = () => {
      lastActivityAt = Date.now();
    };

    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((evt) => window.addEventListener(evt, markActivity, { passive: true }));

    const interval = window.setInterval(() => {
      if (Date.now() - lastActivityAt >= timeoutMs) {
        setIsAuthenticated(false);
        auth.logout();
      }
    }, 30_000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, markActivity));
      window.clearInterval(interval);
    };
  }, [isAuthenticated, organization.loginSettings?.sessionTimeoutMinutes]);

  // Boutique CRUD
  const addBoutique = (data: Omit<Boutique, 'id'>): Boutique => {
    const newB: Boutique = {
      ...data,
      id: `b-${Date.now()}`,
    };
    setBoutiques((prev) => [...prev, newB]);
    return newB;
  };

  const updateBoutique = (updated: Boutique) => {
    setBoutiques((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  };

  const deleteBoutique = (id: string): { ok: boolean; error?: string } => {
    if (boutiques.length <= 1) {
      return { ok: false, error: 'Impossible de supprimer la dernière boutique active.' };
    }
    setBoutiques((prev) => prev.filter((b) => b.id !== id));
    if (selectedBoutiqueId === id) {
      const remaining = boutiques.find((b) => b.id !== id);
      setSelectedBoutiqueId(remaining ? remaining.id : 'all');
    }
    return { ok: true };
  };

  const getSyncAuthOrg = (): AuthOrganisation => ({
    id: organization.id,
    nom: organization.name,
    secteur: organization.sector,
    pays: organization.country,
    ville: organization.city,
    telephone: organization.phone,
    devise: organization.defaultCurrency,
  });

  // User Profile CRUD — strictly restricted to Administrateur / Directeur (DIRECTRICE)
  const addUser = async (
    data: Omit<User, 'id'>
  ): Promise<{ ok: boolean; user?: User; error?: string }> => {
    if (currentUser.role !== 'DIRECTRICE') {
      return {
        ok: false,
        error: 'Seul l’Administrateur / Directeur peut ajouter des utilisateurs.',
      };
    }
    const normalizedEmail = data.email.trim().toLowerCase();
    if (!normalizedEmail || !data.name.trim()) {
      return { ok: false, error: 'Le nom complet et l’adresse e-mail sont obligatoires.' };
    }
    const rawUsername =
      data.username !== undefined && data.username.trim() !== ''
        ? data.username.trim().toLowerCase()
        : sanitizeUsername(normalizedEmail.split('@')[0]) || `user.${Date.now().toString().slice(-4)}`;
    const usernameErr = validateUsername(rawUsername);
    if (usernameErr) {
      return { ok: false, error: usernameErr };
    }
    if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return { ok: false, error: 'Un utilisateur existe déjà avec cette adresse e-mail.' };
    }
    if (
      users.some(
        (u) => (u.username || sanitizeUsername(u.email.split('@')[0])).toLowerCase() === rawUsername
      )
    ) {
      return { ok: false, error: `Le nom d’utilisateur « ${rawUsername} » est déjà utilisé.` };
    }

    const plainPassword = (data.password || '').trim();
    if (!data.passwordHash && plainPassword.length < 6) {
      return { ok: false, error: 'Veuillez définir un mot de passe d’au moins 6 caractères.' };
    }
    const passwordHash = data.passwordHash || (await hashPassword(plainPassword));

    const { password: _discardPlain, ...restData } = data;
    const newUser: User = {
      ...restData,
      username: rawUsername,
      email: normalizedEmail,
      name: data.name.trim(),
      passwordHash,
      id: `u-${Date.now()}`,
    };
    setUsers((prev) => [...prev, newUser]);
    syncUserInDemoDirectory(getSyncAuthOrg(), newUser);
    appendAuditLogs([
      {
        actionType: 'USER_ROLE_ACCESS',
        severity: 'WARNING',
        targetLabel: newUser.name,
        summary: `Création du profil utilisateur ${newUser.name} (${newUser.role})`,
        boutiqueId: newUser.boutiqueId === 'all' ? undefined : newUser.boutiqueId,
        boutiqueName:
          newUser.boutiqueId === 'all'
            ? 'Tout le réseau'
            : boutiques.find((b) => b.id === newUser.boutiqueId)?.name,
        afterValue: `@${newUser.username} · ${newUser.role} · ${newUser.email}`,
      },
    ]);
    return { ok: true, user: newUser };
  };

  const updateUser = async (updated: User): Promise<{ ok: boolean; error?: string }> => {
    const isAdmin = currentUser.role === 'DIRECTRICE';
    const isSelfUpdate = updated.id === currentUser.id;
    if (!isAdmin && !isSelfUpdate) {
      return {
        ok: false,
        error: 'Seul l’Administrateur / Directeur peut modifier les autres profils utilisateurs.',
      };
    }
    const existing = users.find((u) => u.id === updated.id);
    if (!existing) {
      return { ok: false, error: 'Utilisateur introuvable.' };
    }
    const normalizedEmail = updated.email.trim().toLowerCase();
    if (!normalizedEmail) {
      return { ok: false, error: 'L’adresse e-mail est obligatoire.' };
    }
    if (users.some((u) => u.id !== updated.id && u.email.toLowerCase() === normalizedEmail)) {
      return { ok: false, error: 'Cette adresse e-mail est déjà utilisée par un autre profil.' };
    }

    const fallbackUsername =
      existing.username || sanitizeUsername(normalizedEmail.split('@')[0]) || `user.${existing.id.slice(-4)}`;
    const normalizedUsername =
      updated.username !== undefined && updated.username.trim() !== ''
        ? updated.username.trim().toLowerCase()
        : fallbackUsername;
    const usernameErr = validateUsername(normalizedUsername);
    if (usernameErr) {
      return { ok: false, error: usernameErr };
    }
    if (
      users.some(
        (u) =>
          u.id !== updated.id &&
          (u.username || sanitizeUsername(u.email.split('@')[0])).toLowerCase() ===
            normalizedUsername
      )
    ) {
      return {
        ok: false,
        error: `Le nom d’utilisateur « ${normalizedUsername} » est déjà attribué à un autre compte.`,
      };
    }

    const newPlainPassword = (updated.password || '').trim();
    if (newPlainPassword && newPlainPassword.length < 6) {
      return { ok: false, error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' };
    }

    const resolvedPasswordHash = newPlainPassword
      ? await hashPassword(newPlainPassword)
      : updated.passwordHash || existing.passwordHash;

    const { password: _discardPlain, ...restUpdated } = updated;

    // Non-admins editing their own profile cannot escalate their role or activation state
    const safeUpdated: User = isAdmin
      ? {
          ...restUpdated,
          username: normalizedUsername,
          email: normalizedEmail,
          passwordHash: resolvedPasswordHash,
        }
      : {
          ...restUpdated,
          username: normalizedUsername,
          email: normalizedEmail,
          passwordHash: resolvedPasswordHash,
          role: existing.role,
          boutiqueId: existing.boutiqueId,
          isActive: existing.isActive,
        };
    setUsers((prev) => prev.map((u) => (u.id === safeUpdated.id ? safeUpdated : u)));
    syncUserInDemoDirectory(getSyncAuthOrg(), safeUpdated);

    const roleChanged = existing.role !== safeUpdated.role;
    const siteChanged = existing.boutiqueId !== safeUpdated.boutiqueId;
    const pinChanged = existing.pinCode !== safeUpdated.pinCode;
    const usernameChanged = (existing.username || '') !== (safeUpdated.username || '');
    const passwordChanged = Boolean(newPlainPassword);
    if (roleChanged || siteChanged || pinChanged || usernameChanged || passwordChanged) {
      appendAuditLogs([
        {
          actionType: 'USER_ROLE_ACCESS',
          severity: roleChanged || passwordChanged ? 'CRITICAL' : 'WARNING',
          targetLabel: safeUpdated.name,
          summary: roleChanged
            ? `Changement de rôle pour ${safeUpdated.name}`
            : passwordChanged || usernameChanged
            ? `Mise à jour des identifiants de connexion (@${safeUpdated.username}) pour ${safeUpdated.name}`
            : siteChanged
            ? `Changement d'affectation boutique pour ${safeUpdated.name}`
            : `Modification du code PIN caisse pour ${safeUpdated.name}`,
          beforeValue: `${existing.username ? `@${existing.username} · ` : ''}${existing.role}`,
          afterValue: `@${safeUpdated.username} · ${safeUpdated.role}`,
        },
      ]);
    }
    return { ok: true };
  };

  const toggleUserActive = (id: string): { ok: boolean; error?: string } => {
    if (currentUser.role !== 'DIRECTRICE') {
      return {
        ok: false,
        error: 'Seul l’Administrateur / Directeur peut activer ou suspendre un utilisateur.',
      };
    }
    if (id === currentUser.id) {
      return { ok: false, error: 'Vous ne pouvez pas suspendre votre propre compte.' };
    }
    const target = users.find((u) => u.id === id);
    if (!target) {
      return { ok: false, error: 'Utilisateur introuvable.' };
    }
    const toggled = { ...target, isActive: !target.isActive };
    setUsers((prev) => prev.map((u) => (u.id === id ? toggled : u)));
    syncUserInDemoDirectory(getSyncAuthOrg(), toggled);
    appendAuditLogs([
      {
        actionType: 'USER_ROLE_ACCESS',
        severity: toggled.isActive ? 'WARNING' : 'CRITICAL',
        targetLabel: target.name,
        summary: toggled.isActive
          ? `Réactivation du compte de ${target.name}`
          : `Suspension d'accès pour ${target.name}`,
        beforeValue: target.isActive ? 'Actif' : 'Suspendu',
        afterValue: toggled.isActive ? 'Actif' : 'Suspendu',
      },
    ]);
    return { ok: true };
  };

  const deleteUser = (id: string): { ok: boolean; error?: string } => {
    if (currentUser.role !== 'DIRECTRICE') {
      return {
        ok: false,
        error: 'Seul l’Administrateur / Directeur peut supprimer un utilisateur.',
      };
    }
    if (id === currentUser.id) {
      return { ok: false, error: 'Vous ne pouvez pas supprimer votre propre profil connecté.' };
    }
    if (users.length <= 1) {
      return { ok: false, error: 'Il doit rester au moins un utilisateur dans l’organisation.' };
    }
    const target = users.find((u) => u.id === id);
    setUsers((prev) => prev.filter((u) => u.id !== id));
    removeUserFromDemoDirectory(id);
    if (target) {
      appendAuditLogs([
        {
          actionType: 'USER_ROLE_ACCESS',
          severity: 'CRITICAL',
          targetLabel: target.name,
          summary: `Suppression du profil utilisateur ${target.name} (${target.role})`,
          beforeValue: `${target.role} · ${target.email}`,
          afterValue: 'Supprimé',
        },
      ]);
    }
    return { ok: true };
  };

  // Currency Converter & Formatter
  const formatMoney = (amountInXOF: number): string => {
    const rounded = Math.round(amountInXOF);
    switch (currency) {
      case 'EUR': {
        const eur = amountInXOF / 655.957;
        return `${eur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
      }
      case 'USD': {
        const usd = amountInXOF / 600;
        return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      }
      case 'GNF': {
        const gnf = amountInXOF * 14.5;
        return `${Math.round(gnf).toLocaleString('fr-FR')} GNF`;
      }
      case 'XAF':
      case 'XOF':
      default:
        return `${rounded.toLocaleString('fr-FR')} FCFA`;
    }
  };

  const getProductStockInBoutique = (productId: string, boutiqueId: string): number => {
    const p = products.find((prod) => prod.id === productId);
    if (!p) return 0;
    if (boutiqueId === 'all') {
      return p.stocks.reduce((acc, curr) => acc + curr.quantity, 0);
    }
    const item = p.stocks.find((s) => s.boutiqueId === boutiqueId);
    return item ? item.quantity : 0;
  };

  const productCategories: ProductCategory[] = React.useMemo(() => {
    const base =
      organization.productCategories !== undefined
        ? organization.productCategories
        : DEFAULT_PRODUCT_CATEGORIES;
    const seen = new Set<string>();
    const list: string[] = [];
    for (const raw of base) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(trimmed);
    }
    return list;
  }, [organization.productCategories]);

  const addProductCategory = (name: string): { ok: boolean; error?: string } => {
    const trimmed = name.trim();
    if (!trimmed) {
      return { ok: false, error: 'Saisissez un nom de catégorie valide.' };
    }
    if (trimmed.length > 80) {
      return { ok: false, error: 'Le nom de la catégorie ne doit pas dépasser 80 caractères.' };
    }
    const exists = productCategories.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      return { ok: false, error: `La catégorie « ${trimmed} » existe déjà.` };
    }
    setOrganization((prev) => ({
      ...prev,
      productCategories: [...productCategories, trimmed],
    }));
    return { ok: true };
  };

  const renameProductCategory = (
    oldName: string,
    newName: string
  ): { ok: boolean; error?: string } => {
    const trimmed = newName.trim();
    if (!trimmed) {
      return { ok: false, error: 'Le nouveau nom de catégorie ne peut pas être vide.' };
    }
    if (trimmed.length > 80) {
      return { ok: false, error: 'Le nom de la catégorie ne doit pas dépasser 80 caractères.' };
    }
    const duplicate = productCategories.some(
      (c) => c !== oldName && c.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: `La catégorie « ${trimmed} » existe déjà.` };
    }
    setOrganization((prev) => ({
      ...prev,
      productCategories: productCategories.map((c) => (c === oldName ? trimmed : c)),
    }));
    setProducts((prev) =>
      prev.map((p) => (p.category === oldName ? { ...p, category: trimmed } : p))
    );
    return { ok: true };
  };

  const deleteProductCategory = (name: string): { ok: boolean; error?: string } => {
    const usedCount = products.filter((p) => p.category === name).length;
    if (usedCount > 0) {
      return {
        ok: false,
        error: `Impossible de supprimer « ${name} » : ${usedCount} produit(s) utilisent cette catégorie.`,
      };
    }
    setOrganization((prev) => ({
      ...prev,
      productCategories: productCategories.filter((c) => c !== name),
    }));
    if (firebaseUser && (typeof navigator === 'undefined' || navigator.onLine)) {
      const ownerId = sanitizeFirestoreId(firebaseUser.uid, 'owner');
      const workspaceId = sanitizeFirestoreId(organization.id || `ws_${ownerId}`, 'ws');
      const catId = `cat_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
      void softDeleteEntityInFirestore({
        uid: ownerId,
        workspaceId,
        subcollection: 'categories',
        entityId: catId,
      }).catch(() => undefined);
    }
    return { ok: true };
  };

  // Product CRUD (création strictement manuelle uniquement)
  const addProduct = (data: Omit<Product, 'id'>): Product | null => {
    const cleanName = data.name?.trim();
    const cleanCategory = data.category?.trim();
    if (!cleanName || !cleanCategory) {
      return null;
    }
    if (!subscription.consumeOperation('PRODUCT_CREATE')) {
      return null;
    }
    const resolvedReference =
      data.reference?.trim() || generateNextProductReference(products);
    const newProduct: Product = {
      ...data,
      name: cleanName,
      category: cleanCategory,
      reference: resolvedReference,
      id: generateClientUuid(),
    };
    setProducts((prev) => [newProduct, ...prev]);

    const nowIso = new Date().toISOString();
    const initMovements: StockMovement[] = (data.stocks || [])
      .filter((s) => s.quantity > 0)
      .map((s, idx) => {
        const bName = boutiques.find((b) => b.id === s.boutiqueId)?.name;
        return {
          id: `mov-init-${Date.now()}-${idx}`,
          productId: newProduct.id,
          productName: newProduct.name,
          productReference: newProduct.reference,
          sku: newProduct.sku,
          boutiqueId: s.boutiqueId,
          boutiqueName: bName,
          direction: 'ENTREE',
          type: 'ENTREE_STOCK',
          quantity: s.quantity,
          previousStock: 0,
          newStock: s.quantity,
          unitCost: newProduct.purchasePrice,
          date: nowIso,
          reference: `INIT-${newProduct.reference || newProduct.sku}`,
          reason: 'Stock initial à la création du produit',
          userName: currentUser.name,
        };
      });
    if (initMovements.length > 0) {
      setStockMovements((prev) => [...initMovements, ...prev]);
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      void enqueueSyncOperation('produits', 'CREATE', newProduct.id, newProduct);
    }
    return newProduct;
  };

  const updateProduct = (updated: Product) => {
    const existing = products.find((p) => p.id === updated.id);
    setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (existing) {
      const sellingChanged = existing.sellingPrice !== updated.sellingPrice;
      const purchaseChanged = existing.purchasePrice !== updated.purchasePrice;
      if (sellingChanged || purchaseChanged) {
        const refTag = updated.reference || updated.sku;
        const loweredSelling = updated.sellingPrice < existing.sellingPrice;
        appendAuditLogs([
          {
            actionType: 'PRICE_CHANGE',
            severity: loweredSelling ? 'CRITICAL' : 'WARNING',
            targetLabel: `[${refTag}] ${updated.name}`,
            summary: sellingChanged
              ? `Modification du prix de vente sur ${updated.name}`
              : `Modification du coût d'achat sur ${updated.name}`,
            beforeValue: `PA ${formatMoney(existing.purchasePrice)} · PV ${formatMoney(existing.sellingPrice)}`,
            afterValue: `PA ${formatMoney(updated.purchasePrice)} · PV ${formatMoney(updated.sellingPrice)}`,
            financialImpact: updated.sellingPrice - existing.sellingPrice,
          },
        ]);
      }
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      void enqueueSyncOperation('produits', 'UPDATE', updated.id, updated);
    }
  };

  const deleteProduct = (id: string) => {
    const target = products.find((p) => p.id === id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
    if (firebaseUser && (typeof navigator === 'undefined' || navigator.onLine)) {
      const ownerId = sanitizeFirestoreId(firebaseUser.uid, 'owner');
      const workspaceId = sanitizeFirestoreId(organization.id || `ws_${ownerId}`, 'ws');
      void softDeleteEntityInFirestore({
        uid: ownerId,
        workspaceId,
        subcollection: 'products',
        entityId: id,
      }).catch(() => undefined);
    }
    if (target) {
      const totalQty = target.stocks.reduce((sum, s) => sum + s.quantity, 0);
      appendAuditLogs([
        {
          actionType: 'PRODUCT_DELETE',
          severity: 'CRITICAL',
          targetLabel: `[${target.reference || target.sku}] ${target.name}`,
          summary: `Suppression de la fiche produit "${target.name}" (${totalQty} ${target.unit} en stock)`,
          beforeValue: `${totalQty} ${target.unit} · PV ${formatMoney(target.sellingPrice)}`,
          afterValue: 'Supprimé',
          financialImpact: -(totalQty * target.purchasePrice),
        },
      ]);
    }
  };

  // Stock Adjustment / Entry / Exit / Reception / Loss
  const recordStockAdjustment = (data: {
    productId: string;
    boutiqueId: string;
    type: 'ENTREE_STOCK' | 'SORTIE_STOCK' | 'RECEPTION_FOURNISSEUR' | 'CASSE_PERTE' | 'AJUSTEMENT_INVENTAIRE';
    quantity: number;
    unitCost?: number;
    reference: string;
    reason?: string;
  }): boolean => {
    const prod = products.find((p) => p.id === data.productId);
    if (!prod) return false;

    const currentQty = getProductStockInBoutique(data.productId, data.boutiqueId);
    const isEntry = data.type === 'RECEPTION_FOURNISSEUR' || data.type === 'ENTREE_STOCK';
    const isExit = data.type === 'CASSE_PERTE' || data.type === 'SORTIE_STOCK';

    if (isExit && !organization.allowNegativeStock && data.quantity > currentQty) {
      return false;
    }

    if (!subscription.consumeOperation('STOCK_ADJUSTMENT')) {
      return false;
    }

    const nextQty = isEntry
      ? currentQty + data.quantity
      : isExit
      ? organization.allowNegativeStock
        ? currentQty - data.quantity
        : Math.max(0, currentQty - data.quantity)
      : Math.max(0, data.quantity);

    const signedDelta = nextQty - currentQty;
    const boutiqueName = boutiques.find((b) => b.id === data.boutiqueId)?.name;

    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== data.productId) return p;

        let newPurchasePrice = p.purchasePrice;
        if (isEntry && data.unitCost && data.unitCost > 0) {
          const currentTotalStock = p.stocks.reduce((sum, s) => sum + s.quantity, 0);
          const currentValuation = currentTotalStock * p.purchasePrice;
          const incomingValuation = data.quantity * data.unitCost;
          const totalNewStock = currentTotalStock + data.quantity;
          newPurchasePrice =
            totalNewStock > 0
              ? Math.round((currentValuation + incomingValuation) / totalNewStock)
              : data.unitCost;
        }

        const hasBoutique = p.stocks.some((s) => s.boutiqueId === data.boutiqueId);
        const newStocks = hasBoutique
          ? p.stocks.map((s) =>
              s.boutiqueId === data.boutiqueId ? { ...s, quantity: nextQty } : s
            )
          : [...p.stocks, { boutiqueId: data.boutiqueId, quantity: nextQty }];

        return {
          ...p,
          purchasePrice: newPurchasePrice,
          stocks: newStocks,
        };
      })
    );

    const movement: StockMovement = {
      id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: data.productId,
      productName: prod.name,
      productReference: prod.reference,
      sku: prod.sku,
      boutiqueId: data.boutiqueId,
      boutiqueName,
      direction: signedDelta >= 0 ? 'ENTREE' : 'SORTIE',
      type: data.type,
      quantity: signedDelta,
      previousStock: currentQty,
      newStock: nextQty,
      unitCost: data.unitCost || prod.purchasePrice,
      date: new Date().toISOString(),
      reference: data.reference || 'AJUST-MANUEL',
      reason: data.reason?.trim() || undefined,
      userName: currentUser.name,
    };
    setStockMovements((prev) => [movement, ...prev]);
    appendAuditLogs([
      {
        actionType: 'STOCK_ADJUSTMENT',
        severity:
          data.type === 'CASSE_PERTE'
            ? 'CRITICAL'
            : data.type === 'SORTIE_STOCK' || data.type === 'AJUSTEMENT_INVENTAIRE'
            ? 'WARNING'
            : 'INFO',
        targetLabel: `[${prod.reference || prod.sku}] ${prod.name}`,
        summary: `Ajustement de stock (${data.type.replace(/_/g, ' ').toLowerCase()}) · ${prod.name}`,
        boutiqueId: data.boutiqueId,
        boutiqueName,
        beforeValue: `${currentQty} ${prod.unit}`,
        afterValue: `${nextQty} ${prod.unit} (${signedDelta >= 0 ? `+${signedDelta}` : signedDelta})`,
        financialImpact: signedDelta * (data.unitCost || prod.purchasePrice),
        reason: data.reason?.trim() || data.reference || undefined,
      },
    ]);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      void enqueueSyncOperation('stocks', 'UPDATE', data.productId, movement);
    }
    return true;
  };

  // Multi-line Bordereau (Entrée ou Sortie)
  const recordStockBordereau: AppContextType['recordStockBordereau'] = (data) => {
    const validLines = data.lines.filter((l) => l.productId && l.quantity > 0);
    if (validLines.length === 0) {
      return { ok: false, error: 'Ajoutez au moins une ligne avec une quantité positive.' };
    }

    const isEntry = data.type === 'ENTREE_STOCK' || data.type === 'RECEPTION_FOURNISSEUR';
    const isExit = data.type === 'SORTIE_STOCK' || data.type === 'CASSE_PERTE';

    // Validate stock availability per product across all lines
    if (isExit && !organization.allowNegativeStock) {
      const requestedByProd: Record<string, number> = {};
      for (const line of validLines) {
        requestedByProd[line.productId] = (requestedByProd[line.productId] || 0) + line.quantity;
      }
      for (const [prodId, reqQty] of Object.entries(requestedByProd)) {
        const prod = products.find((p) => p.id === prodId);
        const avail = getProductStockInBoutique(prodId, data.boutiqueId);
        if (reqQty > avail) {
          return {
            ok: false,
            error: `Stock insuffisant pour "${prod?.name || prodId}" (${avail} ${prod?.unit || ''} disponible(s), ${reqQty} demandé(s)).`,
          };
        }
      }
    }

    if (!subscription.consumeOperation('STOCK_ADJUSTMENT')) {
      return {
        ok: false,
        error: 'Quota d’opérations gratuites atteint. Activez votre abonnement pour continuer.',
      };
    }

    const nowIso = data.date ? new Date(data.date).toISOString() : new Date().toISOString();
    const boutiqueName = boutiques.find((b) => b.id === data.boutiqueId)?.name;

    // Build sequential stock before/after per line and compute aggregated updates
    const runningStock: Record<string, number> = {};
    const qtyDeltaByProd: Record<string, number> = {};
    const entryValuationByProd: Record<string, { qty: number; val: number }> = {};
    const newMovements: StockMovement[] = [];

    validLines.forEach((line, idx) => {
      const prod = products.find((p) => p.id === line.productId);
      if (!prod) return;

      const before =
        runningStock[line.productId] !== undefined
          ? runningStock[line.productId]
          : getProductStockInBoutique(line.productId, data.boutiqueId);

      const next = isEntry
        ? before + line.quantity
        : organization.allowNegativeStock
        ? before - line.quantity
        : Math.max(0, before - line.quantity);

      runningStock[line.productId] = next;
      const delta = next - before;
      qtyDeltaByProd[line.productId] = (qtyDeltaByProd[line.productId] || 0) + delta;

      const effectiveCost =
        isEntry && line.unitCost !== undefined && line.unitCost >= 0
          ? line.unitCost
          : prod.purchasePrice;

      if (isEntry && effectiveCost > 0) {
        const prevEntry = entryValuationByProd[line.productId] || { qty: 0, val: 0 };
        entryValuationByProd[line.productId] = {
          qty: prevEntry.qty + line.quantity,
          val: prevEntry.val + line.quantity * effectiveCost,
        };
      }

      newMovements.push({
        id: `mov-brd-${Date.now()}-${idx}`,
        productId: prod.id,
        productName: prod.name,
        productReference: prod.reference,
        sku: prod.sku,
        boutiqueId: data.boutiqueId,
        boutiqueName,
        direction: isEntry ? 'ENTREE' : 'SORTIE',
        type: data.type,
        quantity: delta,
        previousStock: before,
        newStock: next,
        unitCost: effectiveCost,
        date: nowIso,
        reference: data.reference.trim() || (isEntry ? 'BE-MANUEL' : 'BS-MANUEL'),
        reason: data.reason?.trim() || undefined,
        userName: currentUser.name,
      });
    });

    setProducts((prev) =>
      prev.map((p) => {
        if (qtyDeltaByProd[p.id] === undefined && runningStock[p.id] === undefined) return p;

        let newPurchasePrice = p.purchasePrice;
        const entryAgg = entryValuationByProd[p.id];
        if (isEntry && entryAgg && entryAgg.qty > 0) {
          const currentTotalStock = p.stocks.reduce((sum, s) => sum + s.quantity, 0);
          const currentValuation = currentTotalStock * p.purchasePrice;
          const totalNewStock = currentTotalStock + entryAgg.qty;
          newPurchasePrice =
            totalNewStock > 0
              ? Math.round((currentValuation + entryAgg.val) / totalNewStock)
              : p.purchasePrice;
        }

        const finalBoutiqueQty = runningStock[p.id];
        const hasBoutique = p.stocks.some((s) => s.boutiqueId === data.boutiqueId);
        const newStocks = hasBoutique
          ? p.stocks.map((s) =>
              s.boutiqueId === data.boutiqueId ? { ...s, quantity: finalBoutiqueQty } : s
            )
          : [...p.stocks, { boutiqueId: data.boutiqueId, quantity: finalBoutiqueQty }];

        return {
          ...p,
          purchasePrice: newPurchasePrice,
          stocks: newStocks,
        };
      })
    );

    if (newMovements.length > 0) {
      setStockMovements((prev) => [...newMovements, ...prev]);
      appendAuditLogs(
        newMovements.map((m) => ({
          actionType: 'STOCK_ADJUSTMENT' as const,
          severity:
            data.type === 'CASSE_PERTE'
              ? ('CRITICAL' as const)
              : isExit
              ? ('WARNING' as const)
              : ('INFO' as const),
          targetLabel: `[${m.productReference || m.sku || m.productId}] ${m.productName}`,
          summary: `Bordereau ${m.reference} (${isEntry ? 'Entrée' : 'Sortie'}) · ${m.productName}`,
          boutiqueId: m.boutiqueId,
          boutiqueName: m.boutiqueName,
          beforeValue: `${m.previousStock ?? 0}`,
          afterValue: `${m.newStock ?? 0} (${m.quantity >= 0 ? `+${m.quantity}` : m.quantity})`,
          financialImpact: m.quantity * m.unitCost,
          reason: data.reason?.trim() || undefined,
        }))
      );
    }

    return { ok: true, movements: newMovements };
  };

  // Physical inventory session with full modification history & optional price regularization
  const recordInventorySession = (data: {
    boutiqueId: string;
    countedMap: Record<string, number>;
    priceMap?: Record<string, { purchasePrice: number; sellingPrice: number }>;
    notes?: string;
  }): InventorySession | null => {
    if (!subscription.consumeOperation('INVENTORY_COUNT')) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const seq = inventoryHistory.length + 1;
    const reference = `INV-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    const boutiqueName =
      boutiques.find((b) => b.id === data.boutiqueId)?.name || 'Boutique';

    let totalTheoreticalUnits = 0;
    let totalCountedUnits = 0;
    let netUnitVariance = 0;
    let netFinancialImpact = 0;
    let priceModifiedCount = 0;

    const changes: InventoryItemChange[] = [];
    const newMovements: StockMovement[] = [];
    const countedSnapshot: Record<string, number> = {};
    const theoreticalSnapshot: Record<string, number> = {};
    const priceSnapshot: Record<string, { purchasePrice: number; sellingPrice: number }> = {};
    const priceAuditLogs: Omit<AuditLogEntry, 'id' | 'timestamp' | 'actorId' | 'actorName' | 'actorRole'>[] = [];

    products.forEach((p, idx) => {
      const theo = getProductStockInBoutique(p.id, data.boutiqueId);
      const counted = Math.max(0, data.countedMap[p.id] ?? theo);
      const delta = counted - theo;

      const submittedPrice = data.priceMap?.[p.id];
      const nextPurchasePrice = submittedPrice
        ? Math.max(0, Math.round(submittedPrice.purchasePrice))
        : p.purchasePrice;
      const nextSellingPrice = submittedPrice
        ? Math.max(0, Math.round(submittedPrice.sellingPrice))
        : p.sellingPrice;
      const purchaseChanged = nextPurchasePrice !== p.purchasePrice;
      const sellingChanged = nextSellingPrice !== p.sellingPrice;
      const priceChanged = purchaseChanged || sellingChanged;

      const financialImpact = delta * nextPurchasePrice;

      countedSnapshot[p.id] = counted;
      theoreticalSnapshot[p.id] = theo;
      priceSnapshot[p.id] = {
        purchasePrice: nextPurchasePrice,
        sellingPrice: nextSellingPrice,
      };

      totalTheoreticalUnits += theo;
      totalCountedUnits += counted;
      netUnitVariance += delta;
      netFinancialImpact += financialImpact;

      if (priceChanged) {
        priceModifiedCount++;
      }

      if (delta !== 0 || priceChanged) {
        const reasonParts: string[] = [];
        if (delta !== 0) {
          reasonParts.push(
            `Régularisation inventaire physique (${delta > 0 ? `+${delta}` : delta} ${p.unit})`
          );
        }
        if (priceChanged) {
          const priceDetails: string[] = [];
          if (purchaseChanged) {
            priceDetails.push(`PA ${formatMoney(p.purchasePrice)} → ${formatMoney(nextPurchasePrice)}`);
          }
          if (sellingChanged) {
            priceDetails.push(`PV ${formatMoney(p.sellingPrice)} → ${formatMoney(nextSellingPrice)}`);
          }
          reasonParts.push(`Prix mis à jour (${priceDetails.join(' · ')})`);
        }
        const reason = reasonParts.join(' · ');

        changes.push({
          productId: p.id,
          productName: p.name,
          productReference: p.reference,
          sku: p.sku,
          unit: p.unit,
          previousQuantity: theo,
          countedQuantity: counted,
          delta,
          unitCost: nextPurchasePrice,
          financialImpact,
          ...(priceChanged
            ? {
                previousPurchasePrice: p.purchasePrice,
                newPurchasePrice: nextPurchasePrice,
                previousSellingPrice: p.sellingPrice,
                newSellingPrice: nextSellingPrice,
              }
            : {}),
          reason,
        });

        if (delta !== 0) {
          newMovements.push({
            id: `mov-inv-${Date.now()}-${idx}`,
            productId: p.id,
            productName: p.name,
            productReference: p.reference,
            sku: p.sku,
            boutiqueId: data.boutiqueId,
            boutiqueName,
            direction: delta >= 0 ? 'ENTREE' : 'SORTIE',
            type: 'AJUSTEMENT_INVENTAIRE',
            quantity: delta,
            previousStock: theo,
            newStock: counted,
            unitCost: nextPurchasePrice,
            date: nowIso,
            reference,
            reason: data.notes?.trim() ? `${reason} · ${data.notes.trim()}` : reason,
            userName: currentUser.name,
          });
        }

        if (priceChanged) {
          const refTag = p.reference || p.sku;
          priceAuditLogs.push({
            actionType: 'PRICE_CHANGE',
            severity: nextSellingPrice < p.sellingPrice ? 'CRITICAL' : 'WARNING',
            targetLabel: `[${refTag}] ${p.name}`,
            summary: `Modification tarifaire lors de l'inventaire ${reference} sur ${p.name}`,
            boutiqueId: data.boutiqueId,
            boutiqueName,
            beforeValue: `PA ${formatMoney(p.purchasePrice)} · PV ${formatMoney(p.sellingPrice)}`,
            afterValue: `PA ${formatMoney(nextPurchasePrice)} · PV ${formatMoney(nextSellingPrice)}`,
            financialImpact: nextSellingPrice - p.sellingPrice,
            reason: data.notes?.trim() || `Régularisation ${reference}`,
          });
        }
      }
    });

    if (changes.length > 0) {
      setProducts((prev) =>
        prev.map((p) => {
          const change = changes.find((c) => c.productId === p.id);
          if (!change) return p;
          let nextStocks = p.stocks;
          if (change.delta !== 0) {
            const hasBoutique = p.stocks.some((s) => s.boutiqueId === data.boutiqueId);
            nextStocks = hasBoutique
              ? p.stocks.map((s) =>
                  s.boutiqueId === data.boutiqueId
                    ? { ...s, quantity: change.countedQuantity }
                    : s
                )
              : [...p.stocks, { boutiqueId: data.boutiqueId, quantity: change.countedQuantity }];
          }
          return {
            ...p,
            purchasePrice: change.newPurchasePrice ?? p.purchasePrice,
            sellingPrice: change.newSellingPrice ?? p.sellingPrice,
            stocks: nextStocks,
          };
        })
      );
      if (newMovements.length > 0) {
        setStockMovements((prev) => [...newMovements, ...prev]);
      }
    }

    const session: InventorySession = {
      id: `inv-${Date.now()}`,
      reference,
      boutiqueId: data.boutiqueId,
      boutiqueName,
      date: nowIso,
      performedBy: currentUser.name,
      notes: data.notes?.trim() || undefined,
      totalProductsChecked: products.length,
      modifiedCount: changes.length,
      priceModifiedCount,
      totalTheoreticalUnits,
      totalCountedUnits,
      netUnitVariance,
      netFinancialImpact,
      changes,
      countedSnapshot,
      theoreticalSnapshot,
      priceSnapshot,
    };

    setInventoryHistory((prev) => [session, ...prev]);
    appendAuditLogs([
      {
        actionType: 'INVENTORY_REGULARIZATION',
        severity: changes.length > 0 ? 'WARNING' : 'INFO',
        targetLabel: reference,
        summary: `Régularisation d'inventaire physique (${changes.length} produit(s) ajusté(s)${
          priceModifiedCount > 0 ? `, dont ${priceModifiedCount} tarif(s) mis à jour` : ''
        })`,
        boutiqueId: data.boutiqueId,
        boutiqueName,
        beforeValue: `${totalTheoreticalUnits} u. théoriques`,
        afterValue: `${totalCountedUnits} u. comptées (${netUnitVariance >= 0 ? `+${netUnitVariance}` : netUnitVariance} u.)`,
        financialImpact: netFinancialImpact,
        reason: data.notes?.trim() || undefined,
      },
      ...priceAuditLogs,
    ]);
    return session;
  };

  // Modify/rectify an already regularized inventory session and adjust stock/prices by the incremental difference
  const updateInventorySession = (data: {
    sessionId: string;
    countedMap: Record<string, number>;
    priceMap?: Record<string, { purchasePrice: number; sellingPrice: number }>;
    notes?: string;
    modificationReason?: string;
  }): InventorySession | null => {
    const existing = inventoryHistory.find((s) => s.id === data.sessionId);
    if (!existing) return null;

    const nowIso = new Date().toISOString();
    const boutiqueId = existing.boutiqueId;
    const boutiqueName =
      boutiques.find((b) => b.id === boutiqueId)?.name || existing.boutiqueName;

    let totalTheoreticalUnits = 0;
    let totalCountedUnits = 0;
    let netUnitVariance = 0;
    let netFinancialImpact = 0;
    let priceModifiedCount = 0;

    const updatedChanges: InventoryItemChange[] = [];
    const newMovements: StockMovement[] = [];
    const modChanges: InventoryModificationItem[] = [];
    const stockUpdates = new Map<string, number>();
    const priceUpdates = new Map<string, { purchasePrice: number; sellingPrice: number }>();
    const countedSnapshot: Record<string, number> = {};
    const theoreticalSnapshot: Record<string, number> = {};
    const priceSnapshot: Record<string, { purchasePrice: number; sellingPrice: number }> = {};
    const seenProductIds = new Set<string>();
    const priceAuditLogs: Omit<AuditLogEntry, 'id' | 'timestamp' | 'actorId' | 'actorName' | 'actorRole'>[] = [];

    products.forEach((p, idx) => {
      seenProductIds.add(p.id);
      const oldChange = existing.changes.find((c) => c.productId === p.id);
      const currentStock = getProductStockInBoutique(p.id, boutiqueId);

      const baselineTheo =
        existing.theoreticalSnapshot?.[p.id] !== undefined
          ? existing.theoreticalSnapshot[p.id]
          : oldChange
          ? oldChange.previousQuantity
          : currentStock;

      const oldCounted =
        existing.countedSnapshot?.[p.id] !== undefined
          ? existing.countedSnapshot[p.id]
          : oldChange
          ? oldChange.countedQuantity
          : currentStock;

      const newCounted = Math.max(0, data.countedMap[p.id] ?? oldCounted);
      const rectificationDelta = newCounted - oldCounted;
      const totalDelta = newCounted - baselineTheo;

      const submittedPrice = data.priceMap?.[p.id];
      const nextPurchasePrice = submittedPrice
        ? Math.max(0, Math.round(submittedPrice.purchasePrice))
        : p.purchasePrice;
      const nextSellingPrice = submittedPrice
        ? Math.max(0, Math.round(submittedPrice.sellingPrice))
        : p.sellingPrice;

      const purchaseChangedNow = nextPurchasePrice !== p.purchasePrice;
      const sellingChangedNow = nextSellingPrice !== p.sellingPrice;
      const priceChangedNow = purchaseChangedNow || sellingChangedNow;

      const baselinePurchase = oldChange?.previousPurchasePrice ?? p.purchasePrice;
      const baselineSelling = oldChange?.previousSellingPrice ?? p.sellingPrice;
      const priceChangedFromBaseline =
        nextPurchasePrice !== baselinePurchase || nextSellingPrice !== baselineSelling;

      const totalFinancialImpact = totalDelta * nextPurchasePrice;

      countedSnapshot[p.id] = newCounted;
      theoreticalSnapshot[p.id] = baselineTheo;
      priceSnapshot[p.id] = {
        purchasePrice: nextPurchasePrice,
        sellingPrice: nextSellingPrice,
      };

      totalTheoreticalUnits += baselineTheo;
      totalCountedUnits += newCounted;
      netUnitVariance += totalDelta;
      netFinancialImpact += totalFinancialImpact;

      if (priceChangedFromBaseline) {
        priceModifiedCount++;
      }

      if (totalDelta !== 0 || priceChangedFromBaseline) {
        const reasonParts: string[] = [];
        if (totalDelta !== 0) {
          reasonParts.push(
            `Régularisation inventaire physique (${totalDelta > 0 ? `+${totalDelta}` : totalDelta} ${p.unit})`
          );
        }
        if (priceChangedFromBaseline) {
          const priceDetails: string[] = [];
          if (nextPurchasePrice !== baselinePurchase) {
            priceDetails.push(`PA ${formatMoney(baselinePurchase)} → ${formatMoney(nextPurchasePrice)}`);
          }
          if (nextSellingPrice !== baselineSelling) {
            priceDetails.push(`PV ${formatMoney(baselineSelling)} → ${formatMoney(nextSellingPrice)}`);
          }
          reasonParts.push(`Prix mis à jour (${priceDetails.join(' · ')})`);
        }
        const baseReason = reasonParts.join(' · ');
        const wasRectified =
          rectificationDelta !== 0 ||
          priceChangedNow ||
          Boolean(oldChange?.reason.includes('Rectifié'));

        updatedChanges.push({
          productId: p.id,
          productName: p.name,
          productReference: p.reference,
          sku: p.sku,
          unit: p.unit,
          previousQuantity: baselineTheo,
          countedQuantity: newCounted,
          delta: totalDelta,
          unitCost: nextPurchasePrice,
          financialImpact: totalFinancialImpact,
          ...(priceChangedFromBaseline
            ? {
                previousPurchasePrice: baselinePurchase,
                newPurchasePrice: nextPurchasePrice,
                previousSellingPrice: baselineSelling,
                newSellingPrice: nextSellingPrice,
              }
            : {}),
          reason: wasRectified ? `${baseReason} · Rectifié` : baseReason,
        });
      }

      if (rectificationDelta !== 0 || priceChangedNow) {
        let appliedDelta = 0;
        if (rectificationDelta !== 0) {
          const nextStock = Math.max(0, currentStock + rectificationDelta);
          appliedDelta = nextStock - currentStock;
          stockUpdates.set(p.id, nextStock);
        }

        if (priceChangedNow) {
          priceUpdates.set(p.id, {
            purchasePrice: nextPurchasePrice,
            sellingPrice: nextSellingPrice,
          });
          const refTag = p.reference || p.sku;
          priceAuditLogs.push({
            actionType: 'PRICE_CHANGE',
            severity: nextSellingPrice < p.sellingPrice ? 'CRITICAL' : 'WARNING',
            targetLabel: `[${refTag}] ${p.name}`,
            summary: `Modification tarifaire (rectification ${existing.reference}) sur ${p.name}`,
            boutiqueId,
            boutiqueName,
            beforeValue: `PA ${formatMoney(p.purchasePrice)} · PV ${formatMoney(p.sellingPrice)}`,
            afterValue: `PA ${formatMoney(nextPurchasePrice)} · PV ${formatMoney(nextSellingPrice)}`,
            financialImpact: nextSellingPrice - p.sellingPrice,
            reason: data.modificationReason?.trim() || data.notes?.trim() || `Rectification ${existing.reference}`,
          });
        }

        modChanges.push({
          productId: p.id,
          productName: p.name,
          productReference: p.reference,
          unit: p.unit,
          previousCounted: oldCounted,
          newCounted,
          deltaAdjustment: appliedDelta,
          financialImpact: appliedDelta * nextPurchasePrice,
          ...(priceChangedNow
            ? {
                previousPurchasePrice: p.purchasePrice,
                newPurchasePrice: nextPurchasePrice,
                previousSellingPrice: p.sellingPrice,
                newSellingPrice: nextSellingPrice,
              }
            : {}),
        });

        if (appliedDelta !== 0) {
          const reasonDetail = data.modificationReason?.trim()
            ? ` · ${data.modificationReason.trim()}`
            : '';
          newMovements.push({
            id: `mov-inv-mod-${Date.now()}-${idx}`,
            productId: p.id,
            productName: p.name,
            productReference: p.reference,
            sku: p.sku,
            boutiqueId,
            boutiqueName,
            direction: appliedDelta >= 0 ? 'ENTREE' : 'SORTIE',
            type: 'AJUSTEMENT_INVENTAIRE',
            quantity: appliedDelta,
            previousStock: currentStock,
            newStock: Math.max(0, currentStock + rectificationDelta),
            unitCost: nextPurchasePrice,
            date: nowIso,
            reference: `${existing.reference}-MOD`,
            reason: `Modification après régularisation (${existing.reference}) : ${oldCounted} → ${newCounted} ${p.unit}${reasonDetail}`,
            userName: currentUser.name,
          });
        }
      }
    });

    // Preserve historical change lines for any product no longer in active catalog
    existing.changes.forEach((oldC) => {
      if (seenProductIds.has(oldC.productId)) return;
      updatedChanges.push(oldC);
      totalTheoreticalUnits += oldC.previousQuantity;
      totalCountedUnits += oldC.countedQuantity;
      netUnitVariance += oldC.delta;
      netFinancialImpact += oldC.financialImpact;
      if (oldC.newPurchasePrice !== undefined || oldC.newSellingPrice !== undefined) {
        priceModifiedCount++;
      }
    });

    if (stockUpdates.size > 0 || priceUpdates.size > 0) {
      setProducts((prev) =>
        prev.map((p) => {
          const hasStockUpdate = stockUpdates.has(p.id);
          const hasPriceUpdate = priceUpdates.has(p.id);
          if (!hasStockUpdate && !hasPriceUpdate) return p;

          let nextStocks = p.stocks;
          if (hasStockUpdate) {
            const nextQty = stockUpdates.get(p.id)!;
            const hasBoutique = p.stocks.some((s) => s.boutiqueId === boutiqueId);
            nextStocks = hasBoutique
              ? p.stocks.map((s) =>
                  s.boutiqueId === boutiqueId ? { ...s, quantity: nextQty } : s
                )
              : [...p.stocks, { boutiqueId, quantity: nextQty }];
          }

          const nextPrices = priceUpdates.get(p.id);
          return {
            ...p,
            purchasePrice: nextPrices ? nextPrices.purchasePrice : p.purchasePrice,
            sellingPrice: nextPrices ? nextPrices.sellingPrice : p.sellingPrice,
            stocks: nextStocks,
          };
        })
      );
    }

    if (newMovements.length > 0) {
      setStockMovements((prev) => [...newMovements, ...prev]);
    }

    const normalizedNotes = data.notes !== undefined ? data.notes.trim() || undefined : existing.notes;
    const notesChanged = normalizedNotes !== existing.notes;
    const hasReason = Boolean(data.modificationReason?.trim());

    let nextModificationHistory = existing.modificationHistory || [];
    if (modChanges.length > 0 || notesChanged || hasReason) {
      const modEntry: InventoryModificationEntry = {
        id: `inv-mod-${Date.now()}`,
        modifiedAt: nowIso,
        modifiedBy: currentUser.name,
        reason: data.modificationReason?.trim() || (notesChanged ? 'Mise à jour des observations' : undefined),
        itemsModifiedCount: modChanges.length,
        netAdjustmentUnits: modChanges.reduce((sum, c) => sum + c.deltaAdjustment, 0),
        netAdjustmentValue: modChanges.reduce((sum, c) => sum + c.financialImpact, 0),
        changes: modChanges,
      };
      nextModificationHistory = [modEntry, ...nextModificationHistory];
    }

    const updatedSession: InventorySession = {
      ...existing,
      notes: normalizedNotes,
      totalProductsChecked: Math.max(products.length, existing.totalProductsChecked),
      modifiedCount: updatedChanges.length,
      priceModifiedCount,
      totalTheoreticalUnits,
      totalCountedUnits,
      netUnitVariance,
      netFinancialImpact,
      changes: updatedChanges,
      countedSnapshot,
      theoreticalSnapshot,
      priceSnapshot,
      lastModifiedAt: nowIso,
      lastModifiedBy: currentUser.name,
      modificationHistory: nextModificationHistory,
    };

    setInventoryHistory((prev) =>
      prev.map((s) => (s.id === existing.id ? updatedSession : s))
    );
    if (modChanges.length > 0 || notesChanged || hasReason) {
      const netRectUnits = modChanges.reduce((sum, c) => sum + c.deltaAdjustment, 0);
      const netRectVal = modChanges.reduce((sum, c) => sum + c.financialImpact, 0);
      appendAuditLogs([
        {
          actionType: 'INVENTORY_REGULARIZATION',
          severity: 'CRITICAL',
          targetLabel: `${existing.reference} (Rectification)`,
          summary: `Modification après régularisation de l'inventaire ${existing.reference} (${modChanges.length} article(s))`,
          boutiqueId,
          boutiqueName,
          beforeValue: `${existing.totalCountedUnits} u.`,
          afterValue: `${totalCountedUnits} u. (${netRectUnits >= 0 ? `+${netRectUnits}` : netRectUnits} u.)`,
          financialImpact: netRectVal,
          reason: data.modificationReason?.trim() || data.notes?.trim() || undefined,
        },
        ...priceAuditLogs,
      ]);
    }
    return updatedSession;
  };

  // Inter-boutique stock transfer
  const transferStock = (
    sourceId: string,
    destId: string,
    items: { productId: string; quantity: number }[],
    notes?: string
  ): TransferNote | null => {
    if (!subscription.consumeOperation('STOCK_TRANSFER')) {
      return null;
    }
    const nowIso = new Date().toISOString();
    const noteNumber = `TRF-${new Date().getFullYear()}-${String(transferNotes.length + 1).padStart(3, '0')}`;
    const srcName = boutiques.find((b) => b.id === sourceId)?.name || 'Source';
    const dstName = boutiques.find((b) => b.id === destId)?.name || 'Destination';
    const transferMovements: StockMovement[] = [];

    items.forEach((item, idx) => {
      const prod = products.find((pr) => pr.id === item.productId);
      if (!prod || item.quantity <= 0) return;
      const srcBefore = getProductStockInBoutique(prod.id, sourceId);
      const srcAfter = Math.max(0, srcBefore - item.quantity);
      const dstBefore = getProductStockInBoutique(prod.id, destId);
      const dstAfter = dstBefore + item.quantity;

      transferMovements.push(
        {
          id: `mov-tr-out-${Date.now()}-${idx}`,
          productId: prod.id,
          productName: prod.name,
          productReference: prod.reference,
          sku: prod.sku,
          boutiqueId: sourceId,
          boutiqueName: srcName,
          direction: 'SORTIE',
          type: 'TRANSFERT_SORTANT',
          quantity: -item.quantity,
          previousStock: srcBefore,
          newStock: srcAfter,
          unitCost: prod.purchasePrice,
          date: nowIso,
          reference: noteNumber,
          reason: `Transfert vers ${dstName}${notes ? ` · ${notes}` : ''}`,
          userName: currentUser.name,
        },
        {
          id: `mov-tr-in-${Date.now()}-${idx}`,
          productId: prod.id,
          productName: prod.name,
          productReference: prod.reference,
          sku: prod.sku,
          boutiqueId: destId,
          boutiqueName: dstName,
          direction: 'ENTREE',
          type: 'TRANSFERT_ENTRANT',
          quantity: item.quantity,
          previousStock: dstBefore,
          newStock: dstAfter,
          unitCost: prod.purchasePrice,
          date: nowIso,
          reference: noteNumber,
          reason: `Réception transfert depuis ${srcName}${notes ? ` · ${notes}` : ''}`,
          userName: currentUser.name,
        }
      );
    });

    setProducts((prev) =>
      prev.map((prod) => {
        const transferItem = items.find((i) => i.productId === prod.id);
        if (!transferItem) return prod;

        const newStocks = prod.stocks.map((s) => {
          if (s.boutiqueId === sourceId) {
            return { ...s, quantity: Math.max(0, s.quantity - transferItem.quantity) };
          }
          if (s.boutiqueId === destId) {
            return { ...s, quantity: s.quantity + transferItem.quantity };
          }
          return s;
        });

        if (!newStocks.some((s) => s.boutiqueId === destId)) {
          newStocks.push({ boutiqueId: destId, quantity: transferItem.quantity });
        }

        return { ...prod, stocks: newStocks };
      })
    );

    if (transferMovements.length > 0) {
      setStockMovements((prev) => [...transferMovements, ...prev]);
    }

    const newNote: TransferNote = {
      id: `tr-${Date.now()}`,
      transferNumber: noteNumber,
      sourceBoutiqueId: sourceId,
      destinationBoutiqueId: destId,
      date: nowIso,
      status: 'RECU',
      items: items.map((i) => {
        const p = products.find((pr) => pr.id === i.productId);
        return {
          productId: i.productId,
          productName: p ? p.name : 'Produit',
          productReference: p?.reference,
          quantity: i.quantity,
        };
      }),
      notes,
      createdBy: currentUser.name,
    };

    setTransferNotes((prev) => [newNote, ...prev]);
    appendAuditLogs([
      {
        actionType: 'STOCK_ADJUSTMENT',
        severity: 'INFO',
        targetLabel: noteNumber,
        summary: `Transfert inter-boutiques ${srcName} → ${dstName} (${items.length} réf.)`,
        boutiqueId: sourceId,
        boutiqueName: `${srcName} → ${dstName}`,
        afterValue: `${items.reduce((s, i) => s + i.quantity, 0)} u. transférées`,
        reason: notes?.trim() || undefined,
      },
    ]);
    return newNote;
  };

  // Record Sale & Update Stock (supports negative quantities for per-product returns)
  const recordSale = (saleData: Omit<Sale, 'id' | 'ticketNumber' | 'date' | 'status'>): Sale | null => {
    if (!subscription.consumeOperation('POS_SALE')) {
      return null;
    }
    const ticketSeq = sales.length + 1;
    const ticketNumber = `TKT-${new Date().getFullYear()}-${String(ticketSeq).padStart(3, '0')}`;
    const nowIso = new Date().toISOString();
    const boutiqueName = boutiques.find((b) => b.id === saleData.boutiqueId)?.name;

    const saleMovements: StockMovement[] = [];
    saleData.items.forEach((item, idx) => {
      if (item.quantity === 0) return;
      const before = getProductStockInBoutique(item.productId, saleData.boutiqueId);
      const after = Math.max(0, before - item.quantity);
      const isReturn = item.quantity < 0;
      const movType: StockMovementType = isReturn ? 'RETOUR_CLIENT' : 'VENTE';
      const prod = products.find((p) => p.id === item.productId);
      saleMovements.push({
        id: `mov-${isReturn ? 'ret' : 'vte'}-${Date.now()}-${idx}`,
        productId: item.productId,
        productName: item.productName,
        productReference: item.productReference || prod?.reference,
        sku: item.sku,
        boutiqueId: saleData.boutiqueId,
        boutiqueName,
        direction: isReturn ? 'ENTREE' : 'SORTIE',
        type: movType,
        quantity: -item.quantity, // négatif pour vente, positif pour retour
        previousStock: before,
        newStock: after,
        unitCost: item.purchasePrice,
        date: nowIso,
        reference: ticketNumber,
        reason: isReturn
          ? `Retour client en caisse (${saleData.customerName || 'Client Comptoir'})`
          : `Vente caisse (${saleData.customerName || 'Client Comptoir'})`,
        userName: currentUser.name,
      });
    });

    const newSale: Sale = {
      ...saleData,
      id: generateClientUuid(),
      ticketNumber,
      date: nowIso,
      status: 'COMPLETED',
    };

    setProducts((prev) =>
      prev.map((prod) => {
        const netSoldQty = saleData.items
          .filter((i) => i.productId === prod.id)
          .reduce((sum, i) => sum + i.quantity, 0);
        if (netSoldQty === 0) return prod;

        const hasBoutique = prod.stocks.some((s) => s.boutiqueId === saleData.boutiqueId);
        const newStocks = hasBoutique
          ? prod.stocks.map((s) => {
              if (s.boutiqueId === saleData.boutiqueId) {
                return { ...s, quantity: Math.max(0, s.quantity - netSoldQty) };
              }
              return s;
            })
          : [
              ...prod.stocks,
              { boutiqueId: saleData.boutiqueId, quantity: Math.max(0, -netSoldQty) },
            ];

        return { ...prod, stocks: newStocks };
      })
    );

    if (saleMovements.length > 0) {
      setStockMovements((prev) => [...saleMovements, ...prev]);
    }

    const creditPayment = saleData.payments.find((p) => p.method === 'CREDIT_CLIENT');
    if (creditPayment && saleData.customerId) {
      setCustomers((prev) =>
        prev.map((c) => {
          if (c.id === saleData.customerId) {
            return { ...c, currentDebt: Math.max(0, c.currentDebt + creditPayment.amount) };
          }
          return c;
        })
      );
    }

    setSales((prev) => [newSale, ...prev]);
    void enregistrerVenteLocal(newSale);
    return newSale;
  };

  // Held Invoices (Mise en attente des factures)
  const holdInvoiceSettings: HoldInvoiceSettings = {
    ...DEFAULT_HOLD_INVOICE_SETTINGS,
    ...(organization.holdInvoiceSettings || {}),
  };

  const activeHeldInvoices = heldInvoices.filter(
    (h) => !h.expiresAt || new Date(h.expiresAt).getTime() > Date.now()
  );

  const holdCurrentCart: AppContextType['holdCurrentCart'] = (payload) => {
    if (!holdInvoiceSettings.enabled) {
      return {
        ok: false,
        error: 'La mise en attente des factures est désactivée dans les paramètres de l’organisation.',
      };
    }

    if (
      holdInvoiceSettings.requireReferenceOrCustomer &&
      !payload.customerId &&
      !payload.referenceNote.trim()
    ) {
      return {
        ok: false,
        error: 'Veuillez sélectionner un client ou saisir un libellé/référence avant la mise en attente.',
      };
    }

    const currentBoutiqueCount = activeHeldInvoices.filter(
      (h) => h.boutiqueId === payload.boutiqueId
    ).length;

    if (currentBoutiqueCount >= holdInvoiceSettings.maxHeldPerBoutique) {
      return {
        ok: false,
        error: `Plafond atteint (${holdInvoiceSettings.maxHeldPerBoutique} factures en attente max pour cette boutique). Reprenez ou supprimez une facture en attente.`,
      };
    }

    const now = new Date();
    const holdSeq = heldInvoices.length + 1;
    const holdNumber = `ATT-${now.getFullYear()}-${String(holdSeq).padStart(3, '0')}`;
    const expiresAt =
      holdInvoiceSettings.autoExpireHours > 0
        ? new Date(now.getTime() + holdInvoiceSettings.autoExpireHours * 3600 * 1000).toISOString()
        : undefined;

    const newHeld: HeldInvoice = {
      id: `hold-${Date.now()}`,
      holdNumber,
      boutiqueId: payload.boutiqueId,
      sellerId: currentUser.id,
      sellerName: currentUser.name,
      customerId: payload.customerId,
      customerName: payload.customerName,
      referenceNote: payload.referenceNote.trim(),
      items: payload.items,
      total: payload.total,
      createdAt: now.toISOString(),
      expiresAt,
    };

    setHeldInvoices((prev) => [
      newHeld,
      ...prev.filter((h) => !h.expiresAt || new Date(h.expiresAt).getTime() > Date.now()),
    ]);
    return { ok: true, held: newHeld };
  };

  const removeHeldInvoice = (id: string) => {
    setHeldInvoices((prev) => prev.filter((h) => h.id !== id));
  };

  const getReservedStockInBoutique = (productId: string, boutiqueId: string): number => {
    if (!holdInvoiceSettings.reserveStockOnHold) return 0;
    return activeHeldInvoices
      .filter((h) => boutiqueId === 'all' || h.boutiqueId === boutiqueId)
      .reduce((sum, h) => {
        const lineQty = h.items
          .filter((i) => i.productId === productId && i.quantity > 0)
          .reduce((q, i) => q + i.quantity, 0);
        return sum + lineQty;
      }, 0);
  };

  // Process Return & Restore Stock (supports full ticket or per-product partial returns)
  const processReturn = (
    saleId: string,
    reason: string,
    returnedQuantities?: Record<string, number>
  ): boolean => {
    const sale = sales.find((s) => s.id === saleId);
    if (!sale || sale.status === 'RETURNED') return false;

    const effectiveReturnQty = (productId: string, maxQty: number): number => {
      if (!returnedQuantities) return Math.max(0, maxQty);
      const requested = returnedQuantities[productId] ?? 0;
      return Math.min(Math.max(0, maxQty), Math.max(0, requested));
    };

    const itemsToReturn = sale.items
      .map((item) => ({
        item,
        retQty: effectiveReturnQty(item.productId, item.quantity),
      }))
      .filter((entry) => entry.retQty > 0);

    if (itemsToReturn.length === 0) return false;
    if (!subscription.consumeOperation('POS_RETURN')) {
      return false;
    }

    const isFullReturn =
      !returnedQuantities ||
      sale.items.every(
        (item) => item.quantity <= 0 || effectiveReturnQty(item.productId, item.quantity) === item.quantity
      );

    // Restore returned quantities to boutique stock
    setProducts((prev) =>
      prev.map((prod) => {
        const totalRet = itemsToReturn
          .filter((e) => e.item.productId === prod.id)
          .reduce((sum, e) => sum + e.retQty, 0);
        if (totalRet <= 0) return prod;

        const hasBoutique = prod.stocks.some((s) => s.boutiqueId === sale.boutiqueId);
        const newStocks = hasBoutique
          ? prod.stocks.map((s) =>
              s.boutiqueId === sale.boutiqueId
                ? { ...s, quantity: s.quantity + totalRet }
                : s
            )
          : [...prod.stocks, { boutiqueId: sale.boutiqueId, quantity: totalRet }];

        return { ...prod, stocks: newStocks };
      })
    );

    const nowIso = new Date().toISOString();
    const boutiqueName = boutiques.find((b) => b.id === sale.boutiqueId)?.name;
    const returnMovements: StockMovement[] = itemsToReturn.map(({ item, retQty }, idx) => {
      const before = getProductStockInBoutique(item.productId, sale.boutiqueId);
      const prod = products.find((p) => p.id === item.productId);
      return {
        id: `mov-ret-${Date.now()}-${idx}`,
        productId: item.productId,
        productName: item.productName,
        productReference: item.productReference || prod?.reference,
        sku: item.sku,
        boutiqueId: sale.boutiqueId,
        boutiqueName,
        direction: 'ENTREE',
        type: 'RETOUR_CLIENT',
        quantity: retQty,
        previousStock: before,
        newStock: before + retQty,
        unitCost: item.purchasePrice,
        date: nowIso,
        reference: sale.ticketNumber,
        reason: reason || `Retour ticket ${sale.ticketNumber}`,
        userName: currentUser.name,
      };
    });
    setStockMovements((prev) => [...returnMovements, ...prev]);

    if (isFullReturn) {
      const creditPayment = sale.payments.find((p) => p.method === 'CREDIT_CLIENT');
      if (creditPayment && sale.customerId) {
        setCustomers((prev) =>
          prev.map((c) => {
            if (c.id === sale.customerId) {
              return { ...c, currentDebt: Math.max(0, c.currentDebt - creditPayment.amount) };
            }
            return c;
          })
        );
      }

      setSales((prev) =>
        prev.map((s) =>
          s.id === saleId
            ? {
                ...s,
                status: 'RETURNED',
                returnReason: reason,
                returnedAt: nowIso,
              }
            : s
        )
      );
      appendAuditLogs([
        {
          actionType: 'SALE_RETURN',
          severity: 'CRITICAL',
          targetLabel: sale.ticketNumber,
          summary: `Annulation totale du ticket ${sale.ticketNumber} (${sale.sellerName})`,
          boutiqueId: sale.boutiqueId,
          boutiqueName,
          beforeValue: formatMoney(sale.total),
          afterValue: 'Ticket annulé (stock restauré)',
          financialImpact: -sale.total,
          reason: reason?.trim() || 'Annulation en caisse',
        },
      ]);
      return true;
    }

    // Partial per-product return: record a negative-quantity return ticket
    const negativeItems = itemsToReturn.map(({ item, retQty }) => {
      const unitNet = item.quantity > 0 ? item.total / item.quantity : item.unitPrice;
      const negTotal = -Math.round(unitNet * retQty);
      return {
        ...item,
        quantity: -retQty,
        total: negTotal,
      };
    });

    const refundSubtotal = -itemsToReturn.reduce(
      (sum, { item, retQty }) => sum + item.unitPrice * retQty,
      0
    );
    const refundTotal = negativeItems.reduce((sum, i) => sum + i.total, 0);
    const refundDiscount = Math.max(0, Math.abs(refundSubtotal) - Math.abs(refundTotal));
    const refundMethod = sale.payments[0]?.method || 'ESPECES';
    const ticketSeq = sales.length + 1;
    const returnTicketNumber = `TKT-${new Date().getFullYear()}-${String(ticketSeq).padStart(3, '0')}`;

    if (refundMethod === 'CREDIT_CLIENT' && sale.customerId) {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === sale.customerId
            ? { ...c, currentDebt: Math.max(0, c.currentDebt + refundTotal) }
            : c
        )
      );
    }

    const partialReturnSale: Sale = {
      id: generateClientUuid(),
      ticketNumber: returnTicketNumber,
      boutiqueId: sale.boutiqueId,
      sellerId: currentUser.id,
      sellerName: currentUser.name,
      customerId: sale.customerId,
      customerName: sale.customerName,
      date: nowIso,
      items: negativeItems,
      subtotal: refundSubtotal,
      discountAmount: -refundDiscount,
      vatAmount: Math.round((refundTotal * 18) / 118),
      total: refundTotal,
      payments: [{ method: refundMethod, amount: refundTotal, reference: `RET-${sale.ticketNumber}` }],
      amountPaid: refundTotal,
      changeReturned: 0,
      status: 'COMPLETED',
      returnReason: `${reason} (Sur ${sale.ticketNumber})`,
      returnedAt: nowIso,
    };

    setSales((prev) => [partialReturnSale, ...prev]);
    void enregistrerVenteLocal(partialReturnSale);
    appendAuditLogs([
      {
        actionType: 'SALE_RETURN',
        severity: 'CRITICAL',
        targetLabel: `${sale.ticketNumber} → ${returnTicketNumber}`,
        summary: `Retour partiel sur ticket ${sale.ticketNumber} (${itemsToReturn.length} article(s))`,
        boutiqueId: sale.boutiqueId,
        boutiqueName,
        beforeValue: formatMoney(sale.total),
        afterValue: `Remboursé ${formatMoney(Math.abs(refundTotal))}`,
        financialImpact: refundTotal,
        reason: reason?.trim() || 'Retour partiel client',
      },
    ]);
    return true;
  };

  // Customers
  const addCustomer = (customerData: Omit<Customer, 'id' | 'currentDebt'>): Customer => {
    const seq = customers.length + 1;
    const newCustomer: Customer = {
      ...customerData,
      code: customerData.code?.trim().toUpperCase() || `CLI-${String(seq).padStart(3, '0')}`,
      id: generateClientUuid(),
      currentDebt: 0,
      createdAt: customerData.createdAt || new Date().toISOString(),
    };
    setCustomers((prev) => [newCustomer, ...prev]);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      void enqueueSyncOperation('clients', 'CREATE', newCustomer.id, newCustomer);
    }
    return newCustomer;
  };

  const updateCustomer = (updated: Customer) => {
    setCustomers((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      void enqueueSyncOperation('clients', 'UPDATE', updated.id, updated);
    }
  };

  const deleteCustomer = (id: string): { ok: boolean; error?: string } => {
    const target = customers.find((c) => c.id === id);
    if (!target) {
      return { ok: false, error: 'Client introuvable.' };
    }
    if (target.currentDebt > 0) {
      return {
        ok: false,
        error: `Impossible de supprimer « ${target.name} » : ce client possède encore une créance de ${formatMoney(target.currentDebt)}. Enregistrez d'abord le règlement de sa dette.`,
      };
    }
    setCustomers((prev) => prev.filter((c) => c.id !== id));
    if (firebaseUser && (typeof navigator === 'undefined' || navigator.onLine)) {
      const ownerId = sanitizeFirestoreId(firebaseUser.uid, 'owner');
      const workspaceId = sanitizeFirestoreId(organization.id || `ws_${ownerId}`, 'ws');
      void softDeleteEntityInFirestore({
        uid: ownerId,
        workspaceId,
        subcollection: 'customers',
        entityId: id,
      }).catch(() => undefined);
    }
    return { ok: true };
  };

  // Shift closures
  const recordShiftClosure = (closureData: Omit<ShiftClosure, 'id' | 'date'>): ShiftClosure => {
    const newClosure: ShiftClosure = {
      ...closureData,
      id: `cls-${Date.now()}`,
      date: new Date().toISOString(),
    };
    setShiftClosures((prev) => [newClosure, ...prev]);
    const hasVariance = closureData.variance !== 0;
    appendAuditLogs([
      {
        actionType: 'SHIFT_CLOSURE_DISCREPANCY',
        severity: hasVariance ? 'CRITICAL' : 'INFO',
        targetLabel: `Clôture ${closureData.sellerName}`,
        summary: hasVariance
          ? `Clôture de caisse avec écart (${closureData.variance > 0 ? '+' : ''}${formatMoney(closureData.variance)})`
          : `Clôture de caisse conforme (${closureData.sellerName})`,
        boutiqueId: closureData.boutiqueId,
        beforeValue: `Attendu ${formatMoney(closureData.expectedCash)}`,
        afterValue: `Compté ${formatMoney(closureData.countedCash)}`,
        financialImpact: closureData.variance,
        reason: closureData.notes?.trim() || undefined,
      },
    ]);
    return newClosure;
  };

  // Expenses
  const addExpense = (expenseData: Omit<Expense, 'id' | 'reference' | 'status'>): Expense | null => {
    if (!subscription.consumeOperation('EXPENSE_CREATE')) {
      return null;
    }
    const refNum = `DEP-${new Date().getFullYear()}-${String(expenses.length + 1).padStart(3, '0')}`;
    const newExpense: Expense = {
      ...expenseData,
      paymentSource: expenseData.paymentSource || 'CAISSE',
      id: `exp-${Date.now()}`,
      reference: refNum,
      status: 'EN_ATTENTE',
    };
    setExpenses((prev) => [newExpense, ...prev]);
    return newExpense;
  };

  const updateExpenseStatus = (id: string, status: ExpenseStatus, approvedBy?: string) => {
    const target = expenses.find((e) => e.id === id);
    setExpenses((prev) =>
      prev.map((e) => {
        if (e.id === id) {
          return {
            ...e,
            status,
            approvedBy: status === 'VALIDE' ? approvedBy || currentUser.name : e.approvedBy,
            approvedAt: status === 'VALIDE' ? new Date().toISOString().split('T')[0] : e.approvedAt,
          };
        }
        return e;
      })
    );
    if (target && target.status !== status) {
      appendAuditLogs([
        {
          actionType: 'EXPENSE_MODERATION',
          severity: status === 'REJETE' ? 'WARNING' : 'INFO',
          targetLabel: target.reference,
          summary: `${status === 'VALIDE' ? 'Validation' : 'Rejet'} de la dépense ${target.reference} (${target.description})`,
          boutiqueId: target.boutiqueId,
          beforeValue: target.status,
          afterValue: status,
          financialImpact: status === 'VALIDE' ? -target.amount : 0,
        },
      ]);
    }
  };

  const deleteExpense = (id: string) => {
    const target = expenses.find((e) => e.id === id);
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    if (target) {
      appendAuditLogs([
        {
          actionType: 'EXPENSE_MODERATION',
          severity: 'CRITICAL',
          targetLabel: target.reference,
          summary: `Suppression de la dépense ${target.reference} (${target.description})`,
          boutiqueId: target.boutiqueId,
          beforeValue: `${formatMoney(target.amount)} (${target.status})`,
          afterValue: 'Supprimée',
          financialImpact: target.amount,
        },
      ]);
    }
  };

  const getCashRegisterSummary = (boutiqueId: string) => {
    const cashSales = sales
      .filter(
        (s) =>
          s.status === 'COMPLETED' &&
          (boutiqueId === 'all' || s.boutiqueId === boutiqueId)
      )
      .reduce(
        (sum, s) =>
          sum +
          s.payments
            .filter((p) => p.method === 'ESPECES')
            .reduce((pSum, p) => pSum + p.amount, 0),
        0
      );

    const cashExpenseItems = expenses.filter(
      (e) =>
        (boutiqueId === 'all' || e.boutiqueId === boutiqueId) &&
        (e.paymentSource ?? 'CAISSE') === 'CAISSE' &&
        (e.status === 'VALIDE' || e.status === 'EN_ATTENTE')
    );

    const cashExpenses = cashExpenseItems.reduce((sum, e) => sum + e.amount, 0);

    return {
      cashSales,
      cashExpenses,
      netCash: cashSales - cashExpenses,
      cashExpenseItems,
    };
  };

  const updateSalesRepGoal = (goal: SalesRepGoal) => {
    setSalesRepGoals((prev) => {
      const idx = prev.findIndex((g) => g.sellerId === goal.sellerId && g.month === goal.month);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = goal;
        return copy;
      }
      return [...prev, goal];
    });
  };

  // Suppliers & Purchase Orders
  const addSupplier = (data: Omit<Supplier, 'id'>): Supplier => {
    const newSupplier: Supplier = {
      ...data,
      id: `sup-${Date.now()}`,
    };
    setSuppliers((prev) => [newSupplier, ...prev]);
    return newSupplier;
  };

  const updateSupplier = (updated: Supplier) => {
    setSuppliers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setPurchaseOrders((prev) =>
      prev.map((po) => (po.supplierId === updated.id ? { ...po, supplierName: updated.name } : po))
    );
  };

  const deleteSupplier = (id: string): { ok: boolean; error?: string } => {
    const target = suppliers.find((s) => s.id === id);
    if (!target) {
      return { ok: false, error: 'Fournisseur introuvable.' };
    }
    const openOrders = purchaseOrders.filter(
      (po) =>
        po.supplierId === id &&
        po.status !== 'ANNULE' &&
        (po.status !== 'RECU' || po.totalTTC - po.amountPaid > 0)
    );
    if (openOrders.length > 0) {
      return {
        ok: false,
        error: `Impossible de supprimer « ${target.name} » : ${openOrders.length} commande(s) active(s) ou non soldée(s) y sont rattachées.`,
      };
    }
    setSuppliers((prev) => prev.filter((s) => s.id !== id));
    return { ok: true };
  };

  const applyPurchaseItemsToStock = (
    items: PurchaseItem[],
    boutiqueId: string,
    reference: string
  ) => {
    setProducts((prev) =>
      prev.map((p) => {
        const receivedItem = items.find((i) => i.productId === p.id);
        if (!receivedItem) return p;

        // Weighted average cost (CUMP)
        const currentTotalStock = p.stocks.reduce((sum, s) => sum + s.quantity, 0);
        const currentValuation = currentTotalStock * p.purchasePrice;
        const incomingValuation = receivedItem.quantity * receivedItem.unitCost;
        const totalNewStock = currentTotalStock + receivedItem.quantity;
        const nextPurchasePrice =
          totalNewStock > 0 && receivedItem.unitCost > 0
            ? Math.round((currentValuation + incomingValuation) / totalNewStock)
            : p.purchasePrice;

        const hasBoutique = p.stocks.some((s) => s.boutiqueId === boutiqueId);
        const newStocks = hasBoutique
          ? p.stocks.map((s) =>
              s.boutiqueId === boutiqueId
                ? { ...s, quantity: s.quantity + receivedItem.quantity }
                : s
            )
          : [...p.stocks, { boutiqueId, quantity: receivedItem.quantity }];

        return {
          ...p,
          purchasePrice: nextPurchasePrice,
          stocks: newStocks,
        };
      })
    );

    const nowIso = new Date().toISOString();
    const boutiqueName = boutiques.find((b) => b.id === boutiqueId)?.name;
    const newMovements: StockMovement[] = items.map((item, idx) => {
      const before = getProductStockInBoutique(item.productId, boutiqueId);
      const prod = products.find((p) => p.id === item.productId);
      return {
        id: `mov-ach-${Date.now()}-${idx}`,
        productId: item.productId,
        productName: item.productName,
        productReference: item.productReference || prod?.reference,
        sku: item.sku,
        boutiqueId,
        boutiqueName,
        direction: 'ENTREE',
        type: 'RECEPTION_FOURNISSEUR',
        quantity: item.quantity,
        previousStock: before,
        newStock: before + item.quantity,
        unitCost: item.unitCost,
        date: nowIso,
        reference,
        reason: `Réception commande fournisseur ${reference}`,
        userName: currentUser.name,
      };
    });
    setStockMovements((prev) => [...newMovements, ...prev]);
  };

  const createPurchaseOrder = (data: {
    supplierId: string;
    boutiqueId: string;
    expectedDate?: string;
    items: PurchaseItem[];
    notes?: string;
    initialStatus?: 'BROUILLON' | 'COMMANDE' | 'RECU';
    initialAmountPaid?: number;
  }): PurchaseOrder | null => {
    if (!subscription.consumeOperation('PURCHASE_ORDER')) {
      return null;
    }
    const supplier = suppliers.find((s) => s.id === data.supplierId);
    const subtotalHT = Math.round(data.items.reduce((sum, item) => sum + item.total, 0));
    const vatAmount = Math.round(
      data.items.reduce((sum, item) => sum + (item.total * item.vatRate) / 100, 0)
    );
    const totalTTC = subtotalHT + vatAmount;
    const status: PurchaseOrderStatus = data.initialStatus || 'COMMANDE';
    const amountPaid = Math.min(totalTTC, Math.max(0, Math.round(data.initialAmountPaid || 0)));
    const paymentStatus =
      amountPaid >= totalTTC && totalTTC > 0
        ? 'PAYE'
        : amountPaid > 0
        ? 'PARTIEL'
        : 'NON_PAYE';

    const seq = purchaseOrders.length + 1;
    const orderNumber = `ACH-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    const nowIso = new Date().toISOString();

    const newOrder: PurchaseOrder = {
      id: `po-${Date.now()}`,
      orderNumber,
      supplierId: data.supplierId,
      supplierName: supplier ? supplier.name : 'Fournisseur',
      boutiqueId: data.boutiqueId,
      date: nowIso,
      expectedDate: data.expectedDate,
      receivedAt: status === 'RECU' ? nowIso : undefined,
      status,
      paymentStatus,
      amountPaid,
      items: data.items,
      subtotalHT,
      vatAmount,
      totalTTC,
      notes: data.notes,
      createdBy: currentUser.name,
      receivedBy: status === 'RECU' ? currentUser.name : undefined,
    };

    if (status === 'RECU') {
      applyPurchaseItemsToStock(data.items, data.boutiqueId, orderNumber);
    }

    setPurchaseOrders((prev) => [newOrder, ...prev]);

    if (amountPaid > 0) {
      const regSeq = settlements.filter((s) => s.direction === 'FOURNISSEUR').length + 1;
      const regRef = `REG-FRN-${new Date().getFullYear()}-${String(regSeq).padStart(3, '0')}`;
      const initialSettlement: Settlement = {
        id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        reference: regRef,
        direction: 'FOURNISSEUR',
        partyId: data.supplierId,
        partyName: newOrder.supplierName,
        boutiqueId: data.boutiqueId,
        date: nowIso,
        amount: amountPaid,
        method: 'ESPECES',
        targetId: newOrder.id,
        targetReference: newOrder.orderNumber,
        balanceBefore: totalTTC,
        balanceAfter: Math.max(0, totalTTC - amountPaid),
        notes: `Acompte initial sur bon ${newOrder.orderNumber}`,
        recordedBy: currentUser.name,
      };
      setSettlements((prev) => [initialSettlement, ...prev]);
    }

    return newOrder;
  };

  const updatePurchaseOrder = (
    orderId: string,
    data: {
      supplierId: string;
      boutiqueId: string;
      expectedDate?: string;
      items: PurchaseItem[];
      notes?: string;
    }
  ) => {
    const supplier = suppliers.find((s) => s.id === data.supplierId);
    const subtotalHT = Math.round(data.items.reduce((sum, item) => sum + item.total, 0));
    const vatAmount = Math.round(
      data.items.reduce((sum, item) => sum + (item.total * item.vatRate) / 100, 0)
    );
    const totalTTC = subtotalHT + vatAmount;

    setPurchaseOrders((prev) =>
      prev.map((po) => {
        if (po.id !== orderId) return po;
        const cappedPaid = Math.min(totalTTC, po.amountPaid);
        const paymentStatus =
          cappedPaid >= totalTTC && totalTTC > 0
            ? 'PAYE'
            : cappedPaid > 0
            ? 'PARTIEL'
            : 'NON_PAYE';
        return {
          ...po,
          supplierId: data.supplierId,
          supplierName: supplier ? supplier.name : po.supplierName,
          boutiqueId: data.boutiqueId,
          expectedDate: data.expectedDate,
          items: data.items,
          notes: data.notes,
          subtotalHT,
          vatAmount,
          totalTTC,
          amountPaid: cappedPaid,
          paymentStatus,
        };
      })
    );
  };

  const removePurchaseOrderItem = (orderId: string, itemIndex: number) => {
    const order = purchaseOrders.find((po) => po.id === orderId);
    if (!order || order.status === 'RECU' || order.status === 'ANNULE') return;
    const nextItems = order.items.filter((_, idx) => idx !== itemIndex);
    if (nextItems.length === 0) {
      setPurchaseOrders((prev) => prev.filter((po) => po.id !== orderId));
      return;
    }
    updatePurchaseOrder(orderId, {
      supplierId: order.supplierId,
      boutiqueId: order.boutiqueId,
      expectedDate: order.expectedDate,
      items: nextItems,
      notes: order.notes,
    });
  };

  const receivePurchaseOrder = (orderId: string, receivedItems?: PurchaseItem[]): boolean => {
    const order = purchaseOrders.find((po) => po.id === orderId);
    if (!order || order.status === 'RECU' || order.status === 'ANNULE') return false;

    const finalItems = (receivedItems ?? order.items)
      .filter((item) => item.quantity > 0)
      .map((item) => ({
        ...item,
        total: Math.round(item.quantity * item.unitCost),
      }));

    if (finalItems.length === 0) return false;
    if (!subscription.consumeOperation('PURCHASE_RECEIVE')) {
      return false;
    }

    applyPurchaseItemsToStock(finalItems, order.boutiqueId, order.orderNumber);

    const subtotalHT = Math.round(finalItems.reduce((sum, item) => sum + item.total, 0));
    const vatAmount = Math.round(
      finalItems.reduce((sum, item) => sum + (item.total * item.vatRate) / 100, 0)
    );
    const totalTTC = subtotalHT + vatAmount;
    const nowIso = new Date().toISOString();

    setPurchaseOrders((prev) =>
      prev.map((po) => {
        if (po.id !== orderId) return po;
        const cappedPaid = Math.min(totalTTC, po.amountPaid);
        const paymentStatus =
          cappedPaid >= totalTTC && totalTTC > 0
            ? 'PAYE'
            : cappedPaid > 0
            ? 'PARTIEL'
            : 'NON_PAYE';
        return {
          ...po,
          items: finalItems,
          subtotalHT,
          vatAmount,
          totalTTC,
          amountPaid: cappedPaid,
          paymentStatus,
          status: 'RECU',
          receivedAt: nowIso,
          receivedBy: currentUser.name,
        };
      })
    );
    return true;
  };

  const updatePurchaseOrderStatus = (orderId: string, status: PurchaseOrderStatus) => {
    if (status === 'RECU') {
      receivePurchaseOrder(orderId);
      return;
    }
    setPurchaseOrders((prev) =>
      prev.map((po) => (po.id === orderId ? { ...po, status } : po))
    );
  };

  const recordPurchasePayment = (
    orderId: string,
    amount: number,
    method: SettlementMethod = 'ESPECES',
    paymentReference?: string,
    notes?: string
  ): Settlement | null => {
    const order = purchaseOrders.find((po) => po.id === orderId);
    if (!order || order.status === 'ANNULE') return null;
    const remaining = Math.max(0, order.totalTTC - order.amountPaid);
    const applied = Math.min(remaining, Math.max(0, Math.round(amount)));
    if (applied <= 0) return null;

    setPurchaseOrders((prev) =>
      prev.map((po) => {
        if (po.id !== orderId) return po;
        const nextPaid = Math.min(po.totalTTC, po.amountPaid + applied);
        const paymentStatus =
          nextPaid >= po.totalTTC ? 'PAYE' : nextPaid > 0 ? 'PARTIEL' : 'NON_PAYE';
        return {
          ...po,
          amountPaid: nextPaid,
          paymentStatus,
        };
      })
    );

    const nowIso = new Date().toISOString();
    const seq = settlements.filter((s) => s.direction === 'FOURNISSEUR').length + 1;
    const reference = `REG-FRN-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    const settlement: Settlement = {
      id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      reference,
      direction: 'FOURNISSEUR',
      partyId: order.supplierId,
      partyName: order.supplierName,
      boutiqueId: order.boutiqueId,
      date: nowIso,
      amount: applied,
      method,
      paymentReference: paymentReference?.trim() || undefined,
      targetId: order.id,
      targetReference: order.orderNumber,
      balanceBefore: remaining,
      balanceAfter: Math.max(0, remaining - applied),
      notes: notes?.trim() || `Règlement bon d'achat ${order.orderNumber}`,
      recordedBy: currentUser.name,
    };
    setSettlements((prev) => [settlement, ...prev]);

    appendAuditLogs([
      {
        actionType: 'SETTLEMENT_RECORDED',
        severity: 'INFO',
        targetLabel: `${reference} · ${order.supplierName}`,
        summary: `Règlement fournisseur de ${formatMoney(applied)} sur ${order.orderNumber}`,
        boutiqueId: order.boutiqueId,
        beforeValue: `Reste ${formatMoney(remaining)}`,
        afterValue: `Reste ${formatMoney(Math.max(0, remaining - applied))}`,
        financialImpact: -applied,
        reason: notes?.trim() || paymentReference?.trim() || undefined,
      },
    ]);

    return settlement;
  };

  const recordCustomerSettlement: AppContextType['recordCustomerSettlement'] = (data) => {
    const customer = customers.find((c) => c.id === data.customerId);
    if (!customer) {
      return { ok: false, error: 'Client introuvable.' };
    }
    const cleanAmount = Math.round(data.amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return { ok: false, error: 'Le montant du règlement doit être supérieur à 0.' };
    }
    if (customer.currentDebt <= 0) {
      return {
        ok: false,
        error: `Ce client (${customer.name}) n'a aucun encours de dette à régler.`,
      };
    }
    const applied = Math.min(customer.currentDebt, cleanAmount);
    const balanceBefore = customer.currentDebt;
    const balanceAfter = Math.max(0, balanceBefore - applied);

    setCustomers((prev) =>
      prev.map((c) => (c.id === customer.id ? { ...c, currentDebt: balanceAfter } : c))
    );

    const linkedSale = data.saleId ? sales.find((s) => s.id === data.saleId) : undefined;
    const seq = settlements.filter((s) => s.direction === 'CLIENT').length + 1;
    const reference = `REG-CLI-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    const settlementDate = data.date ? new Date(data.date).toISOString() : new Date().toISOString();

    const settlement: Settlement = {
      id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      reference,
      direction: 'CLIENT',
      partyId: customer.id,
      partyName: customer.name,
      boutiqueId: data.boutiqueId,
      date: settlementDate,
      amount: applied,
      method: data.method,
      paymentReference: data.paymentReference?.trim() || undefined,
      targetId: linkedSale?.id,
      targetReference: linkedSale?.ticketNumber,
      balanceBefore,
      balanceAfter,
      notes: data.notes?.trim() || undefined,
      recordedBy: currentUser.name,
    };

    setSettlements((prev) => [settlement, ...prev]);

    appendAuditLogs([
      {
        actionType: 'SETTLEMENT_RECORDED',
        severity: 'INFO',
        targetLabel: `${reference} · ${customer.name}`,
        summary: `Encaissement règlement client de ${formatMoney(applied)} (${customer.name})`,
        boutiqueId: data.boutiqueId,
        beforeValue: `Dette ${formatMoney(balanceBefore)}`,
        afterValue: `Dette ${formatMoney(balanceAfter)}`,
        financialImpact: applied,
        reason: data.notes?.trim() || data.paymentReference?.trim() || undefined,
      },
    ]);

    return { ok: true, settlement };
  };

  const recordSupplierSettlement: AppContextType['recordSupplierSettlement'] = (data) => {
    const supplier = suppliers.find((s) => s.id === data.supplierId);
    if (!supplier) {
      return { ok: false, error: 'Fournisseur introuvable.' };
    }
    const cleanAmount = Math.round(data.amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return { ok: false, error: 'Le montant du règlement doit être supérieur à 0.' };
    }

    if (data.orderId) {
      const targetOrder = purchaseOrders.find((po) => po.id === data.orderId);
      if (!targetOrder || targetOrder.status === 'ANNULE') {
        return { ok: false, error: 'Bon de commande introuvable ou annulé.' };
      }
      const remaining = Math.max(0, targetOrder.totalTTC - targetOrder.amountPaid);
      if (remaining <= 0) {
        return { ok: false, error: `Le bon ${targetOrder.orderNumber} est déjà intégralement réglé.` };
      }
      const created = recordPurchasePayment(
        targetOrder.id,
        Math.min(remaining, cleanAmount),
        data.method,
        data.paymentReference,
        data.notes
      );
      if (!created) {
        return { ok: false, error: 'Impossible d’enregistrer ce règlement.' };
      }
      return { ok: true, settlement: created };
    }

    // Allocation chronologique automatique sur les bons non soldés du fournisseur
    const unpaidOrders = purchaseOrders
      .filter(
        (po) =>
          po.supplierId === supplier.id &&
          po.status !== 'ANNULE' &&
          po.totalTTC - po.amountPaid > 0
      )
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const totalDebt = unpaidOrders.reduce(
      (sum, po) => sum + Math.max(0, po.totalTTC - po.amountPaid),
      0
    );

    if (totalDebt <= 0) {
      return {
        ok: false,
        error: `Aucune dette en attente pour le fournisseur ${supplier.name}.`,
      };
    }

    let remainingToAllocate = Math.min(cleanAmount, totalDebt);
    const totalApplied = remainingToAllocate;
    const allocations = new Map<string, number>();
    const allocatedRefs: string[] = [];

    for (const po of unpaidOrders) {
      if (remainingToAllocate <= 0) break;
      const poBalance = Math.max(0, po.totalTTC - po.amountPaid);
      const take = Math.min(poBalance, remainingToAllocate);
      if (take > 0) {
        allocations.set(po.id, take);
        allocatedRefs.push(po.orderNumber);
        remainingToAllocate -= take;
      }
    }

    setPurchaseOrders((prev) =>
      prev.map((po) => {
        const add = allocations.get(po.id);
        if (!add) return po;
        const nextPaid = Math.min(po.totalTTC, po.amountPaid + add);
        const paymentStatus =
          nextPaid >= po.totalTTC ? 'PAYE' : nextPaid > 0 ? 'PARTIEL' : 'NON_PAYE';
        return {
          ...po,
          amountPaid: nextPaid,
          paymentStatus,
        };
      })
    );

    const seq = settlements.filter((s) => s.direction === 'FOURNISSEUR').length + 1;
    const reference = `REG-FRN-${new Date().getFullYear()}-${String(seq).padStart(3, '0')}`;
    const settlementDate = data.date ? new Date(data.date).toISOString() : new Date().toISOString();
    const balanceAfter = Math.max(0, totalDebt - totalApplied);

    const settlement: Settlement = {
      id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      reference,
      direction: 'FOURNISSEUR',
      partyId: supplier.id,
      partyName: supplier.name,
      boutiqueId: data.boutiqueId,
      date: settlementDate,
      amount: totalApplied,
      method: data.method,
      paymentReference: data.paymentReference?.trim() || undefined,
      targetReference: allocatedRefs.join(', '),
      balanceBefore: totalDebt,
      balanceAfter,
      notes:
        data.notes?.trim() ||
        `Règlement global (${allocatedRefs.length} bon(s) : ${allocatedRefs.join(', ')})`,
      recordedBy: currentUser.name,
    };

    setSettlements((prev) => [settlement, ...prev]);

    appendAuditLogs([
      {
        actionType: 'SETTLEMENT_RECORDED',
        severity: 'INFO',
        targetLabel: `${reference} · ${supplier.name}`,
        summary: `Décaissement fournisseur de ${formatMoney(totalApplied)} (${supplier.name})`,
        boutiqueId: data.boutiqueId,
        beforeValue: `Dette ${formatMoney(totalDebt)}`,
        afterValue: `Dette ${formatMoney(balanceAfter)}`,
        financialImpact: -totalApplied,
        reason: data.notes?.trim() || allocatedRefs.join(', ') || undefined,
      },
    ]);

    return { ok: true, settlement };
  };

  const deleteSettlement = (id: string): { ok: boolean; error?: string } => {
    if (currentUser.role === 'VENDEUR') {
      return {
        ok: false,
        error: 'Seul le Gérant, Comptable ou Administrateur peut annuler un règlement.',
      };
    }
    const target = settlements.find((s) => s.id === id);
    if (!target) {
      return { ok: false, error: 'Règlement introuvable.' };
    }

    if (target.direction === 'CLIENT') {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === target.partyId ? { ...c, currentDebt: c.currentDebt + target.amount } : c
        )
      );
    } else if (target.direction === 'FOURNISSEUR') {
      if (target.targetId) {
        setPurchaseOrders((prev) =>
          prev.map((po) => {
            if (po.id !== target.targetId) return po;
            const nextPaid = Math.max(0, po.amountPaid - target.amount);
            const paymentStatus =
              nextPaid >= po.totalTTC && po.totalTTC > 0
                ? 'PAYE'
                : nextPaid > 0
                ? 'PARTIEL'
                : 'NON_PAYE';
            return { ...po, amountPaid: nextPaid, paymentStatus };
          })
        );
      } else {
        // Annuler en sens inverse sur les commandes payées de ce fournisseur
        let toRevert = target.amount;
        const supplierOrders = [...purchaseOrders]
          .filter((po) => po.supplierId === target.partyId && po.amountPaid > 0)
          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        const revertMap = new Map<string, number>();
        for (const po of supplierOrders) {
          if (toRevert <= 0) break;
          const take = Math.min(po.amountPaid, toRevert);
          if (take > 0) {
            revertMap.set(po.id, take);
            toRevert -= take;
          }
        }
        setPurchaseOrders((prev) =>
          prev.map((po) => {
            const sub = revertMap.get(po.id);
            if (!sub) return po;
            const nextPaid = Math.max(0, po.amountPaid - sub);
            const paymentStatus =
              nextPaid >= po.totalTTC && po.totalTTC > 0
                ? 'PAYE'
                : nextPaid > 0
                ? 'PARTIEL'
                : 'NON_PAYE';
            return { ...po, amountPaid: nextPaid, paymentStatus };
          })
        );
      }
    }

    setSettlements((prev) => prev.filter((s) => s.id !== id));
    appendAuditLogs([
      {
        actionType: 'SETTLEMENT_RECORDED',
        severity: 'CRITICAL',
        targetLabel: target.reference,
        summary: `Annulation du règlement ${target.reference} (${target.partyName})`,
        boutiqueId: target.boutiqueId,
        beforeValue: formatMoney(target.amount),
        afterValue: 'Annulé (solde rétabli)',
        financialImpact: target.direction === 'CLIENT' ? -target.amount : target.amount,
      },
    ]);
    return { ok: true };
  };

  const deletePurchaseOrder = (orderId: string, revertStock = false) => {
    const order = purchaseOrders.find((po) => po.id === orderId);
    if (order && revertStock && order.status === 'RECU') {
      const nowIso = new Date().toISOString();
      const boutiqueName = boutiques.find((b) => b.id === order.boutiqueId)?.name;
      const revertMovements: StockMovement[] = order.items
        .filter((i) => i.quantity > 0)
        .map((item, idx) => {
          const before = getProductStockInBoutique(item.productId, order.boutiqueId);
          const prod = products.find((p) => p.id === item.productId);
          return {
            id: `mov-annul-${Date.now()}-${idx}`,
            productId: item.productId,
            productName: item.productName,
            productReference: item.productReference || prod?.reference,
            sku: item.sku,
            boutiqueId: order.boutiqueId,
            boutiqueName,
            direction: 'SORTIE',
            type: 'SORTIE_STOCK',
            quantity: -item.quantity,
            previousStock: before,
            newStock: Math.max(0, before - item.quantity),
            unitCost: item.unitCost,
            date: nowIso,
            reference: order.orderNumber,
            reason: `Annulation réception commande ${order.orderNumber}`,
            userName: currentUser.name,
          };
        });
      if (revertMovements.length > 0) {
        setStockMovements((prev) => [...revertMovements, ...prev]);
      }

      setProducts((prev) =>
        prev.map((p) => {
          const item = order.items.find((i) => i.productId === p.id);
          if (!item) return p;
          return {
            ...p,
            stocks: p.stocks.map((s) =>
              s.boutiqueId === order.boutiqueId
                ? { ...s, quantity: Math.max(0, s.quantity - item.quantity) }
                : s
            ),
          };
        })
      );
    }
    setPurchaseOrders((prev) => prev.filter((po) => po.id !== orderId));
  };

  // Gestion Commerciale : numérotation, création, validation, transformation, comptabilisation et règlements
  const COMMERCIAL_PREFIXES: Record<CommercialDocType, string> = {
    DEVIS: 'DV',
    COMMANDE: 'BC',
    BON_LIVRAISON: 'BL',
    FACTURE: 'FA',
    AVOIR: 'AV',
    RETOUR_CLIENT: 'RC',
    RETOUR_FOURNISSEUR: 'RF',
  };

  const computeCommercialTotals = (
    items: CommercialDocItem[],
    globalDiscountPercent: number,
    overrideNetWeight?: number,
    overrideGrossWeight?: number
  ) => {
    const normalizedItems: CommercialDocItem[] = items.map((item) => {
      const qty = Math.max(0, Number(item.quantity) || 0);
      const pu = Math.max(0, Number(item.unitPriceHT) || 0);
      const disc = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
      const vatRate = Math.max(0, Number(item.vatRate) || 0);
      const lineHT = Math.round(qty * pu * (1 - disc / 100));
      const lineVat = Math.round((lineHT * vatRate) / 100);
      const lineTTC = lineHT + lineVat;
      return {
        ...item,
        quantity: qty,
        unitPriceHT: pu,
        discountPercent: disc,
        vatRate,
        totalHT: lineHT,
        vatAmount: lineVat,
        totalTTC: lineTTC,
      };
    });

    const rawHT = normalizedItems.reduce((sum, i) => sum + i.totalHT, 0);
    const rawVat = normalizedItems.reduce((sum, i) => sum + i.vatAmount, 0);
    const safeGlobalDisc = Math.min(100, Math.max(0, Number(globalDiscountPercent) || 0));
    const discountAmount = Math.round((rawHT * safeGlobalDisc) / 100);
    const subtotalHT = Math.max(0, rawHT - discountAmount);
    const vatAmount = Math.round(rawVat * (1 - safeGlobalDisc / 100));
    const totalTTC = subtotalHT + vatAmount;
    const computedWeight = Number(
      normalizedItems
        .reduce((sum, i) => sum + (Number(i.unitWeight) || 0) * i.quantity, 0)
        .toFixed(2)
    );
    const netWeight =
      overrideNetWeight !== undefined && Number.isFinite(overrideNetWeight)
        ? overrideNetWeight
        : computedWeight;
    const grossWeight =
      overrideGrossWeight !== undefined && Number.isFinite(overrideGrossWeight)
        ? overrideGrossWeight
        : computedWeight;

    return {
      items: normalizedItems,
      subtotalHT,
      discountAmount,
      vatAmount,
      totalTTC,
      netWeight,
      grossWeight,
    };
  };

  const generateCommercialDocNumber = (docType: CommercialDocType): string => {
    const prefix = COMMERCIAL_PREFIXES[docType];
    const year = new Date().getFullYear();
    const sameTypeCount = commercialDocuments.filter((d) => d.docType === docType).length;
    let seq = sameTypeCount + 1;
    let candidate = `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
    const existingNumbers = new Set(commercialDocuments.map((d) => d.docNumber.toUpperCase()));
    while (existingNumbers.has(candidate.toUpperCase())) {
      seq += 1;
      candidate = `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
    }
    return candidate;
  };

  const applyCommercialValidationSideEffects = (doc: CommercialDocument): CommercialDocument => {
    const nowIso = new Date().toISOString();
    const boutiqueName = boutiques.find((b) => b.id === doc.boutiqueId)?.name;

    // Éviter double déduction stock si issu d'un Bon de Livraison déjà validé ou comptabilisé
    const parentDoc = doc.transformedFromId
      ? commercialDocuments.find((d) => d.id === doc.transformedFromId)
      : undefined;
    const stockAlreadyHandledByBL =
      parentDoc?.docType === 'BON_LIVRAISON' &&
      (parentDoc.status === 'VALIDEE' || parentDoc.status === 'COMPTABILISEE');

    const isCustomerReturn = doc.docType === 'AVOIR' || doc.docType === 'RETOUR_CLIENT';
    const isSupplierReturn = doc.docType === 'RETOUR_FOURNISSEUR';
    const isReturnDoc = isCustomerReturn || isSupplierReturn;

    const shouldTouchStock =
      (doc.docType === 'BON_LIVRAISON' ||
        (doc.docType === 'FACTURE' && !stockAlreadyHandledByBL) ||
        (isReturnDoc && doc.restockOnValidation !== false)) &&
      !doc.validatedAt;

    if (shouldTouchStock && doc.items.length > 0) {
      const stockMovs: StockMovement[] = [];
      const qtyDeltaByProduct = new Map<string, number>();

      doc.items.forEach((item, idx) => {
        if (!item.productId || item.quantity <= 0) return;
        // Retour client / Avoir => +stock (entrée) ; Vente / BL / Retour fournisseur => -stock (sortie)
        const delta = isCustomerReturn ? item.quantity : -item.quantity;
        qtyDeltaByProduct.set(
          item.productId,
          (qtyDeltaByProduct.get(item.productId) || 0) + delta
        );
        const before = getProductStockInBoutique(item.productId, doc.boutiqueId);
        const after = organization.allowNegativeStock
          ? before + delta
          : Math.max(0, before + delta);
        const movType: StockMovementType = isCustomerReturn
          ? 'RETOUR_CLIENT'
          : isSupplierReturn
            ? 'RETOUR_FOURNISSEUR'
            : 'VENTE';
        const movDirection: 'ENTREE' | 'SORTIE' = isCustomerReturn ? 'ENTREE' : 'SORTIE';
        const reasonPrefix =
          doc.docType === 'BON_LIVRAISON'
            ? 'Livraison'
            : doc.docType === 'RETOUR_CLIENT'
              ? 'Retour client'
              : doc.docType === 'RETOUR_FOURNISSEUR'
                ? 'Retour fournisseur'
                : doc.docType === 'AVOIR'
                  ? 'Avoir commercial'
                  : 'Facturation commerciale';

        stockMovs.push({
          id: `mov-com-${Date.now()}-${idx}`,
          productId: item.productId,
          productName: item.designation,
          productReference: item.productReference,
          sku: item.sku,
          boutiqueId: doc.boutiqueId,
          boutiqueName,
          direction: movDirection,
          type: movType,
          quantity: delta,
          previousStock: before,
          newStock: after,
          unitCost: item.purchasePrice || 0,
          date: nowIso,
          reference: doc.docNumber,
          reason: `${reasonPrefix} ${doc.docNumber} (${doc.supplierName || doc.customerName})${
            doc.returnReason ? ` · Motif: ${doc.returnReason}` : ''
          }`,
          userName: currentUser.name,
        });
      });

      if (qtyDeltaByProduct.size > 0) {
        setProducts((prev) =>
          prev.map((p) => {
            const delta = qtyDeltaByProduct.get(p.id);
            if (!delta) return p;
            const hasBoutique = p.stocks.some((s) => s.boutiqueId === doc.boutiqueId);
            const nextStocks = hasBoutique
              ? p.stocks.map((s) =>
                  s.boutiqueId === doc.boutiqueId
                    ? {
                        ...s,
                        quantity: organization.allowNegativeStock
                          ? s.quantity + delta
                          : Math.max(0, s.quantity + delta),
                      }
                    : s
                )
              : [
                  ...p.stocks,
                  {
                    boutiqueId: doc.boutiqueId,
                    quantity: organization.allowNegativeStock ? delta : Math.max(0, delta),
                  },
                ];
            return { ...p, stocks: nextStocks };
          })
        );
      }

      if (stockMovs.length > 0) {
        setStockMovements((prev) => [...stockMovs, ...prev]);
      }
    }

    let linkedSaleId = doc.linkedSaleId;
    if ((doc.docType === 'FACTURE' || isCustomerReturn) && !linkedSaleId) {
      const sign = isCustomerReturn ? -1 : 1;
      const saleId = generateClientUuid();
      const paidPortion = Math.min(doc.totalTTC, Math.max(0, doc.amountPaid));
      const creditPortion = Math.max(0, doc.totalTTC - paidPortion);
      const payments: Sale['payments'] = [];
      if (paidPortion > 0) {
        payments.push({
          method: 'ESPECES',
          amount: sign * paidPortion,
          reference: doc.docNumber,
        });
      }
      if (creditPortion > 0 || payments.length === 0) {
        payments.push({
          method: 'CREDIT_CLIENT',
          amount: sign * creditPortion,
          reference: doc.docNumber,
        });
      }

      const linkedSale: Sale = {
        id: saleId,
        ticketNumber: doc.docNumber,
        boutiqueId: doc.boutiqueId,
        sellerId: doc.representativeId || currentUser.id,
        sellerName: doc.representativeName || currentUser.name,
        customerId: doc.customerId,
        customerName:
          doc.billingMode === 'COMMERCIAL'
            ? `Commercial · ${doc.representativeName || doc.customerName}`
            : doc.customerName,
        date: nowIso,
        items: doc.items.map((i) => ({
          productId: i.productId || i.id,
          productName: i.designation,
          productReference: i.productReference,
          sku: i.sku || i.productReference || 'COM',
          unitPrice: i.quantity > 0 ? Math.round(i.totalTTC / i.quantity) : i.unitPriceHT,
          purchasePrice: i.purchasePrice || 0,
          quantity: sign * i.quantity,
          discountPercent: i.discountPercent,
          total: sign * i.totalTTC,
        })),
        subtotal: sign * doc.subtotalHT,
        discountAmount: sign * doc.discountAmount,
        vatAmount: sign * doc.vatAmount,
        total: sign * doc.totalTTC,
        payments,
        amountPaid: sign * paidPortion,
        changeReturned: 0,
        status: isCustomerReturn ? 'RETURNED' : 'COMPLETED',
        returnReason: isCustomerReturn ? doc.returnReason : undefined,
        returnedAt: isCustomerReturn ? nowIso : undefined,
      };
      setSales((prev) => [linkedSale, ...prev]);
      linkedSaleId = saleId;

      if (doc.billingMode === 'CLIENT' && doc.customerId && creditPortion !== 0) {
        setCustomers((prev) =>
          prev.map((c) =>
            c.id === doc.customerId
              ? { ...c, currentDebt: Math.max(0, c.currentDebt + sign * creditPortion) }
              : c
          )
        );
      }
    }

    // Imputation automatique d'un avoir sur les commandes fournisseur impayées lors d'un Retour Fournisseur validé
    if (isSupplierReturn && doc.supplierId && !doc.validatedAt) {
      const creditToOffset = Math.max(0, doc.totalTTC - Math.max(0, doc.amountPaid));
      if (creditToOffset > 0) {
        const unpaidOrders = purchaseOrders
          .filter(
            (po) =>
              po.supplierId === doc.supplierId &&
              po.status !== 'ANNULE' &&
              po.totalTTC - po.amountPaid > 0
          )
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

        let remainingCredit = creditToOffset;
        const allocations = new Map<string, number>();
        const allocatedRefs: string[] = [];

        for (const po of unpaidOrders) {
          if (remainingCredit <= 0) break;
          const rem = Math.max(0, po.totalTTC - po.amountPaid);
          const applied = Math.min(rem, remainingCredit);
          if (applied > 0) {
            allocations.set(po.id, applied);
            allocatedRefs.push(po.orderNumber);
            remainingCredit -= applied;
          }
        }

        const totalApplied = creditToOffset - remainingCredit;
        if (totalApplied > 0 && allocations.size > 0) {
          const totalBefore = unpaidOrders.reduce(
            (sum, po) => sum + Math.max(0, po.totalTTC - po.amountPaid),
            0
          );
          setPurchaseOrders((prev) =>
            prev.map((po) => {
              const inc = allocations.get(po.id);
              if (!inc) return po;
              const nextPaid = Math.min(po.totalTTC, po.amountPaid + inc);
              return {
                ...po,
                amountPaid: nextPaid,
                paymentStatus: nextPaid >= po.totalTTC ? 'PAYE' : 'PARTIEL',
              };
            })
          );

          const settlement: Settlement = {
            id: `reg-retf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            reference: doc.docNumber,
            direction: 'FOURNISSEUR',
            partyId: doc.supplierId,
            partyName: doc.supplierName || doc.customerName,
            boutiqueId: doc.boutiqueId,
            date: nowIso,
            amount: totalApplied,
            method: 'ESPECES',
            paymentReference: doc.docNumber,
            targetReference: allocatedRefs.join(', '),
            balanceBefore: totalBefore,
            balanceAfter: Math.max(0, totalBefore - totalApplied),
            notes: `Avoir / Retour fournisseur ${doc.docNumber}${
              doc.returnReason ? ` (${doc.returnReason})` : ''
            }`,
            recordedBy: currentUser.name,
          };
          setSettlements((prev) => [settlement, ...prev]);
        }
      }
    }

    return {
      ...doc,
      linkedSaleId,
      validatedAt: doc.validatedAt || nowIso,
      updatedAt: nowIso,
    };
  };

  const createCommercialDocument: AppContextType['createCommercialDocument'] = (data) => {
    if (!subscription.consumeOperation('POS_SALE')) {
      return { ok: false, error: "Quota d'opérations atteint pour cette période." };
    }
    const cleanCustomerName = (data.supplierName || data.customerName).trim();
    if (!cleanCustomerName) {
      return {
        ok: false,
        error:
          data.billingMode === 'FOURNISSEUR'
            ? 'Veuillez sélectionner un fournisseur.'
            : 'Veuillez sélectionner un client ou un commercial à facturer.',
      };
    }
    if (data.items.length === 0) {
      return { ok: false, error: 'Ajoutez au moins une ligne article à la pièce commerciale.' };
    }

    const totals = computeCommercialTotals(
      data.items,
      data.globalDiscountPercent,
      data.netWeight,
      data.grossWeight
    );
    const nowIso = new Date().toISOString();
    const docNumber = (data.docNumber || '').trim() || generateCommercialDocNumber(data.docType);
    const initialStatus: CommercialDocStatus =
      data.status || (data.docType === 'FACTURE' ? 'A_COMPTABILISER' : 'BROUILLON');
    const amountPaid = Math.min(totals.totalTTC, Math.max(0, Math.round(data.amountPaid || 0)));

    let newDoc: CommercialDocument = {
      id: `cdoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      docType: data.docType,
      docNumber,
      date: data.date || nowIso.slice(0, 10),
      deliveryDate: data.deliveryDate || undefined,
      deliveryDateMode: data.deliveryDateMode || 'Prévues',
      status: initialStatus,
      billingMode: data.billingMode,
      customerId: data.customerId || undefined,
      customerCode: data.customerCode || undefined,
      customerName: cleanCustomerName,
      supplierId: data.supplierId || undefined,
      supplierName: data.supplierName?.trim() || undefined,
      returnReason: data.returnReason?.trim() || undefined,
      restockOnValidation: data.restockOnValidation ?? true,
      sourceDocNumber: data.sourceDocNumber?.trim() || undefined,
      representativeId: data.representativeId || undefined,
      representativeName: data.representativeName || undefined,
      boutiqueId: data.boutiqueId,
      reference: data.reference?.trim() || undefined,
      affaire: data.affaire?.trim() || undefined,
      headerNote: data.headerNote?.trim() || undefined,
      shippingMethod: data.shippingMethod?.trim() || undefined,
      performedBy: data.performedBy?.trim() || currentUser.name,
      destination: data.destination?.trim() || undefined,
      tariffGrid: data.tariffGrid?.trim() || 'Tarif Standard',
      globalDiscountPercent: Math.min(100, Math.max(0, data.globalDiscountPercent || 0)),
      footerNote: data.footerNote?.trim() || undefined,
      items: totals.items,
      netWeight: totals.netWeight,
      grossWeight: totals.grossWeight,
      subtotalHT: totals.subtotalHT,
      discountAmount: totals.discountAmount,
      vatAmount: totals.vatAmount,
      totalTTC: totals.totalTTC,
      amountPaid,
      transformedFromId: data.transformedFromId,
      transformedFromNumber: data.transformedFromNumber,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: currentUser.name,
    };

    if (initialStatus === 'VALIDEE' || initialStatus === 'COMPTABILISEE') {
      newDoc = applyCommercialValidationSideEffects(newDoc);
      if (initialStatus === 'COMPTABILISEE') {
        newDoc.postedAt = nowIso;
      }
    }

    setCommercialDocuments((prev) => [newDoc, ...prev]);
    appendAuditLogs([
      {
        actionType: 'COMMERCIAL_DOCUMENT',
        severity:
          newDoc.docType === 'RETOUR_CLIENT' || newDoc.docType === 'RETOUR_FOURNISSEUR'
            ? 'WARNING'
            : 'INFO',
        targetLabel: `${newDoc.docNumber} · ${newDoc.customerName}`,
        summary: `Création ${newDoc.docType.replace('_', ' ')} ${newDoc.docNumber} (${
          newDoc.billingMode === 'COMMERCIAL'
            ? 'Commercial'
            : newDoc.billingMode === 'FOURNISSEUR'
              ? 'Fournisseur'
              : 'Client'
        }${newDoc.representativeName ? ` · Rep: ${newDoc.representativeName}` : ''})`,
        boutiqueId: newDoc.boutiqueId,
        afterValue: `${formatMoney(newDoc.totalTTC)} (${newDoc.status})`,
        financialImpact:
          newDoc.docType === 'FACTURE'
            ? newDoc.totalTTC
            : newDoc.docType === 'RETOUR_CLIENT' || newDoc.docType === 'AVOIR'
              ? -newDoc.totalTTC
              : 0,
        reason: newDoc.returnReason,
      },
    ]);

    return { ok: true, document: newDoc };
  };

  const updateCommercialDocument: AppContextType['updateCommercialDocument'] = (doc) => {
    const existing = commercialDocuments.find((d) => d.id === doc.id);
    if (!existing) {
      return { ok: false, error: 'Pièce commerciale introuvable.' };
    }
    const totals = computeCommercialTotals(
      doc.items,
      doc.globalDiscountPercent,
      doc.netWeight,
      doc.grossWeight
    );
    const nowIso = new Date().toISOString();
    let updatedDoc: CommercialDocument = {
      ...doc,
      items: totals.items,
      subtotalHT: totals.subtotalHT,
      discountAmount: totals.discountAmount,
      vatAmount: totals.vatAmount,
      totalTTC: totals.totalTTC,
      netWeight: totals.netWeight,
      grossWeight: totals.grossWeight,
      amountPaid: Math.min(totals.totalTTC, Math.max(0, Math.round(doc.amountPaid || 0))),
      updatedAt: nowIso,
    };

    if (
      (updatedDoc.status === 'VALIDEE' || updatedDoc.status === 'COMPTABILISEE') &&
      !updatedDoc.validatedAt
    ) {
      updatedDoc = applyCommercialValidationSideEffects(updatedDoc);
      if (updatedDoc.status === 'COMPTABILISEE' && !updatedDoc.postedAt) {
        updatedDoc.postedAt = nowIso;
      }
    }

    setCommercialDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)));
    return { ok: true, document: updatedDoc };
  };

  const validateCommercialDocument: AppContextType['validateCommercialDocument'] = (docId) => {
    const existing = commercialDocuments.find((d) => d.id === docId);
    if (!existing) {
      return { ok: false, error: 'Pièce introuvable.' };
    }
    if (existing.status === 'ANNULEE') {
      return { ok: false, error: 'Une pièce annulée ne peut pas être validée.' };
    }
    if (existing.items.length === 0) {
      return { ok: false, error: 'Ajoutez au moins un article avant de valider la pièce.' };
    }

    const withEffects = applyCommercialValidationSideEffects({
      ...existing,
      status: existing.status === 'COMPTABILISEE' ? 'COMPTABILISEE' : 'VALIDEE',
    });

    setCommercialDocuments((prev) =>
      prev.map((d) => (d.id === docId ? withEffects : d))
    );
    appendAuditLogs([
      {
        actionType: 'COMMERCIAL_DOCUMENT',
        severity: 'WARNING',
        targetLabel: `${withEffects.docNumber} · ${withEffects.customerName}`,
        summary: `Validation de la pièce ${withEffects.docNumber} (${withEffects.docType.replace('_', ' ')})`,
        boutiqueId: withEffects.boutiqueId,
        beforeValue: existing.status,
        afterValue: withEffects.status,
        financialImpact: withEffects.docType === 'FACTURE' ? withEffects.totalTTC : 0,
      },
    ]);
    return { ok: true, document: withEffects };
  };

  const postCommercialDocument: AppContextType['postCommercialDocument'] = (docId) => {
    const existing = commercialDocuments.find((d) => d.id === docId);
    if (!existing) {
      return { ok: false, error: 'Pièce introuvable.' };
    }
    if (existing.status === 'ANNULEE') {
      return { ok: false, error: 'Impossible de comptabiliser une pièce annulée.' };
    }
    const nowIso = new Date().toISOString();
    const validated = existing.validatedAt
      ? existing
      : applyCommercialValidationSideEffects(existing);
    const posted: CommercialDocument = {
      ...validated,
      status: 'COMPTABILISEE',
      postedAt: validated.postedAt || nowIso,
      updatedAt: nowIso,
    };
    setCommercialDocuments((prev) => prev.map((d) => (d.id === docId ? posted : d)));
    appendAuditLogs([
      {
        actionType: 'COMMERCIAL_DOCUMENT',
        severity: 'INFO',
        targetLabel: `${posted.docNumber} · ${posted.customerName}`,
        summary: `Comptabilisation de ${posted.docNumber}`,
        boutiqueId: posted.boutiqueId,
        beforeValue: existing.status,
        afterValue: 'COMPTABILISEE',
        financialImpact: posted.totalTTC,
      },
    ]);
    return { ok: true, document: posted };
  };

  const transformCommercialDocument: AppContextType['transformCommercialDocument'] = (
    docId,
    targetType
  ) => {
    const source = commercialDocuments.find((d) => d.id === docId);
    if (!source) {
      return { ok: false, error: 'Document source introuvable.' };
    }
    const result = createCommercialDocument({
      docType: targetType,
      date: new Date().toISOString().slice(0, 10),
      deliveryDate: source.deliveryDate,
      deliveryDateMode: source.deliveryDateMode,
      status: targetType === 'FACTURE' ? 'A_COMPTABILISER' : 'BROUILLON',
      billingMode:
        targetType === 'RETOUR_FOURNISSEUR'
          ? 'FOURNISSEUR'
          : source.billingMode === 'FOURNISSEUR'
            ? 'CLIENT'
            : source.billingMode,
      customerId: source.customerId,
      customerCode: source.customerCode,
      customerName: source.customerName,
      supplierId: source.supplierId,
      supplierName: source.supplierName,
      returnReason: source.returnReason,
      restockOnValidation: source.restockOnValidation ?? true,
      sourceDocNumber: source.docNumber,
      representativeId: source.representativeId,
      representativeName: source.representativeName,
      boutiqueId: source.boutiqueId,
      reference: source.reference || source.docNumber,
      affaire: source.affaire,
      headerNote: source.headerNote,
      shippingMethod: source.shippingMethod,
      performedBy: source.performedBy,
      destination: source.destination,
      tariffGrid: source.tariffGrid,
      globalDiscountPercent: source.globalDiscountPercent,
      footerNote: source.footerNote,
      items: source.items.map((item) => ({
        ...item,
        id: `citem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      })),
      netWeight: source.netWeight,
      grossWeight: source.grossWeight,
      amountPaid: 0,
      transformedFromId: source.id,
      transformedFromNumber: source.docNumber,
    });
    return result;
  };

  const recordCommercialDocumentPayment: AppContextType['recordCommercialDocumentPayment'] = ({
    docId,
    amount,
    method,
    paymentReference,
    notes,
  }) => {
    const doc = commercialDocuments.find((d) => d.id === docId);
    if (!doc) return { ok: false, error: 'Pièce introuvable.' };
    const cleanAmount = Math.round(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return { ok: false, error: 'Montant invalide.' };
    }
    const remaining = Math.max(0, doc.totalTTC - doc.amountPaid);
    if (remaining <= 0) {
      return { ok: false, error: 'Cette facture est déjà intégralement réglée.' };
    }
    const applied = Math.min(remaining, cleanAmount);
    const nowIso = new Date().toISOString();

    setCommercialDocuments((prev) =>
      prev.map((d) =>
        d.id === docId
          ? {
              ...d,
              amountPaid: Math.min(d.totalTTC, d.amountPaid + applied),
              updatedAt: nowIso,
            }
          : d
      )
    );

    if (doc.billingMode === 'CLIENT' && doc.customerId && doc.validatedAt) {
      const cust = customers.find((c) => c.id === doc.customerId);
      if (cust && cust.currentDebt > 0) {
        recordCustomerSettlement({
          customerId: doc.customerId,
          boutiqueId: doc.boutiqueId,
          amount: applied,
          method,
          paymentReference: paymentReference || doc.docNumber,
          saleId: doc.linkedSaleId,
          notes: notes || `Règlement pièce commerciale ${doc.docNumber}`,
        });
      }
    }

    appendAuditLogs([
      {
        actionType: 'SETTLEMENT_RECORDED',
        severity: 'INFO',
        targetLabel: `${doc.docNumber} · ${doc.customerName}`,
        summary: `Encaissement de ${formatMoney(applied)} sur pièce ${doc.docNumber}`,
        boutiqueId: doc.boutiqueId,
        beforeValue: `Reste ${formatMoney(remaining)}`,
        afterValue: `Reste ${formatMoney(Math.max(0, remaining - applied))}`,
        financialImpact: applied,
      },
    ]);

    return { ok: true };
  };

  const deleteCommercialDocument: AppContextType['deleteCommercialDocument'] = (docId) => {
    const target = commercialDocuments.find((d) => d.id === docId);
    if (!target) {
      return { ok: false, error: 'Pièce introuvable.' };
    }
    if (target.status === 'COMPTABILISEE' && currentUser.role !== 'DIRECTRICE') {
      return {
        ok: false,
        error: 'Seul l’Administrateur peut supprimer une pièce déjà comptabilisée.',
      };
    }
    setCommercialDocuments((prev) => prev.filter((d) => d.id !== docId));
    appendAuditLogs([
      {
        actionType: 'COMMERCIAL_DOCUMENT',
        severity: 'CRITICAL',
        targetLabel: `${target.docNumber} · ${target.customerName}`,
        summary: `Suppression de la pièce commerciale ${target.docNumber}`,
        boutiqueId: target.boutiqueId,
        beforeValue: `${formatMoney(target.totalTTC)} (${target.status})`,
        afterValue: 'Supprimée',
      },
    ]);
    return { ok: true };
  };

  const exportOrganizationSnapshot = (): Record<string, unknown> => ({
    version: 1,
    exportedAt: new Date().toISOString(),
    exportedBy: currentUser.email || currentUser.name,
    organization,
    boutiques,
    products,
    sales,
    expenses,
    customers,
    shiftClosures,
    salesRepGoals,
    transferNotes,
    stockMovements,
    inventoryHistory,
    suppliers,
    purchaseOrders,
    settlements,
    commercialDocuments,
    auditLogs,
  });

  const restoreOrganizationSnapshot = (
    raw: unknown
  ): { ok: boolean; error?: string } => {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Format de sauvegarde JSON invalide.' };
    }
    const snap = raw as Record<string, unknown>;
    if (!snap.organization || !Array.isArray(snap.boutiques) || !Array.isArray(snap.products)) {
      return {
        ok: false,
        error: 'Ce fichier JSON ne correspond pas à une sauvegarde complète d’organisation.',
      };
    }
    const restoredOrg = snap.organization as Organization;
    setOrganization({
      ...restoredOrg,
      holdInvoiceSettings: {
        ...DEFAULT_HOLD_INVOICE_SETTINGS,
        ...(restoredOrg.holdInvoiceSettings || {}),
      },
      productCategories: Array.isArray(restoredOrg.productCategories)
        ? restoredOrg.productCategories
        : DEFAULT_PRODUCT_CATEGORIES,
    });
    setBoutiques(snap.boutiques as Boutique[]);
    setProducts(ensureProductsHaveReferences(snap.products as Product[]).products);
    if (Array.isArray(snap.sales)) setSales(snap.sales as Sale[]);
    if (Array.isArray(snap.expenses)) setExpenses(snap.expenses as Expense[]);
    if (Array.isArray(snap.customers)) setCustomers(snap.customers as Customer[]);
    if (Array.isArray(snap.shiftClosures))
      setShiftClosures(snap.shiftClosures as ShiftClosure[]);
    if (Array.isArray(snap.salesRepGoals))
      setSalesRepGoals(snap.salesRepGoals as SalesRepGoal[]);
    if (Array.isArray(snap.transferNotes))
      setTransferNotes(snap.transferNotes as TransferNote[]);
    if (Array.isArray(snap.stockMovements))
      setStockMovements(snap.stockMovements as StockMovement[]);
    if (Array.isArray(snap.inventoryHistory))
      setInventoryHistory(snap.inventoryHistory as InventorySession[]);
    if (Array.isArray(snap.suppliers)) setSuppliers(snap.suppliers as Supplier[]);
    if (Array.isArray(snap.purchaseOrders))
      setPurchaseOrders(snap.purchaseOrders as PurchaseOrder[]);
    if (Array.isArray(snap.settlements))
      setSettlements(snap.settlements as Settlement[]);
    if (Array.isArray(snap.commercialDocuments))
      setCommercialDocuments(snap.commercialDocuments as CommercialDocument[]);
    if (Array.isArray(snap.auditLogs)) setAuditLogs(snap.auditLogs as AuditLogEntry[]);

    return { ok: true };
  };

  const resetToDefaults = () => {
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}organization`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}boutiques`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}users`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}products`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}sales`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}expenses`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}customers`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}shift_closures`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}sales_rep_goals`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}transfer_notes`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}stock_movements`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}inventory_history`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}suppliers`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}purchase_orders`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}settlements`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}held_invoices`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}commercial_docs`);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}audit_logs`);

    setOrganization(INITIAL_ORGANIZATION);
    setCurrency(INITIAL_ORGANIZATION.defaultCurrency);
    setBoutiques(INITIAL_BOUTIQUES);
    if (auth.isAuthenticated && auth.user) {
      const preservedUser: User = {
        id: auth.user.id,
        name: auth.user.nom,
        email: auth.user.email,
        role: mapAuthRole(auth.user.role),
        boutiqueId: auth.user.role === 'Administrateur' ? 'all' : 'b1',
        phone: auth.user.telephone,
        jobTitle: auth.user.role,
        isActive: true,
        lastLogin: new Date().toISOString(),
      };
      setUsers([preservedUser]);
      setCurrentUserId(preservedUser.id);
    } else {
      setUsers([]);
      setCurrentUserId('');
    }
    setSelectedBoutiqueId('b1');
    setProducts([]);
    setSales([]);
    setExpenses([]);
    setCustomers([]);
    setShiftClosures([]);
    setSalesRepGoals([]);
    setTransferNotes([]);
    setStockMovements([]);
    setInventoryHistory([]);
    setSuppliers([]);
    setPurchaseOrders([]);
    setSettlements([]);
    setHeldInvoices([]);
    setCommercialDocuments([]);
    setAuditLogs([]);
    void clearOperationalDataInDexie(false);
  };

  return (
    <AppContext.Provider
      value={{
        organization,
        updateOrganization,
        createOrganization,
        isAuthenticated,
        loginWithEmail,
        loginWithPin,
        switchUserWithPassword,
        logout,
        boutiques,
        selectedBoutiqueId,
        setSelectedBoutiqueId,
        currentBoutique,
        addBoutique,
        updateBoutique,
        deleteBoutique,
        users,
        currentUser,
        addUser,
        updateUser,
        toggleUserActive,
        deleteUser,
        currency,
        setCurrency,
        formatMoney,
        activeTab,
        setActiveTab,
        canAccessTab,
        adminSubTab,
        setAdminSubTab,
        openAdminSection,
        productCategories,
        addProductCategory,
        renameProductCategory,
        deleteProductCategory,
        products,
        addProduct,
        updateProduct,
        deleteProduct,
        getProductStockInBoutique,
        recordStockAdjustment,
        recordStockBordereau,
        recordInventorySession,
        updateInventorySession,
        transferStock,
        transferNotes,
        stockMovements,
        inventoryHistory,
        sales,
        recordSale,
        processReturn,
        customers,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        holdInvoiceSettings,
        heldInvoices: activeHeldInvoices,
        holdCurrentCart,
        removeHeldInvoice,
        getReservedStockInBoutique,
        shiftClosures,
        recordShiftClosure,
        expenses,
        addExpense,
        updateExpenseStatus,
        deleteExpense,
        getCashRegisterSummary,
        suppliers,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        purchaseOrders,
        createPurchaseOrder,
        updatePurchaseOrder,
        removePurchaseOrderItem,
        receivePurchaseOrder,
        updatePurchaseOrderStatus,
        recordPurchasePayment,
        deletePurchaseOrder,
        settlements,
        recordCustomerSettlement,
        recordSupplierSettlement,
        deleteSettlement,
        salesRepGoals,
        updateSalesRepGoal,
        commercialDocuments,
        pendingCommercialRepId,
        openCommercialForRep,
        clearPendingCommercialRepId,
        generateCommercialDocNumber,
        createCommercialDocument,
        updateCommercialDocument,
        validateCommercialDocument,
        postCommercialDocument,
        transformCommercialDocument,
        recordCommercialDocumentPayment,
        deleteCommercialDocument,
        auditLogs,
        syncRuntime,
        syncPendingOfflineData,
        retryErrorSale,
        updateSyncAlertStatus,
        exportOrganizationSnapshot,
        restoreOrganizationSnapshot,
        resetToDefaults,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
