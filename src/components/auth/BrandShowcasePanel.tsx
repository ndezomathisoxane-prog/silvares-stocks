import React from 'react';
import { BarChart3, Boxes, ReceiptText, ShieldCheck } from 'lucide-react';
import { brandConfig, BrandBenefit } from '../../config/brand.config';

const BENEFIT_ICONS: Record<BrandBenefit['icon'], React.ComponentType<{ className?: string }>> = {
  stock: Boxes,
  sales: ReceiptText,
  dashboard: BarChart3,
};

export const BrandLogo: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { appName, logo, colors } = brandConfig;

  return (
    <div className="flex items-center gap-3">
      {logo.imageUrl ? (
        <img
          src={logo.imageUrl}
          alt={logo.altText}
          className={`${compact ? 'w-9 h-9' : 'w-10 h-10'} rounded-xl object-contain border border-slate-800 bg-slate-900 p-1 shrink-0`}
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
  const { slogan, benefits, footerText, legalNotice, colors } = brandConfig;

  return (
    <aside
      aria-label="Présentation de la plateforme"
      className="relative overflow-hidden bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-8 shadow-xl"
    >
      {/* Subtle ambient glow using configurable brand colors */}
      <div
        className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full blur-3xl opacity-15"
        style={{ backgroundColor: colors.primary }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-24 w-64 h-64 rounded-full blur-3xl opacity-15"
        style={{ backgroundColor: colors.secondary }}
        aria-hidden="true"
      />

      <div className="relative space-y-6">
        <div className="hidden lg:block">
          <BrandLogo />
        </div>

        <div className="space-y-3">
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-white leading-snug [text-wrap:balance]">
            {slogan}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            Centralisez vos opérations commerciales dans un environnement sécurisé et isolé pour votre entreprise.
          </p>
        </div>

        <ul className="space-y-4 pt-2">
          {benefits.map((benefit, index) => {
            const Icon = BENEFIT_ICONS[benefit.icon];
            const accentColor = index === 1 ? colors.secondary : colors.primary;
            return (
              <li
                key={benefit.id}
                className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80"
              >
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border border-slate-800"
                  style={{
                    backgroundColor: index === 1 ? colors.secondarySoft : 'rgba(16, 185, 129, 0.12)',
                    color: accentColor,
                  }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <h2 className="text-sm font-bold text-white">{benefit.title}</h2>
                  <p className="text-xs text-slate-400 leading-relaxed">{benefit.description}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="relative pt-5 border-t border-slate-800/90 space-y-2 text-xs text-slate-400">
        <div className="flex items-center gap-2 text-slate-300 font-medium">
          <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: colors.primary }} />
          <span>{footerText}</span>
        </div>
        <div className="text-[11px] text-slate-500">{legalNotice}</div>
      </div>
    </aside>
  );
};
