import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Check,
  Eye,
  Palette,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  BrandBenefit,
  BrandConfig,
  THEME_PRESETS,
  ThemePreset,
  getReadableContrastColor,
  lightenHex,
  resetBrandConfigOverrides,
  saveBrandConfigOverrides,
  useBrandConfig,
} from '../../config/brand.config';
import { API_URL, DEMO_MODE } from '../../config/auth.config';
import { LegalTab, PrivacyPolicyModal } from '../legal/PrivacyPolicyModal';

interface WhiteLabelManagerProps {
  canManage: boolean;
  organizationTradeName: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const isSafeLogoUrl = (url: string): boolean => {
  const trimmed = url.trim();
  if (!trimmed) return true;
  return (
    /^https?:\/\//i.test(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp|svg\+xml);/i.test(trimmed)
  );
};

export const WhiteLabelManager: React.FC<WhiteLabelManagerProps> = ({
  canManage,
  organizationTradeName,
  onNotify,
}) => {
  const activeBrand = useBrandConfig();
  const [draft, setDraft] = useState<BrandConfig>(activeBrand);
  const [legalPreviewTab, setLegalPreviewTab] = useState<LegalTab | null>(null);

  useEffect(() => {
    setDraft(activeBrand);
  }, [activeBrand]);

  const handleSelectPreset = (preset: ThemePreset) => {
    if (!canManage) return;
    setDraft((prev) => ({
      ...prev,
      themePresetId: preset.id,
      colors: {
        ...prev.colors,
        primary: preset.primary,
        primaryHover: preset.primaryHover,
        primaryContrast: getReadableContrastColor(preset.primary),
        secondary: preset.secondary,
        canvasBg: preset.canvasBg,
        surfaceBg: preset.surfaceBg,
        elevatedBg: preset.elevatedBg,
      },
    }));
  };

  const handleBenefitChange = (
    index: 0 | 1 | 2,
    field: 'title' | 'description',
    value: string
  ) => {
    setDraft((prev) => {
      const next = [...prev.benefits] as [BrandBenefit, BrandBenefit, BrandBenefit];
      next[index] = {
        ...next[index],
        [field]: value,
      };
      return { ...prev, benefits: next };
    });
  };

  const handleSave = () => {
    const logoUrl = (draft.logo.imageUrl || '').trim();
    if (!isSafeLogoUrl(logoUrl)) {
      onNotify(
        'error',
        'URL du logo invalide. Utilisez un lien https:// ou une image encodée valide.'
      );
      return;
    }

    const updated = saveBrandConfigOverrides({
      appName: draft.appName.trim(),
      slogan: draft.slogan.trim(),
      themePresetId: draft.themePresetId,
      footerText: draft.footerText.trim(),
      legalNotice: draft.legalNotice.trim(),
      logo: {
        initials: draft.logo.initials.trim().slice(0, 3).toUpperCase() || 'KP',
        imageUrl: logoUrl,
        altText: draft.logo.altText.trim() || `Logo ${draft.appName.trim()}`,
      },
      colors: {
        primary: draft.colors.primary,
        primaryHover: lightenHex(draft.colors.primary, 0.12),
        secondary: draft.colors.secondary,
        canvasBg: draft.colors.canvasBg,
        surfaceBg: draft.colors.surfaceBg,
        elevatedBg: draft.colors.elevatedBg,
      },
      benefits: draft.benefits,
      legal: {
        ...draft.legal,
        privacyPolicyTitle: draft.legal.privacyPolicyTitle.trim(),
        companyLegalName: draft.legal.companyLegalName.trim(),
        dpoEmail: draft.legal.dpoEmail.trim(),
        retentionPeriod: draft.legal.retentionPeriod.trim(),
        lastUpdated: draft.legal.lastUpdated.trim(),
        customPrivacyNote: draft.legal.customPrivacyNote,
        termsSummary: draft.legal.termsSummary,
      },
    });

    setDraft(updated);
    document.title = `${updated.appName} — ${organizationTradeName}`;
    onNotify('success', 'Marque blanche, thème et politique de confidentialité appliqués.');
  };

  const handleReset = () => {
    const defaults = resetBrandConfigOverrides();
    setDraft(defaults);
    document.title = `${defaults.appName} — ${organizationTradeName}`;
    onNotify('success', 'Thème et marque blanche réinitialisés aux valeurs par défaut.');
  };

  const benefitIcons = [Boxes, ReceiptText, BarChart3];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Configuration Studio (7 cols) */}
        <div className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-6">
          {/* Header */}
          <div className="pb-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: draft.colors.secondarySoft,
                  color: draft.colors.primary,
                }}
              >
                <Palette className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Studio Marque Blanche, Thème & Confidentialité
                </h2>
                <p className="text-xs text-slate-400">
                  Personnalisez le thème global, la page d&apos;entrée et les mentions légales en temps réel.
                </p>
              </div>
            </div>

            <span className="text-[11px] font-mono text-slate-400">
              {DEMO_MODE ? 'Mode démo actif' : `API : ${API_URL || '/api'}`}
            </span>
          </div>

          {/* SECTION 1: Theme Presets & Colors */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-200 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span>1. Thème visuel & Palette de couleurs</span>
              </h3>
              <span className="text-[11px] text-slate-400">Contraste AA automatique</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {THEME_PRESETS.map((preset) => {
                const isSelected = draft.themePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!canManage}
                    onClick={() => handleSelectPreset(preset)}
                    className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between gap-3 disabled:opacity-60 ${
                      isSelected
                        ? 'bg-slate-950 border-emerald-400 ring-1 ring-emerald-400/40'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{preset.name}</span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {preset.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 pt-0.5" aria-hidden="true">
                      <span
                        className="w-4 h-4 rounded-full border border-slate-700"
                        style={{ backgroundColor: preset.canvasBg }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-slate-700"
                        style={{ backgroundColor: preset.primary }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-slate-700"
                        style={{ backgroundColor: preset.secondary }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Couleur principale (boutons & focus)
                </label>
                <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5">
                  <input
                    type="color"
                    disabled={!canManage}
                    value={draft.colors.primary}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        colors: {
                          ...prev.colors,
                          primary: val,
                          primaryHover: lightenHex(val, 0.12),
                          primaryContrast: getReadableContrastColor(val),
                        },
                      }));
                    }}
                    className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-mono text-xs text-slate-200">{draft.colors.primary}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Couleur secondaire (liens & accents)
                </label>
                <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5">
                  <input
                    type="color"
                    disabled={!canManage}
                    value={draft.colors.secondary}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        colors: { ...prev.colors, secondary: val },
                      }));
                    }}
                    className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-mono text-xs text-slate-200">{draft.colors.secondary}</span>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2: White-Label Identity & Page Blanche */}
          <section className="space-y-4 pt-5 border-t border-slate-800">
            <h3 className="text-xs font-bold text-slate-200">
              2. Identité Marque Blanche & Page d&apos;entrée
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nom de l’application
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={draft.appName}
                  onChange={(e) => setDraft({ ...draft, appName: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Initiales
                  </label>
                  <input
                    type="text"
                    maxLength={3}
                    disabled={!canManage}
                    value={draft.logo.initials}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        logo: { ...draft.logo, initials: e.target.value.toUpperCase() },
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono uppercase text-white disabled:opacity-60"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    URL du logo (https://)
                  </label>
                  <input
                    type="url"
                    disabled={!canManage}
                    placeholder="https://..."
                    value={draft.logo.imageUrl || ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        logo: { ...draft.logo, imageUrl: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Slogan principal de la page blanche
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={draft.slogan}
                  onChange={(e) => setDraft({ ...draft, slogan: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Texte du pied de page
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={draft.footerText}
                  onChange={(e) => setDraft({ ...draft, footerText: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Mention de copyright
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={draft.legalNotice}
                  onChange={(e) => setDraft({ ...draft, legalNotice: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>
            </div>

            {/* 3 Showcase Benefits */}
            <div className="space-y-2.5 pt-2">
              <div className="text-xs font-semibold text-slate-300">
                3 avantages affichés sur la page d&apos;entrée
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {([0, 1, 2] as const).map((idx) => (
                  <div
                    key={draft.benefits[idx].id}
                    className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-2"
                  >
                    <input
                      type="text"
                      disabled={!canManage}
                      value={draft.benefits[idx].title}
                      onChange={(e) => handleBenefitChange(idx, 'title', e.target.value)}
                      placeholder={`Titre avantage ${idx + 1}`}
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-xs font-semibold text-white disabled:opacity-60"
                    />
                    <textarea
                      rows={2}
                      disabled={!canManage}
                      value={draft.benefits[idx].description}
                      onChange={(e) => handleBenefitChange(idx, 'description', e.target.value)}
                      placeholder="Description courte..."
                      className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-[11px] text-slate-300 disabled:opacity-60"
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* SECTION 3: Privacy Policy & Legal Terms */}
          <section className="space-y-4 pt-5 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-200 flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>3. Politique de Confidentialité & Conditions d&apos;Utilisation</span>
              </h3>
              <button
                type="button"
                onClick={() => setLegalPreviewTab('privacy')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:underline"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Prévisualiser le document</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Entité légale / Éditeur
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={draft.legal.companyLegalName}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      legal: { ...draft.legal, companyLegalName: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  E-mail DPO / Contact confidentialité
                </label>
                <input
                  type="email"
                  disabled={!canManage}
                  value={draft.legal.dpoEmail}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      legal: { ...draft.legal, dpoEmail: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Durée de conservation des données
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={draft.legal.retentionPeriod}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      legal: { ...draft.legal, retentionPeriod: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Date de mise à jour affichée
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={draft.legal.lastUpdated}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      legal: { ...draft.legal, lastUpdated: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Note complémentaire de confidentialité (optionnel)
                </label>
                <textarea
                  rows={2}
                  disabled={!canManage}
                  placeholder="Précisions sectorielles, hébergement local, etc."
                  value={draft.legal.customPrivacyNote}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      legal: { ...draft.legal, customPrivacyNote: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Clauses spécifiques CGU (optionnel)
                </label>
                <textarea
                  rows={2}
                  disabled={!canManage}
                  placeholder="Règles d'utilisation propres à votre entreprise..."
                  value={draft.legal.termsSummary}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      legal: { ...draft.legal, termsSummary: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                />
              </div>
            </div>
          </section>

          {/* Save / Reset Actions */}
          {canManage && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={handleReset}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Réinitialiser par défaut</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="px-5 py-2 font-bold text-xs rounded-lg transition-opacity hover:opacity-95 flex items-center gap-1.5 shadow-sm"
                style={{
                  backgroundColor: draft.colors.primary,
                  color: draft.colors.primaryContrast,
                }}
              >
                <Check className="w-4 h-4" />
                <span>Enregistrer et appliquer le thème</span>
              </button>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Sticky Live White-Label Page Preview (5 cols) */}
        <aside className="xl:col-span-5 xl:sticky xl:top-20 space-y-3">
          <div className="flex items-center justify-between text-xs px-1">
            <span className="font-bold text-slate-200">
              Aperçu en direct de votre page blanche
            </span>
            <span className="text-[11px] text-slate-400">Écran d&apos;entrée SaaS</span>
          </div>

          <div
            className="rounded-2xl border border-slate-800 p-4 space-y-4 shadow-xl"
            style={{ backgroundColor: draft.colors.canvasBg }}
          >
            {/* Preview Showcase Card */}
            <div
              className="rounded-xl border border-slate-800 p-4 space-y-4"
              style={{ backgroundColor: draft.colors.surfaceBg }}
            >
              <div className="flex items-center gap-2.5">
                {draft.logo.imageUrl && isSafeLogoUrl(draft.logo.imageUrl) ? (
                  <img
                    src={draft.logo.imageUrl}
                    alt={draft.logo.altText}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-lg object-contain border border-slate-700 bg-slate-950 p-0.5 shrink-0"
                  />
                ) : (
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center font-extrabold text-xs shrink-0"
                    style={{
                      backgroundColor: draft.colors.primary,
                      color: draft.colors.primaryContrast,
                    }}
                  >
                    {draft.logo.initials || 'KP'}
                  </div>
                )}
                <span className="text-sm font-extrabold text-white truncate">
                  {draft.appName || 'Votre Marque'}
                </span>
              </div>

              <div className="space-y-1">
                <p className="text-sm font-bold text-white leading-snug">
                  {draft.slogan}
                </p>
              </div>

              <div className="space-y-2">
                {draft.benefits.map((benefit, idx) => {
                  const Icon = benefitIcons[idx] || Boxes;
                  const accent = idx === 1 ? draft.colors.secondary : draft.colors.primary;
                  return (
                    <div
                      key={benefit.id}
                      className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-800"
                      style={{ backgroundColor: draft.colors.canvasBg }}
                    >
                      <Icon
                        className="w-4 h-4 shrink-0 mt-0.5"
                        style={{ color: accent }}
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-white truncate">
                          {benefit.title}
                        </div>
                        <div className="text-[10px] text-slate-400 line-clamp-2">
                          {benefit.description}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Mini simulated CTA */}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div
                  className="w-full py-2 rounded-lg text-center text-[11px] font-bold"
                  style={{
                    backgroundColor: draft.colors.primary,
                    color: draft.colors.primaryContrast,
                  }}
                >
                  Se connecter à l&apos;espace
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span className="truncate">{draft.footerText}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setLegalPreviewTab('privacy')}
                      className="hover:underline"
                      style={{ color: draft.colors.secondary }}
                    >
                      Confidentialité
                    </button>
                    <button
                      type="button"
                      onClick={() => setLegalPreviewTab('terms')}
                      className="hover:underline"
                      style={{ color: draft.colors.secondary }}
                    >
                      CGU
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <PrivacyPolicyModal
        isOpen={legalPreviewTab !== null}
        initialTab={legalPreviewTab || 'privacy'}
        brandOverride={draft}
        onClose={() => setLegalPreviewTab(null)}
      />
    </div>
  );
};
