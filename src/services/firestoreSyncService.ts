import { User as FirebaseUser } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Boutique,
  CurrencyCode,
  Expense,
  Organization,
  Product,
  Sale,
} from '../types';
import { OperationType, db, handleFirestoreError } from './firebase';

export interface FirestoreWorkspaceDoc {
  id: string;
  ownerId: string;
  name: string;
  tradeName: string;
  sector: string;
  country: string;
  city: string;
  defaultCurrency: CurrencyCode;
  defaultVatRate: number;
  allowNegativeStock: boolean;
  taxId?: string;
  receiptFooter?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

const VALID_UNITS = ['pièce', 'carton', 'kg', 'litre', 'paquet', 'boîte'] as const;
const VALID_CURRENCIES: CurrencyCode[] = ['XAF', 'XOF', 'EUR', 'USD', 'GNF'];

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

function clampString(value: string | undefined | null, maxLen: number, fallback = ''): string {
  const normalized = (value ?? '').trim();
  if (!normalized) return fallback;
  return normalized.slice(0, maxLen);
}

export async function ensureUserProfilesInFirestore(
  user: FirebaseUser,
  activeWorkspaceId?: string
): Promise<void> {
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const publicPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    const publicRef = doc(db, 'users', uid);
    const publicSnap = await getDoc(publicRef);

    const safeDisplayName = clampString(
      user.displayName || user.email?.split('@')[0],
      120,
      'Utilisateur'
    );
    const safeWorkspace = activeWorkspaceId
      ? sanitizeFirestoreId(activeWorkspaceId, 'ws')
      : undefined;

    if (!publicSnap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName: safeDisplayName,
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeWorkspace) payload.activeWorkspaceId = safeWorkspace;
      await setDoc(publicRef, payload);
    } else {
      const existingData = publicSnap.data();
      const updatePayload: Record<string, unknown> = {
        uid,
        displayName: safeDisplayName,
        role: existingData.role || 'user',
        createdAt: existingData.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeWorkspace || existingData.activeWorkspaceId) {
        updatePayload.activeWorkspaceId = safeWorkspace || existingData.activeWorkspaceId;
      }
      await setDoc(publicRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  try {
    const privateRef = doc(db, 'users', uid, 'private', 'info');
    const privateSnap = await getDoc(privateRef);
    const safeEmail = clampString(user.email, 180, 'utilisateur@domaine.com');

    if (!privateSnap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        email: safeEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.phoneNumber) {
        payload.phone = clampString(user.phoneNumber, 40);
      }
      await setDoc(privateRef, payload);
    } else {
      const existingPii = privateSnap.data();
      const updatePayload: Record<string, unknown> = {
        uid,
        email: safeEmail,
        createdAt: existingPii.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.phoneNumber || existingPii.phone) {
        updatePayload.phone = clampString(user.phoneNumber || existingPii.phone, 40);
      }
      await setDoc(privateRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function upsertWorkspaceInFirestore(
  uid: string,
  org: Organization
): Promise<string> {
  const ownerId = sanitizeFirestoreId(uid, 'owner');
  const workspaceId = sanitizeFirestoreId(org.id || `ws_${ownerId}`, 'ws');
  const path = `workspaces/${workspaceId}`;

  try {
    const ref = doc(db, 'workspaces', workspaceId);
    const snap = await getDoc(ref);
    const existingCreatedAt = snap.exists() ? snap.data().createdAt : null;

    const payload: Record<string, unknown> = {
      id: workspaceId,
      ownerId,
      name: clampString(org.name, 160, 'Mon Organisation'),
      tradeName: clampString(org.tradeName || org.name, 120, 'Mon Enseigne'),
      sector: clampString(org.sector, 80, 'Alimentation'),
      country: clampString(org.country, 80, 'Cameroun'),
      city: clampString(org.city, 80, 'Douala'),
      defaultCurrency: VALID_CURRENCIES.includes(org.defaultCurrency)
        ? org.defaultCurrency
        : 'XAF',
      defaultVatRate: Math.min(100, Math.max(0, Number(org.defaultVatRate) || 0)),
      allowNegativeStock: Boolean(org.allowNegativeStock),
      createdAt: existingCreatedAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (org.taxId) payload.taxId = clampString(org.taxId, 64);
    if (org.receiptFooter) payload.receiptFooter = clampString(org.receiptFooter, 240);

    await setDoc(ref, payload);
    return workspaceId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncWorkspaceEntitiesToFirestore(params: {
  uid: string;
  organization: Organization;
  boutiques: Boutique[];
  products: Product[];
  sales: Sale[];
  expenses: Expense[];
}): Promise<{
  workspaceId: string;
  syncedCounts: { boutiques: number; products: number; sales: number; expenses: number };
}> {
  const ownerId = sanitizeFirestoreId(params.uid, 'owner');
  const workspaceId = await upsertWorkspaceInFirestore(ownerId, params.organization);

  let bCount = 0;
  for (const b of params.boutiques.slice(0, 50)) {
    const bId = sanitizeFirestoreId(b.id, 'b');
    const path = `workspaces/${workspaceId}/boutiques/${bId}`;
    try {
      const ref = doc(db, 'workspaces', workspaceId, 'boutiques', bId);
      const snap = await getDoc(ref);
      const payload: Record<string, unknown> = {
        id: bId,
        workspaceId,
        ownerId,
        name: clampString(b.name, 120, 'Boutique'),
        code: clampString(b.code, 32, 'POS-01'),
        isDepot: Boolean(b.isDepot),
        createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (b.city) payload.city = clampString(b.city, 80);
      if (b.address) payload.address = clampString(b.address, 200);
      if (b.phone) payload.phone = clampString(b.phone, 40);
      if (b.managerName) payload.managerName = clampString(b.managerName, 120);
      await setDoc(ref, payload);
      bCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  let pCount = 0;
  for (const p of params.products.slice(0, 100)) {
    const pId = sanitizeFirestoreId(p.id, 'p');
    const path = `workspaces/${workspaceId}/products/${pId}`;
    try {
      const ref = doc(db, 'workspaces', workspaceId, 'products', pId);
      const snap = await getDoc(ref);
      const stockTotal = p.stocks.reduce((sum, s) => sum + Number(s.quantity || 0), 0);
      const payload: Record<string, unknown> = {
        id: pId,
        workspaceId,
        ownerId,
        sku: clampString(p.sku, 64, pId),
        name: clampString(p.name, 160, 'Produit'),
        category: clampString(p.category, 80, 'Alimentation & Épicerie'),
        unit: VALID_UNITS.includes(p.unit) ? p.unit : 'pièce',
        purchasePrice: Math.max(0, Number(p.purchasePrice) || 0),
        sellingPrice: Math.max(0, Number(p.sellingPrice) || 0),
        vatRate: Math.min(100, Math.max(0, Number(p.vatRate) || 0)),
        minThreshold: Math.max(0, Number(p.minThreshold) || 0),
        stockTotal,
        createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (p.barcode) payload.barcode = clampString(p.barcode, 64);
      if (p.supplier) payload.supplier = clampString(p.supplier, 120);
      await setDoc(ref, payload);
      pCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  let sCount = 0;
  for (const s of params.sales.slice(0, 100)) {
    const sId = sanitizeFirestoreId(s.id, 'sale');
    const path = `workspaces/${workspaceId}/sales/${sId}`;
    try {
      const ref = doc(db, 'workspaces', workspaceId, 'sales', sId);
      const snap = await getDoc(ref);
      const existingData = snap.exists() ? snap.data() : null;
      if (existingData?.status === 'RETURNED') {
        continue;
      }
      const itemCount = s.items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
      const payload: Record<string, unknown> = {
        id: sId,
        workspaceId,
        ownerId,
        ticketNumber: clampString(s.ticketNumber, 64, sId),
        boutiqueId: sanitizeFirestoreId(s.boutiqueId, 'b1'),
        sellerName: clampString(s.sellerName, 120, 'Opérateur'),
        total: Number(s.total) || 0,
        itemCount,
        status: existingData ? s.status : 'COMPLETED',
        createdAt: existingData?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (s.returnReason) payload.returnReason = clampString(s.returnReason, 240);
      await setDoc(ref, payload);
      sCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  let eCount = 0;
  for (const ex of params.expenses.slice(0, 100)) {
    const eId = sanitizeFirestoreId(ex.id, 'exp');
    const path = `workspaces/${workspaceId}/expenses/${eId}`;
    try {
      const ref = doc(db, 'workspaces', workspaceId, 'expenses', eId);
      const snap = await getDoc(ref);
      const existingData = snap.exists() ? snap.data() : null;
      if (existingData?.status === 'VALIDE' || existingData?.status === 'REJETE') {
        continue;
      }
      const payload: Record<string, unknown> = {
        id: eId,
        workspaceId,
        ownerId,
        reference: clampString(ex.reference, 64, eId),
        boutiqueId: sanitizeFirestoreId(ex.boutiqueId, 'b1'),
        category: clampString(ex.category, 120, 'Fournitures & Emballages'),
        description: clampString(ex.description, 300, 'Dépense opérationnelle'),
        amount: Math.max(1, Number(ex.amount) || 1),
        paymentSource: ex.paymentSource || 'CAISSE',
        status: ex.status || 'EN_ATTENTE',
        requestedBy: clampString(ex.requestedBy, 120, 'Opérateur'),
        createdAt: existingData?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (ex.approvedBy) payload.approvedBy = clampString(ex.approvedBy, 120);
      await setDoc(ref, payload);
      eCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return {
    workspaceId,
    syncedCounts: {
      boutiques: bCount,
      products: pCount,
      sales: sCount,
      expenses: eCount,
    },
  };
}

export function subscribeToUserWorkspaces(
  uid: string,
  onData: (workspaces: FirestoreWorkspaceDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const ownerId = sanitizeFirestoreId(uid, 'owner');
  const q = query(collection(db, 'workspaces'), where('ownerId', '==', ownerId), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as FirestoreWorkspaceDoc);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'workspaces');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchWorkspaceSubcollectionCounts(
  uid: string,
  workspaceId: string
): Promise<{ boutiques: number; products: number; sales: number; expenses: number }> {
  const ownerId = sanitizeFirestoreId(uid, 'owner');
  const safeWs = sanitizeFirestoreId(workspaceId, 'ws');

  const countFor = async (sub: string): Promise<number> => {
    const path = `workspaces/${safeWs}/${sub}`;
    try {
      const q = query(
        collection(db, 'workspaces', safeWs, sub),
        where('ownerId', '==', ownerId),
        limit(500)
      );
      const snap = await getDocs(q);
      return snap.size;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const [boutiques, products, sales, expenses] = await Promise.all([
    countFor('boutiques'),
    countFor('products'),
    countFor('sales'),
    countFor('expenses'),
  ]);

  return { boutiques, products, sales, expenses };
}
