import { useEffect, useState } from 'react';

export type ThemePresetId =
  | 'noir_orange_blanc'
  | 'blanc_orange_noir'
  | 'emerald_slate'
  | 'sapphire_obsidian'
  | 'amber_navy'
  | 'teal_graphite';

export interface ThemePreset {
  id: ThemePresetId;
  name: string;
  description: string;
  primary: string;
  primaryHover: string;
  secondary: string;
  canvasBg: string;
  surfaceBg: string;
  elevatedBg: string;
  borderSubtle?: string;
  tintBg?: string;
  isNoirPalette?: boolean;
}

export interface BrandBenefit {
  id: string;
  title: string;
  description: string;
  icon: 'stock' | 'sales' | 'dashboard';
}

export interface BrandLegalConfig {
  privacyPolicyTitle: string;
  dpoEmail: string;
  companyLegalName: string;
  retentionPeriod: string;
  customPrivacyNote: string;
  termsSummary: string;
  lastUpdated: string;
}

export interface BrandConfig {
  appName: string;
  slogan: string;
  themePresetId: ThemePresetId;
  logo: {
    initials: string;
    imageUrl?: string;
    altText: string;
  };
  colors: {
    primary: string;
    primaryHover: string;
    primaryContrast: string;
    secondary: string;
    secondarySoft: string;
    canvasBg: string;
    surfaceBg: string;
    elevatedBg: string;
  };
  benefits: [BrandBenefit, BrandBenefit, BrandBenefit];
  legal: BrandLegalConfig;
  footerText: string;
  legalNotice: string;
}

export interface BrandConfigOverrides {
  appName?: string;
  slogan?: string;
  themePresetId?: ThemePresetId;
  logo?: Partial<BrandConfig['logo']>;
  colors?: Partial<BrandConfig['colors']>;
  benefits?: BrandBenefit[];
  legal?: Partial<BrandLegalConfig>;
  footerText?: string;
  legalNotice?: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'noir_orange_blanc',
    name: 'Noir, Blanc & Orange',
    description: 'Thème signature haute lisibilité : noir profond, surfaces blanches nettes et orange vif.',
    primary: '#f97316',
    primaryHover: '#fb923c',
    secondary: '#ffffff',
    canvasBg: '#060608',
    surfaceBg: '#101014',
    elevatedBg: '#1b1b21',
    borderSubtle: '#2b2b33',
    tintBg: '#231006',
    isNoirPalette: true,
  },
  {
    id: 'blanc_orange_noir',
    name: 'Carbone & Orange Ambré',
    description: 'Noir carbone mat avec accents orange intense et contrastes blancs haute netteté.',
    primary: '#ff6b00',
    primaryHover: '#ff8533',
    secondary: '#ffffff',
    canvasBg: '#09090b',
    surfaceBg: '#141418',
    elevatedBg: '#202027',
    borderSubtle: '#30303a',
    tintBg: '#241105',
    isNoirPalette: true,
  },
  {
    id: 'emerald_slate',
    name: 'Ardoise Émeraude',
    description: 'Contraste net et accents émeraude adaptés à la caisse et au stock.',
    primary: '#10b981',
    primaryHover: '#34d399',
    secondary: '#0ea5e9',
    canvasBg: '#060a13',
    surfaceBg: '#0f172a',
    elevatedBg: '#1e293b',
    borderSubtle: '#334155',
    tintBg: '#022c22',
  },
  {
    id: 'sapphire_obsidian',
    name: 'Obsidienne Saphir',
    description: 'Interface sobre bleu saphir pour pilotage multi-sites et direction.',
    primary: '#38bdf8',
    primaryHover: '#7dd3fc',
    secondary: '#818cf8',
    canvasBg: '#07090f',
    surfaceBg: '#101522',
    elevatedBg: '#1d263b',
    borderSubtle: '#2c3a57',
    tintBg: '#082f49',
  },
  {
    id: 'amber_navy',
    name: 'Marine & Ambre',
    description: 'Chaleureux et structuré avec accents ambre haute visibilité.',
    primary: '#f59e0b',
    primaryHover: '#fbbf24',
    secondary: '#38bdf8',
    canvasBg: '#070c17',
    surfaceBg: '#0f182b',
    elevatedBg: '#1d2b47',
    borderSubtle: '#2c3e61',
    tintBg: '#271a04',
  },
  {
    id: 'teal_graphite',
    name: 'Graphite & Menthe',
    description: 'Tons neutres graphite avec accent menthe pour une lecture prolongée.',
    primary: '#2dd4bf',
    primaryHover: '#5eead4',
    secondary: '#60a5fa',
    canvasBg: '#0a0c10',
    surfaceBg: '#13171f',
    elevatedBg: '#212836',
    borderSubtle: '#333d50',
    tintBg: '#042f2e',
  },
];

