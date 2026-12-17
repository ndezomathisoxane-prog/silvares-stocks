import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useFirebase } from '../../context/FirebaseContext';
import { DEFAULT_HOLD_INVOICE_SETTINGS } from '../../data/initialData';
import {
  Boutique,
  BusinessSector,
  CurrencyCode,
  HoldInvoiceSettings,
  Organization,
  User,
  UserRole,
} from '../../types';
import { WhiteLabelManager } from './WhiteLabelManager';
import { WorkspaceCredentialsPanel } from './WorkspaceCredentialsPanel';
import { FirebaseSyncPanel } from './FirebaseSyncPanel';
import { SubscriptionPanel } from './SubscriptionPanel';
import { AuditLogPanel } from './AuditLogPanel';
import { GoogleSignInButton } from '../drive/GoogleSignInButton';
import { sanitizeUsername } from '../../utils/authValidation';
import {
  isSafeOrganizationLogoUrl,
  processOrganizationLogoFile,
} from '../../utils/organizationLogo';
import {
  Building2,
  Check,
  Clock,
  CreditCard,
  Database,
  Edit2,
  Image as ImageIcon,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
  Upload,
  User as UserIcon,
  UserCheck,
  UserPlus,
  UserX,
  X,
  AlertCircle,
} from 'lucide-react';

const ROLE_LABELS: Record<UserRole, string> = {
  DIRECTRICE: 'Directrice / Propriétaire',
  GERANT: 'Gérant de Boutique',
  VENDEUR: 'Vendeur / Caissier',
  COMPTABLE: 'Comptable / Audit',
};

const ROLE_PERMISSIONS_MATRIX: {
  role: UserRole;
  description: string;
  pos: string;
  stock: string;
  analytics: string;
  expenses: string;
  admin: string;
  audit: string;
}[] = [
  {
    role: 'DIRECTRICE',
    description: 'Contrôle total du réseau multi-boutiques',
    pos: 'Complet + Retours',
    stock: 'Complet + Transferts',
    analytics: 'Réseau complet',
    expenses: 'Création & Validation',
    admin: 'Organisation, Sites & Profils',
    audit: 'Audit complet réseau + Export',
  },
  {
    role: 'GERANT',
    description: 'Pilotage opérationnel de sa boutique',
    pos: 'Complet + Clôture Z',
    stock: 'Réceptions & Inventaire',
    analytics: 'Sa boutique',
    expenses: 'Validation locale',
    admin: 'Consultation équipe locale',
    audit: 'Audit sa boutique',
  },
  {
    role: 'VENDEUR',
    description: 'Comptoir de vente et saisie des dépenses uniquement',
    pos: 'Vente & Clôture X/Z',
    stock: 'Aucun accès',
    analytics: 'Aucun accès',
    expenses: 'Saisie des dépenses uniquement',
    admin: 'Aucun accès',
    audit: 'Opérations tracées (sans lecture)',
  },
  {
    role: 'COMPTABLE',
    description: 'Audit financier, marges et fiscalité',
    pos: 'Consultation tickets',
    stock: 'Valorisation CUMP',
    analytics: 'Complet + Marges',
    expenses: 'Approbation & P&L',
    admin: 'Responsabilités & Audit',
    audit: 'Audit complet réseau + Export',
  },
];

