export interface BrandBenefit {
  id: string;
  title: string;
  description: string;
  icon: 'stock' | 'sales' | 'dashboard';
}

export interface BrandConfig {
  appName: string;
  slogan: string;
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
  };
  benefits: [BrandBenefit, BrandBenefit, BrandBenefit];
  footerText: string;
  legalNotice: string;
}

/**
 * Configuration marque blanche centralisée.
 * Modifiez uniquement ce fichier pour personnaliser l'identité visuelle,
 * le logo, le slogan, les couleurs et le pied de page de l'application.
 */
export const brandConfig: BrandConfig = {
  appName: 'KomercePro',
  slogan: 'Pilotez vos stocks, vos ventes et vos points de vente en toute clarté.',
  logo: {
    initials: 'KP',
    imageUrl: '',
    altText: 'Logo de la plateforme',
  },
  colors: {
    primary: '#10b981',
    primaryHover: '#34d399',
    primaryContrast: '#020617',
    secondary: '#0ea5e9',
    secondarySoft: 'rgba(14, 165, 233, 0.14)',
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
  footerText: 'Espace professionnel multi-organisations · Données isolées par entreprise',
  legalNotice: '© 2026 Tous droits réservés',
};
