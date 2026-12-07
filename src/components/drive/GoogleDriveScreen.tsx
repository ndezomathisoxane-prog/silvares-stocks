import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CloudUpload,
  Download,
  Edit2,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  DriveAuthExpiredError,
  DriveFileItem,
  createDriveFolder,
  downloadDriveFileText,
  getCurrentGoogleUser,
  getDriveAccessToken,
  googleDriveSignIn,
  googleDriveSignOut,
  initDriveAuth,
  listDriveFiles,
  renameDriveFile,
  trashDriveFile,
  uploadDriveFile,
} from '../../services/googleDriveService';
import { GoogleSignInButton } from './GoogleSignInButton';
import { extractFirebaseErrorCode } from '../../services/firebase';
import { FirebaseAuthErrorBanner } from '../auth/FirebaseAuthErrorBanner';

type MimeFilter = 'all' | 'folders' | 'json' | 'spreadsheets' | 'documents';

interface BreadcrumbItem {
  id: string;
  name: string;
}

type PendingMutation =
  | { kind: 'trash'; file: DriveFileItem }
  | { kind: 'rename'; file: DriveFileItem; newName: string }
  | { kind: 'overwrite_backup'; existingFile: DriveFileItem; payload: string }
  | { kind: 'restore_backup'; file: DriveFileItem; content: string };

const FOLDER_MIME = 'application/vnd.google-apps.folder';

