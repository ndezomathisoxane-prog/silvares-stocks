/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AuthProvider } from './context/AuthContext';
import { FirebaseProvider } from './context/FirebaseContext';
import { AppProvider, useApp } from './context/AppContext';
import { SubscriptionProvider } from './context/SubscriptionContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import type { LegalTab } from './components/legal/PrivacyPolicyModal';
import { applyBrandThemeToDocument, useBrandConfig } from './config/brand.config';

const Header = lazy(() =>
  import('./components/Header').then((m) => ({ default: m.Header }))
);
const Sidebar = lazy(() =>
  import('./components/Sidebar').then((m) => ({ default: m.Sidebar }))
);
const POSScreen = lazy(() =>
  import('./components/pos/POSScreen').then((m) => ({ default: m.POSScreen }))
);
const CommercialScreen = lazy(() =>
  import('./components/commercial/CommercialScreen').then((m) => ({ default: m.CommercialScreen }))
);
const StockScreen = lazy(() =>
  import('./components/stock/StockScreen').then((m) => ({ default: m.StockScreen }))
);
const PurchasesScreen = lazy(() =>
  import('./components/purchases/PurchasesScreen').then((m) => ({ default: m.PurchasesScreen }))
);
const ClientsScreen = lazy(() =>
  import('./components/clients/ClientsScreen').then((m) => ({ default: m.ClientsScreen }))
);
const SettlementsScreen = lazy(() =>
  import('./components/settlements/SettlementsScreen').then((m) => ({ default: m.SettlementsScreen }))
);
const AnalyticsScreen = lazy(() =>
  import('./components/analytics/AnalyticsScreen').then((m) => ({ default: m.AnalyticsScreen }))
);
const SalesRepsScreen = lazy(() =>
  import('./components/sales/SalesRepsScreen').then((m) => ({ default: m.SalesRepsScreen }))
);
const ExpensesScreen = lazy(() =>
  import('./components/expenses/ExpensesScreen').then((m) => ({ default: m.ExpensesScreen }))
);
const AdminScreen = lazy(() =>
  import('./components/admin/AdminScreen').then((m) => ({ default: m.AdminScreen }))
);
const GoogleDriveScreen = lazy(() =>
  import('./components/drive/GoogleDriveScreen').then((m) => ({ default: m.GoogleDriveScreen }))
);
const SyncAlertsScreen = lazy(() =>
  import('./components/alerts/SyncAlertsScreen').then((m) => ({ default: m.SyncAlertsScreen }))
);
const PrivacyPolicyModal = lazy(() =>
  import('./components/legal/PrivacyPolicyModal').then((m) => ({ default: m.PrivacyPolicyModal }))
);
const SubscriptionModal = lazy(() =>
  import('./components/subscription/SubscriptionModal').then((m) => ({ default: m.SubscriptionModal }))
);
const OfflineIndicator = lazy(() =>
  import('./components/pwa/OfflineIndicator').then((m) => ({ default: m.OfflineIndicator }))
);
const StatutSyncBanners = lazy(() =>
  import('./components/pwa/StatutSync').then((m) => ({ default: m.StatutSyncBanners }))
);

const ScreenFallback: React.FC = () => (
  <div className="flex items-center justify-center py-16 text-xs text-slate-400">
    Chargement du module...
  </div>
);

const MainContent: React.FC = () => {
  const {
    organization,
    activeTab,
    boutiques,
    currentBoutique,
    selectedBoutiqueId,
    currentUser,
  } = useApp();
  const activeBrand = useBrandConfig();
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);

  useEffect(() => {
    document.title = `${activeBrand.appName} — ${organization.tradeName}`;
  }, [activeBrand.appName, organization.tradeName]);

  const isSeller = currentUser.role === 'VENDEUR';

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100">
      {/* Left Vertical Navigation Sidebar */}
      <Suspense fallback={null}>
        <Sidebar />
      </Suspense>

      {/* Workspace Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Context Header */}
        <Suspense fallback={<div className="h-14 border-b border-white/10 bg-slate-950" />}>
          <Header />
          <StatutSyncBanners />
        </Suspense>

        {/* Main Viewport Screen */}
        <main className="flex-1 pb-12">
          <Suspense fallback={<ScreenFallback />}>
            {(activeTab === 'pos' || (isSeller && activeTab !== 'expenses' && activeTab !== 'clients')) && (
              <POSScreen />
            )}
            {activeTab === 'clients' && <ClientsScreen />}
            {activeTab === 'expenses' && <ExpensesScreen />}
            {!isSeller && activeTab === 'commercial' && <CommercialScreen />}
            {!isSeller && activeTab === 'stock' && <StockScreen />}
            {!isSeller && activeTab === 'purchases' && <PurchasesScreen />}
            {!isSeller && activeTab === 'settlements' && <SettlementsScreen />}
            {!isSeller && activeTab === 'analytics' && <AnalyticsScreen />}
            {!isSeller && activeTab === 'sales_reps' && <SalesRepsScreen />}
            {!isSeller && activeTab === 'alerts' && <SyncAlertsScreen />}
            {!isSeller && activeTab === 'drive' && <GoogleDriveScreen />}
            {!isSeller && activeTab === 'admin' && <AdminScreen />}
          </Suspense>
        </main>

        {/* Clean quiet footer with Privacy & Terms links */}
        <footer className="no-print border-t border-slate-900 bg-slate-950 text-slate-500 text-xs py-4 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-400">{organization.tradeName}</span>
              <span>·</span>
              <span>{organization.name}</span>
              <span>·</span>
              <span className="text-emerald-400/80">NINEA {organization.taxId}</span>
              <span>·</span>
              <button
                type="button"
                onClick={() => setLegalModalTab('privacy')}
                className="text-slate-400 hover:text-white hover:underline underline-offset-2 transition-colors"
              >
                Politique de confidentialité
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setLegalModalTab('terms')}
                className="text-slate-400 hover:text-white hover:underline underline-offset-2 transition-colors"
              >
                Conditions d&apos;utilisation
              </button>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono">
              <span>Réseau : {boutiques.length} site(s)</span>
              <span>·</span>
              <span>
                Actif : {selectedBoutiqueId === 'all' ? 'Toutes' : currentBoutique?.name}
              </span>
            </div>
          </div>
        </footer>
      </div>

      <Suspense fallback={null}>
        {legalModalTab !== null && (
          <PrivacyPolicyModal
            isOpen={true}
            initialTab={legalModalTab}
            onClose={() => setLegalModalTab(null)}
          />
        )}
        <SubscriptionModal />
        <OfflineIndicator />
      </Suspense>
    </div>
  );
};

export default function App() {
  const brand = useBrandConfig();

  useEffect(() => {
    applyBrandThemeToDocument(brand);
  }, [brand]);

  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <AuthProvider>
          <SubscriptionProvider>
            <AppProvider>
              <ProtectedRoute>
                <MainContent />
              </ProtectedRoute>
            </AppProvider>
          </SubscriptionProvider>
        </AuthProvider>
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
