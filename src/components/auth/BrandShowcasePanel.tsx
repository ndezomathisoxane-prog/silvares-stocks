import React, { useState } from 'react';
import { BarChart3, Boxes, ReceiptText, ShieldCheck } from 'lucide-react';
import { BrandBenefit, useBrandConfig } from '../../config/brand.config';
import { LegalTab, PrivacyPolicyModal } from '../legal/PrivacyPolicyModal';

const BENEFIT_ICONS: Record<BrandBenefit['icon'], React.ComponentType<{ className?: string }>> = {
  stock: Boxes,
  sales: ReceiptText,
  dashboard: BarChart3,
};

export const BrandLogo: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { appName, logo, colors } = useBrandConfig();

  return (
    <div className="flex items-center gap-3">
      {logo.imageUrl ? (
        <img
          src={logo.imageUrl}
          alt={logo.altText}
          referrerPolicy="no-referrer"
          className={`${compact ? 'w-9 h-9' : 'w-10 h-10'} rounded-xl object-contain border border-white/15 bg-white p-1 shrink-0`}
        />
      ) : (
        <div
          className={`${compact ? 'w-9 h-9 text-sm' : 'w-10 h-10 text-base'} rounded-xl flex items-center justify-center font-extrabold tracking-tight shadow-sm shrink-0`}
          style={{
            backgroundColor: colors.primary,
            color: colors.primaryContrast,
          }}
          aria-hidden="true"
        >
          {logo.initials}
        </div>
      )}
      <span
        className={`${compact ? 'text-lg' : 'text-xl'} font-extrabold tracking-tight text-white`}
      >
        {appName}
      </span>
    </div>
  );
};

export const BrandShowcasePanel: React.FC = () => {
  const { slogan, benefits, footerText, legalNotice, colors } = useBrandConfig();
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);

  return (
    <>
      <aside
        aria-label="Présentation de la plateforme"
        className="bg-slate-900 border border-white/10 rounded-2xl p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-8 shadow-2xl h-full relative overflow-hidden"
      >
        <div
          className="absolute inset-x-0 top-0 h-1"
          style={{ backgroundColor: colors.primary }}
          aria-hidden="true"
        />

        <div className="space-y-6">
          <div className="hidden lg:block">
            <BrandLogo />
          </div>

          <div className="space-y-2.5">
            <h1 className="text-xl sm:text-2xl lg:text-[28px] font-extrabold tracking-tight text-white leading-snug [text-wrap:balance]">
              {slogan}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Centralisez vos opérations commerciales dans un environnement sécurisé et isolé pour votre entreprise.
            </p>
          </div>

          <ul className="space-y-3 pt-1">
            {benefits.map((benefit, index) => {
              const Icon = BENEFIT_ICONS[benefit.icon];
              const isWhiteContrast = index === 1;
              return (
                <li
                  key={benefit.id}
                  className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-950/90 border border-white/10"
                >
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border"
                    style={
                      isWhiteContrast
                        ? {
                            backgroundColor: '#ffffff',
                            color: '#060608',
                            borderColor: '#ffffff',
                          }
                        : {
                            backgroundColor: colors.secondarySoft,
                            color: colors.primary,
                            borderColor: 'rgba(255,255,255,0.08)',
                          }
                    }
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <h2 className="text-sm font-bold text-white">{benefit.title}</h2>
                    <p className="text-xs text-slate-400 leading-relaxed">{benefit.description}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="pt-5 border-t border-white/10 space-y-2.5 text-xs text-slate-400">
          <div className="flex items-center gap-2 text-white font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: colors.primary }} />
            <span>{footerText}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>{legalNotice}</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setLegalTab('privacy')}
                className="text-slate-300 hover:text-white underline-offset-2 hover:underline transition-colors"
              >
                Politique de confidentialité
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setLegalTab('terms')}
                className="text-slate-300 hover:text-white underline-offset-2 hover:underline transition-colors"
              >
                Conditions d&apos;utilisation
              </button>
            </div>
          </div>
        </div>
      </aside>

      <PrivacyPolicyModal
        isOpen={legalTab !== null}
        initialTab={legalTab || 'privacy'}
        onClose={() => setLegalTab(null)}
      />
    </>
  );
};
