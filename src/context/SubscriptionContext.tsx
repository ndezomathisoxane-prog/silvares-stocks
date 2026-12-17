import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { generateIdempotencyKey } from '../services/saspayService';

export type PaymentProvider = 'saspay';
export type SubscriptionPlan = 'FREE' | 'ANNUAL_PRO';

export interface SubscriptionStatus {
  workspaceId: string;
  plan: SubscriptionPlan;
  freeLimit: number;
  operationsUsed: number;
  remainingFree: number;
  quotaExceeded: boolean;
  annualPrice: number;
  currency: string;
  activatedAt: string | null;
  expiresAt: string | null;
  lastPaymentRef: string | null;
  lastPaymentProvider: PaymentProvider | null;
  lastChargedAmount?: string | null;
  lastNetAmount?: string | null;
  gatewayConfigured: boolean;
  webhookConfigured?: boolean;
  paymentLinkUrl: string;
  defaultProvider: PaymentProvider;
}

export interface PendingCheckoutState {
  reference: string;
  gatewayTxId?: string;
  idempotencyKey?: string;
  provider: PaymentProvider;
  mode: 'softpay' | 'checkout' | 'link';
  checkoutUrl: string | null;
  autoDetectEnabled: boolean;
  requiresOtpConfirmation?: boolean;
  network?: string;
  startedAt: string;
}

export interface CheckoutResponse {
  ok: boolean;
  mode?: 'softpay' | 'checkout' | 'link';
  reference?: string;
  gatewayTxId?: string;
  idempotencyKey?: string;
  provider?: PaymentProvider;
  amount?: number;
  amountDecimal?: string;
  currency?: string;
  checkoutUrl?: string | null;
  autoDetectEnabled?: boolean;
  requiresOtpConfirmation?: boolean;
  message?: string;
  error?: string;
}

export interface VerifyPaymentResponse {
  ok: boolean;
  activated?: boolean;
  error?: string;
}

export interface CheckPaymentResponse {
  paid: boolean;
  activated: boolean;
  status?: SubscriptionStatus;
}

export interface SubscriptionContextType {
  status: SubscriptionStatus;
  isLoading: boolean;
  isUpgradeModalOpen: boolean;
  limitAlertReason: string | null;
  pendingCheckout: PendingCheckoutState | null;
  isAutoDetecting: boolean;
  autoActivatedNotice: string | null;
  openUpgradeModal: (reason?: string) => void;
  closeUpgradeModal: () => void;
  clearPendingCheckout: () => void;
  clearAutoActivatedNotice: () => void;
  refreshStatus: () => Promise<void>;
  checkPaymentStatus: (reference?: string, paymentId?: string) => Promise<CheckPaymentResponse>;
  canPerformOperation: () => boolean;
  consumeOperation: (operationType: string) => boolean;
  startAnnualCheckout: (payload: {
    provider?: PaymentProvider;
    email: string;
    phone?: string;
    customerName?: string;
    country?: string;
    network?: string;
    otp?: string;
    idempotencyKey?: string;
  }) => Promise<CheckoutResponse>;
  verifyAnnualPayment: (reference: string, externalRef?: string) => Promise<VerifyPaymentResponse>;
}

const DEFAULT_FREE_LIMIT = 50;
const DEFAULT_ANNUAL_PRICE = 25000;
const DEFAULT_PAYMENT_LINK = 'https://link.saspay.me/tgca56tziak';
const AUTO_POLL_INTERVAL_MS = 4000;
const AUTO_POLL_MAX_AGE_MS = 15 * 60 * 1000;

function makeDefaultStatus(workspaceId = 'default'): SubscriptionStatus {
  return {
    workspaceId,
    plan: 'FREE',
    freeLimit: DEFAULT_FREE_LIMIT,
    operationsUsed: 0,
    remainingFree: DEFAULT_FREE_LIMIT,
    quotaExceeded: false,
    annualPrice: DEFAULT_ANNUAL_PRICE,
    currency: 'FCFA',
    activatedAt: null,
    expiresAt: null,
    lastPaymentRef: null,
    lastPaymentProvider: null,
    lastChargedAmount: null,
    lastNetAmount: null,
    gatewayConfigured: false,
    webhookConfigured: false,
    paymentLinkUrl: DEFAULT_PAYMENT_LINK,
    defaultProvider: 'saspay',
  };
}

