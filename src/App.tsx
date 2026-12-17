/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AuthProvider } from './context/AuthContext';
import { FirebaseProvider } from './context/FirebaseContext';
import { AppProvider, useApp } from './context/AppContext';
import { SubscriptionProvider } from './context/SubscriptionContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { POSScreen } from './components/pos/POSScreen';
import { CommercialScreen } from './components/commercial/CommercialScreen';
import { StockScreen } from './components/stock/StockScreen';
import { PurchasesScreen } from './components/purchases/PurchasesScreen';
import { ClientsScreen } from './components/clients/ClientsScreen';
import { SettlementsScreen } from './components/settlements/SettlementsScreen';
import { AnalyticsScreen } from './components/analytics/AnalyticsScreen';
import { SalesRepsScreen } from './components/sales/SalesRepsScreen';
import { ExpensesScreen } from './components/expenses/ExpensesScreen';
import { AdminScreen } from './components/admin/AdminScreen';
import { GoogleDriveScreen } from './components/drive/GoogleDriveScreen';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { LegalTab, PrivacyPolicyModal } from './components/legal/PrivacyPolicyModal';
import { SubscriptionModal } from './components/subscription/SubscriptionModal';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { StatutSyncBanners } from './components/pwa/StatutSync';
import { SyncAlertsScreen } from './components/alerts/SyncAlertsScreen';
import { applyBrandThemeToDocument, useBrandConfig } from './config/brand.config';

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
      <Sidebar />

      {/* Workspace Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Context Header */}
        <Header />
        <StatutSyncBanners />

        {/* Main Viewport Screen */}
        <main className="flex-1 pb-12">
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

      <PrivacyPolicyModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab || 'privacy'}
        onClose={() => setLegalModalTab(null)}
      />
      <SubscriptionModal />
      <OfflineIndicator />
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
