import { Boutique, CurrencyCode, Customer, Expense, Organization, Product, ProductCategory, Sale } from '../types';
import {
  DexieAlerteSyncRow,
  DownwardSyncBatch,
  applyDownwardSyncToDexie,
  db,
  generateClientUuid,
  getMeta,
  getPendingSalesFromDexie,
  hasLocalCatalogData,
  markSaleErrorInDexie,
  markSingleSaleSynchronizedInDexie,
  recordSaleSyncFailureInDexie,
  setMeta,
  upsertAlertsToDexie,
} from '../db/boutiqueDb';
import {
  fetchUpdatedSubcollectionPaginated,
  fetchWorkspaceProductSnapshot,
  isNetworkOrTransientFirestoreError,
  sanitizeFirestoreId,
  syncSingleSaleRecordToFirestore,
  syncWorkspaceEntitiesToFirestore,
  testFirestoreReachability,
  timestampToIso,
  upsertSyncAlertInFirestore,
  upsertWorkspaceInFirestore,
} from './firestoreSyncService';

// Délais de réessai croissants sans bloquer l'interface : 5 s, 30 s, 2 min, 10 min
export const SYNC_BACKOFF_DELAYS_MS = [5_000, 30_000, 120_000, 600_000] as const;

export const META_LAST_SYNC_KEY = 'derniere_synchro';

export type SyncRuntimePhase =
  | 'idle'
  | 'upward'
  | 'downward'
  | 'initial_download'
  | 'done'
  | 'error';

export interface OfflineSyncRuntimeState {
  consecutiveFailures: number;
  nextRetryAtMs: number;
  isSyncInProgress: boolean;
  phase: SyncRuntimePhase;
  progressPercent: number;
  progressLabel: string;
  isInitialDownload: boolean;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  serverReachable: boolean;
  lastSuccessfulCycleAtMs: number;
  lastSyncedSalesCount: number;
}

let consecutiveFailures = 0;
let nextRetryAtMs = 0;
let isSyncInProgress = false;
let lastSyncError: string | null = null;
let currentPhase: SyncRuntimePhase = 'idle';
let progressPercent = 0;
let progressLabel = '';
let isInitialDownload = false;
let lastSyncedAt: string | null = null;
let serverReachable = typeof navigator !== 'undefined' ? navigator.onLine : true;
let lastSuccessfulCycleAtMs = 0;
let lastSyncedSalesCount = 0;

type RuntimeListener = (state: OfflineSyncRuntimeState) => void;
const listeners = new Set<RuntimeListener>();

