import { User as FirebaseUser } from 'firebase/auth';
import {
  DocumentData,
  Query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  Timestamp,
  collection,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
} from 'firebase/firestore';
import {
  Boutique,
  CurrencyCode,
  Customer,
  Expense,
  Organization,
  Product,
  ProductCategory,
  Sale,
} from '../types';
import {
  DexieAlerteSyncRow,
  DexieLigneVenteRow,
  DexieVenteRow,
  SyncAlertStatut,
  SyncAlertType,
} from '../db/boutiqueDb';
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

export function timestampToIso(value: unknown, fallbackIso = new Date().toISOString()): string {
  if (!value) return fallbackIso;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return fallbackIso;
}

export function isNetworkOrTransientFirestoreError(error: unknown): boolean {
  const code = String((error as { code?: string })?.code || '').toLowerCase();
  const msg = String((error as { message?: string })?.message || error || '').toLowerCase();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('aborted') ||
    code.includes('resource-exhausted') ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('timeout')
  );
}

export async function testFirestoreReachability(uid?: string | null): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    if (uid) {
      const safeUid = sanitizeFirestoreId(uid, 'user');
      await getDocFromServer(doc(db, 'users', safeUid));
      return true;
    }
    await getDocFromServer(doc(db, 'users', '_health_ping_'));
    return true;
  } catch (error) {
    const code = String((error as { code?: string })?.code || '').toLowerCase();
    // permission-denied or not-found means Cloud Firestore backend WAS reached
    if (code.includes('permission-denied') || code.includes('not-found')) {
      return true;
    }
    return !isNetworkOrTransientFirestoreError(error);
  }
}

