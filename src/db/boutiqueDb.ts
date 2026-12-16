import Dexie, { Table } from 'dexie';
import { v4 as uuid } from 'uuid';
import {
  CurrencyCode,
  Customer,
  PaymentDetail,
  Product,
  ProductCategory,
  Sale,
  SaleItem,
} from '../types';

export function generateClientUuid(): string {
  return uuid();
}

export interface DexieMetaRow {
  cle: string;
  valeur: string;
  updated_at: string;
}

export interface DexieCategorieRow {
  id: string;
  nom: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface DexieProduitRow {
  id: string;
  nom: string;
  code_barre: string;
  boutique_id: string;
  reference?: string;
  sku: string;
  categorie: ProductCategory;
  unite: Product['unit'];
  prix_achat: number;
  prix_vente: number;
  tva: number;
  seuil_alerte: number;
  stock: number;
  stock_total: number;
  stocks: { boutiqueId: string; quantity: number }[];
  fournisseur: string;
  image_url?: string;
  est_favori?: boolean;
  updated_at: string;
  deleted_at?: string | null;
}

export interface DexiePrixRow {
  id: string;
  produit_id: string;
  boutique_id: string;
  prix_achat: number;
  prix_vente: number;
  tva: number;
  devise: CurrencyCode;
  updated_at: string;
  deleted_at?: string | null;
}

export interface DexieClientRow {
  id: string;
  nom: string;
  telephone: string;
  email?: string;
  encours_credit: number;
  plafond_credit: number;
  updated_at: string;
  deleted_at?: string | null;
}

export interface DexieStockRow {
  produit_id: string;
  boutique_id: string;
  quantite: number;
  seuil_alerte: number;
  updated_at: string;
}

export type DexieVenteStatut = 'en_attente' | 'synchronisee' | 'erreur';

export interface DexieVenteRow {
  id: string;
  statut: DexieVenteStatut; // 'en_attente' | 'synchronisee' | 'erreur'
  created_at: string;
  ticket_number: string;
  boutique_id: string;
  vendeur_id: string;
  vendeur_nom: string;
  client_id?: string;
  client_nom?: string;
  sous_total: number;
  remise: number;
  tva: number;
  total: number;
  montant_paye: number;
  monnaie_rendue: number;
  paiements: PaymentDetail[];
  sale_status: Sale['status'];
  return_reason?: string;
  returned_at?: string;
  synced_at?: string;
  error_message?: string;
  last_error_at?: string;
}

export interface DexieLigneVenteRow {
  id: string;
  vente_id: string;
  produit_id: string;
  produit_nom: string;
  produit_reference?: string;
  sku: string;
  prix_unitaire: number;
  prix_achat: number;
  quantite: number;
  remise_pourcent: number;
  total: number;
}

export type DexieSyncTable = 'produits' | 'prix' | 'clients' | 'categories' | 'stocks' | 'ventes';
export type DexieSyncAction = 'CREATE' | 'UPDATE' | 'UPSERT' | 'DELETE';

export interface DexieFileSyncRow {
  idx?: number;
  table: DexieSyncTable;
  action: DexieSyncAction;
  record_id?: string;
  payload?: unknown;
  created_at: string;
  attempts?: number;
  last_error?: string;
}

export type SyncAlertType = 'ECART_STOCK' | 'ECART_PRIX' | 'ERREUR_VALIDATION';
export type SyncAlertStatut = 'NOUVELLE' | 'RESOLUE' | 'IGNOREE';

export interface DexieAlerteSyncRow {
  id: string;
  type: SyncAlertType;
  produit_id?: string;
  produit_nom?: string;
  vente_id?: string;
  vente_ticket?: string;
  message: string;
  statut: SyncAlertStatut;
  date: string;
  updated_at?: string;
}

class BoutiqueDatabase extends Dexie {
  meta!: Table<DexieMetaRow, string>;
  produits!: Table<DexieProduitRow, string>;
  prix!: Table<DexiePrixRow, string>;
  clients!: Table<DexieClientRow, string>;
  categories!: Table<DexieCategorieRow, string>;
  stocks!: Table<DexieStockRow, [string, string]>;
  ventes!: Table<DexieVenteRow, string>;
  lignes_vente!: Table<DexieLigneVenteRow, string>;
  file_sync!: Table<DexieFileSyncRow, number>;
  alertes_sync!: Table<DexieAlerteSyncRow, string>;

