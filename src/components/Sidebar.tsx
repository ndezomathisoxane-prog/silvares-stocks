import React, { useState } from 'react';
import { MainTab, useApp } from '../context/AppContext';
import { useBrandConfig } from '../config/brand.config';
import { CurrencyCode } from '../types';
import {
  ShoppingCart,
  Package,
  Truck,
  BarChart3,
  Users,
  Receipt,
  Building2,
  HardDrive,
  ChevronLeft,
  ChevronRight,
  X,
  AlertTriangle,
  Contact,
  Wallet,
  Briefcase,
} from 'lucide-react';
import { useDexieSyncState } from '../hooks/useDexieSyncState';

interface SidebarItemConfig {
  id: MainTab;
  label: string;
  group: 'operations' | 'management';
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
}

export const Sidebar: React.FC = () => {
  const {
    organization,
    currentUser,
    activeTab,
    setActiveTab,
    canAccessTab,
    currency,
    setCurrency,
  } = useApp();
  const brand = useBrandConfig();
  const { alertesNouvellesCount, ventesErreurCount } = useDexieSyncState();
  const alertsBadge = alertesNouvellesCount + ventesErreurCount;

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const isSeller = currentUser.role === 'VENDEUR';

  const allItems: SidebarItemConfig[] = [
    {
      id: 'pos',
      label: 'Comptoir POS',
      group: 'operations',
      icon: ShoppingCart,
    },
    {
      id: 'commercial',
      label: 'Gestion Commerciale',
      group: 'operations',
      icon: Briefcase,
    },
    {
      id: 'clients',
      label: 'Clients & Crédit',
      group: 'operations',
      icon: Contact,
    },
    {
      id: 'expenses',
      label: isSeller ? 'Saisie Dépenses' : 'Dépenses & P&L',
      group: 'operations',
      icon: Receipt,
    },
    {
      id: 'stock',
      label: 'Stocks & Inventaire',
      group: 'operations',
      icon: Package,
    },
    {
      id: 'purchases',
      label: 'Achats & Fournisseurs',
      group: 'operations',
      icon: Truck,
    },
    {
      id: 'settlements',
      label: 'Règlements',
      group: 'operations',
      icon: Wallet,
    },
    {
      id: 'analytics',
      label: 'Analytics BI',
      group: 'management',
      icon: BarChart3,
    },
    {
      id: 'sales_reps',
      label: 'Vendeurs & Objectifs',
      group: 'management',
      icon: Users,
    },
    {
      id: 'alerts',
      label: 'Alertes Sync',
      group: 'management',
      icon: AlertTriangle,
      badgeCount: alertsBadge,
    },
    {
      id: 'drive',
      label: 'Google Drive',
      group: 'management',
      icon: HardDrive,
    },
    {
      id: 'admin',
      label: 'Organisation',
      group: 'management',
      icon: Building2,
    },
  ];

  const allowedItems = allItems.filter((item) => canAccessTab(item.id));
  const operationItems = allowedItems.filter((item) => item.group === 'operations');
  const managementItems = allowedItems.filter((item) => item.group === 'management');

  const handleSelectTab = (tab: MainTab) => {
    setActiveTab(tab);
    setMobileExpanded(false);
  };

  const renderNavItem = (item: SidebarItemConfig, compact: boolean) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectTab(item.id)}
        title={compact ? item.label : undefined}
        aria-label={item.label}
        aria-current={isActive ? 'page' : undefined}
        className={`w-full flex items-center ${
          compact ? 'justify-center px-2' : 'justify-start px-3 gap-3'
        } h-10 rounded-lg text-sm transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
          isActive
            ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
            : 'text-slate-300 hover:text-white hover:bg-slate-900 font-medium'
        }`}
      >
        <Icon className="w-[18px] h-[18px] shrink-0" />
        {!compact && (
          <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
            <span className="truncate">{item.label}</span>
            {item.badgeCount !== undefined && item.badgeCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full font-mono text-[10px] font-bold tabular-nums ${
                  isActive
                    ? 'bg-slate-950 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                }`}
              >
                {item.badgeCount}
              </span>
            )}
          </span>
        )}
      </button>
    );
  };

  const renderSidebarBody = (compact: boolean, isMobileOverlay: boolean) => (
    <div className="flex flex-col h-full bg-slate-950 border-r border-white/10 text-slate-100 select-none">
      {/* Brand Header */}
      <div
        className={`h-16 shrink-0 border-b border-white/10 flex items-center ${
          compact ? 'justify-center px-2' : 'justify-between px-3.5 gap-2'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectTab('pos')}
          className="flex items-center gap-2.5 min-w-0 hover:opacity-90 transition-opacity"
          title={organization.tradeName}
        >
          {brand.logo.imageUrl ? (
            <img
              src={brand.logo.imageUrl}
              alt={brand.logo.altText}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-contain border border-white/15 bg-white p-0.5 shrink-0"
            />
          ) : (
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center font-extrabold text-sm tracking-tight shrink-0"
              style={{
                backgroundColor: brand.colors.primary,
                color: brand.colors.primaryContrast,
              }}
            >
              {organization.tradeName.charAt(0).toUpperCase()}
            </div>
          )}
          {!compact && (
            <span className="text-sm font-bold tracking-tight text-white truncate">
              {organization.tradeName}
            </span>
          )}
        </button>

        {isMobileOverlay ? (
          <button
            type="button"
            onClick={() => setMobileExpanded(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition-colors shrink-0"
            aria-label="Réduire la barre latérale"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          !compact && (
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              className="hidden md:flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition-colors shrink-0"
              title="Réduire la barre latérale"
              aria-label="Réduire la barre latérale"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )
        )}
      </div>

      {/* Expand trigger when collapsed / mobile slim rail */}
      {compact && !isMobileOverlay && (
        <div className="px-2 pt-2.5 flex justify-center">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileExpanded(true);
              } else {
                setIsCollapsed(false);
              }
            }}
            className="w-full h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 border border-white/10 transition-colors"
            title="Déplier la barre latérale"
            aria-label="Déplier la barre latérale"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav
        aria-label="Navigation principale"
        className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5"
      >
        {operationItems.length > 0 && (
          <div className="space-y-1">
            {!compact && (
              <div className="px-3 pb-1 text-[11px] font-semibold text-slate-500">
                Opérations
              </div>
            )}
            {operationItems.map((item) => renderNavItem(item, compact))}
          </div>
        )}

        {managementItems.length > 0 && (
          <div className="space-y-1 pt-3 border-t border-white/10">
            {!compact && (
              <div className="px-3 pb-1 text-[11px] font-semibold text-slate-500">
                Pilotage &amp; Gestion
              </div>
            )}
            {managementItems.map((item) => renderNavItem(item, compact))}
          </div>
        )}
      </nav>

      {/* Currency Switcher Footer */}
      <div className="shrink-0 border-t border-white/10 p-2.5">
        {compact ? (
          <button
            type="button"
            onClick={() => {
              const list: CurrencyCode[] = ['XAF', 'XOF', 'EUR', 'USD'];
              const next = list[(list.indexOf(currency) + 1) % list.length];
              setCurrency(next);
            }}
            title={`Devise active : ${currency} (cliquer pour changer)`}
            className="w-full h-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-[11px] font-mono font-bold text-emerald-400 flex items-center justify-center transition-colors"
          >
            {currency}
          </button>
        ) : (
          <div className="space-y-1.5 px-1">
            <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
              <span>Devise</span>
              <span className="font-mono text-emerald-400 font-semibold">{currency}</span>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-900 border border-white/10 rounded-lg">
              {(['XAF', 'XOF', 'EUR', 'USD'] as CurrencyCode[]).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  className={`py-1 rounded-md font-mono text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    currency === cur
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop & Tablet Sticky Vertical Sidebar (slim icon rail on < md) */}
      <aside
        className={`no-print shrink-0 sticky top-0 h-screen z-30 transition-[width] duration-150 ${
          isCollapsed ? 'w-14 md:w-[72px]' : 'w-14 md:w-64'
        }`}
      >
        {/* Mobile (< md): always slim rail unless mobileExpanded overlay is open */}
        <div className="md:hidden h-full">{renderSidebarBody(true, false)}</div>
        {/* Tablet/Desktop (>= md): expandable/collapsible */}
        <div className="hidden md:block h-full">{renderSidebarBody(isCollapsed, false)}</div>
      </aside>

      {/* Mobile Expanded Drawer Overlay */}
      {mobileExpanded && (
        <div className="no-print md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileExpanded(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-10 shadow-2xl">
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}
    </>
  );
};
