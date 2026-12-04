import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';

export type PaymentProvider = 'saspay' | 'fedapay' | 'notchpay' | 'paystack' | 'stripe';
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
  gatewayConfigured: boolean;
  paymentLinkUrl: string;
  defaultProvider: PaymentProvider;
}

export interface CheckoutResponse {
  ok: boolean;
  mode?: 'live' | 'preview' | 'link';
  reference?: string;
  gatewayTxId?: string;
  provider?: PaymentProvider;
  amount?: number;
  currency?: string;
  checkoutUrl?: string | null;
  message?: string;
  error?: string;
}

export interface VerifyPaymentResponse {
  ok: boolean;
  activated?: boolean;
  error?: string;
}

export interface SubscriptionContextType {
  status: SubscriptionStatus;
  isLoading: boolean;
  isUpgradeModalOpen: boolean;
  limitAlertReason: string | null;
  openUpgradeModal: (reason?: string) => void;
  closeUpgradeModal: () => void;
  refreshStatus: () => Promise<void>;
  canPerformOperation: () => boolean;
  consumeOperation: (operationType: string) => boolean;
  startAnnualCheckout: (payload: {
    provider: PaymentProvider;
    email: string;
    phone?: string;
    customerName?: string;
  }) => Promise<CheckoutResponse>;
  verifyAnnualPayment: (reference: string, externalRef?: string) => Promise<VerifyPaymentResponse>;
}

const DEFAULT_FREE_LIMIT = 50;
const DEFAULT_ANNUAL_PRICE = 25000;
const DEFAULT_PAYMENT_LINK = 'https://link.saspay.me/tgca56tziak';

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
    gatewayConfigured: false,
    paymentLinkUrl: DEFAULT_PAYMENT_LINK,
    defaultProvider: 'saspay',
  };
}

function getCacheKey(workspaceId: string): string {
  return `silvares_sub_cache_${workspaceId}`;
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

const SubscriptionContext = createContext<SubscriptionContextType | null>(null);

export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, organisation, isAuthenticated } = useAuth();
  const workspaceId = organisation?.id || 'default';

  const [status, setStatus] = useState<SubscriptionStatus>(() => readCachedStatus(workspaceId));
  const [isLoading, setIsLoading] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [limitAlertReason, setLimitAlertReason] = useState<string | null>(null);

  const applyServerStatus = useCallback((next: SubscriptionStatus) => {
    setStatus(next);
    writeCachedStatus(next);
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!isAuthenticated || !token || !organisation?.id) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/subscription/status', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) return;
      const data = (await res.json()) as SubscriptionStatus;
      if (data && typeof data.operationsUsed === 'number') {
        applyServerStatus(data);
      }
    } catch {
      // Keep cached state if backend is momentarily unreachable
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, token, organisation?.id, applyServerStatus]);

  useEffect(() => {
    setStatus(readCachedStatus(workspaceId));
    if (isAuthenticated && token && organisation?.id) {
      void refreshStatus();
    }
  }, [workspaceId, isAuthenticated, token, organisation?.id, refreshStatus]);

  const openUpgradeModal = useCallback((reason?: string) => {
    setLimitAlertReason(reason || null);
    setIsUpgradeModalOpen(true);
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setIsUpgradeModalOpen(false);
    setLimitAlertReason(null);
  }, []);

  const isAnnualActive =
    status.plan === 'ANNUAL_PRO' &&
    (!status.expiresAt || new Date(status.expiresAt).getTime() > Date.now());

  const canPerformOperation = useCallback((): boolean => {
    if (isAnnualActive) return true;
    return status.operationsUsed < status.freeLimit;
  }, [isAnnualActive, status.operationsUsed, status.freeLimit]);

  const consumeOperation = useCallback(
    (operationType: string): boolean => {
      if (!isAnnualActive && status.operationsUsed >= status.freeLimit) {
        openUpgradeModal(
          `Vous avez atteint le plafond de ${status.freeLimit} opérations gratuites. Activez l’abonnement annuel (${status.annualPrice.toLocaleString('fr-FR')} FCFA/an) pour continuer sans limite.`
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
                  `Quota de ${status.freeLimit} opérations gratuites atteint. Passez à l’abonnement annuel.`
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
    const buildSaspayFallback = (): CheckoutResponse => ({
      ok: true,
      mode: 'link',
      reference: `SUB-LOCAL-${Date.now()}`,
      provider: 'saspay',
      amount: status.annualPrice,
      currency: status.currency,
      checkoutUrl: status.paymentLinkUrl || DEFAULT_PAYMENT_LINK,
      message:
        'Réglez 25 000 FCFA sur SasPay via le bouton ci-dessous, puis saisissez votre référence de transaction SasPay pour activer l’abonnement.',
    });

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
        body: JSON.stringify(payload),
      });

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson
        ? ((await res.json().catch(() => ({}))) as CheckoutResponse & { error?: string })
        : ({} as CheckoutResponse & { error?: string });

      if (!res.ok) {
        if (payload.provider === 'saspay' && (!isJson || res.status === 404 || res.status >= 500)) {
          return buildSaspayFallback();
        }
        return {
          ok: false,
          error: data.error || 'Impossible d’initialiser le paiement.',
        };
      }

      if (!isJson || !data.reference) {
        if (payload.provider === 'saspay') {
          return buildSaspayFallback();
        }
        return {
          ok: false,
          error: 'Réponse invalide du serveur de paiement.',
        };
      }

      return {
        ...data,
        ok: true,
      };
    } catch {
      if (payload.provider === 'saspay') {
        return buildSaspayFallback();
      }
      return {
        ok: false,
        error: 'Erreur réseau lors de l’initialisation du paiement.',
      };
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
          error: data.error || 'Paiement non encore confirmé.',
        };
      }
      if (data.status) {
        applyServerStatus(data.status);
      }
      return { ok: true, activated: true };
    } catch {
      if (externalRef) {
        return activateLocallyForSaspayLink();
      }
      return {
        ok: false,
        error: 'Erreur réseau lors de la vérification du paiement.',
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
        openUpgradeModal,
        closeUpgradeModal,
        refreshStatus,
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