  constructor() {
    super('boutique');
    this.version(1).stores({
      produits: 'id, nom, code_barre, boutique_id',
      prix: 'id, produit_id, boutique_id, updated_at',
      clients: 'id, nom, telephone',
      stocks: '[produit_id+boutique_id], produit_id, boutique_id',
      ventes: 'id, statut, created_at',
      lignes_vente: 'id, vente_id',
      file_sync: '++idx, table, action, created_at',
    });

    this.version(2).stores({
      meta: 'cle',
      produits: 'id, nom, code_barre, boutique_id, updated_at, deleted_at',
      prix: 'id, produit_id, boutique_id, updated_at, deleted_at',
      clients: 'id, nom, telephone, updated_at, deleted_at',
      categories: 'id, nom, updated_at, deleted_at',
      stocks: '[produit_id+boutique_id], produit_id, boutique_id, updated_at',
      ventes: 'id, statut, created_at',
      lignes_vente: 'id, vente_id',
      file_sync: '++idx, table, action, created_at',
      alertes_sync: 'id, type, statut, date, vente_id, produit_id',
    });
  }
}

export const db = new BoutiqueDatabase();

export async function getMeta(cle: string): Promise<string | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const row = await db.meta.get(cle);
    return row ? row.valeur : null;
  } catch {
    return null;
  }
}

