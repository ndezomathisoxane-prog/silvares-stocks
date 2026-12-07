import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  getCurrentAuthHostname,
  getFirebaseAuthorizedDomainsUrl,
  getFirebaseProjectId,
} from '../../services/firebase';

interface FirebaseAuthErrorBannerProps {
  message: string;
  errorCode?: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
}

export const FirebaseAuthErrorBanner: React.FC<FirebaseAuthErrorBannerProps> = ({
  message,
  errorCode,
  onRetry,
  isRetrying = false,
}) => {
  const [copied, setCopied] = useState(false);

  const isUnauthorizedDomain =
    errorCode === 'auth/unauthorized-domain' ||
    message.includes('Authorized domains');

  const hostname = getCurrentAuthHostname();
  const projectId = getFirebaseProjectId();
  const consoleAuthUrl = getFirebaseAuthorizedDomainsUrl();

  const handleCopyDomain = async () => {
    if (!hostname) return;
    try {
      await navigator.clipboard.writeText(hostname);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  if (!isUnauthorizedDomain) {
    return (
      <div
        role="alert"
        className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5"
      >
        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="p-4 rounded-xl bg-amber-950/35 border border-orange-500/45 text-xs text-slate-200 space-y-3 text-left"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-white">
            Domaine non autorisé pour Google Sign-In
          </p>
          <p className="text-slate-300 leading-relaxed">{message}</p>
        </div>
      </div>

      {hostname && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800">
          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider text-slate-400">
              Domaine à autoriser
            </span>
            <code className="text-xs font-mono font-semibold text-orange-300 break-all">
              {hostname}
            </code>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyDomain()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-[11px] transition-colors shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copié</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-orange-400" />
                <span>Copier le domaine</span>
              </>
            )}
          </button>
        </div>
      )}

      <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300 leading-relaxed">
        <li>
          Ouvrez{' '}
          <strong className="text-white">
            Authentication → Settings → Authorized domains
          </strong>
          {projectId ? (
            <>
              {' '}
              (projet <code className="text-orange-300 font-mono">{projectId}</code>)
            </>
          ) : null}
          .
        </li>
        <li>
          Cliquez sur <strong className="text-white">Add domain</strong> et collez{' '}
          <code className="text-orange-300 font-mono">
            {hostname || 'silvares-stocks.ndezomathisoxane.workers.dev'}
          </code>
          .
        </li>
        <li>
          Enregistrez puis cliquez sur <strong className="text-white">Réessayer</strong>{' '}
          ci-dessous.
        </li>
      </ol>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <a
          href={consoleAuthUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold text-[11px] transition-colors"
        >
          <span>Ouvrir Firebase Auth</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>

        {onRetry && (
          <button
            type="button"
            disabled={isRetrying}
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-[11px] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>Réessayer avec Google</span>
          </button>
        )}
      </div>
    </div>
  );
};