function formatBytes(sizeStr?: string): string {
  if (!sizeStr) return '—';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function formatDateFr(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[;"\n\r,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(';'),
    ...rows.map((r) => r.map(escapeCsvCell).join(';')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export const GoogleDriveScreen: React.FC = () => {
  const {
    organization,
    boutiques,
    products,
    sales,
    expenses,
    exportOrganizationSnapshot,
    restoreOrganizationSnapshot,
    currentUser,
  } = useApp();

  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getDriveAccessToken());
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(() =>
    getCurrentGoogleUser()
  );
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isWorking, setIsWorking] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [mimeFilter, setMimeFilter] = useState<MimeFilter>('all');
  const [folderStack, setFolderStack] = useState<BreadcrumbItem[]>([
    { id: 'root', name: 'Mon Drive' },
  ]);

  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [renameTarget, setRenameTarget] = useState<DriveFileItem | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [previewFile, setPreviewFile] = useState<{
    file: DriveFileItem;
    content: string;
  } | null>(null);

  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);

  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
    errorCode?: string;
  } | null>(null);

  const localUploadRef = useRef<HTMLInputElement | null>(null);

  const currentFolder = folderStack[folderStack.length - 1];

  const showNotice = useCallback(
    (type: 'success' | 'error', text: string, errorCode?: string) => {
      setNotice({ type, text, errorCode });
      if (errorCode === 'auth/unauthorized-domain') return;
      setTimeout(() => {
        setNotice((prev) => (prev?.text === text ? null : prev));
      }, 5000);
    },
    []
  );

  const loadFiles = useCallback(async () => {
    if (!getDriveAccessToken()) {
      setNeedsAuth(true);
      return;
    }

    setIsLoadingFiles(true);
    try {
      const result = await listDriveFiles({
        searchQuery,
        folderId: currentFolder.id,
        mimeFilter,
      });
      setFiles(result);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setNeedsAuth(true);
        setGoogleUser(null);
      }
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Erreur lors du chargement de Google Drive.'
      );
    } finally {
      setIsLoadingFiles(false);
    }
  }, [currentFolder.id, mimeFilter, searchQuery, showNotice]);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(false);
      },
      () => {
        setNeedsAuth(true);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!needsAuth) {
      loadFiles();
    }
  }, [needsAuth, loadFiles]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setNotice(null);
    try {
      const { user } = await googleDriveSignIn();
      setGoogleUser(user);
      setNeedsAuth(false);
      showNotice(
        'success',
        `Compte Google Drive connecté (${user.email || user.displayName || 'utilisateur'}).`
      );
    } catch (err) {
      const errorCode = extractFirebaseErrorCode(err);
      showNotice(
        'error',
        err instanceof Error
          ? err.message
          : 'Échec de connexion à Google Drive. Vérifiez que les fenêtres pop-up sont autorisées.',
        errorCode || undefined
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleDriveSignOut();
    setGoogleUser(null);
    setFiles([]);
    setNeedsAuth(true);
    showNotice('success', 'Compte Google Drive déconnecté.');
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setIsWorking(true);
    try {
      await createDriveFolder(newFolderName.trim(), currentFolder.id);
      setNewFolderName('');
      setShowNewFolderInput(false);
      showNotice('success', 'Dossier créé sur Google Drive.');
      await loadFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) setNeedsAuth(true);
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Impossible de créer le dossier.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const handleBackupOrganizationJson = async () => {
    const slug = organization.tradeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const today = new Date().toISOString().slice(0, 10);
    const filename = `sauvegarde-${slug || 'organisation'}-${today}.json`;
    const snapshot = exportOrganizationSnapshot();
    const jsonContent = JSON.stringify(snapshot, null, 2);

    // Check if an identical backup file already exists in the active folder
    const existing = files.find(
      (f) => f.name.toLowerCase() === filename.toLowerCase() && f.mimeType !== FOLDER_MIME
    );

    if (existing) {
      // Explicit user confirmation required before overwriting existing file
      setPendingMutation({
        kind: 'overwrite_backup',
        existingFile: existing,
        payload: jsonContent,
      });
      return;
    }

    setIsWorking(true);
    try {
      await uploadDriveFile({
        name: filename,
        content: jsonContent,
        mimeType: 'application/json',
        parentId: currentFolder.id,
      });
      showNotice('success', `Sauvegarde « ${filename} » enregistrée sur Google Drive.`);
      await loadFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) setNeedsAuth(true);
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Échec de l’envoi de la sauvegarde.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const handleExportCsv = async (kind: 'stock' | 'sales' | 'expenses') => {
    const today = new Date().toISOString().slice(0, 10);
    let filename = '';
    let csv = '';

    if (kind === 'stock') {
      filename = `export-stocks-${today}.csv`;
      const headers = [
        'SKU',
        'Produit',
        'Catégorie',
        'Prix Achat (XOF)',
        'Prix Vente (XOF)',
        'Stock Total',
        ...boutiques.map((b) => `Stock ${b.code}`),
      ];
      const rows = products.map((p) => {
        const totalQty = p.stocks.reduce((sum, s) => sum + s.quantity, 0);
        return [
          p.sku,
          p.name,
          p.category,
          p.purchasePrice,
          p.sellingPrice,
          totalQty,
          ...boutiques.map(
            (b) => p.stocks.find((s) => s.boutiqueId === b.id)?.quantity ?? 0
          ),
        ];
      });
      csv = buildCsvContent(headers, rows);
    } else if (kind === 'sales') {
      filename = `export-ventes-${today}.csv`;
      const headers = [
        'N° Ticket',
        'Date',
        'Boutique',
        'Vendeur',
        'Client',
        'Paiement',
        'Statut',
        'Total (XOF)',
      ];
      const rows = sales.map((s) => {
        const bName = boutiques.find((b) => b.id === s.boutiqueId)?.name || s.boutiqueId;
        const paymentSummary =
          s.payments.map((p) => p.method).join(' + ') || 'NON_SPECIFIE';
        return [
          s.ticketNumber,
          formatDateFr(s.date),
          bName,
          s.sellerName,
          s.customerName || 'Client comptoir',
          paymentSummary,
          s.status,
          s.total,
        ];
      });
      csv = buildCsvContent(headers, rows);
    } else {
      filename = `export-depenses-${today}.csv`;
      const headers = [
        'Référence',
        'Date',
        'Boutique',
        'Catégorie',
        'Description',
        'Demandeur',
        'Source',
        'Statut',
        'Montant (XOF)',
      ];
      const rows = expenses.map((ex) => {
        const bName = boutiques.find((b) => b.id === ex.boutiqueId)?.name || ex.boutiqueId;
        return [
          ex.reference,
          formatDateFr(ex.date),
          bName,
          ex.category,
          ex.description,
          ex.requestedBy || '—',
          ex.paymentSource || 'CAISSE',
          ex.status,
          ex.amount,
        ];
      });
      csv = buildCsvContent(headers, rows);
    }

    setIsWorking(true);
    try {
      await uploadDriveFile({
        name: filename,
        content: csv,
        mimeType: 'text/csv',
        parentId: currentFolder.id,
      });
      showNotice('success', `Export « ${filename} » envoyé vers Google Drive.`);
      await loadFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) setNeedsAuth(true);
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Erreur lors de l’export CSV vers Drive.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const handleLocalFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsWorking(true);
    try {
      await uploadDriveFile({
        name: file.name,
        content: file,
        mimeType: file.type || 'application/octet-stream',
        parentId: currentFolder.id,
      });
      showNotice('success', `Fichier « ${file.name} » téléversé sur Google Drive.`);
      await loadFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) setNeedsAuth(true);
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Erreur lors du téléversement.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const handleOpenOrPreviewFile = async (file: DriveFileItem) => {
    if (file.mimeType === FOLDER_MIME) {
      setSearchQuery('');
      setFolderStack((prev) => [...prev, { id: file.id, name: file.name }]);
      return;
    }

    const isTextLike =
      file.mimeType === 'application/json' ||
      file.mimeType === 'text/csv' ||
      file.mimeType.startsWith('text/') ||
      /\.(json|csv|txt)$/i.test(file.name);

    if (!isTextLike) {
      showNotice(
        'error',
        'Aperçu direct limité aux fichiers JSON, CSV et texte. Utilisez « Ouvrir sur Drive ».'
      );
      return;
    }

    setIsWorking(true);
    try {
      const content = await downloadDriveFileText(file.id);
      setPreviewFile({ file, content });
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) setNeedsAuth(true);
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Impossible de lire ce fichier.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const executeConfirmedMutation = async () => {
    if (!pendingMutation) return;
    const action = pendingMutation;
    setPendingMutation(null);
    setIsWorking(true);

    try {
      if (action.kind === 'trash') {
        await trashDriveFile(action.file.id);
        showNotice('success', `« ${action.file.name} » déplacé dans la corbeille Google Drive.`);
        await loadFiles();
      } else if (action.kind === 'rename') {
        await renameDriveFile(action.file.id, action.newName);
        setRenameTarget(null);
        showNotice('success', `Fichier renommé en « ${action.newName} ».`);
        await loadFiles();
      } else if (action.kind === 'overwrite_backup') {
        await uploadDriveFile({
          name: action.existingFile.name,
          content: action.payload,
          mimeType: 'application/json',
          existingFileId: action.existingFile.id,
        });
        showNotice(
          'success',
          `Sauvegarde « ${action.existingFile.name} » mise à jour sur Google Drive.`
        );
        await loadFiles();
      } else if (action.kind === 'restore_backup') {
        const parsed = JSON.parse(action.content);
        const res = restoreOrganizationSnapshot(parsed);
        if (!res.ok) {
          showNotice('error', res.error || 'Fichier de sauvegarde incompatible.');
          return;
        }
        setPreviewFile(null);
        showNotice(
          'success',
          `Sauvegarde « ${action.file.name} » restaurée avec succès dans l’application.`
        );
      }
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) setNeedsAuth(true);
      showNotice(
        'error',
        err instanceof Error ? err.message : 'L’opération sur Google Drive a échoué.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const renderFileIcon = (file: DriveFileItem) => {
    if (file.mimeType === FOLDER_MIME) {
      return <Folder className="w-4 h-4 text-amber-400 shrink-0" />;
    }
    if (file.mimeType === 'application/json' || file.name.endsWith('.json')) {
      return <FileJson className="w-4 h-4 text-emerald-400 shrink-0" />;
    }
    if (
      file.mimeType === 'application/vnd.google-apps.spreadsheet' ||
      file.mimeType === 'text/csv' ||
      file.name.endsWith('.csv')
    ) {
      return <FileSpreadsheet className="w-4 h-4 text-cyan-400 shrink-0" />;
    }
    return <FileText className="w-4 h-4 text-slate-400 shrink-0" />;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-emerald-400 shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-white">
              Google Drive &amp; Sauvegardes Cloud
            </h1>
            <p className="text-xs text-slate-400">
              {organization.tradeName} · Opérateur : {currentUser.name}
            </p>
          </div>
        </div>

        {!needsAuth && googleUser && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg">
              {googleUser.photoURL ? (
                <img
                  src={googleUser.photoURL}
                  alt={googleUser.displayName || 'Profil Google'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-emerald-500 text-slate-950 font-bold text-xs flex items-center justify-center">
                  {(googleUser.displayName || googleUser.email || 'G').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="text-xs leading-tight">
                <div className="font-semibold text-white">
                  {googleUser.displayName || 'Compte Google'}
                </div>
                <div className="text-[11px] text-slate-400">{googleUser.email}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignOut}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-xs font-semibold text-slate-300 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 text-amber-400" />
              <span>Déconnecter Google</span>
            </button>
          </div>
        )}
      </div>

      {notice &&
        (notice.type === 'error' &&
        notice.errorCode === 'auth/unauthorized-domain' ? (
          <FirebaseAuthErrorBanner
            message={notice.text}
            errorCode={notice.errorCode}
            onRetry={() => void handleGoogleSignIn()}
            isRetrying={isSigningIn}
          />
        ) : (
          <div
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              notice.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {notice.type === 'success' ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-slate-400 hover:text-white p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

      {/* AUTH REQUIRED VIEW */}
      {needsAuth ? (
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-8 max-w-2xl mx-auto text-center space-y-6">
          <div className="w-14 h-14 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center mx-auto text-emerald-400">
            <CloudUpload className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-extrabold text-white">
              Connectez votre espace Google Drive
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-lg mx-auto">
              Avec votre autorisation, sauvegardez vos données commerciales, exportez vos rapports de stock, ventes et dépenses en CSV, et gérez vos dossiers directement depuis cette interface.
            </p>
          </div>

          <div className="flex justify-center pt-1">
            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              isLoading={isSigningIn}
              label="Se connecter avec Google"
            />
          </div>

          <div className="pt-4 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-left text-xs text-slate-400">
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800/80">
              <div className="font-semibold text-slate-200 mb-0.5">Sauvegardes JSON</div>
              <div>Archivage et restauration complète de votre organisation.</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800/80">
              <div className="font-semibold text-slate-200 mb-0.5">Exports CSV</div>
              <div>Envoi direct de vos stocks, ventes et dépenses vers Drive.</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800/80">
              <div className="font-semibold text-slate-200 mb-0.5">Contrôle total</div>
              <div>Confirmation explicite avant toute modification ou suppression.</div>
            </div>
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Quick Export & Backup Bar */}
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Sauvegardes &amp; Exports vers Google Drive
                </h2>
                <p className="text-xs text-slate-400">
                  Destination active : <span className="text-slate-200 font-medium">{currentFolder.name}</span>
                </p>
              </div>
              {isWorking && (
                <div className="flex items-center gap-2 text-xs text-emerald-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Synchronisation en cours...</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={isWorking}
                onClick={handleBackupOrganizationJson}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors disabled:opacity-50"
              >
                <FileJson className="w-4 h-4" />
                <span>Sauvegarder l&apos;organisation (.json)</span>
              </button>

              <button
                type="button"
                disabled={isWorking}
                onClick={() => handleExportCsv('stock')}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                <span>Exporter Stock (.csv)</span>
              </button>

              <button
                type="button"
                disabled={isWorking}
                onClick={() => handleExportCsv('sales')}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Exporter Ventes (.csv)</span>
              </button>

              <button
                type="button"
                disabled={isWorking}
                onClick={() => handleExportCsv('expenses')}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
                <span>Exporter Dépenses (.csv)</span>
              </button>

              <input
                ref={localUploadRef}
                type="file"
                onChange={handleLocalFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={isWorking}
                onClick={() => localUploadRef.current?.click()}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 ml-auto"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Importer un fichier local</span>
              </button>
            </div>
          </section>

          {/* Drive Browser */}
          <section className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            {/* Toolbar */}
            <div className="p-4 border-b border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Folder Breadcrumb */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {folderStack.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFolderStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
                      }
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 mr-1"
                      title="Dossier parent"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {folderStack.map((crumb, idx) => (
                    <React.Fragment key={crumb.id}>
                      {idx > 0 && <span className="text-slate-600">/</span>}
                      <button
                        type="button"
                        onClick={() =>
                          setFolderStack((prev) => prev.slice(0, idx + 1))
                        }
                        className={`px-2 py-1 rounded-md transition-colors ${
                          idx === folderStack.length - 1
                            ? 'font-bold text-white bg-slate-800'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>

                {/* Browser Actions */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewFolderInput((v) => !v)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-slate-200"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Nouveau dossier</span>
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingFiles}
                    onClick={loadFiles}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-slate-200 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`}
                    />
                    <span>Actualiser</span>
                  </button>
                </div>
              </div>

              {showNewFolderInput && (
                <form
                  onSubmit={handleCreateFolder}
                  className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-950 border border-slate-800"
                >
                  <input
                    type="text"
                    required
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Nom du nouveau dossier (ex: Rapports 2026)"
                    className="flex-1 min-w-[200px] px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={isWorking}
                    className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg"
                  >
                    Créer
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewFolderInput(false)}
                    className="px-3 py-1.5 bg-slate-800 text-slate-300 text-xs rounded-lg"
                  >
                    Annuler
                  </button>
                </form>
              )}

              {/* Search & Filter */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un fichier sur Google Drive..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Tous' },
                      { id: 'folders', label: 'Dossiers' },
                      { id: 'json', label: 'Sauvegardes JSON' },
                      { id: 'spreadsheets', label: 'Tableurs & CSV' },
                      { id: 'documents', label: 'Docs & PDF' },
                    ] as { id: MimeFilter; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMimeFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        mimeFilter === f.id
                          ? 'bg-emerald-500 text-slate-950 font-bold'
                          : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* File Table */}
            <div className="overflow-x-auto">
              {isLoadingFiles ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                  <span>Chargement de vos fichiers Google Drive...</span>
                </div>
              ) : files.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-xs text-slate-400">
                  <p className="font-semibold text-slate-300">
                    Aucun fichier trouvé dans cet emplacement.
                  </p>
                  <p>
                    Utilisez les boutons ci-dessus pour sauvegarder votre organisation ou exporter un fichier CSV.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400">
                      <th className="py-3 px-4 font-semibold">Nom</th>
                      <th className="py-3 px-4 font-semibold">Modifié le</th>
                      <th className="py-3 px-4 font-semibold">Taille</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {files.map((file) => {
                      const isFolder = file.mimeType === FOLDER_MIME;
                      const isRenamingThis = renameTarget?.id === file.id;
                      const isJsonOrCsv =
                        file.mimeType === 'application/json' ||
                        file.mimeType === 'text/csv' ||
                        file.mimeType.startsWith('text/') ||
                        /\.(json|csv|txt)$/i.test(file.name);

                      return (
                        <tr
                          key={file.id}
                          className="hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            {isRenamingThis ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (!renameValue.trim() || renameValue.trim() === file.name) {
                                    setRenameTarget(null);
                                    return;
                                  }
                                  setPendingMutation({
                                    kind: 'rename',
                                    file,
                                    newName: renameValue.trim(),
                                  });
                                }}
                                className="flex items-center gap-2"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={renameValue}
                                  onChange={(e) => setRenameValue(e.target.value)}
                                  className="px-2.5 py-1 bg-slate-950 border border-slate-700 rounded text-xs text-white"
                                />
                                <button
                                  type="submit"
                                  className="px-2.5 py-1 bg-emerald-500 text-slate-950 font-bold rounded text-[11px]"
                                >
                                  OK
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenameTarget(null)}
                                  className="px-2 py-1 bg-slate-800 text-slate-300 rounded text-[11px]"
                                >
                                  Annuler
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleOpenOrPreviewFile(file)}
                                className="flex items-center gap-2.5 text-left font-medium text-white hover:text-emerald-400 transition-colors"
                              >
                                {renderFileIcon(file)}
                                <span className="truncate max-w-[320px]">{file.name}</span>
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                            {formatDateFr(file.modifiedTime)}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                            {isFolder ? 'Dossier' : formatBytes(file.size)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              {isJsonOrCsv && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenOrPreviewFile(file)}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                                  title="Télécharger / Aperçu"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {file.webViewLink && (
                                <a
                                  href={file.webViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                                  title="Ouvrir dans Google Drive"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setRenameTarget(file);
                                  setRenameValue(file.name);
                                }}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                                title="Renommer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => setPendingMutation({ kind: 'trash', file })}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/70 text-slate-400 hover:text-rose-400"
                                title="Déplacer vers la corbeille"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      )}

      {/* PREVIEW & RESTORE MODAL */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  {previewFile.file.name}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Modifié : {formatDateFr(previewFile.file.modifiedTime)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <pre className="flex-1 overflow-auto p-4 bg-slate-950 text-[11px] font-mono text-slate-300 leading-relaxed">
              {previewFile.content.slice(0, 20000)}
              {previewFile.content.length > 20000 ? '\n... (aperçu tronqué)' : ''}
            </pre>

            <div className="px-5 py-3.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {(previewFile.file.mimeType === 'application/json' ||
                  previewFile.file.name.endsWith('.json')) && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingMutation({
                        kind: 'restore_backup',
                        file: previewFile.file,
                        content: previewFile.content,
                      })
                    }
                    className="flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurer cette sauvegarde</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANDATORY CONFIRMATION DIALOG FOR MUTATING / DESTRUCTIVE DRIVE ACTIONS */}
      {pendingMutation && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-white">
              {pendingMutation.kind === 'trash' && 'Déplacer vers la corbeille Google Drive ?'}
              {pendingMutation.kind === 'rename' && 'Renommer sur Google Drive ?'}
              {pendingMutation.kind === 'overwrite_backup' && 'Mettre à jour la sauvegarde existante ?'}
              {pendingMutation.kind === 'restore_backup' && 'Restaurer cette sauvegarde ?'}
            </h3>

            <p className="text-xs text-slate-300 leading-relaxed">
              {pendingMutation.kind === 'trash' && (
                <>
                  Voulez-vous déplacer{' '}
                  <strong className="text-white">« {pendingMutation.file.name} »</strong>{' '}
                  dans la corbeille de votre Google Drive ?
                </>
              )}
              {pendingMutation.kind === 'rename' && (
                <>
                  Voulez-vous renommer{' '}
                  <strong className="text-white">« {pendingMutation.file.name} »</strong> en{' '}
                  <strong className="text-emerald-400">« {pendingMutation.newName} »</strong> sur Google Drive ?
                </>
              )}
              {pendingMutation.kind === 'overwrite_backup' && (
                <>
                  Un fichier nommé{' '}
                  <strong className="text-white">« {pendingMutation.existingFile.name} »</strong>{' '}
                  existe déjà dans ce dossier. Voulez-vous remplacer son contenu par la sauvegarde actuelle ?
                </>
              )}
              {pendingMutation.kind === 'restore_backup' && (
                <>
                  Voulez-vous restaurer les données contenues dans{' '}
                  <strong className="text-white">« {pendingMutation.file.name} »</strong> ? Les produits, ventes, dépenses et boutiques actuels seront remplacés.
                </>
              )}
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingMutation(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={executeConfirmedMutation}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                  pendingMutation.kind === 'trash'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                {pendingMutation.kind === 'trash' ? 'Confirmer la suppression' : 'Confirmer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