export async function setMeta(cle: string, valeur: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await db.meta.put({
      cle,
      valeur,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[Dexie] Échec écriture meta:', err);
  }
}

export async function hasLocalCatalogData(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  try {
    const [prodCount, clientCount, catCount] = await Promise.all([
      db.produits.count(),
      db.clients.count(),
      db.categories.count(),
    ]);
    return prodCount > 0 || clientCount > 0 || catCount > 0;
  } catch {
    return false;
  }
}

function resolvePrimaryBoutiqueId(product: Product, fallbackBoutiqueId: string): string {
  if (product.stocks && product.stocks.length > 0) {
    return product.stocks[0].boutiqueId || fallbackBoutiqueId;
  }
  return fallbackBoutiqueId || 'b1';
}

export async function syncProductsToDexie(
  products: Product[],
  currency: CurrencyCode,
  fallbackBoutiqueId = 'b1'
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const nowIso = new Date().toISOString();

  try {
    await db.transaction('rw', db.produits, db.prix, db.stocks, async () => {
      const produitRows: DexieProduitRow[] = [];
      const prixRows: DexiePrixRow[] = [];
      const stockRows: DexieStockRow[] = [];

      for (const p of products) {
        const primaryBoutique = resolvePrimaryBoutiqueId(p, fallbackBoutiqueId);
        const totalStock = (p.stocks || []).reduce((sum, s) => sum + Number(s.quantity || 0), 0);

        produitRows.push({
          id: p.id,
          nom: p.name,
          code_barre: p.barcode || '',
          boutique_id: primaryBoutique,
          reference: p.reference,
          sku: p.sku,
          categorie: p.category,
          unite: p.unit,
          prix_achat: Number(p.purchasePrice) || 0,
          prix_vente: Number(p.sellingPrice) || 0,
          tva: Number(p.vatRate) || 0,
          seuil_alerte: Number(p.minThreshold) || 0,
          stock: totalStock,
          stock_total: totalStock,
          stocks: (p.stocks || []).map((s) => ({
            boutiqueId: s.boutiqueId,
            quantity: Number(s.quantity) || 0,
          })),
          fournisseur: p.supplier || '',
          image_url: p.imageUrl,
          est_favori: Boolean(p.isFavorite),
          updated_at: nowIso,
          deleted_at: null,
        });

        prixRows.push({
          id: `${p.id}__${primaryBoutique}`,
          produit_id: p.id,
          boutique_id: primaryBoutique,
          prix_achat: Number(p.purchasePrice) || 0,
          prix_vente: Number(p.sellingPrice) || 0,
          tva: Number(p.vatRate) || 0,
          devise: currency,
          updated_at: nowIso,
          deleted_at: null,
        });

        for (const s of p.stocks || []) {
          stockRows.push({
            produit_id: p.id,
            boutique_id: s.boutiqueId,
            quantite: Number(s.quantity) || 0,
            seuil_alerte: Number(p.minThreshold) || 0,
            updated_at: nowIso,
          });
        }
      }

      await db.produits.clear();
      await db.prix.clear();
      await db.stocks.clear();

      if (produitRows.length > 0) await db.produits.bulkPut(produitRows);
      if (prixRows.length > 0) await db.prix.bulkPut(prixRows);
      if (stockRows.length > 0) await db.stocks.bulkPut(stockRows);
    });
  } catch (err) {
    console.warn('[Dexie] Échec synchronisation locale produits/prix/stocks:', err);
  }
}

export async function syncCustomersToDexie(customers: Customer[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const nowIso = new Date().toISOString();

  try {
    await db.transaction('rw', db.clients, async () => {
      const rows: DexieClientRow[] = customers.map((c) => ({
        id: c.id,
        nom: c.name,
        telephone: c.phone || '',
        email: c.email,
        encours_credit: Number(c.currentDebt) || 0,
        plafond_credit: Number(c.maxCredit) || 0,
        updated_at: nowIso,
        deleted_at: null,
      }));
      await db.clients.clear();
      if (rows.length > 0) await db.clients.bulkPut(rows);
    });
  } catch (err) {
    console.warn('[Dexie] Échec synchronisation locale clients:', err);
  }
}

export async function syncCategoriesToDexie(categories: ProductCategory[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const nowIso = new Date().toISOString();
  try {
    await db.transaction('rw', db.categories, async () => {
      const rows: DexieCategorieRow[] = categories
        .map((c) => c.trim())
        .filter(Boolean)
        .map((name) => ({
          id: `cat_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'item'}`,
          nom: name,
          updated_at: nowIso,
          deleted_at: null,
        }));
      await db.categories.clear();
      if (rows.length > 0) await db.categories.bulkPut(rows);
    });
  } catch (err) {
    console.warn('[Dexie] Échec synchronisation locale catégories:', err);
  }
}

function mapSaleToDexieRows(
  sale: Sale,
  statut: DexieVenteStatut,
  syncedAt?: string,
  errorMessage?: string,
  lastErrorAt?: string
): { vente: DexieVenteRow; lignes: DexieLigneVenteRow[] } {
  const vente: DexieVenteRow = {
    id: sale.id,
    statut,
    created_at: sale.date,
    ticket_number: sale.ticketNumber,
    boutique_id: sale.boutiqueId,
    vendeur_id: sale.sellerId,
    vendeur_nom: sale.sellerName,
    client_id: sale.customerId,
    client_nom: sale.customerName,
    sous_total: Number(sale.subtotal) || 0,
    remise: Number(sale.discountAmount) || 0,
    tva: Number(sale.vatAmount) || 0,
    total: Number(sale.total) || 0,
    montant_paye: Number(sale.amountPaid) || 0,
    monnaie_rendue: Number(sale.changeReturned) || 0,
    paiements: sale.payments || [],
    sale_status: sale.status,
    return_reason: sale.returnReason,
    returned_at: sale.returnedAt,
    synced_at: syncedAt,
    error_message: errorMessage,
    last_error_at: lastErrorAt,
  };

  const lignes: DexieLigneVenteRow[] = (sale.items || []).map((item) => ({
    id: uuid(),
    vente_id: sale.id,
    produit_id: item.productId,
    produit_nom: item.productName,
    produit_reference: item.productReference,
    sku: item.sku,
    prix_unitaire: Number(item.unitPrice) || 0,
    prix_achat: Number(item.purchasePrice) || 0,
    quantite: Number(item.quantity) || 0,
    remise_pourcent: Number(item.discountPercent) || 0,
    total: Number(item.total) || 0,
  }));

  return { vente, lignes };
}

export async function enregistrerVenteLocal(sale: Sale): Promise<string> {
  const venteId = sale.id || uuid();
  const saleWithId: Sale = { ...sale, id: venteId };

  if (typeof indexedDB === 'undefined') return venteId;

  const nowIso = new Date().toISOString();

  try {
    const { vente, lignes } = mapSaleToDexieRows(saleWithId, 'en_attente');

    await db.transaction(
      'rw',
      [db.ventes, db.lignes_vente, db.produits, db.stocks, db.file_sync],
      async () => {
        const existing = await db.ventes.get(venteId);
        if (!existing) {
          await db.ventes.add(vente);
        } else {
          await db.ventes.put({ ...vente, statut: existing.statut || 'en_attente' });
        }

        await db.lignes_vente.where('vente_id').equals(venteId).delete();
        for (const ligne of lignes) {
          await db.lignes_vente.add({ ...ligne, id: uuid(), vente_id: venteId });

          if (ligne.quantite !== 0) {
            await db.produits
              .where('id')
              .equals(ligne.produit_id)
              .modify((p) => {
                const updatedStocks = (p.stocks || []).map((s) =>
                  s.boutiqueId === saleWithId.boutiqueId
                    ? { ...s, quantity: Number(s.quantity || 0) - ligne.quantite }
                    : s
                );
                const nextTotal = Number(p.stock ?? p.stock_total ?? 0) - ligne.quantite;
                p.stocks = updatedStocks;
                p.stock = nextTotal;
                p.stock_total = nextTotal;
                p.updated_at = nowIso;
              });

            const stockKey: [string, string] = [ligne.produit_id, saleWithId.boutiqueId];
            const existingStock = await db.stocks.get(stockKey);
            if (existingStock) {
              await db.stocks.update(stockKey, {
                quantite: Number(existingStock.quantite || 0) - ligne.quantite,
                updated_at: nowIso,
              });
            }
          }
        }

        const alreadyQueued = await db.file_sync
          .filter((row) => row.table === 'ventes' && row.record_id === venteId)
          .count();
        if (alreadyQueued === 0) {
          await db.file_sync.add({
            table: 'ventes',
            action: 'CREATE',
            record_id: venteId,
            payload: saleWithId,
            created_at: saleWithId.date || nowIso,
            attempts: 0,
          });
        }
      }
    );
  } catch (err) {
    console.warn('[Dexie] Échec transaction locale enregistrerVenteLocal:', err);
  }

  return venteId;
}

export async function enregistrerVente(
  panier: {
    total: number;
    boutiqueId?: string;
    ticketNumber?: string;
    lignes: Array<{
      produit_id: string;
      quantite: number;
      prix_unitaire?: number;
      nom?: string;
      sku?: string;
      total?: number;
    }>;
  },
  vendeurId: string
): Promise<string> {
  const venteId = uuid();
  const nowIso = new Date().toISOString();
  const boutiqueId = panier.boutiqueId || 'b1';

  await db.transaction('rw', [db.ventes, db.lignes_vente, db.produits, db.stocks, db.file_sync], async () => {
    await db.ventes.add({
      id: venteId,
      statut: 'en_attente',
      created_at: nowIso,
      ticket_number: panier.ticketNumber || `TKT-${venteId.slice(0, 8).toUpperCase()}`,
      boutique_id: boutiqueId,
      vendeur_id: vendeurId,
      vendeur_nom: vendeurId,
      sous_total: Number(panier.total) || 0,
      remise: 0,
      tva: 0,
      total: Number(panier.total) || 0,
      montant_paye: Number(panier.total) || 0,
      monnaie_rendue: 0,
      paiements: [{ method: 'ESPECES', amount: Number(panier.total) || 0 }],
      sale_status: 'COMPLETED',
    });

    for (const l of panier.lignes) {
      const unitPrice = Number(l.prix_unitaire) || 0;
      const lineTotal = l.total !== undefined ? Number(l.total) : unitPrice * Number(l.quantite || 0);
      await db.lignes_vente.add({
        id: uuid(),
        vente_id: venteId,
        produit_id: l.produit_id,
        produit_nom: l.nom || 'Produit',
        sku: l.sku || '',
        prix_unitaire: unitPrice,
        prix_achat: 0,
        quantite: Number(l.quantite) || 0,
        remise_pourcent: 0,
        total: lineTotal,
      });

      await db.produits
        .where('id')
        .equals(l.produit_id)
        .modify((p) => {
          const nextTotal = Number(p.stock ?? p.stock_total ?? 0) - l.quantite;
          p.stock = nextTotal;
          p.stock_total = nextTotal;
          p.stocks = (p.stocks || []).map((s) =>
            s.boutiqueId === boutiqueId
              ? { ...s, quantity: Number(s.quantity || 0) - l.quantite }
              : s
          );
          p.updated_at = nowIso;
        });

      const stockKey: [string, string] = [l.produit_id, boutiqueId];
      const existingStock = await db.stocks.get(stockKey);
      if (existingStock) {
        await db.stocks.update(stockKey, {
          quantite: Number(existingStock.quantite || 0) - l.quantite,
          updated_at: nowIso,
        });
      }
    }

    await db.file_sync.add({
      table: 'ventes',
      action: 'CREATE',
      record_id: venteId,
      payload: panier,
      created_at: nowIso,
      attempts: 0,
    });
  });

  return venteId;
}

export async function recordSaleToDexie(
  sale: Sale,
  statut: DexieVenteStatut = 'en_attente',
  enqueue = true
): Promise<void> {
  if (statut === 'en_attente' && enqueue) {
    await enregistrerVenteLocal(sale);
    return;
  }
  if (typeof indexedDB === 'undefined') return;
  try {
    const { vente, lignes } = mapSaleToDexieRows(
      sale,
      statut,
      statut === 'synchronisee' ? new Date().toISOString() : undefined
    );

    await db.transaction('rw', db.ventes, db.lignes_vente, db.file_sync, async () => {
      await db.ventes.put(vente);
      await db.lignes_vente.where('vente_id').equals(sale.id).delete();
      if (lignes.length > 0) {
        await db.lignes_vente.bulkPut(lignes);
      }
    });
  } catch (err) {
    console.warn('[Dexie] Échec enregistrement local de la vente:', err);
  }
}

export async function syncSalesToDexie(sales: Sale[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await db.transaction('rw', db.ventes, db.lignes_vente, async () => {
      const existingRows = await db.ventes.toArray();
      const existingMap = new Map(existingRows.map((row) => [row.id, row]));
      const existingLignes = await db.lignes_vente.toArray();
      const existingLignesBySale = new Map<string, DexieLigneVenteRow[]>();
      for (const l of existingLignes) {
        const list = existingLignesBySale.get(l.vente_id) || [];
        list.push(l);
        existingLignesBySale.set(l.vente_id, list);
      }

      const nextVentes: DexieVenteRow[] = [];
      const nextLignes: DexieLigneVenteRow[] = [];
      const seenSaleIds = new Set<string>();

      for (const s of sales) {
        seenSaleIds.add(s.id);
        const existing = existingMap.get(s.id);
        const statut: DexieVenteStatut = existing?.statut ?? 'en_attente';
        const { vente, lignes } = mapSaleToDexieRows(
          s,
          statut,
          existing?.synced_at,
          existing?.error_message,
          existing?.last_error_at
        );
        nextVentes.push(vente);
        const preservedLines = existingLignesBySale.get(s.id);
        if (preservedLines && preservedLines.length === lignes.length) {
          nextLignes.push(...preservedLines);
        } else {
          nextLignes.push(...lignes);
        }
      }

      // Preserve any local 'en_attente' or 'erreur' sales that may not yet be in the React array
      for (const existing of existingRows) {
        if (!seenSaleIds.has(existing.id) && (existing.statut === 'en_attente' || existing.statut === 'erreur')) {
          nextVentes.push(existing);
          const lines = existingLignesBySale.get(existing.id) || [];
          nextLignes.push(...lines);
        }
      }

      await db.ventes.clear();
      await db.lignes_vente.clear();
      if (nextVentes.length > 0) await db.ventes.bulkPut(nextVentes);
      if (nextLignes.length > 0) await db.lignes_vente.bulkPut(nextLignes);
    });
  } catch (err) {
    console.warn('[Dexie] Échec synchronisation locale des ventes:', err);
  }
}

export async function enqueueSyncOperation(
  table: DexieSyncTable,
  action: DexieSyncAction,
  recordId?: string,
  payload?: unknown
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await db.file_sync.add({
      table,
      action,
      record_id: recordId,
      payload,
      created_at: new Date().toISOString(),
      attempts: 0,
    });
  } catch (err) {
    console.warn('[Dexie] Échec ajout file_sync:', err);
  }
}

export async function markSingleSaleSynchronizedInDexie(saleId: string): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  const nowIso = new Date().toISOString();

  try {
    return await db.transaction('rw', db.ventes, db.file_sync, async () => {
      const existing = await db.ventes.get(saleId);
      if (!existing) return false;

      await db.ventes.update(saleId, {
        statut: 'synchronisee',
        synced_at: nowIso,
        error_message: undefined,
        last_error_at: undefined,
      });

      const queueItems = await db.file_sync.toArray();
      const toDelete = queueItems
        .filter((item) => item.idx !== undefined && item.record_id === saleId)
        .map((item) => item.idx as number);
      if (toDelete.length > 0) {
        await db.file_sync.bulkDelete(toDelete);
      }
      return true;
    });
  } catch (err) {
    console.warn('[Dexie] Échec marquage vente synchronisée:', err);
    return false;
  }
}

export async function markSaleErrorInDexie(saleId: string, errorMessage: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const nowIso = new Date().toISOString();
  try {
    await db.transaction('rw', db.ventes, db.file_sync, async () => {
      const existing = await db.ventes.get(saleId);
      if (!existing) return;
      await db.ventes.update(saleId, {
        statut: 'erreur',
        error_message: errorMessage.slice(0, 400),
        last_error_at: nowIso,
      });
      await recordSaleSyncFailureInDexie(saleId, errorMessage);
    });
  } catch (err) {
    console.warn('[Dexie] Échec marquage vente en erreur:', err);
  }
}

export async function retryErrorSaleInDexie(saleId: string): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  try {
    const existing = await db.ventes.get(saleId);
    if (!existing) return false;
    await db.ventes.update(saleId, {
      statut: 'en_attente',
      error_message: undefined,
      last_error_at: undefined,
    });
    return true;
  } catch (err) {
    console.warn('[Dexie] Échec réouverture vente en erreur:', err);
    return false;
  }
}