export async function ensureUserProfilesInFirestore(
  user: FirebaseUser,
  activeWorkspaceId?: string
): Promise<void> {
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const publicPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  const safeDisplayName = clampString(
    user.displayName || user.email?.split('@')[0],
    120,
    'Utilisateur'
  );
  const safeWorkspace = activeWorkspaceId
    ? sanitizeFirestoreId(activeWorkspaceId, 'ws')
    : undefined;
  const safeEmail = clampString(user.email, 180, 'utilisateur@domaine.com');

  const syncPublic = async () => {
    try {
      const publicRef = doc(db, 'users', uid);
      const publicSnap = await getDoc(publicRef);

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
        const nextWorkspace = safeWorkspace || existingData.activeWorkspaceId;
        const needsUpdate =
          existingData.displayName !== safeDisplayName ||
          (nextWorkspace && existingData.activeWorkspaceId !== nextWorkspace);
        if (!needsUpdate) return;

        const updatePayload: Record<string, unknown> = {
          uid,
          displayName: safeDisplayName,
          role: existingData.role || 'user',
          createdAt: existingData.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (nextWorkspace) {
          updatePayload.activeWorkspaceId = nextWorkspace;
        }
        await setDoc(publicRef, updatePayload);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, publicPath);
    }
  };

  const syncPrivate = async () => {
    try {
      const privateRef = doc(db, 'users', uid, 'private', 'info');
      const privateSnap = await getDoc(privateRef);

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
        const nextPhone =
          user.phoneNumber || existingPii.phone
            ? clampString(user.phoneNumber || existingPii.phone, 40)
            : undefined;
        const needsUpdate =
          existingPii.email !== safeEmail ||
          (nextPhone !== undefined && existingPii.phone !== nextPhone);
        if (!needsUpdate) return;

        const updatePayload: Record<string, unknown> = {
          uid,
          email: safeEmail,
          createdAt: existingPii.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (nextPhone) {
          updatePayload.phone = nextPhone;
        }
        await setDoc(privateRef, updatePayload);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  };

  await Promise.all([syncPublic(), syncPrivate()]);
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
  customers?: Customer[];
  categories?: ProductCategory[];
  sales: Sale[];
  expenses: Expense[];
}): Promise<{
  workspaceId: string;
  syncedCounts: {
    boutiques: number;
    products: number;
    customers: number;
    categories: number;
    sales: number;
    expenses: number;
  };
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
  for (const p of params.products.slice(0, 200)) {
    const pId = sanitizeFirestoreId(p.id, 'p');
    const path = `workspaces/${workspaceId}/products/${pId}`;
    try {
      const ref = doc(db, 'workspaces', workspaceId, 'products', pId);
      const snap = await getDoc(ref);
      const stockTotal = p.stocks.reduce((sum, s) => sum + Number(s.quantity || 0), 0);
      const stocksJson = JSON.stringify(
        (p.stocks || []).map((s) => ({
          boutiqueId: s.boutiqueId,
          quantity: Number(s.quantity || 0),
        }))
      ).slice(0, 2000);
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
        stocksJson,
        createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (p.reference) payload.reference = clampString(p.reference, 64);
      if (p.barcode) payload.barcode = clampString(p.barcode, 64);
      if (p.supplier) payload.supplier = clampString(p.supplier, 120);
      await setDoc(ref, payload);
      pCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  let cCount = 0;
  for (const c of (params.customers || []).slice(0, 200)) {
    const cId = sanitizeFirestoreId(c.id, 'cli');
    const path = `workspaces/${workspaceId}/customers/${cId}`;
    try {
      const ref = doc(db, 'workspaces', workspaceId, 'customers', cId);
      const snap = await getDoc(ref);
      const payload: Record<string, unknown> = {
        id: cId,
        workspaceId,
        ownerId,
        name: clampString(c.name, 120, 'Client'),
        phone: clampString(c.phone, 40, ''),
        currentDebt: Math.max(0, Number(c.currentDebt) || 0),
        maxCredit: Math.max(0, Number(c.maxCredit) || 0),
        createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (c.email) payload.email = clampString(c.email, 180);
      await setDoc(ref, payload);
      cCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  let catCount = 0;
  for (const catName of (params.categories || []).slice(0, 100)) {
    const trimmed = catName.trim();
    if (!trimmed) continue;
    const catId = sanitizeFirestoreId(
      `cat_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`,
      'cat'
    );
    const path = `workspaces/${workspaceId}/categories/${catId}`;
    try {
      const ref = doc(db, 'workspaces', workspaceId, 'categories', catId);
      const snap = await getDoc(ref);
      const payload: Record<string, unknown> = {
        id: catId,
        workspaceId,
        ownerId,
        name: clampString(trimmed, 80, 'Catégorie'),
        createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      catCount += 1;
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
      customers: cCount,
      categories: catCount,
      sales: sCount,
      expenses: eCount,
    },
  };
}

export async function softDeleteEntityInFirestore(params: {
  uid: string;
  workspaceId: string;
  subcollection: 'products' | 'customers' | 'categories';
  entityId: string;
}): Promise<void> {
  const safeWs = sanitizeFirestoreId(params.workspaceId, 'ws');
  const safeId = sanitizeFirestoreId(params.entityId, 'id');
  const path = `workspaces/${safeWs}/${params.subcollection}/${safeId}`;
  try {
    const ref = doc(db, 'workspaces', safeWs, params.subcollection, safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const existing = snap.data();
    await setDoc(ref, {
      ...existing,
      deletedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertSyncAlertInFirestore(params: {
  uid: string;
  workspaceId: string;
  alert: DexieAlerteSyncRow;
}): Promise<void> {
  const ownerId = sanitizeFirestoreId(params.uid, 'owner');
  const safeWs = sanitizeFirestoreId(params.workspaceId, 'ws');
  const aId = sanitizeFirestoreId(params.alert.id, 'al');
  const path = `workspaces/${safeWs}/alertes_sync/${aId}`;

  try {
    const ref = doc(db, 'workspaces', safeWs, 'alertes_sync', aId);
    const snap = await getDoc(ref);
    const existing = snap.exists() ? snap.data() : null;
    const payload: Record<string, unknown> = {
      id: aId,
      workspaceId: safeWs,
      ownerId,
      type: params.alert.type as SyncAlertType,
      message: clampString(params.alert.message, 400, 'Alerte de synchronisation'),
      statut: (params.alert.statut || 'NOUVELLE') as SyncAlertStatut,
      date: clampString(params.alert.date || new Date().toISOString(), 64),
      createdAt: existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.alert.produit_id) {
      payload.produitId = clampString(params.alert.produit_id, 128);
    }
    if (params.alert.produit_nom) {
      payload.produitNom = clampString(params.alert.produit_nom, 160);
    }
    if (params.alert.vente_id) {
      payload.venteId = clampString(params.alert.vente_id, 128);
    }
    if (params.alert.vente_ticket) {
      payload.venteTicket = clampString(params.alert.vente_ticket, 64);
    }

    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncSingleSaleRecordToFirestore(params: {
  uid: string;
  workspaceId: string;
  vente: DexieVenteRow;
  lignes: DexieLigneVenteRow[];
}): Promise<{ duplicate: boolean }> {
  const ownerId = sanitizeFirestoreId(params.uid, 'owner');
  const workspaceId = sanitizeFirestoreId(params.workspaceId, 'ws');
  const sId = sanitizeFirestoreId(params.vente.id, 'sale');
  const path = `workspaces/${workspaceId}/sales/${sId}`;

  // Validation locale stricte avant envoi pour isoler les erreurs de validation
  if (!params.vente.ticket_number || !params.vente.boutique_id) {
    throw new Error('Validation refusée : ticket ou boutique manquant sur la vente.');
  }
  if (!Number.isFinite(Number(params.vente.total))) {
    throw new Error('Validation refusée : montant total invalide.');
  }

  try {
    const ref = doc(db, 'workspaces', workspaceId, 'sales', sId);
    const snap = await getDoc(ref);
    const existingData = snap.exists() ? snap.data() : null;

    // Gestion des doublons (équivalent ON CONFLICT DO NOTHING) :
    // si l'UUID client existe déjà côté serveur, considérer comme un succès idempotent
    if (existingData) {
      return { duplicate: true };
    }

    const itemCount = params.lignes.reduce(
      (sum, item) => sum + Math.max(0, Number(item.quantite) || 0),
      0
    );

    const payload: Record<string, unknown> = {
      id: sId,
      workspaceId,
      ownerId,
      ticketNumber: clampString(params.vente.ticket_number, 64, sId),
      boutiqueId: sanitizeFirestoreId(params.vente.boutique_id, 'b1'),
      sellerName: clampString(params.vente.vendeur_nom, 120, 'Opérateur'),
      total: Number(params.vente.total) || 0,
      itemCount,
      status: 'COMPLETED',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.vente.return_reason) {
      payload.returnReason = clampString(params.vente.return_reason, 240);
    }

    await setDoc(ref, payload);
    return { duplicate: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUpdatedSubcollectionPaginated(params: {
  uid: string;
  workspaceId: string;
  subcollection: 'products' | 'customers' | 'categories' | 'alertes_sync';
  sinceIso?: string | null;
  pageSize?: number;
  onPageFetched?: (loadedInCollection: number) => void;
}): Promise<DocumentData[]> {
  const ownerId = sanitizeFirestoreId(params.uid, 'owner');
  const safeWs = sanitizeFirestoreId(params.workspaceId, 'ws');
  const pageSize = Math.min(500, Math.max(1, params.pageSize ?? 500));
  const colRef = collection(db, 'workspaces', safeWs, params.subcollection);
  const path = `workspaces/${safeWs}/${params.subcollection}`;
  const sinceMs = params.sinceIso ? Date.parse(params.sinceIso) : NaN;
  const hasSince = Number.isFinite(sinceMs) && Boolean(params.sinceIso);

  const collected: DocumentData[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  let useIndexedDeltaQuery = hasSince;

  try {
    // Pagination par pages de 500 lignes
    while (true) {
      try {
        const q: Query<DocumentData> = useIndexedDeltaQuery && params.sinceIso
          ? cursor
            ? query(
                colRef,
                where('ownerId', '==', ownerId),
                where('updatedAt', '>', Timestamp.fromDate(new Date(params.sinceIso))),
                orderBy('updatedAt', 'asc'),
                startAfter(cursor),
                limit(pageSize)
              )
            : query(
                colRef,
                where('ownerId', '==', ownerId),
                where('updatedAt', '>', Timestamp.fromDate(new Date(params.sinceIso))),
                orderBy('updatedAt', 'asc'),
                limit(pageSize)
              )
          : cursor
          ? query(
              colRef,
              where('ownerId', '==', ownerId),
              orderBy(documentId()),
              startAfter(cursor),
              limit(pageSize)
            )
          : query(
              colRef,
              where('ownerId', '==', ownerId),
              orderBy(documentId()),
              limit(pageSize)
            );

        const snap: QuerySnapshot<DocumentData> = await getDocs(q);
        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          if (hasSince) {
            const docUpdatedIso = timestampToIso(data.updatedAt, '');
            const docUpdatedMs = docUpdatedIso ? Date.parse(docUpdatedIso) : NaN;
            if (!Number.isFinite(docUpdatedMs) || docUpdatedMs > sinceMs) {
              collected.push(data);
            }
          } else {
            collected.push(data);
          }
        }
        params.onPageFetched?.(collected.length);

        if (snap.docs.length < pageSize) {
          break;
        }
        cursor = snap.docs[snap.docs.length - 1];
      } catch (innerErr) {
        const code = String((innerErr as { code?: string })?.code || '').toLowerCase();
        if (useIndexedDeltaQuery && code.includes('failed-precondition')) {
          // Si l'index composite Firestore (ownerId + updatedAt) n'est pas encore déployé,
          // basculer proprement sur la pagination par documentId() + filtrage client updatedAt > derniere_synchro.
          useIndexedDeltaQuery = false;
          cursor = null;
          collected.length = 0;
          continue;
        }
        throw innerErr;
      }
    }

    return collected;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchWorkspaceProductSnapshot(
  uid: string,
  workspaceId: string,
  productId: string
): Promise<DocumentData | null> {
  const safeWs = sanitizeFirestoreId(workspaceId, 'ws');
  const safePid = sanitizeFirestoreId(productId, 'p');
  const ownerId = sanitizeFirestoreId(uid, 'owner');
  try {
    const snap = await getDoc(doc(db, 'workspaces', safeWs, 'products', safePid));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data.ownerId !== ownerId) return null;
    return data;
  } catch {
    return null;
  }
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