function emitRuntimeState() {
  const snapshot = getOfflineSyncRuntimeState();
  listeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeOfflineSyncRuntime(listener: RuntimeListener): () => void {
  listeners.add(listener);
  listener(getOfflineSyncRuntimeState());
  return () => {
    listeners.delete(listener);
  };
}

export function getBackoffDelayMs(failures: number): number {
  if (failures <= 0) return 0;
  const idx = Math.min(failures - 1, SYNC_BACKOFF_DELAYS_MS.length - 1);
  return SYNC_BACKOFF_DELAYS_MS[idx];
}

export function resetSyncBackoff(): void {
  consecutiveFailures = 0;
  nextRetryAtMs = 0;
  lastSyncError = null;
  emitRuntimeState();
}

export function setServerReachableState(reachable: boolean): void {
  if (serverReachable !== reachable) {
    serverReachable = reachable;
    emitRuntimeState();
  }
}

export async function hydrateSyncMetadataOnBoot(): Promise<void> {
  const savedLastSync = await getMeta(META_LAST_SYNC_KEY);
  if (savedLastSync) {
    lastSyncedAt = savedLastSync;
    emitRuntimeState();
  }
}

export function getOfflineSyncRuntimeState(): OfflineSyncRuntimeState {
  return {
    consecutiveFailures,
    nextRetryAtMs,
    isSyncInProgress,
    phase: currentPhase,
    progressPercent,
    progressLabel,
    isInitialDownload,
    lastSyncedAt,
    lastSyncError,
    serverReachable,
    lastSuccessfulCycleAtMs,
    lastSyncedSalesCount,
  };
}

export interface SynchroniserResult {
  syncedSalesCount: number;
  errorSalesCount: number;
  remainingPendingCount: number;
  failed: boolean;
  retryDelayMs: number;
  errorMessage?: string;
  skippedReason?: 'offline' | 'unauthenticated' | 'already_running' | 'backoff_wait' | 'nothing_pending';
}

export interface SyncDescendanteResult {
  success: boolean;
  isInitialDownload: boolean;
  appliedProducts: number;
  deletedProducts: number;
  appliedCustomers: number;
  deletedCustomers: number;
  appliedCategories: number;
  deletedCategories: number;
  appliedAlerts: number;
  newCursorIso?: string;
  failed: boolean;
  retryDelayMs: number;
  errorMessage?: string;
  skippedReason?: 'offline' | 'unauthenticated' | 'already_running' | 'backoff_wait';
}

export interface SynchroniserToutResult {
  upward: SynchroniserResult;
  downward: SyncDescendanteResult | null;
  syncedSalesCount: number;
  downwardAppliedCount: number;
  failed: boolean;
  retryDelayMs: number;
  errorMessage?: string;
}

const VALID_UNITS = new Set(['pièce', 'carton', 'kg', 'litre', 'paquet', 'boîte']);

function parseServerStocks(
  rawStocksJson: unknown,
  fallbackBoutiqueId: string,
  stockTotal: number
): { boutiqueId: string; quantity: number }[] {
  if (typeof rawStocksJson === 'string' && rawStocksJson.trim()) {
    try {
      const parsed = JSON.parse(rawStocksJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item) => ({
          boutiqueId: String(item.boutiqueId || fallbackBoutiqueId),
          quantity: Number(item.quantity ?? 0),
        }));
      }
    } catch {
      // fallback below
    }
  }
  return [{ boutiqueId: fallbackBoutiqueId, quantity: Number(stockTotal) || 0 }];
}

function classifyValidationError(error: unknown): boolean {
  const code = String((error as { code?: string })?.code || '').toLowerCase();
  const msg = String((error as { message?: string })?.message || error || '').toLowerCase();
  if (isNetworkOrTransientFirestoreError(error)) return false;
  return (
    code.includes('invalid-argument') ||
    code.includes('permission-denied') ||
    code.includes('failed-precondition') ||
    msg.includes('validation') ||
    msg.includes('permission') ||
    msg.includes('manquant') ||
    msg.includes('invalide')
  );
}

async function emitAndPersistAlert(params: {
  uid: string;
  workspaceId: string;
  alert: Omit<DexieAlerteSyncRow, 'id' | 'statut' | 'date'>;
}): Promise<void> {
  const row: DexieAlerteSyncRow = {
    id: generateClientUuid(),
    statut: 'NOUVELLE',
    date: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...params.alert,
  };
  await upsertAlertsToDexie([row]);
  try {
    await upsertSyncAlertInFirestore({
      uid: params.uid,
      workspaceId: params.workspaceId,
      alert: row,
    });
  } catch {
    // L'alerte reste sauvegardée dans Dexie pour consultation immédiate du gérant
  }
}

