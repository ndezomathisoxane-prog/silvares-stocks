import React, { useEffect, useState } from 'react';
import { FileText, Lock, Mail, Scale, ShieldCheck, X } from 'lucide-react';
import { BrandConfig, useBrandConfig } from '../../config/brand.config';

export type LegalTab = 'privacy' | 'terms';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  initialTab?: LegalTab;
  brandOverride?: BrandConfig;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({
  isOpen,
  initialTab = 'privacy',
  brandOverride,
  onClose,
}) => {
  const liveBrand = useBrandConfig();
  const brand = brandOverride || liveBrand;
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: brand.colors.secondarySoft,
                color: brand.colors.primary,
              }}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="legal-modal-title"
                className="text-base font-bold text-white truncate"
              >
                {activeTab === 'privacy'
                  ? brand.legal.privacyPolicyTitle
                  : 'Conditions Générales d’Utilisation'}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {brand.appName} · {brand.legal.companyLegalName} · Mise à jour :{' '}
                {brand.legal.lastUpdated}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 border-b border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'privacy'
                ? 'border-emerald-400 text-white bg-slate-800/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Politique de confidentialité</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'terms'
                ? 'border-emerald-400 text-white bg-slate-800/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Conditions d’utilisation</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-xs sm:text-sm text-slate-300 leading-relaxed">
          {activeTab === 'privacy' ? (
            <>
              <section className="space-y-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>1. Responsable du traitement</span>
                </h3>
                <p>
                  La plateforme <strong className="text-white">{brand.appName}</strong> est exploitée pour le compte de{' '}
                  <strong className="text-white">{brand.legal.companyLegalName}</strong>. Les données saisies dans chaque espace organisationnel restent strictement cloisonnées et dédiées à la gestion des stocks, des ventes, de la facturation et de la comptabilité de l’entreprise concernée.
                </p>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-800/80">
                <h3 className="text-sm font-bold text-white">
                  2. Données collectées et finalités
                </h3>
                <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
                  <li>
                    <strong className="text-slate-100">Comptes et accès :</strong> nom complet, adresse e-mail professionnelle, numéro de téléphone, rôle RBAC et code PIN de caisse, utilisés exclusivement pour l’authentification et la traçabilité des opérations.
                  </li>
                  <li>
                    <strong className="text-slate-100">Données d’activité commerciale :</strong> catalogue produits, niveaux de stock, bons d’achat, tickets de caisse, clôtures de shift et justificatifs de dépenses.
                  </li>
                  <li>
                    <strong className="text-slate-100">Sécurité technique :</strong> jetons de session JWT, horodatage d’inactivité et préférences d’affichage marque blanche de l’organisation.
                  </li>
                </ul>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-800/80">
                <h3 className="text-sm font-bold text-white">
                  3. Isolation multi-organisations & sécurité
                </h3>
                <p>
                  Chaque organisation dispose d’un identifiant isolé garantissant qu’aucun autre client ne puisse consulter ni modifier ses inventaires, ses encaissements ou sa liste d’utilisateurs. La création et l’administration des comptes utilisateurs sont réservées à l’Administrateur / Directeur de l’organisation. Les sessions expirent automatiquement après la durée d’inactivité définie dans vos paramètres.
                </p>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-800/80">
                <h3 className="text-sm font-bold text-white">
                  4. Durée de conservation
                </h3>
                <p>
                  Les données opérationnelles et pièces justificatives sont conservées pendant toute la durée d’utilisation active du service et jusqu’à{' '}
                  <strong className="text-white">{brand.legal.retentionPeriod}</strong>, sauf obligation légale ou fiscale imposant une durée supérieure.
                </p>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-800/80">
                <h3 className="text-sm font-bold text-white">
                  5. Vos droits et contact DPO
                </h3>
                <p>
                  Conformément aux réglementations applicables sur la protection des données personnelles, vous disposez d’un droit d’accès, de rectification, de portabilité et d’effacement de vos informations. Pour toute demande :
                </p>
                <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-400">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span>{brand.legal.dpoEmail}</span>
                </div>
              </section>

              {brand.legal.customPrivacyNote.trim() && (
                <section className="space-y-2 pt-4 border-t border-slate-800/80">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-400" />
                    <span>Mentions complémentaires de l’organisation</span>
                  </h3>
                  <p className="whitespace-pre-line text-slate-300">
                    {brand.legal.customPrivacyNote}
                  </p>
                </section>
              )}
            </>
          ) : (
            <>
              <section className="space-y-2">
                <h3 className="text-sm font-bold text-white">
                  1. Objet du service
                </h3>
                <p>
                  Les présentes Conditions Générales d’Utilisation régissent l’accès à la solution{' '}
                  <strong className="text-white">{brand.appName}</strong>, mise à disposition par{' '}
                  <strong className="text-white">{brand.legal.companyLegalName}</strong> pour la gestion des stocks, des achats, de la caisse (POS) et du suivi financier multi-boutiques.
                </p>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-800/80">
                <h3 className="text-sm font-bold text-white">
                  2. Accès, comptes et responsabilité
                </h3>
                <p>
                  L’Administrateur / Directeur de l’organisation est responsable de la création des profils collaborateurs, de l’attribution des rôles (Directrice, Gérant, Comptable, Vendeur) et de la confidentialité des mots de passe et codes PIN de caisse. Toute opération réalisée sous un profil authentifié est réputée effectuée sous sa responsabilité.
                </p>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-800/80">
                <h3 className="text-sm font-bold text-white">
                  3. Propriété des données & personnalisation marque blanche
                </h3>
                <p>
                  L’organisation demeure pleinement propriétaire de l’ensemble de ses fiches produits, mouvements de stock, factures clients et écritures comptables. Les éléments visuels (nom de marque, logo, thème et mentions légales) configurés en marque blanche sont exploités exclusivement pour l’affichage de son portail privé.
                </p>
              </section>

              <section className="space-y-2 pt-4 border-t border-slate-800/80">
                <h3 className="text-sm font-bold text-white">
                  4. Disponibilité, conformité et support
                </h3>
                <p>
                  L’éditeur s’engage à mettre en œuvre les mesures raisonnables de sécurité et de continuité de service. Pour toute question relative aux conditions contractuelles ou à la conformité, contactez{' '}
                  <span className="font-mono text-emerald-400">{brand.legal.dpoEmail}</span>.
                </p>
              </section>

              {brand.legal.termsSummary.trim() && (
                <section className="space-y-2 pt-4 border-t border-slate-800/80">
                  <h3 className="text-sm font-bold text-white">
                    5. Clauses spécifiques de l’organisation
                  </h3>
                  <p className="whitespace-pre-line text-slate-300">
                    {brand.legal.termsSummary}
                  </p>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">{brand.legalNotice}</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2"
            style={{
              backgroundColor: brand.colors.primary,
              color: brand.colors.primaryContrast,
            }}
          >
            J&apos;ai compris
          </button>
        </div>
      </div>
    </div>
  );
};