const BRAND_STORAGE_KEY = 'saas_brand_config_overrides_v2';
const LEGACY_BRAND_STORAGE_KEY = 'saas_brand_config_overrides_v1';
const BRAND_EVENT_NAME = 'brand-config-changed';

export const brandConfig: BrandConfig = {
  appName: 'KomercePro',
  slogan: 'Pilotez vos stocks, vos ventes et vos points de vente en toute clarté.',
  themePresetId: 'noir_orange_blanc',
  logo: {
    initials: 'KP',
    imageUrl: '',
    altText: 'Logo de la plateforme',
  },
  colors: {
    primary: '#f97316',
    primaryHover: '#fb923c',
    primaryContrast: '#060608',
    secondary: '#ffffff',
    secondarySoft: 'rgba(249, 115, 22, 0.14)',
    canvasBg: '#060608',
    surfaceBg: '#101014',
    elevatedBg: '#1b1b21',
  },
  benefits: [
    {
      id: 'stock-realtime',
      title: 'Gestion de stock en temps réel',
      description: 'Suivi multi-boutiques, alertes de rupture et inventaires instantanés sans écart.',
      icon: 'stock',
    },
    {
      id: 'sales-billing',
      title: 'Ventes et facturation',
      description: 'Comptoir de caisse rapide, factures clients et encaissements multi-moyens.',
      icon: 'sales',
    },
    {
      id: 'clear-dashboard',
      title: 'Tableau de bord clair',
      description: 'Suivez vos marges, dépenses et performances par équipe en un coup d’œil.',
      icon: 'dashboard',
    },
  ],
  legal: {
    privacyPolicyTitle: 'Politique de Confidentialité',
    dpoEmail: 'confidentialite@plateforme-gestion.com',
    companyLegalName: 'Opérateur de la Plateforme SaaS',
    retentionPeriod: '36 mois après la clôture du compte organisation',
    customPrivacyNote: '',
    termsSummary: '',
    lastUpdated: 'Décembre 2026',
  },
  footerText: 'Espace professionnel multi-organisations · Données isolées par entreprise',
  legalNotice: '© 2026 Tous droits réservés',
};

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `rgba(249, 115, 22, ${alpha})`;
  }
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getReadableContrastColor(hex: string): string {
  const cleaned = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return '#060608';
  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.42 ? '#060608' : '#ffffff';
}