export async function recordSaleSyncFailureInDexie(
  saleId: string,
  errorMessage: string
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const queueItems = await db.file_sync
      .filter((item) => item.table === 'ventes' && item.record_id === saleId)
      .toArray();

    if (queueItems.length > 0) {
      for (const item of queueItems) {
        if (item.idx !== undefined) {
          await db.file_sync.update(item.idx, {
            attempts: Number(item.attempts || 0) + 1,
            last_error: errorMessage.slice(0, 300),
          });
        }
      }
    } else {
      await db.file_sync.add({
        table: 'ventes',
        action: 'CREATE',
        record_id: saleId,
        created_at: new Date().toISOString(),
        attempts: 1,
        last_error: errorMessage.slice(0, 300),
      });
    }
  } catch (err) {
    console.warn('[Dexie] Échec mise à jour erreur file_sync:', err);
  }
}

export async function upsertAlertsToDexie(alerts: DexieAlerteSyncRow[]): Promise<void> {
  if (typeof indexedDB === 'undefined' || alerts.length === 0) return;
  try {
    await db.transaction('rw', db.alertes_sync, async () => {
      await db.alertes_sync.bulkPut(alerts);
    });
  } catch (err) {
    console.warn('[Dexie] Échec enregistrement alertes_sync:', err);
  }
}

