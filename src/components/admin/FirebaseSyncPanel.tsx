import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Database,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useFirebase } from '../../context/FirebaseContext';
import {
  fetchWorkspaceSubcollectionCounts,
  syncWorkspaceEntitiesToFirestore,
} from '../../services/firestoreSyncService';
import { GoogleSignInButton } from '../drive/GoogleSignInButton';
import firebaseConfig from '../../../firebase-applet-config.json';

export const FirebaseSyncPanel: React.FC = () => {
  const { organization, boutiques, products, sales, expenses } = useApp();
  const {
    firebaseUser,
    authReady,
    workspaces,
    firestoreError,
    signInWithGoogle,
    signOutFirebase,
  } = useFirebase();

  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [remoteCounts, setRemoteCounts] = useState<{
    boutiques: number;
    products: number;
    sales: number;
    expenses: number;
  } | null>(null);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeRemoteWs =
    workspaces.find((w) => w.id === organization.id) || workspaces[0] || null;

  useEffect(() => {
    if (!firebaseUser || !activeRemoteWs) {
      setRemoteCounts(null);
      return;
    }
    let cancelled = false;
    fetchWorkspaceSubcollectionCounts(firebaseUser.uid, activeRemoteWs.id)
      .then((counts) => {
        if (!cancelled) setRemoteCounts(counts);
      })
      .catch(() => {
        // Handled via FirebaseContext / sync error reporting
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, activeRemoteWs]);

  const handleGoogleConnect = async () => {
    setIsConnecting(true);
    setNotice(null);
    try {
      const user = await signInWithGoogle();
      setNotice({
        type: 'success',
        text: `Connecté à Firebase (${user.email || user.displayName || user.uid}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Impossible de se connecter avec Google.',
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSyncToFirestore = async () => {
    if (!firebaseUser) return;
    setIsSyncing(true);
    setNotice(null);
    try {
      const result = await syncWorkspaceEntitiesToFirestore({
        uid: firebaseUser.uid,
        organization,
        boutiques,
        products,
        sales,
        expenses,
      });
      setRemoteCounts(result.syncedCounts);
      setNotice({
        type: 'success',
        text: `Synchronisation Cloud Firestore réussie (${result.syncedCounts.boutiques} sites, ${result.syncedCounts.products} produits, ${result.syncedCounts.sales} ventes, ${result.syncedCounts.expenses} dépenses).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Erreur lors de la synchronisation Firestore.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-emerald-400 shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Base de Données Cloud Firestore &amp; Authentification Google
              </h2>
              <p className="text-xs text-slate-400">
                Projet : <span className="font-mono text-slate-300">{firebaseConfig.projectId}</span> · Base isolée par utilisateur authentifié
              </p>
            </div>
          </div>

          {firebaseUser && (
            <button
              type="button"
              onClick={() => void signOutFirebase()}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-slate-200"
            >
              <LogOut className="w-3.5 h-3.5 text-amber-400" />
              <span>Déconnecter Google</span>
            </button>
          )}
        </div>

        {(notice || firestoreError) && (
          <div
            role="alert"
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              notice?.type === 'success' && !firestoreError
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            }`}
          >
            {notice?.type === 'success' && !firestoreError ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{firestoreError || notice?.text}</span>
          </div>
        )}

        {!authReady ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            <span>Initialisation de Firebase Auth...</span>
          </div>
        ) : !firebaseUser ? (
          <div className="py-6 flex flex-col items-center text-center space-y-4">
            <p className="text-xs sm:text-sm text-slate-300 max-w-lg leading-relaxed">
              Connectez votre compte Google pour activer la synchronisation temps réel vers Cloud Firestore et sécuriser vos données d&apos;organisation.
            </p>
            <GoogleSignInButton
              onClick={handleGoogleConnect}
              isLoading={isConnecting}
              label="Se connecter avec Google"
            />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                <div className="text-[11px] text-slate-400">Compte Firebase actif</div>
                <div className="text-xs font-bold text-white truncate">
                  {firebaseUser.displayName || firebaseUser.email}
                </div>
                <div className="text-[11px] text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{firebaseUser.emailVerified ? 'E-mail vérifié' : 'Non vérifié'}</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                <div className="text-[11px] text-slate-400">Workspaces Cloud</div>
                <div className="text-lg font-extrabold font-mono text-white tabular-nums">
                  {workspaces.length}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {activeRemoteWs
                    ? `Actif : ${activeRemoteWs.tradeName}`
                    : 'Aucune copie Cloud enregistrée'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                <div className="text-[11px] text-slate-400">Documents synchronisés</div>
                <div className="text-xs font-mono text-slate-200 tabular-nums pt-0.5">
                  {remoteCounts
                    ? `${remoteCounts.boutiques} sites · ${remoteCounts.products} produits · ${remoteCounts.sales} ventes · ${remoteCounts.expenses} dépenses`
                    : 'Cliquez sur Synchroniser'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="text-xs text-slate-400 flex items-center gap-2">
                <Cloud className="w-4 h-4 text-emerald-400" />
                <span>
                  Les règles Firestore isolent strictement vos collections par identifiant propriétaire.
                </span>
              </div>

              <button
                type="button"
                disabled={isSyncing}
                onClick={handleSyncToFirestore}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors disabled:opacity-50"
              >
                {isSyncing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Synchronisation...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>Synchroniser vers Cloud Firestore</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