export const AdminScreen: React.FC = () => {
  const {
    organization,
    updateOrganization,
    boutiques,
    addBoutique,
    updateBoutique,
    deleteBoutique,
    users,
    currentUser,
    addUser,
    updateUser,
    toggleUserActive,
    deleteUser,
    adminSubTab,
    setAdminSubTab,
    logout,
    sales,
    shiftClosures,
    formatMoney,
    productCategories,
    products,
    addProductCategory,
    renameProductCategory,
    deleteProductCategory,
  } = useApp();

  const { firebaseUser, signInWithGoogle, signOutFirebase } = useFirebase();
  const [isGoogleLinking, setIsGoogleLinking] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3500);
  };

  // --- 1. MY PROFILE STATE ---
  const [profileName, setProfileName] = useState(currentUser.name);
  const [profileUsername, setProfileUsername] = useState(
    currentUser.username || sanitizeUsername(currentUser.email.split('@')[0])
  );
  const [profileJobTitle, setProfileJobTitle] = useState(currentUser.jobTitle || '');
  const [profileEmail, setProfileEmail] = useState(currentUser.email);
  const [profilePhone, setProfilePhone] = useState(currentUser.phone || '');
  const [profilePassword, setProfilePassword] = useState('');
  const [profilePin, setProfilePin] = useState(currentUser.pinCode || '0000');

  useEffect(() => {
    setProfileName(currentUser.name);
    setProfileUsername(currentUser.username || sanitizeUsername(currentUser.email.split('@')[0]));
    setProfileJobTitle(currentUser.jobTitle || '');
    setProfileEmail(currentUser.email);
    setProfilePhone(currentUser.phone || '');
    setProfilePassword('');
    setProfilePin(currentUser.pinCode || '0000');
  }, [currentUser.id, currentUser.name, currentUser.username, currentUser.jobTitle, currentUser.email, currentUser.phone, currentUser.pinCode]);

  const handleSaveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim() || !profileEmail.trim()) return;
    if (!/^\d{4}$/.test(profilePin)) {
      showNotice('error', 'Le code PIN caisse doit contenir exactement 4 chiffres.');
      return;
    }
    const res = await updateUser({
      ...currentUser,
      name: profileName.trim(),
      username: profileUsername.trim().toLowerCase(),
      jobTitle: profileJobTitle.trim(),
      email: profileEmail.trim().toLowerCase(),
      phone: profilePhone.trim(),
      password: profilePassword.trim() ? profilePassword : undefined,
      pinCode: profilePin,
    });
    if (!res.ok) {
      showNotice('error', res.error || 'Mise à jour impossible.');
      return;
    }
    setProfilePassword('');
    showNotice('success', 'Votre profil utilisateur et vos identifiants ont été mis à jour.');
  };

  // --- 2. USERS MANAGEMENT STATE (Administrateur / Directeur uniquement) ---
  const canManageUsers = currentUser.role === 'DIRECTRICE';
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const [uName, setUName] = useState('');
  const [uUsername, setUUsername] = useState('');
  const [uUsernameManuallyEdited, setUUsernameManuallyEdited] = useState(false);
  const [uEmail, setUEmail] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uJobTitle, setUJobTitle] = useState('');
  const [uRole, setURole] = useState<UserRole>('VENDEUR');
  const [uBoutiqueId, setUBoutiqueId] = useState<string>(boutiques[0]?.id || 'b1');
  const [uPassword, setUPassword] = useState('');
  const [uPinCode, setUPinCode] = useState('1234');
  const [uIsActive, setUIsActive] = useState(true);

  const openNewUserModal = () => {
    if (!canManageUsers) {
      showNotice('error', 'Seul l’Administrateur / Directeur peut ajouter des utilisateurs.');
      return;
    }
    setEditingUser(null);
    setUName('');
    setUUsername('');
    setUUsernameManuallyEdited(false);
    setUEmail('');
    setUPhone('');
    setUJobTitle('');
    setURole('VENDEUR');
    setUBoutiqueId(boutiques[0]?.id || 'b1');
    setUPassword('');
    setUPinCode(String(Math.floor(1000 + Math.random() * 9000)));
    setUIsActive(true);
    setShowUserModal(true);
  };

  const openEditUserModal = (user: User) => {
    if (!canManageUsers) {
      showNotice('error', 'Seul l’Administrateur / Directeur peut modifier les utilisateurs.');
      return;
    }
    setEditingUser(user);
    setUName(user.name);
    setUUsername(user.username || sanitizeUsername(user.email.split('@')[0]));
    setUUsernameManuallyEdited(true);
    setUEmail(user.email);
    setUPhone(user.phone || '');
    setUJobTitle(user.jobTitle || '');
    setURole(user.role);
    setUBoutiqueId(user.boutiqueId);
    setUPassword('');
    setUPinCode(user.pinCode || '0000');
    setUIsActive(user.isActive);
    setShowUserModal(true);
  };

  const handleSaveUserModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) {
      showNotice('error', 'Seul l’Administrateur / Directeur peut gérer les comptes utilisateurs.');
      return;
    }
    if (!uName.trim() || !uEmail.trim()) return;
    const hasExistingSecret = Boolean(editingUser?.passwordHash || editingUser?.password);
    if ((!editingUser || !hasExistingSecret) && uPassword.trim().length < 6) {
      showNotice('error', 'Veuillez définir un mot de passe d’au moins 6 caractères.');
      return;
    }
    if (!/^\d{4}$/.test(uPinCode)) {
      showNotice('error', 'Le code PIN doit comporter exactement 4 chiffres.');
      return;
    }

    if (editingUser) {
      const res = await updateUser({
        ...editingUser,
        name: uName.trim(),
        username: uUsername.trim().toLowerCase(),
        email: uEmail.trim().toLowerCase(),
        phone: uPhone.trim(),
        jobTitle: uJobTitle.trim(),
        role: uRole,
        boutiqueId: uBoutiqueId,
        password: uPassword.trim() ? uPassword : undefined,
        pinCode: uPinCode,
        isActive: uIsActive,
      });
      if (!res.ok) {
        showNotice('error', res.error || 'Mise à jour impossible.');
        return;
      }
      showNotice('success', `Profil de ${uName.trim()} mis à jour.`);
    } else {
      const res = await addUser({
        name: uName.trim(),
        username: uUsername.trim().toLowerCase() || undefined,
        email: uEmail.trim().toLowerCase(),
        phone: uPhone.trim(),
        jobTitle: uJobTitle.trim(),
        role: uRole,
        boutiqueId: uBoutiqueId,
        password: uPassword,
        pinCode: uPinCode,
        isActive: uIsActive,
      });
      if (!res.ok) {
        showNotice('error', res.error || 'Création du profil impossible.');
        return;
      }
      showNotice('success', `Nouveau profil utilisateur créé pour ${uName.trim()}.`);
    }
    setShowUserModal(false);
  };

  const handleToggleUserActive = (u: User) => {
    if (!canManageUsers) {
      showNotice('error', 'Seul l’Administrateur / Directeur peut modifier le statut d’un utilisateur.');
      return;
    }
    const res = toggleUserActive(u.id);
    if (!res.ok) {
      showNotice('error', res.error || 'Action impossible.');
    }
  };

  const handleDeleteUser = (u: User) => {
    if (!canManageUsers) {
      showNotice('error', 'Seul l’Administrateur / Directeur peut supprimer un utilisateur.');
      return;
    }
    const res = deleteUser(u.id);
    if (!res.ok) {
      showNotice('error', res.error || 'Suppression impossible.');
    } else {
      showNotice('success', `Profil ${u.name} supprimé.`);
    }
  };

  // --- 3. ORGANIZATION CONFIG STATE ---
  const [orgForm, setOrgForm] = useState<Organization>(organization);

  useEffect(() => {
    setOrgForm(organization);
  }, [organization]);

  const currentHoldSettings: HoldInvoiceSettings = {
    ...DEFAULT_HOLD_INVOICE_SETTINGS,
    ...(orgForm.holdInvoiceSettings || {}),
  };

  const updateHoldSetting = (patch: Partial<HoldInvoiceSettings>) => {
    setOrgForm((prev) => ({
      ...prev,
      holdInvoiceSettings: {
        ...DEFAULT_HOLD_INVOICE_SETTINGS,
        ...(prev.holdInvoiceSettings || {}),
        ...patch,
      },
    }));
  };

  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editingCategoryValue, setEditingCategoryValue] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const handleAddCategory = () => {
    if (!canManageOrg) return;
    setCategoryError(null);
    const trimmed = newCategoryName.trim();
    const res = addProductCategory(trimmed);
    if (!res.ok) {
      setCategoryError(res.error || 'Impossible d’ajouter cette catégorie.');
      return;
    }
    setNewCategoryName('');
    showNotice('success', `Catégorie « ${trimmed} » ajoutée à l’organisation.`);
  };

  const handleConfirmRenameCategory = (oldName: string) => {
    if (!canManageOrg) return;
    setCategoryError(null);
    const trimmed = editingCategoryValue.trim();
    const res = renameProductCategory(oldName, trimmed);
    if (!res.ok) {
      setCategoryError(res.error || 'Impossible de renommer cette catégorie.');
      return;
    }
    setEditingCategory(null);
    setEditingCategoryValue('');
    showNotice('success', `Catégorie renommée en « ${trimmed} ».`);
  };

  const handleDeleteCategory = (name: string) => {
    if (!canManageOrg) return;
    setCategoryError(null);
    const res = deleteProductCategory(name);
    if (!res.ok) {
      setCategoryError(res.error || 'Suppression impossible.');
      return;
    }
    showNotice('success', `Catégorie « ${name} » supprimée.`);
  };

  const [isProcessingLogo, setIsProcessingLogo] = useState(false);

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManageOrg) return;

    setIsProcessingLogo(true);
    try {
      const processedDataUrl = await processOrganizationLogoFile(file);
      const nextOrg: Organization = {
        ...orgForm,
        logoUrl: processedDataUrl,
        holdInvoiceSettings: currentHoldSettings,
        productCategories: organization.productCategories ?? productCategories,
      };
      setOrgForm(nextOrg);
      updateOrganization(nextOrg);
      showNotice(
        'success',
        'Logo de l’entreprise enregistré. Il apparaîtra désormais sur vos bordereaux et tickets imprimés.'
      );
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Impossible de charger ce fichier image.'
      );
    } finally {
      setIsProcessingLogo(false);
    }
  };

  const handleRemoveLogo = () => {
    if (!canManageOrg) return;
    const nextOrg: Organization = {
      ...orgForm,
      logoUrl: undefined,
      holdInvoiceSettings: currentHoldSettings,
      productCategories: organization.productCategories ?? productCategories,
    };
    setOrgForm(nextOrg);
    updateOrganization(nextOrg);
    showNotice('success', 'Logo supprimé des paramètres de l’organisation.');
  };

  const handleSaveOrganization = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedLogoUrl = (orgForm.logoUrl || '').trim();
    if (!isSafeOrganizationLogoUrl(cleanedLogoUrl)) {
      showNotice(
        'error',
        'URL du logo invalide. Utilisez une adresse https:// ou importez une image PNG/JPG/WebP/SVG.'
      );
      return;
    }
    updateOrganization({
      ...orgForm,
      logoUrl: cleanedLogoUrl || undefined,
      holdInvoiceSettings: currentHoldSettings,
      productCategories: organization.productCategories ?? productCategories,
    });
    showNotice('success', 'Configuration de l’organisation enregistrée.');
  };

  // --- 4. BOUTIQUES MANAGEMENT STATE ---
  const [showBoutiqueModal, setShowBoutiqueModal] = useState(false);
  const [editingBoutique, setEditingBoutique] = useState<Boutique | null>(null);
  const [bName, setBName] = useState('');
  const [bCode, setBCode] = useState('');
  const [bCity, setBCity] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bManager, setBManager] = useState('');
  const [bIsDepot, setBIsDepot] = useState(false);

  const openNewBoutiqueModal = () => {
    setEditingBoutique(null);
    setBName('');
    setBCode(`POS-0${boutiques.length + 1}`);
    setBCity(organization.city);
    setBAddress('');
    setBPhone(organization.phone);
    setBManager(currentUser.name);
    setBIsDepot(false);
    setShowBoutiqueModal(true);
  };

  const openEditBoutiqueModal = (b: Boutique) => {
    setEditingBoutique(b);
    setBName(b.name);
    setBCode(b.code);
    setBCity(b.city);
    setBAddress(b.address);
    setBPhone(b.phone);
    setBManager(b.managerName);
    setBIsDepot(Boolean(b.isDepot));
    setShowBoutiqueModal(true);
  };

  const handleSaveBoutique = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim()) return;
    if (editingBoutique) {
      updateBoutique({
        ...editingBoutique,
        name: bName.trim(),
        code: bCode.trim().toUpperCase(),
        city: bCity.trim(),
        address: bAddress.trim(),
        phone: bPhone.trim(),
        managerName: bManager.trim(),
        isDepot: bIsDepot,
      });
      showNotice('success', `Boutique ${bName.trim()} mise à jour.`);
    } else {
      addBoutique({
        name: bName.trim(),
        code: bCode.trim().toUpperCase() || `POS-${boutiques.length + 1}`,
        city: bCity.trim() || organization.city,
        address: bAddress.trim() || organization.address,
        phone: bPhone.trim() || organization.phone,
        managerName: bManager.trim() || currentUser.name,
        isDepot: bIsDepot,
      });
      showNotice('success', `Nouveau site "${bName.trim()}" ajouté au réseau.`);
    }
    setShowBoutiqueModal(false);
  };

  // --- 5. LOGIN SETTINGS HANDLER ---

  const handleSaveLoginSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgForm.loginSettings.allowEmailPassword && !orgForm.loginSettings.allowPinLogin) {
      showNotice('error', 'Au moins une méthode de connexion (Email ou PIN) doit rester active.');
      return;
    }
    updateOrganization(orgForm);
    showNotice('success', 'Paramètres de l’écran de connexion enregistrés.');
  };

  const filteredUsers = users.filter((u) => {
    if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
    if (!userSearch) return true;
    const q = userSearch.toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.username && u.username.toLowerCase().includes(q)) ||
      (u.jobTitle && u.jobTitle.toLowerCase().includes(q))
    );
  });

  const canManageOrg = currentUser.role === 'DIRECTRICE' || currentUser.role === 'GERANT';
  const mySales = sales.filter((s) => s.sellerId === currentUser.id && s.status === 'COMPLETED');
  const myClosures = shiftClosures.filter((c) => c.sellerId === currentUser.id);
  const myTotalRevenue = mySales.reduce((sum, s) => sum + s.total, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white">
            Administration, Organisation & Profils
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {organization.name} · Profil actif : <span className="text-emerald-400 font-medium">{currentUser.name} ({currentUser.role})</span>
          </p>
        </div>

        <button
          type="button"
          onClick={logout}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-slate-200 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5 text-amber-400" />
          <span>Se déconnecter</span>
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-800">
        {[
          { id: 'profile', label: 'Mon Profil', icon: UserIcon },
          { id: 'users', label: `Responsabilités & Audit (${users.length})`, icon: Shield },
          { id: 'organization', label: 'Organisation & Fiscalité', icon: Building2 },
          { id: 'boutiques', label: `Boutiques & Dépôts (${boutiques.length})`, icon: Store },
          { id: 'login_config', label: 'Marque Blanche, Thème & Connexion', icon: KeyRound },
          { id: 'subscription', label: 'Abonnement & Quota', icon: CreditCard },
          { id: 'cloud_sync', label: 'Cloud Firebase', icon: Database },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = adminSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setAdminSubTab(tab.id as any);
                setOrgForm(organization);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB 1: MON PROFIL */}
      {adminSubTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
            <div className="pb-3 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white">Informations Personnelles & Sécurité</h2>
                <p className="text-xs text-slate-400">Modifiez vos coordonnées, mot de passe et code PIN caisse.</p>
              </div>
              <span className="font-mono text-xs text-emerald-400 font-bold">{currentUser.role}</span>
            </div>

            <form onSubmit={(e) => void handleSaveMyProfile(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Nom complet *</label>
                  <input
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Nom d&apos;utilisateur (connexion) *
                  </label>
                  <input
                    type="text"
                    required
                    value={profileUsername}
                    onChange={(e) => setProfileUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                    placeholder="Ex: admin.boutique"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Intitulé du poste</label>
                  <input
                    type="text"
                    value={profileJobTitle}
                    onChange={(e) => setProfileJobTitle(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Adresse e-mail *</label>
                  <input
                    type="email"
                    required
                    value={profileEmail}
                    onChange={(e) => setProfileEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Téléphone</label>
                  <input
                    type="text"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Nouveau mot de passe de connexion
                  </label>
                  <input
                    type="password"
                    value={profilePassword}
                    onChange={(e) => setProfilePassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder={
                      currentUser.passwordHash || currentUser.password
                        ? 'Laisser vide pour conserver l’actuel'
                        : 'Définir un mot de passe (min. 6 car.)'
                    }
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Code PIN Rapide Caisse (4 chiffres)
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={profilePin}
                    onChange={(e) => setProfilePin(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-white tracking-widest"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Enregistrer mon profil</span>
                </button>
              </div>
            </form>
          </div>

          {/* Right Panel: Activity & Role Privileges */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-800">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-extrabold flex items-center justify-center text-base">
                  {currentUser.name.charAt(0)}
                </div>
                <div>
                  <div className="text-sm font-bold text-white">{currentUser.name}</div>
                  <div className="text-xs text-slate-400">{ROLE_LABELS[currentUser.role]}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-lg">
                  <span className="text-[11px] text-slate-400 block">Ventes enregistrées</span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    {formatMoney(myTotalRevenue)}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-lg">
                  <span className="text-[11px] text-slate-400 block">Tickets / Clôtures</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {mySales.length} tkt · {myClosures.length} clôtures
                  </span>
                </div>
              </div>

              <div className="text-xs space-y-1.5 pt-2 border-t border-slate-800">
                <div className="flex justify-between">
                  <span className="text-slate-400">Affectation boutique :</span>
                  <span className="font-semibold text-white">
                    {currentUser.boutiqueId === 'all'
                      ? 'Accès Multi-Boutiques (Réseau)'
                      : boutiques.find((b) => b.id === currentUser.boutiqueId)?.name || 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Dernière connexion :</span>
                  <span className="font-mono text-slate-300">
                    {currentUser.lastLogin
                      ? new Date(currentUser.lastLogin).toLocaleString('fr-FR')
                      : 'Session active'}
                  </span>
                </div>
              </div>
            </div>

            {/* Compte Google connecté */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
                <div className="text-xs font-bold text-white">Compte Google</div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                    firebaseUser
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {firebaseUser ? 'Connecté' : 'Non connecté'}
                </span>
              </div>

              {firebaseUser ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {firebaseUser.photoURL ? (
                      <img
                        src={firebaseUser.photoURL}
                        alt={firebaseUser.displayName || 'Google'}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-400 font-bold text-xs flex items-center justify-center shrink-0">
                        {(firebaseUser.displayName || firebaseUser.email || 'G').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 text-xs">
                      <div className="font-semibold text-white truncate">
                        {firebaseUser.displayName || 'Compte Google'}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {firebaseUser.email}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void signOutFirebase().then(() =>
                        showNotice('success', 'Compte Google déconnecté.')
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 shrink-0"
                  >
                    Déconnecter
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Connectez votre compte Google pour vous authentifier en un clic et activer la synchronisation Cloud Firebase.
                  </p>
                  <GoogleSignInButton
                    isLoading={isGoogleLinking}
                    label="Connecter mon compte Google"
                    onClick={async () => {
                      setIsGoogleLinking(true);
                      try {
                        const gUser = await signInWithGoogle();
                        showNotice(
                          'success',
                          `Compte Google connecté (${gUser.email || gUser.displayName || 'OK'}).`
                        );
                      } catch (err) {
                        showNotice(
                          'error',
                          err instanceof Error ? err.message : 'Échec de connexion Google.'
                        );
                      } finally {
                        setIsGoogleLinking(false);
                      }
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UTILISATEURS & PROFILS (RBAC) */}
      {adminSubTab === 'users' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="relative min-w-[220px] flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Rechercher un utilisateur..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500"
                  />
                </div>

                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                >
                  <option value="all">Tous les rôles</option>
                  <option value="DIRECTRICE">Directrice</option>
                  <option value="GERANT">Gérant</option>
                  <option value="VENDEUR">Vendeur / Caissier</option>
                  <option value="COMPTABLE">Comptable</option>
                </select>
              </div>

              {canManageUsers ? (
                <button
                  type="button"
                  onClick={openNewUserModal}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Nouveau Profil Utilisateur</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-amber-300">
                  <Lock className="w-3.5 h-3.5" />
                  Seul l’Administrateur / Directeur peut ajouter des utilisateurs
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 uppercase font-semibold">
                    <th className="py-3 px-4">Utilisateur</th>
                    <th className="py-3 px-4">Rôle RBAC</th>
                    <th className="py-3 px-4">Site Affecté</th>
                    <th className="py-3 px-4 text-center">PIN Caisse</th>
                    <th className="py-3 px-4 text-center">Statut</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-medium">
                  {filteredUsers.map((u) => {
                    const site = boutiques.find((b) => b.id === u.boutiqueId);
                    const isSelf = u.id === currentUser.id;
                    return (
                      <tr key={u.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">
                            {u.name}
                            {isSelf && (
                              <span className="ml-2 text-[10px] font-mono text-emerald-400">
                                (Vous)
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            <span className="font-mono text-emerald-400">
                              @{u.username || sanitizeUsername(u.email.split('@')[0])}
                            </span>{' '}
                            · {u.email} · {u.jobTitle || 'Collaborateur'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono text-[11px] font-bold text-emerald-400">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          {u.boutiqueId === 'all' ? 'Tout le réseau' : site?.name || 'Non assigné'}
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-slate-300">
                          {u.pinCode || '----'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`text-[11px] font-semibold ${
                              u.isActive ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {u.isActive ? 'Actif' : 'Suspendu'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          {canManageUsers ? (
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditUserModal(u)}
                                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors"
                                title="Modifier le profil"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => handleToggleUserActive(u)}
                                className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded transition-colors disabled:opacity-30"
                                title={u.isActive ? 'Suspendre l’accès' : 'Réactiver l’accès'}
                              >
                                {u.isActive ? (
                                  <UserX className="w-3.5 h-3.5" />
                                ) : (
                                  <UserCheck className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => handleDeleteUser(u)}
                                className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded transition-colors disabled:opacity-30"
                                title="Supprimer le profil"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500">Lecture seule</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* RBAC Permissions Matrix */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Répartition des Responsabilités &amp; Matrice des Permissions (RBAC)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 px-3">Rôle</th>
                    <th className="py-2 px-3">Caisse POS</th>
                    <th className="py-2 px-3">Stocks & Dépôts</th>
                    <th className="py-2 px-3">Analytics BI</th>
                    <th className="py-2 px-3">Dépenses & P&L</th>
                    <th className="py-2 px-3">Administration</th>
                    <th className="py-2 px-3">Journal d&apos;Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {ROLE_PERMISSIONS_MATRIX.map((row) => (
                    <tr key={row.role}>
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-bold text-emerald-400">{row.role}</div>
                        <div className="text-[10px] text-slate-500">{row.description}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-300">{row.pos}</td>
                      <td className="py-2.5 px-3 text-slate-300">{row.stock}</td>
                      <td className="py-2.5 px-3 text-slate-300">{row.analytics}</td>
                      <td className="py-2.5 px-3 text-slate-300">{row.expenses}</td>
                      <td className="py-2.5 px-3 text-slate-300">{row.admin}</td>
                      <td className="py-2.5 px-3 text-emerald-300/90 font-medium">{row.audit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Anti-fraud Audit Log */}
          <AuditLogPanel />
        </div>
      )}

      {/* TAB 3: CONFIGURATION DE L'ORGANISATION */}
      {adminSubTab === 'organization' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveOrganization}
            className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-6"
          >
          <div className="pb-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                Identité Légale, Fiscalité & Paramètres Généraux
              </h2>
              <p className="text-xs text-slate-400">
                Ces informations et le logo de votre entreprise apparaissent sur tous vos bordereaux, états d&apos;inventaire et tickets imprimés.
              </p>
            </div>
            {!canManageOrg && (
              <span className="text-xs text-amber-400">
                Seule la Direction ou un Gérant peut modifier ces paramètres.
              </span>
            )}
          </div>

          {/* Logo de l'entreprise pour les bordereaux et impressions */}
          <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Logo de l&apos;entreprise (Bordereaux &amp; Impressions)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Affiché automatiquement en en-tête des bordereaux d&apos;entrée/sortie, transferts, bons d&apos;achat, inventaires et tickets.
                  </p>
                </div>
              </div>
              {orgForm.logoUrl && canManageOrg && (
                <button
                  type="button"
                  onClick={handleRemoveLogo}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/40 text-[11px] font-semibold text-slate-300 hover:text-rose-300 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Retirer le logo</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Aperçu papier blanc */}
              <div className="md:col-span-5 bg-white text-slate-950 rounded-lg border border-slate-300 p-3 flex items-center gap-3 min-h-[76px]">
                {orgForm.logoUrl && isSafeOrganizationLogoUrl(orgForm.logoUrl) ? (
                  <img
                    src={orgForm.logoUrl}
                    alt={`Logo ${orgForm.tradeName || orgForm.name}`}
                    className="h-12 max-w-[110px] object-contain shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-md border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider font-bold text-slate-500">
                    Aperçu en-tête bordereau
                  </div>
                  <div className="text-xs font-extrabold uppercase text-slate-950 truncate">
                    {orgForm.tradeName || orgForm.name || 'Votre Enseigne'}
                  </div>
                  <div className="text-[10px] text-slate-600 truncate">
                    {orgForm.name || 'Raison sociale'}
                  </div>
                </div>
              </div>

              {/* Contrôles import / URL */}
              <div className="md:col-span-7 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                      canManageOrg
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isProcessingLogo
                        ? 'Traitement...'
                        : orgForm.logoUrl
                        ? 'Changer le logo'
                        : 'Importer un logo'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      disabled={!canManageOrg || isProcessingLogo}
                      onChange={handleLogoFileChange}
                      className="sr-only"
                    />
                  </label>
                  <span className="text-[11px] text-slate-400">
                    PNG, JPG, WebP ou SVG (max 3 Mo)
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="org-logo-url"
                    className="block text-[11px] font-medium text-slate-400 mb-1"
                  >
                    Ou coller l&apos;URL publique du logo (https://)
                  </label>
                  <input
                    id="org-logo-url"
                    type="text"
                    disabled={!canManageOrg}
                    placeholder="https://mon-entreprise.cm/logo.png"
                    value={orgForm.logoUrl?.startsWith('data:') ? '' : orgForm.logoUrl || ''}
                    onChange={(e) => setOrgForm({ ...orgForm, logoUrl: e.target.value })}
                    className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 disabled:opacity-60"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Raison sociale</label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.name}
                onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Nom commercial (Enseigne)</label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.tradeName}
                onChange={(e) => setOrgForm({ ...orgForm, tradeName: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Secteur d’activité</label>
              <select
                disabled={!canManageOrg}
                value={orgForm.sector}
                onChange={(e) => setOrgForm({ ...orgForm, sector: e.target.value as BusinessSector })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
              >
                <option value="Alimentation">Alimentation</option>
                <option value="Boissons">Boissons</option>
                <option value="Boutique/Vêtements">Boutique/Vêtements</option>
                <option value="Pharmacie">Pharmacie</option>
                <option value="Quincaillerie">Quincaillerie</option>
                <option value="Autre">Autre</option>
                <option value="Commerce Général & Supérette">Commerce Général & Supérette</option>
                <option value="Mode & Prêt-à-porter">Mode & Prêt-à-porter</option>
                <option value="Quincaillerie & Brico">Quincaillerie & Brico</option>
                <option value="Grossiste Multi-sites">Grossiste Multi-sites</option>
                <option value="Électronique & Services">Électronique & Services</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">N° Fiscal (NINEA / NIF / SIRET)</label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.taxId}
                onChange={(e) => setOrgForm({ ...orgForm, taxId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Registre de Commerce (RCCM)</label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.tradeRegister}
                onChange={(e) => setOrgForm({ ...orgForm, tradeRegister: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">E-mail de direction</label>
              <input
                type="email"
                disabled={!canManageOrg}
                value={orgForm.email}
                onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Pays</label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.country}
                onChange={(e) => setOrgForm({ ...orgForm, country: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Ville</label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.city}
                onChange={(e) => setOrgForm({ ...orgForm, city: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Téléphone siège</label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.phone}
                onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">Adresse complète du siège</label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.address}
                onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Devise principale</label>
                <select
                  disabled={!canManageOrg}
                  value={orgForm.defaultCurrency}
                  onChange={(e) =>
                    setOrgForm({ ...orgForm, defaultCurrency: e.target.value as CurrencyCode })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white disabled:opacity-60"
                >
                  <option value="XAF">FCFA (XAF)</option>
                  <option value="XOF">FCFA (XOF)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GNF">GNF</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">TVA défaut</label>
                <select
                  disabled={!canManageOrg}
                  value={orgForm.defaultVatRate}
                  onChange={(e) =>
                    setOrgForm({ ...orgForm, defaultVatRate: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white disabled:opacity-60"
                >
                  <option value={19.25}>19.25% (Cameroun / CEMAC)</option>
                  <option value={18}>18% (UEMOA / Standard)</option>
                  <option value={20}>20%</option>
                  <option value={0}>0% (Exonéré)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Mention légale en pied de ticket de caisse (80mm / 58mm) :
              </label>
              <input
                type="text"
                disabled={!canManageOrg}
                value={orgForm.receiptFooter}
                onChange={(e) => setOrgForm({ ...orgForm, receiptFooter: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageOrg}
                checked={orgForm.allowNegativeStock}
                onChange={(e) =>
                  setOrgForm({ ...orgForm, allowNegativeStock: e.target.checked })
                }
                className="rounded bg-slate-950 border-slate-700 text-emerald-500"
              />
              <span className="text-xs text-slate-300">
                Autoriser la vente en caisse même lorsque le stock informatique atteint 0
              </span>
            </label>
          </div>

          {/* Paramétrage : Catégories de Produits de l'Organisation */}
          <div className="pt-4 border-t border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-orange-400 shrink-0" />
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Paramétrage · Catégories de Produits ({productCategories.length})
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Créez et gérez les catégories utilisées dans votre catalogue produits, la caisse (POS) et les bordereaux. Aucun produit n’est créé automatiquement.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
              {canManageOrg && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    maxLength={80}
                    value={newCategoryName}
                    onChange={(e) => {
                      setNewCategoryName(e.target.value);
                      if (categoryError) setCategoryError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleAddCategory();
                      }
                    }}
                    placeholder="Nouvelle catégorie (ex: Cosmétiques, Pièces Auto, Boulangerie...)"
                    className="flex-1 min-w-[220px] px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddCategory}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold text-xs rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Créer la catégorie</span>
                  </button>
                </div>
              )}

              {categoryError && (
                <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>{categoryError}</span>
                </div>
              )}

              {productCategories.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400 bg-slate-900/60 border border-dashed border-slate-800 rounded-lg">
                  Aucune catégorie configurée. Créez au moins une catégorie ci-dessus avant d’ajouter vos produits manuellement.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {productCategories.map((cat) => {
                    const usedCount = products.filter((p) => p.category === cat).length;
                    const isEditingCat = editingCategory === cat;
                    return (
                      <div
                        key={cat}
                        className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg"
                      >
                        {isEditingCat ? (
                          <div className="flex-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              maxLength={80}
                              value={editingCategoryValue}
                              onChange={(e) => setEditingCategoryValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleConfirmRenameCategory(cat);
                                } else if (e.key === 'Escape') {
                                  setEditingCategory(null);
                                  setEditingCategoryValue('');
                                }
                              }}
                              className="flex-1 px-2 py-1 bg-slate-950 border border-orange-500 rounded text-xs text-white focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleConfirmRenameCategory(cat)}
                              className="p-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded"
                              title="Valider"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCategory(null);
                                setEditingCategoryValue('');
                              }}
                              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded"
                              title="Annuler"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                              <span className="text-xs font-semibold text-white truncate">
                                {cat}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                ({usedCount} produit{usedCount > 1 ? 's' : ''})
                              </span>
                            </div>
                            {canManageOrg && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCategory(cat);
                                    setEditingCategoryValue(cat);
                                    setCategoryError(null);
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-white bg-slate-800 rounded"
                                  title="Renommer la catégorie"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCategory(cat)}
                                  className={`p-1.5 rounded ${
                                    usedCount > 0
                                      ? 'text-slate-600 bg-slate-800/50 cursor-not-allowed'
                                      : 'text-slate-400 hover:text-rose-400 bg-slate-800'
                                  }`}
                                  title={
                                    usedCount > 0
                                      ? `Utilisée par ${usedCount} produit(s)`
                                      : 'Supprimer la catégorie'
                                  }
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Paramétrage : Mise en attente des factures (POS) */}
          <div className="pt-4 border-t border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Paramétrage · Mise en attente des factures (POS)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Définissez les règles d’attente des paniers en caisse : activation, plafond, expiration et réservation du stock.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
              <div className="space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageOrg}
                    checked={currentHoldSettings.enabled}
                    onChange={(e) => updateHoldSetting({ enabled: e.target.checked })}
                    className="mt-0.5 rounded bg-slate-900 border-slate-700 text-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Activer la mise en attente des factures en caisse
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Permet aux caissiers de mettre un panier de côté et de servir le client suivant.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageOrg || !currentHoldSettings.enabled}
                    checked={currentHoldSettings.requireReferenceOrCustomer}
                    onChange={(e) =>
                      updateHoldSetting({ requireReferenceOrCustomer: e.target.checked })
                    }
                    className="mt-0.5 rounded bg-slate-900 border-slate-700 text-emerald-500 disabled:opacity-50"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Exiger un client ou un libellé de référence
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Empêche de mettre en attente un panier anonyme sans note d’identification.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageOrg || !currentHoldSettings.enabled}
                    checked={currentHoldSettings.reserveStockOnHold}
                    onChange={(e) =>
                      updateHoldSetting({ reserveStockOnHold: e.target.checked })
                    }
                    className="mt-0.5 rounded bg-slate-900 border-slate-700 text-emerald-500 disabled:opacity-50"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Réserver le stock des articles mis en attente
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Déduit temporairement les quantités en attente du stock disponible en caisse.
                    </div>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Plafond simultané / boutique
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    disabled={!canManageOrg || !currentHoldSettings.enabled}
                    value={currentHoldSettings.maxHeldPerBoutique}
                    onChange={(e) =>
                      updateHoldSetting({
                        maxHeldPerBoutique: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono tabular-nums text-white disabled:opacity-50"
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    Nombre maximal de factures en attente par point de vente.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Expiration automatique
                  </label>
                  <select
                    disabled={!canManageOrg || !currentHoldSettings.enabled}
                    value={currentHoldSettings.autoExpireHours}
                    onChange={(e) =>
                      updateHoldSetting({ autoExpireHours: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-white disabled:opacity-50"
                  >
                    <option value={0}>Sans expiration</option>
                    <option value={4}>4 heures</option>
                    <option value={12}>12 heures</option>
                    <option value={24}>24 heures (1 jour)</option>
                    <option value={48}>48 heures (2 jours)</option>
                    <option value={72}>72 heures (3 jours)</option>
                  </select>
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    Purge automatique après le délai choisi.
                  </span>
                </div>
              </div>
            </div>
          </div>

          {canManageOrg && (
            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                type="submit"
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Enregistrer la configuration</span>
              </button>
            </div>
          )}
          </form>

          <WorkspaceCredentialsPanel onNotify={showNotice} />
        </div>
      )}

      {/* TAB 4: BOUTIQUES & DÉPÔTS */}
      {adminSubTab === 'boutiques' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-white">Réseau des Points de Vente & Entrepôts</h2>
              <p className="text-xs text-slate-400">
                Ajoutez ou configurez vos boutiques physiques et dépôts logistiques.
              </p>
            </div>
            {canManageOrg && (
              <button
                type="button"
                onClick={openNewBoutiqueModal}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Ajouter une Boutique / Dépôt</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {boutiques.map((b) => (
              <div
                key={b.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-mono text-emerald-400 font-bold">
                        {b.code} {b.isDepot ? '· Dépôt Central' : '· Point de Vente'}
                      </div>
                      <h3 className="text-sm font-bold text-white mt-0.5">{b.name}</h3>
                    </div>

                    {canManageOrg && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditBoutiqueModal(b)}
                          className="p-1.5 text-slate-400 hover:text-white bg-slate-800 rounded-lg"
                          title="Modifier"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = deleteBoutique(b.id);
                            if (!res.ok) showNotice('error', res.error || 'Erreur');
                            else showNotice('success', `Site "${b.name}" supprimé.`);
                          }}
                          className="p-1.5 text-slate-500 hover:text-rose-400 bg-slate-800 rounded-lg"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-slate-400 space-y-1">
                    <div>{b.address}</div>
                    <div>{b.city} · Tél : <span className="font-mono text-slate-300">{b.phone}</span></div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Responsable :</span>
                  <span className="font-semibold text-white">{b.managerName}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: MARQUE BLANCHE, THÈME & PARAMÈTRES DE CONNEXION */}
      {adminSubTab === 'login_config' && (
        <div className="space-y-6">
          <WorkspaceCredentialsPanel onNotify={showNotice} />

          <WhiteLabelManager
            canManage={canManageOrg}
            organizationTradeName={organization.tradeName}
            onNotify={showNotice}
          />

          <form
            onSubmit={handleSaveLoginSettings}
            className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-6"
          >
            <div className="pb-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Paramétrage de l’Écran de Connexion & Sécurité Session
                </h2>
                <p className="text-xs text-slate-400">
                  Personnalisez les méthodes d’authentification, l’accès rapide par code PIN et le délai d’expiration.
                </p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-emerald-400 transition-colors"
              >
                Tester l’écran de connexion
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Copy & Session */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Titre d’accueil sur la page de connexion
                  </label>
                  <input
                    type="text"
                    disabled={!canManageOrg}
                    value={orgForm.loginSettings.welcomeTitle}
                    onChange={(e) =>
                      setOrgForm({
                        ...orgForm,
                        loginSettings: { ...orgForm.loginSettings, welcomeTitle: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Sous-titre / consigne opérateurs
                  </label>
                  <textarea
                    rows={2}
                    disabled={!canManageOrg}
                    value={orgForm.loginSettings.welcomeSubtitle}
                    onChange={(e) =>
                      setOrgForm({
                        ...orgForm,
                        loginSettings: { ...orgForm.loginSettings, welcomeSubtitle: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Durée d’expiration de session (minutes)
                  </label>
                  <select
                    disabled={!canManageOrg}
                    value={orgForm.loginSettings.sessionTimeoutMinutes}
                    onChange={(e) =>
                      setOrgForm({
                        ...orgForm,
                        loginSettings: {
                          ...orgForm.loginSettings,
                          sessionTimeoutMinutes: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white disabled:opacity-60"
                  >
                    <option value={15}>15 min (Haute sécurité)</option>
                    <option value={60}>60 min (1 heure)</option>
                    <option value={240}>240 min (4 heures)</option>
                    <option value={480}>480 min (Journée de travail 8h)</option>
                    <option value={1440}>1440 min (24 heures)</option>
                  </select>
                </div>
              </div>

              {/* Auth Policies Toggles */}
              <div className="space-y-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                <div className="text-xs font-bold text-slate-200 pb-1 border-b border-slate-800">
                  Méthodes & Règles d’Authentification
                </div>

                <label className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-slate-900/60 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageOrg}
                    checked={orgForm.loginSettings.allowGoogleLogin ?? true}
                    onChange={(e) =>
                      setOrgForm({
                        ...orgForm,
                        loginSettings: {
                          ...orgForm.loginSettings,
                          allowGoogleLogin: e.target.checked,
                        },
                      })
                    }
                    className="mt-0.5 rounded bg-slate-900 border-slate-700 text-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">Connexion avec compte Google</div>
                    <div className="text-[11px] text-slate-400">
                      Autorise l’authentification directe via Google (Firebase Auth) et la synchronisation Cloud.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-slate-900/60 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageOrg}
                    checked={orgForm.loginSettings.allowEmailPassword}
                    onChange={(e) =>
                      setOrgForm({
                        ...orgForm,
                        loginSettings: {
                          ...orgForm.loginSettings,
                          allowEmailPassword: e.target.checked,
                        },
                      })
                    }
                    className="mt-0.5 rounded bg-slate-900 border-slate-700 text-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">Connexion Email & Mot de passe</div>
                    <div className="text-[11px] text-slate-400">
                      Authentification standard recommandée pour la Direction, Gérants et Comptables.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-slate-900/60 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageOrg}
                    checked={orgForm.loginSettings.allowPinLogin}
                    onChange={(e) =>
                      setOrgForm({
                        ...orgForm,
                        loginSettings: { ...orgForm.loginSettings, allowPinLogin: e.target.checked },
                      })
                    }
                    className="mt-0.5 rounded bg-slate-900 border-slate-700 text-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">Clavier Tactile Code PIN (4 chiffres)</div>
                    <div className="text-[11px] text-slate-400">
                      Permet un changement rapide d’opérateur sur le terminal de caisse tactile.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-slate-900/60 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageOrg}
                    checked={orgForm.loginSettings.requirePinForReturns}
                    onChange={(e) =>
                      setOrgForm({
                        ...orgForm,
                        loginSettings: {
                          ...orgForm.loginSettings,
                          requirePinForReturns: e.target.checked,
                        },
                      })
                    }
                    className="mt-0.5 rounded bg-slate-900 border-slate-700 text-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">Sécurité retours & annulations</div>
                    <div className="text-[11px] text-slate-400">
                      Exiger un motif obligatoire et la validation par PIN superviseur lors d’un retour ticket.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {canManageOrg && (
              <div className="flex justify-end pt-3 border-t border-slate-800">
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Enregistrer la sécurité</span>
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* TAB 6: ABONNEMENT & QUOTA */}
      {adminSubTab === 'subscription' && <SubscriptionPanel />}

      {/* TAB 7: CLOUD FIREBASE & FIRESTORE */}
      {adminSubTab === 'cloud_sync' && <FirebaseSyncPanel />}

      {/* MODAL: CREATE / EDIT USER PROFILE */}
      {showUserModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full shadow-2xl overflow-hidden my-6">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingUser ? `Modifier le profil : ${editingUser.name}` : 'Créer un Profil Utilisateur'}
              </h3>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveUserModal(e)} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Nom complet *</label>
                  <input
                    type="text"
                    required
                    value={uName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUName(val);
                      if (!editingUser && !uUsernameManuallyEdited) {
                        setUUsername(sanitizeUsername(val));
                      }
                    }}
                    placeholder="Ex: Moussa Fall"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Nom d&apos;utilisateur (connexion) *
                  </label>
                  <input
                    type="text"
                    required
                    value={uUsername}
                    onChange={(e) => {
                      setUUsernameManuallyEdited(true);
                      setUUsername(e.target.value.toLowerCase().replace(/\s+/g, ''));
                    }}
                    placeholder="Ex: moussa.fall"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-emerald-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Poste / Fonction</label>
                  <input
                    type="text"
                    value={uJobTitle}
                    onChange={(e) => setUJobTitle(e.target.value)}
                    placeholder="Ex: Caissier Principal"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">E-mail de connexion *</label>
                  <input
                    type="email"
                    required
                    value={uEmail}
                    onChange={(e) => setUEmail(e.target.value)}
                    placeholder="m.fall@entreprise.com"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Téléphone</label>
                  <input
                    type="text"
                    value={uPhone}
                    onChange={(e) => setUPhone(e.target.value)}
                    placeholder="+221 77 ..."
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Rôle RBAC</label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  >
                    <option value="VENDEUR">Vendeur / Caissier</option>
                    <option value="GERANT">Gérant de Boutique</option>
                    <option value="COMPTABLE">Comptable</option>
                    <option value="DIRECTRICE">Directrice / Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Boutique affectée</label>
                  <select
                    value={uBoutiqueId}
                    onChange={(e) => setUBoutiqueId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  >
                    <option value="all">Tout le réseau (Multi-boutiques)</option>
                    {boutiques.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {editingUser && (editingUser.passwordHash || editingUser.password)
                      ? 'Nouveau mot de passe (optionnel)'
                      : 'Mot de passe *'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser || !(editingUser.passwordHash || editingUser.password)}
                    autoComplete="new-password"
                    placeholder={
                      editingUser && (editingUser.passwordHash || editingUser.password)
                        ? 'Laisser vide pour conserver'
                        : 'Minimum 6 caractères'
                    }
                    value={uPassword}
                    onChange={(e) => setUPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Code PIN Caisse (4 ch.)</label>
                  <input
                    type="text"
                    maxLength={4}
                    required
                    value={uPinCode}
                    onChange={(e) => setUPinCode(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white text-center"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={uIsActive}
                  onChange={(e) => setUIsActive(e.target.checked)}
                  className="rounded bg-slate-950 border-slate-700 text-emerald-500"
                />
                <span className="text-xs text-slate-300">Compte utilisateur actif (autorisé à se connecter)</span>
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="px-4 py-2 text-xs text-slate-300 bg-slate-800 rounded-lg"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-lg"
                >
                  {editingUser ? 'Mettre à jour' : 'Créer le profil'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT BOUTIQUE */}
      {showBoutiqueModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingBoutique ? `Modifier : ${editingBoutique.name}` : 'Nouvelle Boutique ou Dépôt'}
              </h3>
              <button
                type="button"
                onClick={() => setShowBoutiqueModal(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBoutique} className="p-5 space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Nom du site *</label>
                  <input
                    type="text"
                    required
                    value={bName}
                    onChange={(e) => setBName(e.target.value)}
                    placeholder="Ex: Boutique Sacré-Cœur"
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    value={bCode}
                    onChange={(e) => setBCode(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono uppercase text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Ville</label>
                  <input
                    type="text"
                    value={bCity}
                    onChange={(e) => setBCity(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Téléphone</label>
                  <input
                    type="text"
                    value={bPhone}
                    onChange={(e) => setBPhone(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Adresse physique</label>
                <input
                  type="text"
                  value={bAddress}
                  onChange={(e) => setBAddress(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Responsable / Gérant</label>
                <input
                  type="text"
                  value={bManager}
                  onChange={(e) => setBManager(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={bIsDepot}
                  onChange={(e) => setBIsDepot(e.target.checked)}
                  className="rounded bg-slate-950 border-slate-700 text-emerald-500"
                />
                <span className="text-xs text-slate-300">Ce site est un Dépôt / Entrepôt logistique (hors vente comptoir)</span>
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowBoutiqueModal(false)}
                  className="px-4 py-2 text-xs text-slate-300 bg-slate-800 rounded-lg"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-lg"
                >
                  {editingBoutique ? 'Enregistrer' : 'Créer le site'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