export async function updateAlertStatusInDexie(
  alertId: string,
  statut: SyncAlertStatut
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await db.alertes_sync.update(alertId, {
      statut,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[Dexie] Échec mise à jour statut alerte:', err);
  }
}

export async function markAllPendingSalesSynchronizedInDexie(
  saleIds?: string[]
): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  const nowIso = new Date().toISOString();

  try {
    return await db.transaction('rw', db.ventes, db.file_sync, async () => {
      const targetSales = saleIds
        ? await db.ventes.where('id').anyOf(saleIds).toArray()
        : await db.ventes.where('statut').equals('en_attente').toArray();

      for (const row of targetSales) {
        if (row.statut !== 'synchronisee') {
          await db.ventes.update(row.id, {
            statut: 'synchronisee',
            synced_at: nowIso,
            error_message: undefined,
            last_error_at: undefined,
          });
        }
      }

      if (saleIds) {
        const idSet = new Set(saleIds);
        const queueItems = await db.file_sync.toArray();
        const toDelete = queueItems
          .filter((item) => item.idx !== undefined && (!item.record_id || idSet.has(item.record_id)))
          .map((item) => item.idx as number);
        if (toDelete.length > 0) {
          await db.file_sync.bulkDelete(toDelete);
        }
      } else {
        await db.file_sync.clear();
      }

      return targetSales.length;
    });
  } catch (err) {
    console.warn('[Dexie] Échec marquage ventes synchronisées:', err);
    return 0;
  }
}

