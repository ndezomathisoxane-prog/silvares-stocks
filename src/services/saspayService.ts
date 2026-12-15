export interface SaspayCountryOption {
  code: string;
  name: string;
  currency: string;
}

export interface SaspayMobileMoneyNetwork {
  code: string;
  name: string;
  country: string;
  currency: string;
  otpRequired: boolean;
}

export interface SaspayConfigResponse {
  provider: 'saspay';
  channelType: 'mobile_money_only';
  apiConfigured: boolean;
  webhookConfigured: boolean;
  isTestMode: boolean;
  liveCatalogLoaded: boolean;
  countries: SaspayCountryOption[];
  networks: SaspayMobileMoneyNetwork[];
  paymentLinkUrl: string;
}

export interface SaspaySoftpayResult {
  ok: boolean;
  paymentId?: string;
  reference?: string;
  idempotencyKey?: string;
  status?: 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';
  checkoutUrl?: string | null;
  charged?: string | null;
  netAmount?: string | null;
  currency?: string;
  requiresOtpConfirmation?: boolean;
  message?: string;
  error?: string;
  code?: string;
}

export interface SaspayVerifyResult {
  verified: boolean;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';
  paymentId: string;
  charged?: string | null;
  netAmount?: string | null;
  currency?: string;
  delivered?: boolean;
  alreadyDelivered?: boolean;
  error?: string;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function fetchSaspayConfig(token: string): Promise<SaspayConfigResponse | null> {
  try {
    const res = await fetch('/api/saspay/config', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as SaspayConfigResponse;
  } catch {
    return null;
  }
}

export async function initiateSaspaySoftpay(
  token: string,
  payload: {
    scope: 'subscription' | 'pos';
    amount: number;
    currency: string;
    country: string;
    network: string;
    phone: string;
    email?: string;
    customerName?: string;
    description?: string;
    otp?: string;
    idempotencyKey?: string;
    reference?: string;
  }
): Promise<SaspaySoftpayResult> {
  try {
    const res = await fetch('/api/saspay/payments/softpay', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        scope: payload.scope,
        amount: payload.amount,
        currency: payload.currency,
        country: payload.country,
        network: payload.network,
        description: payload.description,
        otp: payload.otp,
        idempotencyKey: payload.idempotencyKey || generateIdempotencyKey(),
        reference: payload.reference,
        customer: {
          phone: payload.phone,
          email: payload.email,
          name: payload.customerName,
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as SaspaySoftpayResult;
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || 'Impossible d’initier le paiement Mobile Money SasPay.',
        code: data.code,
      };
    }
    return { ...data, ok: true };
  } catch {
    return {
      ok: false,
      error: 'Erreur réseau lors de l’appel SasPay Mobile Money.',
    };
  }
}

export async function confirmSaspayOtp(
  token: string,
  paymentId: string,
  otp: string
): Promise<{ ok: boolean; status?: string; message?: string; error?: string }> {
  try {
    const res = await fetch(`/api/saspay/payments/${encodeURIComponent(paymentId)}/confirm-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ otp }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Code OTP invalide.' };
    }
    return { ok: true, status: data.status, message: data.message };
  } catch {
    return { ok: false, error: 'Erreur réseau lors de la confirmation OTP.' };
  }
}

export async function retrySaspayPayment(
  token: string,
  paymentId: string,
  idempotencyKey?: string
): Promise<SaspaySoftpayResult> {
  try {
    const res = await fetch(`/api/saspay/payments/${encodeURIComponent(paymentId)}/retry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ idempotencyKey }),
    });
    const data = (await res.json().catch(() => ({}))) as SaspaySoftpayResult;
    if (!res.ok) {
      return { ok: false, error: data.error || 'Impossible de relancer le paiement SasPay.' };
    }
    return { ...data, ok: true };
  } catch {
    return { ok: false, error: 'Erreur réseau lors de la relance SasPay.' };
  }
}

export async function verifySaspayPayment(
  token: string,
  paymentId: string
): Promise<SaspayVerifyResult> {
  try {
    const res = await fetch(`/api/saspay/payments/${encodeURIComponent(paymentId)}/verify`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as SaspayVerifyResult;
    if (!res.ok) {
      return {
        verified: false,
        status: data.status || 'PENDING',
        paymentId,
        error: data.error || 'Paiement SasPay non encore confirmé.',
      };
    }
    return data;
  } catch {
    return {
      verified: false,
      status: 'PENDING',
      paymentId,
      error: 'Erreur réseau lors de la vérification SasPay.',
    };
  }
}
