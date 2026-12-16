import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db, DexieAlerteSyncRow, DexieVenteRow, DexieVenteStatut } from '../db/boutiqueDb';

export interface DexieLocalStats {
  produitsCount: number;
  prixCount: number;
  clientsCount: number;
  stocksCount: number;
  categoriesCount: number;
  ventesTotalCount: number;
  ventesEnAttenteCount: number;
  ventesErreurCount: number;
  ventesSynchroniseesCount: number;
  unsyncedTotalCount: number;
  oldestPendingCreatedAt: string | null;
  hasPendingOver24h: boolean;
  fileSyncCount: number;
  alertesNouvellesCount: number;
  alertes: DexieAlerteSyncRow[];
  errorSales: DexieVenteRow[];
  saleStatusMap: Record<string, DexieVenteStatut>;
}

const DEFAULT_STATS: DexieLocalStats = {
  produitsCount: 0,
  prixCount: 0,
  clientsCount: 0,
  stocksCount: 0,
  categoriesCount: 0,
  ventesTotalCount: 0,
  ventesEnAttenteCount: 0,
  ventesErreurCount: 0,
  ventesSynchroniseesCount: 0,
  unsyncedTotalCount: 0,
  oldestPendingCreatedAt: null,
  hasPendingOver24h: false,
  fileSyncCount: 0,
  alertesNouvellesCount: 0,
  alertes: [],
  errorSales: [],
  saleStatusMap: {},
};

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function useDexieSyncState(): DexieLocalStats {
  const [stats, setStats] = useState<DexieLocalStats>(DEFAULT_STATS);

  useEffect(() => {
    if (typeof indexedDB === 'undefined') return;

    const subscription = liveQuery(async () => {
      const [
        produitsCount,
        prixCount,
        clientsCount,
        stocksCount,
        categoriesCount,
        ventes,
        fileSyncCount,
        alertRows,
      ] = await Promise.all([
        db.produits.count(),
        db.prix.count(),
        db.clients.count(),
        db.stocks.count(),
        db.categories.count(),
        db.ventes.toArray(),
        db.file_sync.count(),
        db.alertes_sync.toArray(),
      ]);

      let ventesEnAttenteCount = 0;
      let ventesErreurCount = 0;
      let ventesSynchroniseesCount = 0;
      let oldestPendingMs = Infinity;
      let oldestPendingCreatedAt: string | null = null;
      const errorSales: DexieVenteRow[] = [];
      const saleStatusMap: Record<string, DexieVenteStatut> = {};

      for (const v of ventes) {
        saleStatusMap[v.id] = v.statut;
        if (v.statut === 'en_attente') {
          ventesEnAttenteCount += 1;
          const createdMs = Date.parse(v.created_at);
          if (Number.isFinite(createdMs) && createdMs < oldestPendingMs) {
            oldestPendingMs = createdMs;
            oldestPendingCreatedAt = v.created_at;
          }
        } else if (v.statut === 'erreur') {
          ventesErreurCount += 1;
          errorSales.push(v);
        } else {
          ventesSynchroniseesCount += 1;
        }
      }

      const nowMs = Date.now();
      const hasPendingOver24h =
        Number.isFinite(oldestPendingMs) && nowMs - oldestPendingMs >= TWENTY_FOUR_HOURS_MS;

      const sortedAlerts = [...alertRows].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );
      const alertesNouvellesCount = sortedAlerts.filter((a) => a.statut === 'NOUVELLE').length;
      errorSales.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      return {
        produitsCount,
        prixCount,
        clientsCount,
        stocksCount,
        categoriesCount,
        ventesTotalCount: ventes.length,
        ventesEnAttenteCount,
        ventesErreurCount,
        ventesSynchroniseesCount,
        unsyncedTotalCount: ventesEnAttenteCount + ventesErreurCount,
        oldestPendingCreatedAt,
        hasPendingOver24h,
        fileSyncCount,
        alertesNouvellesCount,
        alertes: sortedAlerts,
        errorSales,
        saleStatusMap,
      };
    }).subscribe({
      next: (nextStats) => setStats(nextStats),
      error: (err) => {
        console.warn('[Dexie] Erreur liveQuery:', err);
      },
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  return stats;
}