export async function getPendingSalesFromDexie(): Promise<DexieVenteRow[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const rows = await db.ventes.where('statut').equals('en_attente').toArray();
    return rows.sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  } catch {
    return [];
  }
}

export interface DownwardSyncBatch {
  products: Array<{
    id: string;
    reference?: string;
    sku: string;
    barcode?: string;
    name: string;
    category: string;
    unit: Product['unit'];
    purchasePrice: number;
    sellingPrice: number;
    vatRate: number;
    minThreshold: number;
    supplier?: string;
    stockTotal: number;
    stocks?: { boutiqueId: string; quantity: number }[];
    updatedAtIso: string;
    deletedAtIso?: string | null;
  }>;
  customers: Array<{
    id: string;
    name: string;
    phone: string;
    email?: string;
    currentDebt: number;
    maxCredit: number;
    updatedAtIso: string;
    deletedAtIso?: string | null;
  }>;
  categories: Array<{
    id: string;
    name: string;
    updatedAtIso: string;
    deletedAtIso?: string | null;
  }>;
  alerts: DexieAlerteSyncRow[];
  currency: CurrencyCode;
  defaultBoutiqueId: string;
}

/**
 * Applique en transaction Dexie les lots téléchargés par syncDescendante :
 * - bulkPut sur produits, prix, stocks, clients, catégories, alertes_sync
 * - suppression locale des enregistrements marqués deleted_at
 * - protection du stock des produits touchés par des ventes 'en_attente' :
 *     stock_local = stock_serveur - somme(quantités des ventes en attente pour ce produit)
 */
