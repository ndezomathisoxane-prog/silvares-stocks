import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { User, UserRole } from '../../types';
import {
  evaluatePasswordStrength,
  sanitizeUsername,
  validateEmail,
  validateUsername,
} from '../../utils/authValidation';
import { generateStrongPassword } from '../../utils/passwordCrypto';
import {
  AlertCircle,
  Check,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';

interface WorkspaceCredentialsPanelProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const ROLE_BADGE_LABELS: Record<UserRole, string> = {
  DIRECTRICE: 'Administrateur / Directrice',
  GERANT: 'Gérant',
  COMPTABLE: 'Comptable',
  VENDEUR: 'Vendeur / Caissier',
};

export const WorkspaceCredentialsPanel: React.FC<WorkspaceCredentialsPanelProps> = ({
  onNotify,
}) => {
  const {
    organization,
    users,
    boutiques,
    currentUser,
    addUser,
    updateUser,
    toggleUserActive,
  } = useApp();

  const isAdmin = currentUser.role === 'DIRECTRICE';

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameManuallyEdited, setUsernameManuallyEdited] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('VENDEUR');
  const [boutiqueId, setBoutiqueId] = useState<string>(boutiques[0]?.id || 'b1');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pinCode, setPinCode] = useState('0000');
  const [isActive, setIsActive] = useState(true);

  const passwordStrength = evaluatePasswordStrength(password);
  const configuredPasswordsCount = users.filter((u) => Boolean(u.passwordHash || u.password)).length;

  const getDisplayUsername = (u: User) =>
    u.username || sanitizeUsername(u.email.split('@')[0]) || 'utilisateur';

  const handleCopy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const openCreateModal = () => {
    if (!isAdmin) {
      onNotify('error', 'Seul l’Administrateur / Directeur peut créer des accès utilisateur.');
      return;
    }
    setEditingUser(null);
    setModalError(null);
    setFullName('');
    setUsername('');
    setUsernameManuallyEdited(false);
    setEmail('');
    setRole('VENDEUR');
    setBoutiqueId(boutiques[0]?.id || 'b1');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setPinCode(String(Math.floor(1000 + Math.random() * 9000)));
    setIsActive(true);
    setModalOpen(true);
  };

  const openEditModal = (u: User) => {
    const canEditRow = isAdmin || u.id === currentUser.id;
    if (!canEditRow) {
      onNotify('error', 'Seul l’Administrateur / Directeur peut modifier les identifiants d’un autre membre.');
      return;
    }
    setEditingUser(u);
    setModalError(null);
    setFullName(u.name);
    setUsername(getDisplayUsername(u));
    setUsernameManuallyEdited(true);
    setEmail(u.email);
    setRole(u.role);
    setBoutiqueId(u.boutiqueId);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setPinCode(u.pinCode || '0000');
    setIsActive(u.isActive);
    setModalOpen(true);
  };

  const handleGeneratePassword = () => {
    const generated = generateStrongPassword(12);
    setPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setModalError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const cleanName = fullName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName) {
      setModalError('Le nom complet est obligatoire.');
      return;
    }

    const usernameErr = validateUsername(cleanUsername);
    if (usernameErr) {
      setModalError(usernameErr);
      return;
    }

    const emailErr = validateEmail(cleanEmail);
    if (emailErr) {
      setModalError(emailErr);
      return;
    }

    const hasExistingSecret = Boolean(editingUser?.passwordHash || editingUser?.password);
    if ((!editingUser || !hasExistingSecret) && !password.trim()) {
      setModalError('Veuillez définir un mot de passe pour permettre la connexion à l’espace de travail.');
      return;
    }

    if (password.trim()) {
      if (password.trim().length < 6) {
        setModalError('Le mot de passe doit contenir au moins 6 caractères.');
        return;
      }
      if (password !== confirmPassword) {
        setModalError('La confirmation du mot de passe ne correspond pas.');
        return;
      }
    }

    if (!/^\d{4}$/.test(pinCode)) {
      setModalError('Le code PIN caisse doit contenir exactement 4 chiffres.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingUser) {
        const res = await updateUser({
          ...editingUser,
          name: cleanName,
          username: cleanUsername,
          email: cleanEmail,
          role: isAdmin ? role : editingUser.role,
          boutiqueId: isAdmin ? boutiqueId : editingUser.boutiqueId,
          password: password.trim() ? password : undefined,
          pinCode,
          isActive: isAdmin ? isActive : editingUser.isActive,
        });
        if (!res.ok) {
          setModalError(res.error || 'Impossible de mettre à jour ces identifiants.');
          return;
        }
        onNotify(
          'success',
          `Identifiants de connexion mis à jour pour ${cleanName} (@${cleanUsername}).`
        );
      } else {
        const res = await addUser({
          name: cleanName,
          username: cleanUsername,
          email: cleanEmail,
          role,
          boutiqueId,
          password,
          pinCode,
          isActive,
        });
        if (!res.ok) {
          setModalError(res.error || 'Impossible de créer cet accès utilisateur.');
          return;
        }
        onNotify(
          'success',
          `Accès créé pour ${cleanName} (@${cleanUsername}). L’utilisateur peut désormais se connecter à l’espace de travail.`
        );
      }
      setModalOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
      <div className="pb-4 border-b border-slate-800 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-sm font-bold text-white">
              Identifiants de Connexion à l&apos;Espace de Travail
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Configurez les <strong className="text-slate-200">noms d&apos;utilisateur</strong> et{' '}
            <strong className="text-slate-200">mots de passe</strong> autorisés à ouvrir l&apos;espace{' '}
            <span className="text-emerald-400 font-semibold">
              {organization.tradeName || organization.name}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              <strong className="text-white font-mono">{configuredPasswordsCount}</strong> /{' '}
              <span className="font-mono">{users.length}</span> accès configuré(s)
            </span>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Nouvel accès utilisateur</span>
            </button>
          )}
        </div>
      </div>

      {!isAdmin && (
        <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg text-[11px] text-amber-300 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>
            Vous pouvez modifier votre propre nom d&apos;utilisateur et mot de passe. Seul l&apos;Administrateur / Directeur peut gérer les comptes des autres collaborateurs.
          </span>
        </div>
      )}

      <div className="overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/40">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] text-slate-400 uppercase font-semibold bg-slate-950/70">
              <th className="py-3 px-4">Collaborateur &amp; Rôle</th>
              <th className="py-3 px-4">Nom d&apos;utilisateur</th>
              <th className="py-3 px-4">E-mail de connexion</th>
              <th className="py-3 px-4">Mot de passe</th>
              <th className="py-3 px-4 text-center">PIN Caisse</th>
              <th className="py-3 px-4 text-center">Statut</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {users.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 px-4 text-center text-slate-400 text-xs">
                  Aucun utilisateur configuré dans cet espace de travail.
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const displayUsername = getDisplayUsername(u);
                const hasPassword = Boolean(u.passwordHash || u.password);
                const isSelf = u.id === currentUser.id;
                const canEditRow = isAdmin || isSelf;
                const siteName =
                  u.boutiqueId === 'all'
                    ? 'Tout le réseau'
                    : boutiques.find((b) => b.id === u.boutiqueId)?.name || 'Site principal';

                return (
                  <tr key={u.id} className="hover:bg-slate-900/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white flex items-center gap-1.5">
                        <span>{u.name}</span>
                        {isSelf && (
                          <span className="text-[10px] font-mono text-emerald-400">(Vous)</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {ROLE_BADGE_LABELS[u.role]} · {siteName}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700 font-mono text-emerald-300 font-semibold">
                        <span>{displayUsername}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(displayUsername, `u-${u.id}`)}
                          className="text-slate-400 hover:text-white transition-colors"
                          title="Copier le nom d'utilisateur"
                        >
                          {copiedId === `u-${u.id}` ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </td>

                    <td className="py-3 px-4 text-slate-300 font-mono text-[11px]">{u.email}</td>

                    <td className="py-3 px-4">
                      {hasPassword ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                          <Lock className="w-3 h-3" />
                          Configuré (chiffré)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
                          <AlertCircle className="w-3 h-3" />
                          Non défini (Google seul)
                        </span>
                      )}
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

                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canEditRow && (
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-white transition-colors"
                          >
                            <Edit2 className="w-3 h-3 text-emerald-400" />
                            <span>{hasPassword ? 'Modifier' : 'Définir'}</span>
                          </button>
                        )}
                        {isAdmin && !isSelf && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = toggleUserActive(u.id);
                              if (!res.ok) onNotify('error', res.error || 'Action impossible.');
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-amber-300 transition-colors"
                            title={u.isActive ? 'Suspendre cet accès' : 'Réactiver cet accès'}
                          >
                            {u.isActive ? (
                              <UserX className="w-3.5 h-3.5" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal de configuration Nom d'utilisateur & Mot de passe */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full shadow-2xl overflow-hidden my-6">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">
                  {editingUser
                    ? `Identifiants d'accès : ${editingUser.name}`
                    : 'Nouvel accès à l’espace de travail'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 text-xs">
              {modalError && (
                <div className="p-3 bg-rose-950/40 border border-rose-500/40 rounded-lg text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Nom complet *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFullName(val);
                      if (!editingUser && !usernameManuallyEdited) {
                        setUsername(sanitizeUsername(val));
                      }
                    }}
                    placeholder="Ex: Moussa Fall"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Nom d&apos;utilisateur (connexion) *
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => {
                      setUsernameManuallyEdited(true);
                      setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''));
                    }}
                    placeholder="Ex: moussa.fall"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg font-mono text-emerald-300 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    E-mail de connexion *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEmail(val);
                      if (!editingUser && !usernameManuallyEdited && !fullName.trim()) {
                        setUsername(sanitizeUsername(val.split('@')[0] || ''));
                      }
                    }}
                    placeholder="m.fall@entreprise.com"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Code PIN Caisse (4 chiffres) *
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    required
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg font-mono text-white text-center tracking-widest focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {isAdmin && (
                  <>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Rôle RBAC</label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
                      >
                        <option value="VENDEUR">Vendeur / Caissier</option>
                        <option value="GERANT">Gérant de Boutique</option>
                        <option value="COMPTABLE">Comptable</option>
                        <option value="DIRECTRICE">Directrice / Admin</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">
                        Boutique affectée
                      </label>
                      <select
                        value={boutiqueId}
                        onChange={(e) => setBoutiqueId(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
                      >
                        <option value="all">Tout le réseau (Multi-boutiques)</option>
                        {boutiques.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-200">
                    {editingUser && (editingUser.passwordHash || editingUser.password)
                      ? 'Changer le mot de passe (optionnel)'
                      : 'Mot de passe de connexion *'}
                  </span>
                  <button
                    type="button"
                    onClick={handleGeneratePassword}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-emerald-400 transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Générer</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Nouveau mot de passe
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          editingUser && (editingUser.passwordHash || editingUser.password)
                            ? 'Laisser vide pour conserver'
                            : 'Minimum 6 caractères'
                        }
                        autoComplete="new-password"
                        className="w-full pl-3 pr-9 py-2 bg-slate-900 border border-slate-700 rounded-lg font-mono text-white focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Confirmer le mot de passe
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Répéter le mot de passe"
                      autoComplete="new-password"
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg font-mono text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {password && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">
                      Robustesse :{' '}
                      <strong
                        className={
                          passwordStrength.score >= 3
                            ? 'text-emerald-400'
                            : passwordStrength.score === 2
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }
                      >
                        {passwordStrength.label}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(password, 'modal-pwd')}
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                    >
                      {copiedId === 'modal-pwd' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span className="text-emerald-400">Copié</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copier</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {isAdmin && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    disabled={editingUser?.id === currentUser.id}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-700 text-emerald-500"
                  />
                  <span className="text-slate-300">
                    Accès actif (autorisé à se connecter à l&apos;espace de travail)
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg font-medium"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg disabled:opacity-60 flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSaving ? 'Enregistrement...' : 'Enregistrer les identifiants'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