export function lightenHex(hex: string, amount = 0.14): string {
  const cleaned = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return hex;
  const r = Math.min(255, Math.round(parseInt(cleaned.slice(0, 2), 16) + 255 * amount));
  const g = Math.min(255, Math.round(parseInt(cleaned.slice(2, 4), 16) + 255 * amount));
  const b = Math.min(255, Math.round(parseInt(cleaned.slice(4, 6), 16) + 255 * amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function darkenHex(hex: string, factor = 0.22): string {
  const cleaned = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return hex;
  const r = Math.max(0, Math.round(parseInt(cleaned.slice(0, 2), 16) * factor));
  const g = Math.max(0, Math.round(parseInt(cleaned.slice(2, 4), 16) * factor));
  const b = Math.max(0, Math.round(parseInt(cleaned.slice(4, 6), 16) * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function readLegacyNonThemeOverrides(): BrandConfigOverrides | null {
  try {
    const legacyRaw = localStorage.getItem(LEGACY_BRAND_STORAGE_KEY);
    if (!legacyRaw) return null;
    const legacy = JSON.parse(legacyRaw) as BrandConfigOverrides;
    return {
      appName: legacy.appName,
      slogan: legacy.slogan,
      logo: legacy.logo,
      benefits: legacy.benefits,
      legal: legacy.legal,
      footerText: legacy.footerText,
      legalNotice: legacy.legalNotice,
      themePresetId: 'noir_orange_blanc',
    };
  } catch {
    return null;
  }
}

export function getBrandConfig(): BrandConfig {
  try {
    let raw = localStorage.getItem(BRAND_STORAGE_KEY);
    if (!raw) {
      const migrated = readLegacyNonThemeOverrides();
      if (migrated) {
        raw = JSON.stringify(migrated);
        localStorage.setItem(BRAND_STORAGE_KEY, raw);
      }
    }
    if (!raw) return brandConfig;

    const overrides = JSON.parse(raw) as BrandConfigOverrides;
    const preset =
      THEME_PRESETS.find((p) => p.id === overrides.themePresetId) || THEME_PRESETS[0];

    const primary = overrides.colors?.primary || preset.primary || brandConfig.colors.primary;
    const primaryHover =
      overrides.colors?.primaryHover || preset.primaryHover || lightenHex(primary, 0.12);
    const secondary = overrides.colors?.secondary || preset.secondary || brandConfig.colors.secondary;

    const mergedBenefits: [BrandBenefit, BrandBenefit, BrandBenefit] = [
      {
        ...brandConfig.benefits[0],
        ...(overrides.benefits?.[0] || {}),
        title: overrides.benefits?.[0]?.title?.trim() || brandConfig.benefits[0].title,
        description:
          overrides.benefits?.[0]?.description?.trim() || brandConfig.benefits[0].description,
      },
      {
        ...brandConfig.benefits[1],
        ...(overrides.benefits?.[1] || {}),
        title: overrides.benefits?.[1]?.title?.trim() || brandConfig.benefits[1].title,
        description:
          overrides.benefits?.[1]?.description?.trim() || brandConfig.benefits[1].description,
      },
      {
        ...brandConfig.benefits[2],
        ...(overrides.benefits?.[2] || {}),
        title: overrides.benefits?.[2]?.title?.trim() || brandConfig.benefits[2].title,
        description:
          overrides.benefits?.[2]?.description?.trim() || brandConfig.benefits[2].description,
      },
    ];

    return {
      ...brandConfig,
      appName: overrides.appName?.trim() || brandConfig.appName,
      slogan: overrides.slogan?.trim() || brandConfig.slogan,
      themePresetId: preset.id,
      footerText: overrides.footerText?.trim() || brandConfig.footerText,
      legalNotice: overrides.legalNotice?.trim() || brandConfig.legalNotice,
      logo: {
        ...brandConfig.logo,
        ...(overrides.logo || {}),
        initials:
          (overrides.logo?.initials ?? brandConfig.logo.initials).trim() ||
          brandConfig.logo.initials,
      },
      colors: {
        ...brandConfig.colors,
        canvasBg: overrides.colors?.canvasBg || preset.canvasBg,
        surfaceBg: overrides.colors?.surfaceBg || preset.surfaceBg,
        elevatedBg: overrides.colors?.elevatedBg || preset.elevatedBg,
        primary,
        primaryHover,
        primaryContrast: getReadableContrastColor(primary),
        secondary,
        secondarySoft: hexToRgba(primary, 0.14),
      },
      benefits: mergedBenefits,
      legal: {
        ...brandConfig.legal,
        ...(overrides.legal || {}),
        privacyPolicyTitle:
          overrides.legal?.privacyPolicyTitle?.trim() || brandConfig.legal.privacyPolicyTitle,
        dpoEmail: overrides.legal?.dpoEmail?.trim() || brandConfig.legal.dpoEmail,
        companyLegalName:
          overrides.legal?.companyLegalName?.trim() || brandConfig.legal.companyLegalName,
        retentionPeriod:
          overrides.legal?.retentionPeriod?.trim() || brandConfig.legal.retentionPeriod,
        lastUpdated: overrides.legal?.lastUpdated?.trim() || brandConfig.legal.lastUpdated,
      },
    };
  } catch {
    return brandConfig;
  }
}

export function applyBrandThemeToDocument(config: BrandConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const preset = THEME_PRESETS.find((p) => p.id === config.themePresetId) || THEME_PRESETS[0];
  const isNoir = Boolean(preset.isNoirPalette);

  root.style.setProperty('--brand-primary', config.colors.primary);
  root.style.setProperty('--brand-primary-hover', config.colors.primaryHover);
  root.style.setProperty('--brand-primary-contrast', config.colors.primaryContrast);
  root.style.setProperty('--brand-secondary', config.colors.secondary);
  root.style.setProperty('--brand-secondary-soft', config.colors.secondarySoft);

  // Surface & ink scale (pure Noir + Crisp White when noir_orange_blanc / blanc_orange_noir)
  root.style.setProperty('--color-slate-950', config.colors.canvasBg);
  root.style.setProperty('--color-slate-900', config.colors.surfaceBg);
  root.style.setProperty('--color-slate-800', config.colors.elevatedBg);
  root.style.setProperty(
    '--color-slate-700',
    preset.borderSubtle || lightenHex(config.colors.elevatedBg, 0.08)
  );

  if (isNoir) {
    root.style.setProperty('--color-slate-600', '#3f3f46');
    root.style.setProperty('--color-slate-500', '#71717a');
    root.style.setProperty('--color-slate-400', '#a1a1aa');
    root.style.setProperty('--color-slate-300', '#e4e4e7');
    root.style.setProperty('--color-slate-200', '#f4f4f5');
    root.style.setProperty('--color-slate-100', '#ffffff');
  } else {
    root.style.setProperty('--color-slate-600', '#475569');
    root.style.setProperty('--color-slate-500', '#64748b');
    root.style.setProperty('--color-slate-400', '#94a3b8');
    root.style.setProperty('--color-slate-300', '#cbd5e1');
    root.style.setProperty('--color-slate-200', '#e2e8f0');
    root.style.setProperty('--color-slate-100', '#f1f5f9');
  }

  // Primary accent scale mapped to emerald utilities for seamless theme consistency
  root.style.setProperty('--color-emerald-500', config.colors.primary);
  root.style.setProperty('--color-emerald-400', config.colors.primaryHover);
  root.style.setProperty('--color-emerald-300', lightenHex(config.colors.primary, 0.22));
  root.style.setProperty('--color-emerald-600', darkenHex(config.colors.primary, 0.86));
  root.style.setProperty(
    '--color-emerald-950',
    preset.tintBg || darkenHex(config.colors.primary, 0.14)
  );
}

export function saveBrandConfigOverrides(overrides: BrandConfigOverrides): BrandConfig {
  try {
    localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage quota errors
  }
  const updated = getBrandConfig();
  applyBrandThemeToDocument(updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(BRAND_EVENT_NAME));
  }
  return updated;
}

export function resetBrandConfigOverrides(): BrandConfig {
  try {
    localStorage.removeItem(BRAND_STORAGE_KEY);
    localStorage.removeItem(LEGACY_BRAND_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  applyBrandThemeToDocument(brandConfig);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(BRAND_EVENT_NAME));
  }
  return brandConfig;
}

export function useBrandConfig(): BrandConfig {
  const [config, setConfig] = useState<BrandConfig>(() => getBrandConfig());

  useEffect(() => {
    const sync = () => {
      const next = getBrandConfig();
      setConfig(next);
      applyBrandThemeToDocument(next);
    };
    sync();
    window.addEventListener(BRAND_EVENT_NAME, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(BRAND_EVENT_NAME, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return config;
}