export async function applyDownwardSyncToDexie(batch: DownwardSyncBatch): Promise<{
  appliedProducts: number;
  deletedProducts: number;
  appliedCustomers: number;
  deletedCustomers: number;
  appliedCategories: number;
  deletedCategories: number;
  appliedAlerts: number;
}> {
  const counts = {
    appliedProducts: 0,
    deletedProducts: 0,
    appliedCustomers: 0,
    deletedCustomers: 0,
    appliedCategories: 0,
    deletedCategories: 0,
    appliedAlerts: 0,
  };

  if (typeof indexedDB === 'undefined') return counts;

  await db.transaction(
    'rw',
    [db.produits, db.prix, db.stocks, db.clients, db.categories, db.ventes, db.lignes_vente, db.alertes_sync],
    async () => {
      // 1. Calculer les quantités réservées par les ventes locales encore 'en_attente'
      const pendingSales = await db.ventes.where('statut').equals('en_attente').toArray();
      const pendingByProductTotal = new Map<string, number>();
      const pendingByProductBoutique = new Map<string, number>();

      if (pendingSales.length > 0) {
        const pendingSaleMap = new Map(pendingSales.map((s) => [s.id, s]));
        const pendingIds = pendingSales.map((s) => s.id);
        const pendingLines = await db.lignes_vente.where('vente_id').anyOf(pendingIds).toArray();

        for (const line of pendingLines) {
          const sale = pendingSaleMap.get(line.vente_id);
          if (!sale) continue;
          const qty = Number(line.quantite || 0);
          pendingByProductTotal.set(
            line.produit_id,
            (pendingByProductTotal.get(line.produit_id) || 0) + qty
          );
          const pbKey = `${line.produit_id}__${sale.boutique_id}`;
          pendingByProductBoutique.set(
            pbKey,
            (pendingByProductBoutique.get(pbKey) || 0) + qty
          );
        }
      }

      // 2. Produits, Prix et Stocks (avec protection des ventes en attente & suppressions logiques)
      const upsertProduits: DexieProduitRow[] = [];
      const upsertPrix: DexiePrixRow[] = [];
      const upsertStocks: DexieStockRow[] = [];
      const deleteProductIds: string[] = [];

      for (const p of batch.products) {
        if (p.deletedAtIso) {
          deleteProductIds.push(p.id);
          counts.deletedProducts += 1;
          continue;
        }

        const primaryBoutique =
          p.stocks && p.stocks.length > 0
            ? p.stocks[0].boutiqueId
            : batch.defaultBoutiqueId || 'b1';

        const serverStocks =
          p.stocks && p.stocks.length > 0
            ? p.stocks
            : [{ boutiqueId: primaryBoutique, quantity: Number(p.stockTotal) || 0 }];

        // Règle de protection : stock_local = stock_serveur - somme(quantités des ventes en attente)
        const protectedStocks = serverStocks.map((s) => {
          const pendingQty = pendingByProductBoutique.get(`${p.id}__${s.boutiqueId}`) || 0;
          return {
            boutiqueId: s.boutiqueId,
            quantity: Number(s.quantity || 0) - pendingQty,
          };
        });

        const pendingTotal = pendingByProductTotal.get(p.id) || 0;
        const computedTotal =
          protectedStocks.length > 0
            ? protectedStocks.reduce((acc, s) => acc + s.quantity, 0)
            : Number(p.stockTotal || 0) - pendingTotal;

        const existingLocal = await db.produits.get(p.id);

        upsertProduits.push({
          id: p.id,
          nom: p.name,
          code_barre: p.barcode || '',
          boutique_id: primaryBoutique,
          reference: p.reference ?? existingLocal?.reference,
          sku: p.sku,
          categorie: p.category,
          unite: p.unit,
          prix_achat: Number(p.purchasePrice) || 0,
          prix_vente: Number(p.sellingPrice) || 0,
          tva: Number(p.vatRate) || 0,
          seuil_alerte: Number(p.minThreshold) || 0,
          stock: computedTotal,
          stock_total: computedTotal,
          stocks: protectedStocks,
          fournisseur: p.supplier || '',
          image_url: existingLocal?.image_url,
          est_favori: existingLocal?.est_favori,
          updated_at: p.updatedAtIso,
          deleted_at: null,
        });

        upsertPrix.push({
          id: `${p.id}__${primaryBoutique}`,
          produit_id: p.id,
          boutique_id: primaryBoutique,
          prix_achat: Number(p.purchasePrice) || 0,
          prix_vente: Number(p.sellingPrice) || 0,
          tva: Number(p.vatRate) || 0,
          devise: batch.currency,
          updated_at: p.updatedAtIso,
          deleted_at: null,
        });

        for (const s of protectedStocks) {
          upsertStocks.push({
            produit_id: p.id,
            boutique_id: s.boutiqueId,
            quantite: s.quantity,
            seuil_alerte: Number(p.minThreshold) || 0,
            updated_at: p.updatedAtIso,
          });
        }
        counts.appliedProducts += 1;
      }

      if (deleteProductIds.length > 0) {
        await db.produits.bulkDelete(deleteProductIds);
        await db.prix.where('produit_id').anyOf(deleteProductIds).delete();
        await db.stocks.where('produit_id').anyOf(deleteProductIds).delete();
      }
      if (upsertProduits.length > 0) await db.produits.bulkPut(upsertProduits);
      if (upsertPrix.length > 0) await db.prix.bulkPut(upsertPrix);
      if (upsertStocks.length > 0) await db.stocks.bulkPut(upsertStocks);

      // 3. Clients
      const upsertClients: DexieClientRow[] = [];
      const deleteClientIds: string[] = [];
      for (const c of batch.customers) {
        if (c.deletedAtIso) {
          deleteClientIds.push(c.id);
          counts.deletedCustomers += 1;
          continue;
        }
        upsertClients.push({
          id: c.id,
          nom: c.name,
          telephone: c.phone || '',
          email: c.email,
          encours_credit: Number(c.currentDebt) || 0,
          plafond_credit: Number(c.maxCredit) || 0,
          updated_at: c.updatedAtIso,
          deleted_at: null,
        });
        counts.appliedCustomers += 1;
      }
      if (deleteClientIds.length > 0) await db.clients.bulkDelete(deleteClientIds);
      if (upsertClients.length > 0) await db.clients.bulkPut(upsertClients);

      // 4. Catégories
      const upsertCategories: DexieCategorieRow[] = [];
      const deleteCategoryIds: string[] = [];
      for (const cat of batch.categories) {
        if (cat.deletedAtIso) {
          deleteCategoryIds.push(cat.id);
          counts.deletedCategories += 1;
          continue;
        }
        upsertCategories.push({
          id: cat.id,
          nom: cat.name,
          updated_at: cat.updatedAtIso,
          deleted_at: null,
        });
        counts.appliedCategories += 1;
      }
      if (deleteCategoryIds.length > 0) await db.categories.bulkDelete(deleteCategoryIds);
      if (upsertCategories.length > 0) await db.categories.bulkPut(upsertCategories);

      // 5. Alertes sync
      if (batch.alerts.length > 0) {
        await db.alertes_sync.bulkPut(batch.alerts);
        counts.appliedAlerts += batch.alerts.length;
      }
    }
  );

  return counts;
}