async function runUpwardSyncLocked(params: {
  uid: string | null | undefined;
  organization: Organization;
  boutiques: Boutique[];
  products: Product[];
  customers?: Customer[];
  categories?: ProductCategory[];
  sales: Sale[];
  expenses: Expense[];
}, options: { forceIgnoreBackoff?: boolean } = {}): Promise<SynchroniserResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setServerReachableState(false);
    const pending = await getPendingSalesFromDexie();
    return {
      syncedSalesCount: 0,
      errorSalesCount: 0,
      remainingPendingCount: pending.length,
      failed: false,
      retryDelayMs: 0,
      skippedReason: 'offline',
    };
  }

  if (!params.uid) {
    const pending = await getPendingSalesFromDexie();
    return {
      syncedSalesCount: 0,
      errorSalesCount: 0,
      remainingPendingCount: pending.length,
      failed: false,
      retryDelayMs: 0,
      skippedReason: 'unauthenticated',
    };
  }

  if (!options.forceIgnoreBackoff && nextRetryAtMs > Date.now()) {
    const pending = await getPendingSalesFromDexie();
    return {
      syncedSalesCount: 0,
      errorSalesCount: 0,
      remainingPendingCount: pending.length,
      failed: false,
      retryDelayMs: Math.max(0, nextRetryAtMs - Date.now()),
      skippedReason: 'backoff_wait',
    };
  }

  const enAttente = await getPendingSalesFromDexie();
  if (enAttente.length === 0) {
    return {
      syncedSalesCount: 0,
      errorSalesCount: 0,
      remainingPendingCount: 0,
      failed: false,
      retryDelayMs: 0,
      skippedReason: 'nothing_pending',
    };
  }

  currentPhase = 'upward';
  progressLabel = `Envoi de ${enAttente.length} vente(s) en attente...`;
  emitRuntimeState();

  const ownerId = sanitizeFirestoreId(params.uid, 'owner');
  let workspaceId = '';

  try {
    workspaceId = await upsertWorkspaceInFirestore(ownerId, params.organization);
    setServerReachableState(true);
  } catch (err) {
    consecutiveFailures += 1;
    const retryDelayMs = getBackoffDelayMs(consecutiveFailures);
    nextRetryAtMs = Date.now() + retryDelayMs;
    const message = err instanceof Error ? err.message : String(err);
    lastSyncError = message;
    currentPhase = 'error';
    if (isNetworkOrTransientFirestoreError(err)) {
      setServerReachableState(false);
    }
    emitRuntimeState();
    return {
      syncedSalesCount: 0,
      errorSalesCount: 0,
      remainingPendingCount: enAttente.length,
      failed: true,
      retryDelayMs,
      errorMessage: message,
    };
  }

  let syncedSalesCount = 0;
  let errorSalesCount = 0;

  // Envoi chronologique une vente après l'autre
  for (let idx = 0; idx < enAttente.length; idx += 1) {
    const v = enAttente[idx];
    const lignes = await db.lignes_vente.where('vente_id').equals(v.id).toArray();
    progressLabel = `Synchronisation vente ${idx + 1}/${enAttente.length} (${v.ticket_number})...`;
    emitRuntimeState();

    // Avant confirmation, relever les prix et stocks serveur actuels pour détecter écarts de stock / prix
    const preCheckSnapshots = new Map<string, Record<string, unknown> | null>();
    for (const l of lignes) {
      if (!preCheckSnapshots.has(l.produit_id)) {
        const serverSnap = await fetchWorkspaceProductSnapshot(ownerId, workspaceId, l.produit_id);
        preCheckSnapshots.set(l.produit_id, serverSnap);
      }
    }

    try {
      const { duplicate } = await syncSingleSaleRecordToFirestore({
        uid: ownerId,
        workspaceId,
        vente: v,
        lignes,
      });

      // Marquer 'synchronisee' uniquement après confirmation du serveur (inclut doublons idempotents)
      await markSingleSaleSynchronizedInDexie(v.id);
      syncedSalesCount += 1;

      if (!duplicate) {
        for (const l of lignes) {
          const serverSnap = preCheckSnapshots.get(l.produit_id);
          if (!serverSnap) continue;

          // 1. Conflit de prix : la ligne conserve son prix d'origine, on crée une information d'écart de prix
          const serverSellingPrice = Number(serverSnap.sellingPrice ?? 0);
          if (
            l.quantite > 0 &&
            serverSellingPrice > 0 &&
            Math.round(Number(l.prix_unitaire || 0)) !== Math.round(serverSellingPrice)
          ) {
            await emitAndPersistAlert({
              uid: ownerId,
              workspaceId,
              alert: {
                type: 'ECART_PRIX',
                produit_id: l.produit_id,
                produit_nom: l.produit_nom,
                vente_id: v.id,
                vente_ticket: v.ticket_number,
                message: `Le prix catalogue serveur (${serverSellingPrice} vs ${l.prix_unitaire} facturé) a changé avant la synchro de ${v.ticket_number}. Prix de vente conservé.`,
              },
            });
          }

          // 2. Conflit de stock : si le stock serveur passe en négatif après déduction, on accepte la vente et on alerte
          const serverStocks = parseServerStocks(
            serverSnap.stocksJson,
            v.boutique_id,
            Number(serverSnap.stockTotal ?? 0)
          );
          const boutiqueStock = serverStocks.find((s) => s.boutiqueId === v.boutique_id);
          const serverQtyBefore = boutiqueStock
            ? boutiqueStock.quantity
            : Number(serverSnap.stockTotal ?? 0);
          const projectedServerAfter = serverQtyBefore - Number(l.quantite || 0);

          if (l.quantite > 0 && projectedServerAfter < 0) {
            await emitAndPersistAlert({
              uid: ownerId,
              workspaceId,
              alert: {
                type: 'ECART_STOCK',
                produit_id: l.produit_id,
                produit_nom: l.produit_nom,
                vente_id: v.id,
                vente_ticket: v.ticket_number,
                message: `Stock serveur négatif (${projectedServerAfter}) pour "${l.produit_nom}" après encaissement hors ligne du ticket ${v.ticket_number}. Vente acceptée.`,
              },
            });
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      // Si erreur de validation permanente : passer la vente en statut 'erreur' SANS la supprimer et continuer
      if (classifyValidationError(err)) {
        await markSaleErrorInDexie(v.id, message);
        errorSalesCount += 1;
        await emitAndPersistAlert({
          uid: ownerId,
          workspaceId,
          alert: {
            type: 'ERREUR_VALIDATION',
            vente_id: v.id,
            vente_ticket: v.ticket_number,
            message: `Vente ${v.ticket_number} refusée par le serveur : ${message}`,
          },
        });
        continue;
      }

      // Erreur réseau / transitoire : enregistrer tentative + backoff et interrompre la boucle montante
      await recordSaleSyncFailureInDexie(v.id, message);
      consecutiveFailures += 1;
      const retryDelayMs = getBackoffDelayMs(consecutiveFailures);
      nextRetryAtMs = Date.now() + retryDelayMs;
      lastSyncError = message;
      currentPhase = 'error';
      if (isNetworkOrTransientFirestoreError(err)) {
        setServerReachableState(false);
      }
      emitRuntimeState();

      return {
        syncedSalesCount,
        errorSalesCount,
        remainingPendingCount: Math.max(0, enAttente.length - syncedSalesCount - errorSalesCount),
        failed: true,
        retryDelayMs,
        errorMessage: message,
      };
    }
  }

  // Pousser les entités maître locales mises à jour (boutiques, produits/stocks, clients, catégories, dépenses)
  try {
    await syncWorkspaceEntitiesToFirestore({
      uid: ownerId,
      organization: params.organization,
      boutiques: params.boutiques,
      products: params.products,
      customers: params.customers,
      categories: params.categories,
      sales: [],
      expenses: params.expenses,
    });
  } catch {
    // Les ventes sont déjà confirmées ; les entités maître rattraperont au prochain cycle
  }

  return {
    syncedSalesCount,
    errorSalesCount,
    remainingPendingCount: 0,
    failed: false,
    retryDelayMs: 0,
  };
}

async function runDownwardSyncLocked(params: {
  uid: string | null | undefined;
  organization: Organization;
  currency: CurrencyCode;
  defaultBoutiqueId: string;
}, options: { forceFull?: boolean; forceIgnoreBackoff?: boolean } = {}): Promise<SyncDescendanteResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setServerReachableState(false);
    return {
      success: false,
      isInitialDownload: false,
      appliedProducts: 0,
      deletedProducts: 0,
      appliedCustomers: 0,
      deletedCustomers: 0,
      appliedCategories: 0,
      deletedCategories: 0,
      appliedAlerts: 0,
      failed: false,
      retryDelayMs: 0,
      skippedReason: 'offline',
    };
  }

  if (!params.uid) {
    return {
      success: false,
      isInitialDownload: false,
      appliedProducts: 0,
      deletedProducts: 0,
      appliedCustomers: 0,
      deletedCustomers: 0,
      appliedCategories: 0,
      deletedCategories: 0,
      appliedAlerts: 0,
      failed: false,
      retryDelayMs: 0,
      skippedReason: 'unauthenticated',
    };
  }

  if (!options.forceIgnoreBackoff && nextRetryAtMs > Date.now()) {
    return {
      success: false,
      isInitialDownload: false,
      appliedProducts: 0,
      deletedProducts: 0,
      appliedCustomers: 0,
      deletedCustomers: 0,
      appliedCategories: 0,
      deletedCategories: 0,
      appliedAlerts: 0,
      failed: false,
      retryDelayMs: Math.max(0, nextRetryAtMs - Date.now()),
      skippedReason: 'backoff_wait',
    };
  }

  const ownerId = sanitizeFirestoreId(params.uid, 'owner');
  const workspaceId = sanitizeFirestoreId(params.organization.id || `ws_${ownerId}`, 'ws');

  const storedCursor = options.forceFull ? null : await getMeta(META_LAST_SYNC_KEY);
  const localHasData = await hasLocalCatalogData();
  const initialLaunch = !storedCursor || !localHasData;

  isInitialDownload = initialLaunch;
  currentPhase = initialLaunch ? 'initial_download' : 'downward';
  progressPercent = 10;
  progressLabel = initialLaunch
    ? 'Premier chargement du catalogue et des clients...'
    : 'Téléchargement des mises à jour serveur...';
  emitRuntimeState();

  const effectiveSince = initialLaunch ? null : storedCursor;
  const syncStartedIso = new Date().toISOString();

  try {
    progressPercent = 20;
    progressLabel = 'Téléchargement des produits & stocks...';
    emitRuntimeState();
    const rawProducts = await fetchUpdatedSubcollectionPaginated({
      uid: ownerId,
      workspaceId,
      subcollection: 'products',
      sinceIso: effectiveSince,
      pageSize: 500,
    });

    progressPercent = 45;
    progressLabel = 'Téléchargement des clients...';
    emitRuntimeState();
    const rawCustomers = await fetchUpdatedSubcollectionPaginated({
      uid: ownerId,
      workspaceId,
      subcollection: 'customers',
      sinceIso: effectiveSince,
      pageSize: 500,
    });

    progressPercent = 65;
    progressLabel = 'Téléchargement des catégories...';
    emitRuntimeState();
    const rawCategories = await fetchUpdatedSubcollectionPaginated({
      uid: ownerId,
      workspaceId,
      subcollection: 'categories',
      sinceIso: effectiveSince,
      pageSize: 500,
    });

    progressPercent = 80;
    progressLabel = 'Téléchargement des alertes de synchronisation...';
    emitRuntimeState();
    const rawAlerts = await fetchUpdatedSubcollectionPaginated({
      uid: ownerId,
      workspaceId,
      subcollection: 'alertes_sync',
      sinceIso: effectiveSince,
      pageSize: 500,
    });

    const batch: DownwardSyncBatch = {
      products: rawProducts.map((d) => {
        const stockTotal = Number(d.stockTotal ?? 0);
        const unitRaw = String(d.unit || 'pièce');
        return {
          id: String(d.id),
          reference: d.reference ? String(d.reference) : undefined,
          sku: String(d.sku || d.id),
          barcode: d.barcode ? String(d.barcode) : undefined,
          name: String(d.name || 'Produit'),
          category: String(d.category || 'Alimentation & Épicerie'),
          unit: (VALID_UNITS.has(unitRaw) ? unitRaw : 'pièce') as Product['unit'],
          purchasePrice: Number(d.purchasePrice ?? 0),
          sellingPrice: Number(d.sellingPrice ?? 0),
          vatRate: Number(d.vatRate ?? 0),
          minThreshold: Number(d.minThreshold ?? 0),
          supplier: d.supplier ? String(d.supplier) : undefined,
          stockTotal,
          stocks: parseServerStocks(d.stocksJson, params.defaultBoutiqueId, stockTotal),
          updatedAtIso: timestampToIso(d.updatedAt, syncStartedIso),
          deletedAtIso: d.deletedAt ? timestampToIso(d.deletedAt) : null,
        };
      }),
      customers: rawCustomers.map((c) => ({
        id: String(c.id),
        name: String(c.name || 'Client'),
        phone: String(c.phone || ''),
        email: c.email ? String(c.email) : undefined,
        currentDebt: Number(c.currentDebt ?? 0),
        maxCredit: Number(c.maxCredit ?? 0),
        updatedAtIso: timestampToIso(c.updatedAt, syncStartedIso),
        deletedAtIso: c.deletedAt ? timestampToIso(c.deletedAt) : null,
      })),
      categories: rawCategories.map((cat) => ({
        id: String(cat.id),
        name: String(cat.name || ''),
        updatedAtIso: timestampToIso(cat.updatedAt, syncStartedIso),
        deletedAtIso: cat.deletedAt ? timestampToIso(cat.deletedAt) : null,
      })),
      alerts: rawAlerts.map((a) => ({
        id: String(a.id),
        type: (a.type || 'ECART_STOCK') as DexieAlerteSyncRow['type'],
        produit_id: a.produitId ? String(a.produitId) : undefined,
        produit_nom: a.produitNom ? String(a.produitNom) : undefined,
        vente_id: a.venteId ? String(a.venteId) : undefined,
        vente_ticket: a.venteTicket ? String(a.venteTicket) : undefined,
        message: String(a.message || ''),
        statut: (a.statut || 'NOUVELLE') as DexieAlerteSyncRow['statut'],
        date: String(a.date || timestampToIso(a.createdAt, syncStartedIso)),
        updated_at: timestampToIso(a.updatedAt, syncStartedIso),
      })),
      currency: params.currency,
      defaultBoutiqueId: params.defaultBoutiqueId,
    };

    progressPercent = 92;
    progressLabel = 'Application locale dans IndexedDB...';
    emitRuntimeState();

    const applied = await applyDownwardSyncToDexie(batch);

    await setMeta(META_LAST_SYNC_KEY, syncStartedIso);
    lastSyncedAt = syncStartedIso;
    setServerReachableState(true);
    progressPercent = 100;
    progressLabel = 'Synchronisation terminée';
    isInitialDownload = false;

    return {
      success: true,
      isInitialDownload: initialLaunch,
      ...applied,
      newCursorIso: syncStartedIso,
      failed: false,
      retryDelayMs: 0,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    consecutiveFailures += 1;
    const retryDelayMs = getBackoffDelayMs(consecutiveFailures);
    nextRetryAtMs = Date.now() + retryDelayMs;
    lastSyncError = message;
    currentPhase = 'error';
    isInitialDownload = false;
    if (isNetworkOrTransientFirestoreError(err)) {
      setServerReachableState(false);
    }
    emitRuntimeState();

    return {
      success: false,
      isInitialDownload: initialLaunch,
      appliedProducts: 0,
      deletedProducts: 0,
      appliedCustomers: 0,
      deletedCustomers: 0,
      appliedCategories: 0,
      deletedCategories: 0,
      appliedAlerts: 0,
      failed: true,
      retryDelayMs,
      errorMessage: message,
    };
  }
}

/**
 * Synchronisation montante seule (conservée pour compatibilité directe)
 */
export async function synchroniser(
  params: {
    uid: string | null | undefined;
    organization: Organization;
    boutiques: Boutique[];
    products: Product[];
    customers?: Customer[];
    categories?: ProductCategory[];
    sales: Sale[];
    expenses: Expense[];
  },
  options: { forceIgnoreBackoff?: boolean } = {}
): Promise<SynchroniserResult> {
  if (isSyncInProgress) {
    const pending = await getPendingSalesFromDexie();
    return {
      syncedSalesCount: 0,
      errorSalesCount: 0,
      remainingPendingCount: pending.length,
      failed: false,
      retryDelayMs: 0,
      skippedReason: 'already_running',
    };
  }

  isSyncInProgress = true;
  emitRuntimeState();
  try {
    const res = await runUpwardSyncLocked(params, options);
    if (!res.failed && res.skippedReason !== 'offline' && res.skippedReason !== 'backoff_wait') {
      resetSyncBackoff();
      currentPhase = 'done';
      if (res.syncedSalesCount > 0) {
        lastSyncedSalesCount = res.syncedSalesCount;
        lastSuccessfulCycleAtMs = Date.now();
      }
    }
    return res;
  } finally {
    isSyncInProgress = false;
    emitRuntimeState();
  }
}

/**
 * Synchronisation descendante seule (serveur -> local)
 */
export async function syncDescendante(
  params: {
    uid: string | null | undefined;
    organization: Organization;
    currency: CurrencyCode;
    defaultBoutiqueId: string;
  },
  options: { forceFull?: boolean; forceIgnoreBackoff?: boolean } = {}
): Promise<SyncDescendanteResult> {
  if (isSyncInProgress) {
    return {
      success: false,
      isInitialDownload: false,
      appliedProducts: 0,
      deletedProducts: 0,
      appliedCustomers: 0,
      deletedCustomers: 0,
      appliedCategories: 0,
      deletedCategories: 0,
      appliedAlerts: 0,
      failed: false,
      retryDelayMs: 0,
      skippedReason: 'already_running',
    };
  }

  isSyncInProgress = true;
  emitRuntimeState();
  try {
    const res = await runDownwardSyncLocked(params, options);
    if (res.success) {
      resetSyncBackoff();
      currentPhase = 'done';
      lastSuccessfulCycleAtMs = Date.now();
    }
    return res;
  } finally {
    isSyncInProgress = false;
    emitRuntimeState();
  }
}

/**
 * Cycle complet avec verrou unique et ordre obligatoire :
 * 1) Toujours envoyer d'abord les ventes en attente (montante)
 * 2) Puis télécharger les mises à jour serveur (descendante)
 */
export async function synchroniserTout(
  params: {
    uid: string | null | undefined;
    organization: Organization;
    boutiques: Boutique[];
    products: Product[];
    customers?: Customer[];
    categories?: ProductCategory[];
    sales: Sale[];
    expenses: Expense[];
    currency: CurrencyCode;
    defaultBoutiqueId: string;
  },
  options: { forceIgnoreBackoff?: boolean; forceFull?: boolean } = {}
): Promise<SynchroniserToutResult> {
  if (isSyncInProgress) {
    const pending = await getPendingSalesFromDexie();
    return {
      upward: {
        syncedSalesCount: 0,
        errorSalesCount: 0,
        remainingPendingCount: pending.length,
        failed: false,
        retryDelayMs: 0,
        skippedReason: 'already_running',
      },
      downward: null,
      syncedSalesCount: 0,
      downwardAppliedCount: 0,
      failed: false,
      retryDelayMs: 0,
    };
  }

  isSyncInProgress = true;
  emitRuntimeState();

  try {
    // 1. Vérification réelle de joignabilité serveur avant de lancer
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setServerReachableState(false);
    } else if (params.uid) {
      const reachable = await testFirestoreReachability(params.uid);
      setServerReachableState(reachable);
    }

    // 2. Toujours montante en premier
    const upward = await runUpwardSyncLocked(params, options);
    if (upward.failed) {
      return {
        upward,
        downward: null,
        syncedSalesCount: upward.syncedSalesCount,
        downwardAppliedCount: 0,
        failed: true,
        retryDelayMs: upward.retryDelayMs,
        errorMessage: upward.errorMessage,
      };
    }

    // 3. Puis descendante (même s'il n'y avait rien à envoyer ou juste après une synchro montante réussie)
    const downward = await runDownwardSyncLocked(
      {
        uid: params.uid,
        organization: params.organization,
        currency: params.currency,
        defaultBoutiqueId: params.defaultBoutiqueId,
      },
      options
    );

    if (downward.failed) {
      return {
        upward,
        downward,
        syncedSalesCount: upward.syncedSalesCount,
        downwardAppliedCount: 0,
        failed: true,
        retryDelayMs: downward.retryDelayMs,
        errorMessage: downward.errorMessage,
      };
    }

    resetSyncBackoff();
    currentPhase = 'done';
    lastSyncedSalesCount = upward.syncedSalesCount;
    lastSuccessfulCycleAtMs = Date.now();
    emitRuntimeState();

    const downwardAppliedCount =
      downward.appliedProducts +
      downward.deletedProducts +
      downward.appliedCustomers +
      downward.deletedCustomers +
      downward.appliedCategories +
      downward.deletedCategories +
      downward.appliedAlerts;

    return {
      upward,
      downward,
      syncedSalesCount: upward.syncedSalesCount,
      downwardAppliedCount,
      failed: false,
      retryDelayMs: 0,
    };
  } finally {
    isSyncInProgress = false;
    emitRuntimeState();
  }
}

export async function flushPendingDexieToFirestore(params: {
  uid: string | null | undefined;
  organization: Organization;
  boutiques: Boutique[];
  products: Product[];
  customers?: Customer[];
  categories?: ProductCategory[];
  sales: Sale[];
  expenses: Expense[];
}): Promise<SynchroniserResult> {
  return synchroniser(params);
}