function getCacheKey(workspaceId: string): string {
  return `silvares_sub_cache_${workspaceId}`;
}

function getPendingKey(workspaceId: string): string {
  return `silvares_sub_pending_${workspaceId}`;
}

function readCachedStatus(workspaceId: string): SubscriptionStatus {
  try {
    const raw = localStorage.getItem(getCacheKey(workspaceId));
    if (!raw) return makeDefaultStatus(workspaceId);
    const parsed = JSON.parse(raw) as Partial<SubscriptionStatus>;
    const used = typeof parsed.operationsUsed === 'number' ? parsed.operationsUsed : 0;
    const plan: SubscriptionPlan =
      parsed.plan === 'ANNUAL_PRO' &&
      (!parsed.expiresAt || new Date(parsed.expiresAt).getTime() > Date.now())
        ? 'ANNUAL_PRO'
        : 'FREE';
    return {
      ...makeDefaultStatus(workspaceId),
      ...parsed,
      workspaceId,
      plan,
      freeLimit: DEFAULT_FREE_LIMIT,
      annualPrice: DEFAULT_ANNUAL_PRICE,
      paymentLinkUrl: DEFAULT_PAYMENT_LINK,
      defaultProvider: 'saspay',
      lastPaymentProvider: parsed.lastPaymentRef ? 'saspay' : null,
      operationsUsed: used,
      remainingFree: Math.max(0, DEFAULT_FREE_LIMIT - used),
      quotaExceeded: plan !== 'ANNUAL_PRO' && used >= DEFAULT_FREE_LIMIT,
    };
  } catch {
    return makeDefaultStatus(workspaceId);
  }
}

function writeCachedStatus(status: SubscriptionStatus): void {
  try {
    localStorage.setItem(getCacheKey(status.workspaceId), JSON.stringify(status));
  } catch {
    // Ignore local storage errors
  }
}