export async function loadOfflineSnapshotFromDexie(): Promise<{
  products: Product[];
  customers: Customer[];
  categories: ProductCategory[];
  sales: Sale[];
  alerts: DexieAlerteSyncRow[];
}> {
  if (typeof indexedDB === 'undefined') {
    return { products: [], customers: [], categories: [], sales: [], alerts: [] };
  }

  try {
    const [produitRows, stockRows, clientRows, categoryRows, venteRows, ligneRows, alertRows] =
      await Promise.all([
        db.produits.toArray(),
        db.stocks.toArray(),
        db.clients.toArray(),
        db.categories.toArray(),
        db.ventes.toArray(),
        db.lignes_vente.toArray(),
        db.alertes_sync.toArray(),
      ]);

    const stocksByProduct = new Map<string, { boutiqueId: string; quantity: number }[]>();
    for (const st of stockRows) {
      const list = stocksByProduct.get(st.produit_id) || [];
      list.push({ boutiqueId: st.boutique_id, quantity: st.quantite });
      stocksByProduct.set(st.produit_id, list);
    }

    const products: Product[] = produitRows
      .filter((p) => !p.deleted_at)
      .map((p) => {
        const mappedStocks = stocksByProduct.get(p.id);
        return {
          id: p.id,
          reference: p.reference,
          sku: p.sku,
          barcode: p.code_barre,
          name: p.nom,
          category: p.categorie,
          unit: p.unite,
          purchasePrice: p.prix_achat,
          sellingPrice: p.prix_vente,
          vatRate: p.tva,
          minThreshold: p.seuil_alerte,
          supplier: p.fournisseur,
          stocks: mappedStocks && mappedStocks.length > 0 ? mappedStocks : p.stocks || [],
          imageUrl: p.image_url,
          isFavorite: p.est_favori,
        };
      });

    const customers: Customer[] = clientRows
      .filter((c) => !c.deleted_at)
      .map((c) => ({
        id: c.id,
        name: c.nom,
        phone: c.telephone,
        email: c.email,
        currentDebt: c.encours_credit,
        maxCredit: c.plafond_credit,
      }));

    const categories: ProductCategory[] = categoryRows
      .filter((cat) => !cat.deleted_at && cat.nom)
      .map((cat) => cat.nom);

    const linesByVente = new Map<string, SaleItem[]>();
    for (const l of ligneRows) {
      const list = linesByVente.get(l.vente_id) || [];
      list.push({
        productId: l.produit_id,
        productName: l.produit_nom,
        productReference: l.produit_reference,
        sku: l.sku,
        unitPrice: l.prix_unitaire,
        purchasePrice: l.prix_achat,
        quantity: l.quantite,
        discountPercent: l.remise_pourcent,
        total: l.total,
      });
      linesByVente.set(l.vente_id, list);
    }

    const sales: Sale[] = venteRows
      .map((v) => ({
        id: v.id,
        ticketNumber: v.ticket_number,
        boutiqueId: v.boutique_id,
        sellerId: v.vendeur_id,
        sellerName: v.vendeur_nom,
        customerId: v.client_id,
        customerName: v.client_nom,
        date: v.created_at,
        items: linesByVente.get(v.id) || [],
        subtotal: v.sous_total,
        discountAmount: v.remise,
        vatAmount: v.tva,
        total: v.total,
        payments: v.paiements || [],
        amountPaid: v.montant_paye,
        changeReturned: v.monnaie_rendue,
        status: v.sale_status,
        returnReason: v.return_reason,
        returnedAt: v.returned_at,
      }))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const alerts = alertRows.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );

    return { products, customers, categories, sales, alerts };
  } catch (err) {
    console.warn('[Dexie] Échec lecture snapshot local:', err);
    return { products: [], customers: [], categories: [], sales: [], alerts: [] };
  }
}

export async function clearOperationalDataInDexie(preserveProducts = false): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await db.transaction(
      'rw',
      [
        db.produits,
        db.prix,
        db.stocks,
        db.clients,
        db.categories,
        db.ventes,
        db.lignes_vente,
        db.file_sync,
        db.alertes_sync,
        db.meta,
      ],
      async () => {
        if (!preserveProducts) {
          await db.produits.clear();
          await db.prix.clear();
          await db.stocks.clear();
          await db.categories.clear();
        }
        await db.clients.clear();
        await db.ventes.clear();
        await db.lignes_vente.clear();
        await db.file_sync.clear();
        await db.alertes_sync.clear();
        await db.meta.clear();
      }
    );
  } catch (err) {
    console.warn('[Dexie] Échec nettoyage IndexedDB:', err);
  }
}