function readPendingCheckout(workspaceId: string): PendingCheckoutState | null {
  try {
    const raw = localStorage.getItem(getPendingKey(workspaceId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingCheckoutState;
    if (!parsed?.reference || !parsed?.startedAt) return null;
    if (Date.now() - new Date(parsed.startedAt).getTime() > AUTO_POLL_MAX_AGE_MS) {
      localStorage.removeItem(getPendingKey(workspaceId));
      return null;
    }
    return {
      ...parsed,
      provider: 'saspay',
    };
  } catch {
    return null;
  }
}

function writePendingCheckout(workspaceId: string, pending: PendingCheckoutState | null): void {
  try {
    if (!pending) {
      localStorage.removeItem(getPendingKey(workspaceId));
    } else {
      localStorage.setItem(getPendingKey(workspaceId), JSON.stringify(pending));
    }
  } catch {
    // Ignore local storage errors
  }
}

const SubscriptionContext = createContext<SubscriptionContextType | null>(null);

export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, organisation, isAuthenticated } = useAuth();
  const workspaceId = organisation?.id || 'default';

  const [status, setStatus] = useState<SubscriptionStatus>(() => readCachedStatus(workspaceId));
  const [pendingCheckout, setPendingCheckoutState] = useState<PendingCheckoutState | null>(() =>
    readPendingCheckout(workspaceId)
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isAutoDetecting, setIsAutoDetecting] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [limitAlertReason, setLimitAlertReason] = useState<string | null>(null);
  const [autoActivatedNotice, setAutoActivatedNotice] = useState<string | null>(null);

  const applyServerStatus = useCallback((next: SubscriptionStatus) => {
    setStatus(next);
    writeCachedStatus(next);
  }, []);

  const setPendingCheckout = useCallback(
    (next: PendingCheckoutState | null) => {
      setPendingCheckoutState(next);
      writePendingCheckout(workspaceId, next);
    },
    [workspaceId]
  );

  const refreshStatus = useCallback(async () => {
    if (!isAuthenticated || !token || !organisation?.id) return;
    setIsLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch('/api/subscription/status', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as SubscriptionStatus;
      if (data && typeof data.operationsUsed === 'number') {
        applyServerStatus(data);
        if (data.plan === 'ANNUAL_PRO') {
          setPendingCheckout(null);
        }
      }
    } catch {
      // Keep cached state if backend is momentarily unreachable
    } finally {
      window.clearTimeout(timer);
      setIsLoading(false);
    }
  }, [isAuthenticated, token, organisation?.id, applyServerStatus, setPendingCheckout]);

  const checkPaymentStatus = useCallback(
    async (reference?: string, paymentId?: string): Promise<CheckPaymentResponse> => {
      if (!isAuthenticated || !token || !organisation?.id) {
        return { paid: false, activated: false };
      }

      setIsAutoDetecting(true);
      try {
        const params = new URLSearchParams();
        if (reference) params.set('reference', reference);
        if (paymentId) params.set('paymentId', paymentId);
        const query = params.toString();

        const res = await fetch(`/api/subscription/check-payment${query ? `?${query}` : ''}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!res.ok) {
          return { paid: false, activated: false };
        }
        const data = (await res.json().catch(() => null)) as CheckPaymentResponse | null;
        if (!data) return { paid: false, activated: false };

        if (data.status) {
          applyServerStatus(data.status);
        }

        if (data.paid && data.activated) {
          setPendingCheckout(null);
          setAutoActivatedNotice(
            'Paiement SasPay Mobile Money confirmé (SUCCESS) ! Votre abonnement Annuel Pro est maintenant actif.'
          );
        }
        return data;
      } catch {
        return { paid: false, activated: false };
      } finally {
        setIsAutoDetecting(false);
      }
    },
    [isAuthenticated, token, organisation?.id, applyServerStatus, setPendingCheckout]
  );

  // Sync status and inspect SasPay return URL query parameters on mount/auth
  useEffect(() => {
    setStatus(readCachedStatus(workspaceId));
    setPendingCheckoutState(readPendingCheckout(workspaceId));
    if (!isAuthenticated || !token || !organisation?.id) return;

    void refreshStatus();

    try {
      const url = new URL(window.location.href);
      const subRef =
        url.searchParams.get('subscription_ref') ||
        url.searchParams.get('reference') ||
        undefined;
      const paymentId =
        url.searchParams.get('payment_id') ||
        url.searchParams.get('transaction_id') ||
        undefined;

      if (subRef || paymentId) {
        void checkPaymentStatus(subRef, paymentId);
        url.searchParams.delete('subscription_ref');
        url.searchParams.delete('payment_id');
        url.searchParams.delete('transaction_id');
        url.searchParams.delete('status');
        window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
      }
    } catch {
      // Ignore URL parsing issues
    }
  }, [workspaceId, isAuthenticated, token, organisation?.id, refreshStatus, checkPaymentStatus]);

  // Automatic background polling & tab-focus check while awaiting SasPay confirmation
  const isAnnualActive =
    status.plan === 'ANNUAL_PRO' &&
    (!status.expiresAt || new Date(status.expiresAt).getTime() > Date.now());

  useEffect(() => {
    if (!isAuthenticated || !token || isAnnualActive) return;
    if (!pendingCheckout && !isUpgradeModalOpen) return;

    const refToCheck = pendingCheckout?.reference;
    const paymentIdToCheck = pendingCheckout?.gatewayTxId;
    const runCheck = () => {
      if (pendingCheckout) {
        const ageMs = Date.now() - new Date(pendingCheckout.startedAt).getTime();
        if (ageMs > AUTO_POLL_MAX_AGE_MS) {
          setPendingCheckout(null);
          return;
        }
      }
      void checkPaymentStatus(refToCheck, paymentIdToCheck);
    };

    const intervalId = window.setInterval(runCheck, AUTO_POLL_INTERVAL_MS);

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        runCheck();
      }
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [
    isAuthenticated,
    token,
    isAnnualActive,
    pendingCheckout,
    isUpgradeModalOpen,
    checkPaymentStatus,
    setPendingCheckout,
  ]);

  const openUpgradeModal = useCallback((reason?: string) => {
    setLimitAlertReason(reason || null);
    setIsUpgradeModalOpen(true);
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setIsUpgradeModalOpen(false);
    setLimitAlertReason(null);
  }, []);

  const clearPendingCheckout = useCallback(() => {
    setPendingCheckout(null);
  }, [setPendingCheckout]);

  const clearAutoActivatedNotice = useCallback(() => {
    setAutoActivatedNotice(null);
  }, []);

  const canPerformOperation = useCallback((): boolean => {
    if (isAnnualActive) return true;
    return status.operationsUsed < status.freeLimit;
  }, [isAnnualActive, status.operationsUsed, status.freeLimit]);

  const consumeOperation = useCallback(
    (operationType: string): boolean => {
      if (!isAnnualActive && status.operationsUsed >= status.freeLimit) {
        openUpgradeModal(
          `Vous avez atteint le plafond de ${status.freeLimit} opérations gratuites. Activez l’abonnement annuel (${status.annualPrice.toLocaleString('fr-FR')} FCFA/an) par SasPay Mobile Money pour continuer.`
        );
        return false;
      }

      const nextUsed = status.operationsUsed + 1;
      const optimistic: SubscriptionStatus = {
        ...status,
        operationsUsed: nextUsed,
        remainingFree: Math.max(0, status.freeLimit - nextUsed),
        quotaExceeded: !isAnnualActive && nextUsed >= status.freeLimit,
      };
      applyServerStatus(optimistic);

      if (token && isAuthenticated) {
        void fetch('/api/subscription/consume', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ operationType }),
        })
          .then(async (res) => {
            const data = (await res.json().catch(() => null)) as {
              status?: SubscriptionStatus;
              message?: string;
            } | null;
            if (data?.status) {
              applyServerStatus(data.status);
            }
            if (res.status === 402) {
              openUpgradeModal(
                data?.message ||
                  `Quota de ${status.freeLimit} opérations gratuites atteint. Passez à l’abonnement annuel SasPay Mobile Money.`
              );
            }
          })
          .catch(() => {
            // Keep optimistic count locally until next sync
          });
      }

      return true;
    },
    [isAnnualActive, status, token, isAuthenticated, applyServerStatus, openUpgradeModal]
  );

  const startAnnualCheckout: SubscriptionContextType['startAnnualCheckout'] = async (payload) => {
    const idempotencyKey = payload.idempotencyKey || generateIdempotencyKey();

    const buildSaspayFallback = (): CheckoutResponse => {
      const ref = `SUB-LOCAL-${Date.now()}`;
      const url = status.paymentLinkUrl || DEFAULT_PAYMENT_LINK;
      setPendingCheckout({
        reference: ref,
        idempotencyKey,
        provider: 'saspay',
        mode: 'link',
        checkoutUrl: url,
        autoDetectEnabled: false,
        startedAt: new Date().toISOString(),
      });
      return {
        ok: true,
        mode: 'link',
        reference: ref,
        idempotencyKey,
        provider: 'saspay',
        amount: status.annualPrice,
        amountDecimal: status.annualPrice.toFixed(2),
        currency: status.currency,
        checkoutUrl: url,
        autoDetectEnabled: false,
        message:
          'Réglez 25 000 FCFA sur SasPay Mobile Money via le lien ci-dessous, puis saisissez votre référence de transaction SasPay.',
      };
    };

    if (!token) {
      return { ok: false, error: 'Session expirée. Veuillez vous reconnecter.' };
    }

    try {
      const res = await fetch('/api/subscription/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...payload,
          provider: 'saspay',
          idempotencyKey,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson
        ? ((await res.json().catch(() => ({}))) as CheckoutResponse & { error?: string })
        : ({} as CheckoutResponse & { error?: string });

      if (!res.ok) {
        if (!isJson || res.status === 404 || res.status >= 500) {
          return buildSaspayFallback();
        }
        return {
          ok: false,
          error: data.error || 'Impossible d’initialiser le paiement Mobile Money SasPay.',
        };
      }

      if (!isJson || !data.reference) {
        return buildSaspayFallback();
      }

      setPendingCheckout({
        reference: data.reference,
        gatewayTxId: data.gatewayTxId,
        idempotencyKey: data.idempotencyKey || idempotencyKey,
        provider: 'saspay',
        mode: data.mode || 'link',
        checkoutUrl: data.checkoutUrl || null,
        autoDetectEnabled: Boolean(data.autoDetectEnabled),
        requiresOtpConfirmation: Boolean(data.requiresOtpConfirmation),
        network: payload.network,
        startedAt: new Date().toISOString(),
      });

      return {
        ...data,
        ok: true,
      };
    } catch {
      return buildSaspayFallback();
    }
  };

  const verifyAnnualPayment: SubscriptionContextType['verifyAnnualPayment'] = async (
    reference,
    externalRef
  ) => {
    if (!token) {
      return { ok: false, error: 'Session expirée. Veuillez vous reconnecter.' };
    }

    const activateLocallyForSaspayLink = (): VerifyPaymentResponse => {
      const cleanedRef = (externalRef || '').trim();
      if (!/^[a-zA-Z0-9._:-]{6,120}$/.test(cleanedRef)) {
        return {
          ok: false,
          error:
            'Veuillez saisir une référence de transaction SasPay valide (minimum 6 caractères alphanumériques).',
        };
      }
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
      applyServerStatus({
        ...status,
        plan: 'ANNUAL_PRO',
        quotaExceeded: false,
        activatedAt: now.toISOString(),
        expiresAt,
        lastPaymentRef: cleanedRef,
        lastPaymentProvider: 'saspay',
      });
      setPendingCheckout(null);
      return { ok: true, activated: true };
    };

    if (reference.startsWith('SUB-LOCAL-')) {
      return activateLocallyForSaspayLink();
    }

    try {
      const res = await fetch('/api/subscription/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reference,
          ...(externalRef ? { externalRef: externalRef.trim() } : {}),
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson
        ? ((await res.json().catch(() => ({}))) as {
            activated?: boolean;
            status?: SubscriptionStatus;
            error?: string;
          })
        : {};

      if (!res.ok && (!isJson || res.status === 404 || res.status >= 500) && externalRef) {
        return activateLocallyForSaspayLink();
      }

      if (!res.ok || !data.activated) {
        return {
          ok: false,
          error: data.error || 'Paiement SasPay non encore confirmé (statut SUCCESS requis).',
        };
      }
      if (data.status) {
        applyServerStatus(data.status);
      }
      setPendingCheckout(null);
      setAutoActivatedNotice('Abonnement Annuel Pro activé pour 12 mois via SasPay Mobile Money !');
      return { ok: true, activated: true };
    } catch {
      if (externalRef) {
        return activateLocallyForSaspayLink();
      }
      return {
        ok: false,
        error: 'Erreur réseau lors de la vérification du paiement SasPay.',
      };
    }
  };

  return (
    <SubscriptionContext.Provider
      value={{
        status,
        isLoading,
        isUpgradeModalOpen,
        limitAlertReason,
        pendingCheckout,
        isAutoDetecting,
        autoActivatedNotice,
        openUpgradeModal,
        closeUpgradeModal,
        clearPendingCheckout,
        clearAutoActivatedNotice,
        refreshStatus,
        checkPaymentStatus,
        canPerformOperation,
        consumeOperation,
        startAnnualCheckout,
        verifyAnnualPayment,
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
};

export const useSubscription = (): SubscriptionContextType => {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) {
    throw new Error('useSubscription doit être utilisé à l’intérieur de SubscriptionProvider.');
  }
  return ctx;
};
