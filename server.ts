import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const HOST = '0.0.0.0';
const FREE_OPERATIONS_LIMIT = 50;
const ANNUAL_PRICE_AMOUNT = 25000;
const WORKSPACE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const TX_REFERENCE_REGEX = /^[a-zA-Z0-9._:-]{4,160}$/;

type PaymentProvider = 'saspay' | 'fedapay' | 'notchpay' | 'paystack' | 'stripe';
type SubscriptionPlan = 'FREE' | 'ANNUAL_PRO';

const DEFAULT_SASPAY_LINK = 'https://link.saspay.me/tgca56tziak';

interface SubscriptionRecord {
  workspaceId: string;
  plan: SubscriptionPlan;
  operationsUsed: number;
  activatedAt: string | null;
  expiresAt: string | null;
  lastPaymentRef: string | null;
  lastPaymentProvider: PaymentProvider | null;
  activatedByEmail: string | null;
  updatedAt: string;
}

interface PendingCheckoutRecord {
  reference: string;
  gatewayTxId: string;
  workspaceId: string;
  provider: PaymentProvider;
  mode: 'live' | 'preview' | 'link';
  amount: number;
  currency: string;
  customerEmail?: string;
  customerPhone?: string;
  createdAt: string;
}

interface VerifiedSession {
  userId: string;
  email: string;
  name: string;
  role: string;
  workspaceId: string;
}

interface AuthenticatedRequest extends Request {
  session?: VerifiedSession;
}

const VALID_PROVIDERS = new Set<PaymentProvider>([
  'saspay',
  'fedapay',
  'notchpay',
  'paystack',
  'stripe',
]);

function normalizeProvider(raw?: string | null): PaymentProvider {
  const cleaned = (raw || '').trim().toLowerCase() as PaymentProvider;
  if (VALID_PROVIDERS.has(cleaned)) {
    return cleaned;
  }
  return 'saspay';
}

function getPaymentLinkUrl(): string {
  const raw = (process.env.PAYMENT_LINK_URL || DEFAULT_SASPAY_LINK).trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && parsed.hostname === 'link.saspay.me') {
      return parsed.toString();
    }
  } catch {
    // Fallback to fixed SasPay URL
  }
  return DEFAULT_SASPAY_LINK;
}

function getPaymentSecretKey(): string {
  return (process.env.PAYMENT_SECRET_KEY || '').trim();
}

function getSaspayWebhookSecret(): string {
  return (process.env.SASPAY_WEBHOOK_SECRET || '').trim();
}

function getSaspayApiBase(secretKey: string): string {
  return secretKey.startsWith('sk_test_')
    ? 'https://sandbox-api.saspay.me/api/v1'
    : 'https://api.saspay.me/api/v1';
}

function getSafeCallbackUrl(): string | undefined {
  const raw = (process.env.APP_URL || '').trim();
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

// Fixed server-side persistence file (never interpolated with user input)
const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'subscriptions.json');

const subscriptionStore = new Map<string, SubscriptionRecord>();
const pendingCheckouts = new Map<string, PendingCheckoutRecord>();
const consumedTxIds = new Set<string>();

function loadPersistedSubscriptions(): void {
  try {
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      subscriptions?: Record<string, SubscriptionRecord>;
      checkouts?: Record<string, PendingCheckoutRecord>;
      consumedTxIds?: string[];
    };
    if (parsed.subscriptions && typeof parsed.subscriptions === 'object') {
      for (const [key, val] of Object.entries(parsed.subscriptions)) {
        if (WORKSPACE_ID_REGEX.test(key) && val && typeof val.operationsUsed === 'number') {
          subscriptionStore.set(key, val);
        }
      }
    }
    if (parsed.checkouts && typeof parsed.checkouts === 'object') {
      for (const [key, val] of Object.entries(parsed.checkouts)) {
        if (TX_REFERENCE_REGEX.test(key) && val && WORKSPACE_ID_REGEX.test(val.workspaceId)) {
          pendingCheckouts.set(key, val);
        }
      }
    }
    if (Array.isArray(parsed.consumedTxIds)) {
      for (const txId of parsed.consumedTxIds) {
        if (typeof txId === 'string' && TX_REFERENCE_REGEX.test(txId)) {
          consumedTxIds.add(txId);
        }
      }
    }
  } catch {
    // Start fresh if store is unreadable
  }
}

function persistSubscriptions(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const payload = {
      subscriptions: Object.fromEntries(subscriptionStore.entries()),
      checkouts: Object.fromEntries(pendingCheckouts.entries()),
      consumedTxIds: Array.from(consumedTxIds.values()),
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Non-fatal persistence fallback
  }
}

loadPersistedSubscriptions();

function getOrCreateWorkspaceRecord(workspaceId: string): SubscriptionRecord {
  const existing = subscriptionStore.get(workspaceId);
  if (existing) {
    // Automatically expire annual plan if expiresAt has passed
    if (existing.plan === 'ANNUAL_PRO' && existing.expiresAt) {
      if (new Date(existing.expiresAt).getTime() <= Date.now()) {
        const downgraded: SubscriptionRecord = {
          ...existing,
          plan: 'FREE',
          updatedAt: new Date().toISOString(),
        };
        subscriptionStore.set(workspaceId, downgraded);
        persistSubscriptions();
        return downgraded;
      }
    }
    return existing;
  }

  const created: SubscriptionRecord = {
    workspaceId,
    plan: 'FREE',
    operationsUsed: 0,
    activatedAt: null,
    expiresAt: null,
    lastPaymentRef: null,
    lastPaymentProvider: null,
    activatedByEmail: null,
    updatedAt: new Date().toISOString(),
  };
  subscriptionStore.set(workspaceId, created);
  persistSubscriptions();
  return created;
}

function buildStatusResponse(record: SubscriptionRecord) {
  const isPro =
    record.plan === 'ANNUAL_PRO' &&
    (!record.expiresAt || new Date(record.expiresAt).getTime() > Date.now());
  const remainingFree = Math.max(0, FREE_OPERATIONS_LIMIT - record.operationsUsed);
  const quotaExceeded = !isPro && record.operationsUsed >= FREE_OPERATIONS_LIMIT;

  return {
    workspaceId: record.workspaceId,
    plan: isPro ? 'ANNUAL_PRO' : 'FREE',
    freeLimit: FREE_OPERATIONS_LIMIT,
    operationsUsed: record.operationsUsed,
    remainingFree,
    quotaExceeded,
    annualPrice: ANNUAL_PRICE_AMOUNT,
    currency: 'FCFA',
    activatedAt: record.activatedAt,
    expiresAt: record.expiresAt,
    lastPaymentRef: record.lastPaymentRef,
    lastPaymentProvider: record.lastPaymentProvider,
    gatewayConfigured: getPaymentSecretKey().length > 0,
    webhookConfigured: getSaspayWebhookSecret().length > 0,
    paymentLinkUrl: getPaymentLinkUrl(),
    defaultProvider: normalizeProvider(process.env.PAYMENT_PROVIDER),
  };
}

function activateWorkspaceSubscription(params: {
  workspaceId: string;
  paymentRef: string;
  provider: PaymentProvider;
  activatedByEmail?: string | null;
  checkoutRefToRemove?: string;
}): SubscriptionRecord {
  const record = getOrCreateWorkspaceRecord(params.workspaceId);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();

  const activated: SubscriptionRecord = {
    ...record,
    plan: 'ANNUAL_PRO',
    activatedAt: now.toISOString(),
    expiresAt,
    lastPaymentRef: params.paymentRef,
    lastPaymentProvider: params.provider,
    activatedByEmail: params.activatedByEmail ?? record.activatedByEmail ?? null,
    updatedAt: now.toISOString(),
  };

  subscriptionStore.set(params.workspaceId, activated);
  if (TX_REFERENCE_REGEX.test(params.paymentRef)) {
    consumedTxIds.add(params.paymentRef);
  }
  if (params.checkoutRefToRemove) {
    pendingCheckouts.delete(params.checkoutRefToRemove);
  }
  for (const [refKey, chk] of pendingCheckouts.entries()) {
    if (chk.workspaceId === params.workspaceId) {
      pendingCheckouts.delete(refKey);
    }
  }
  persistSubscriptions();
  return activated;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    const decoded = Buffer.from(padded, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function requireWorkspaceAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    res.status(401).json({ error: 'Jeton d’authentification invalide.' });
    return;
  }

  const header = decodeBase64UrlJson(parts[0]);
  const payload = decodeBase64UrlJson(parts[1]);
  if (!header || !payload || typeof header.alg !== 'string') {
    res.status(401).json({ error: 'Format de jeton invalide.' });
    return;
  }

  if (typeof payload.exp === 'number') {
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.exp <= nowSec) {
      res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
      return;
    }
  }

  const rawSub = payload.sub;
  const sub =
    typeof rawSub === 'string'
      ? rawSub.trim()
      : typeof rawSub === 'number'
      ? String(rawSub)
      : '';
  const orgId = typeof payload.organisationId === 'string' ? payload.organisationId.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  const name = typeof payload.nom === 'string' ? payload.nom.trim() : 'Utilisateur';
  const role = typeof payload.role === 'string' ? payload.role.trim() : 'Vendeur';

  if (!sub || !orgId || !WORKSPACE_ID_REGEX.test(orgId)) {
    res.status(401).json({ error: 'Identifiant d’organisation manquant ou invalide.' });
    return;
  }

  req.session = {
    userId: sub,
    email,
    name,
    role,
    workspaceId: orgId,
  };
  next();
}

async function initiateLiveGatewayCheckout(params: {
  provider: PaymentProvider;
  secretKey: string;
  reference: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  workspaceId: string;
}): Promise<{ checkoutUrl: string | null; gatewayTxId: string }> {
  const callbackUrl = getSafeCallbackUrl();
  const safeEmail = params.customerEmail || 'facturation@entreprise.local';
  const [firstName, ...restName] = (params.customerName || 'Client Pro').split(' ');
  const lastName = restName.join(' ') || 'Gestion';

  if (params.provider === 'fedapay') {
    const createRes = await fetch('https://api.fedapay.com/v1/transactions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        description: `Abonnement Annuel Pro (${params.workspaceId}) - ${params.reference}`,
        amount: ANNUAL_PRICE_AMOUNT,
        currency: { iso: 'XOF' },
        ...(callbackUrl ? { callback_url: callbackUrl } : {}),
        customer: {
          firstname: firstName,
          lastname: lastName,
          email: safeEmail,
          ...(params.customerPhone
            ? { phone_number: { number: params.customerPhone, country: 'cm' } }
            : {}),
        },
      }),
    });

    const createJson = (await createRes.json().catch(() => ({}))) as Record<string, any>;
    if (!createRes.ok) {
      throw new Error(
        createJson?.message || `Erreur FedaPay (${createRes.status}) lors de la création de transaction.`
      );
    }

    const txObj = createJson['v1/transaction'] || createJson.transaction || createJson.data || createJson;
    const txId = String(txObj?.id || '');
    if (!txId || !/^[a-zA-Z0-9_-]{1,64}$/.test(txId)) {
      throw new Error('Identifiant de transaction FedaPay invalide.');
    }

    const tokenRes = await fetch(`https://api.fedapay.com/v1/transactions/${encodeURIComponent(txId)}/token`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    });
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as Record<string, any>;
    const checkoutUrl = typeof tokenJson?.url === 'string' ? tokenJson.url : null;

    return { checkoutUrl, gatewayTxId: txId };
  }

  if (params.provider === 'notchpay') {
    const initRes = await fetch('https://api.notchpay.co/payments/initialize', {
      method: 'POST',
      headers: {
        Authorization: params.secretKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        email: safeEmail,
        currency: 'XAF',
        amount: ANNUAL_PRICE_AMOUNT,
        reference: params.reference,
        description: 'Abonnement Annuel Pro (opérations illimitées)',
        ...(callbackUrl ? { callback: callbackUrl } : {}),
      }),
    });
    const initJson = (await initRes.json().catch(() => ({}))) as Record<string, any>;
    if (!initRes.ok) {
      throw new Error(initJson?.message || `Erreur NotchPay (${initRes.status}).`);
    }
    const checkoutUrl =
      typeof initJson?.authorization_url === 'string' ? initJson.authorization_url : null;
    const txRef = String(initJson?.transaction?.reference || params.reference);
    return { checkoutUrl, gatewayTxId: txRef };
  }

  if (params.provider === 'paystack') {
    const initRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: safeEmail,
        amount: ANNUAL_PRICE_AMOUNT * 100,
        currency: 'XOF',
        reference: params.reference,
        ...(callbackUrl ? { callback_url: callbackUrl } : {}),
      }),
    });
    const initJson = (await initRes.json().catch(() => ({}))) as Record<string, any>;
    if (!initRes.ok || initJson?.status === false) {
      throw new Error(initJson?.message || `Erreur Paystack (${initRes.status}).`);
    }
    return {
      checkoutUrl:
        typeof initJson?.data?.authorization_url === 'string'
          ? initJson.data.authorization_url
          : null,
      gatewayTxId: String(initJson?.data?.reference || params.reference),
    };
  }

  // Stripe Checkout Session (XAF is zero-decimal in Stripe)
  const formBody = new URLSearchParams();
  formBody.set('mode', 'payment');
  formBody.set('customer_email', safeEmail);
  formBody.set('line_items[0][price_data][currency]', 'xaf');
  formBody.set('line_items[0][price_data][product_data][name]', 'Abonnement Annuel Pro (1 an)');
  formBody.set('line_items[0][price_data][unit_amount]', String(ANNUAL_PRICE_AMOUNT));
  formBody.set('line_items[0][quantity]', '1');
  if (callbackUrl) {
    formBody.set('success_url', `${callbackUrl}?subscription_ref=${encodeURIComponent(params.reference)}`);
    formBody.set('cancel_url', callbackUrl);
  } else {
    formBody.set('success_url', 'https://example.com/success');
    formBody.set('cancel_url', 'https://example.com/cancel');
  }

  const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formBody.toString(),
  });
  const stripeJson = (await stripeRes.json().catch(() => ({}))) as Record<string, any>;
  if (!stripeRes.ok) {
    throw new Error(stripeJson?.error?.message || `Erreur Stripe (${stripeRes.status}).`);
  }
  return {
    checkoutUrl: typeof stripeJson?.url === 'string' ? stripeJson.url : null,
    gatewayTxId: String(stripeJson?.id || params.reference),
  };
}

async function verifyLiveGatewayPayment(params: {
  provider: PaymentProvider;
  secretKey: string;
  gatewayTxId: string;
}): Promise<{ verified: boolean; statusText: string }> {
  if (!TX_REFERENCE_REGEX.test(params.gatewayTxId)) {
    return { verified: false, statusText: 'Référence de transaction invalide.' };
  }

  if (params.provider === 'fedapay') {
    const res = await fetch(
      `https://api.fedapay.com/v1/transactions/${encodeURIComponent(params.gatewayTxId)}`,
      {
        headers: {
          Authorization: `Bearer ${params.secretKey}`,
          Accept: 'application/json',
        },
      }
    );
    const json = (await res.json().catch(() => ({}))) as Record<string, any>;
    const tx = json['v1/transaction'] || json.transaction || json.data || json;
    const status = String(tx?.status || '').toLowerCase();
    const amount = Number(tx?.amount || 0);
    const verified = (status === 'approved' || status === 'transferred') && amount >= ANNUAL_PRICE_AMOUNT;
    return { verified, statusText: status || 'pending' };
  }

  if (params.provider === 'notchpay') {
    const res = await fetch(
      `https://api.notchpay.co/payments/${encodeURIComponent(params.gatewayTxId)}`,
      {
        headers: {
          Authorization: params.secretKey,
          Accept: 'application/json',
        },
      }
    );
    const json = (await res.json().catch(() => ({}))) as Record<string, any>;
    const status = String(json?.transaction?.status || '').toLowerCase();
    const amount = Number(json?.transaction?.amount || 0);
    const verified = status === 'complete' && amount >= ANNUAL_PRICE_AMOUNT;
    return { verified, statusText: status || 'pending' };
  }

  if (params.provider === 'paystack') {
    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(params.gatewayTxId)}`,
      {
        headers: {
          Authorization: `Bearer ${params.secretKey}`,
        },
      }
    );
    const json = (await res.json().catch(() => ({}))) as Record<string, any>;
    const status = String(json?.data?.status || '').toLowerCase();
    const amount = Number(json?.data?.amount || 0);
    const verified = status === 'success' && amount >= ANNUAL_PRICE_AMOUNT * 100;
    return { verified, statusText: status || 'pending' };
  }

  // Stripe Checkout Session verification
  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(params.gatewayTxId)}`,
    {
      headers: {
        Authorization: `Bearer ${params.secretKey}`,
      },
    }
  );
  const json = (await res.json().catch(() => ({}))) as Record<string, any>;
  const paymentStatus = String(json?.payment_status || '').toLowerCase();
  const amountTotal = Number(json?.amount_total || 0);
  const verified = paymentStatus === 'paid' && amountTotal >= ANNUAL_PRICE_AMOUNT;
  return { verified, statusText: paymentStatus || 'unpaid' };
}

async function verifySaspayTransactionById(
  secretKey: string,
  paymentId: string
): Promise<{ verified: boolean; paymentId: string; amount: number; statusText: string }> {
  if (!TX_REFERENCE_REGEX.test(paymentId)) {
    return { verified: false, paymentId, amount: 0, statusText: 'invalid_id' };
  }
  const base = getSaspayApiBase(secretKey);
  const endpoints = [
    `${base}/payments/${encodeURIComponent(paymentId)}/verify/`,
    `${base}/payments/${encodeURIComponent(paymentId)}/`,
    `${base}/checkout-sessions/${encodeURIComponent(paymentId)}/`,
  ];

  let lastStatus = 'pending';
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: 'application/json',
        },
      });
      if (!res.ok) continue;
      const json = (await res.json().catch(() => ({}))) as Record<string, any>;
      const data = json?.data || json?.payment || json;
      const statusRaw = String(
        data?.status || data?.payment_status || json?.status || ''
      ).toUpperCase();
      if (statusRaw) lastStatus = statusRaw;

      const amount = Number(data?.amount ?? data?.net_amount ?? data?.gross_amount ?? 0);
      const resolvedId = String(data?.payment_id || data?.id || paymentId);
      const isPaid =
        statusRaw === 'SUCCESS' ||
        statusRaw === 'SUCCEEDED' ||
        statusRaw === 'COMPLETED' ||
        statusRaw === 'PAID' ||
        statusRaw === 'APPROVED';

      if (isPaid && amount >= ANNUAL_PRICE_AMOUNT) {
        return { verified: true, paymentId: resolvedId, amount, statusText: statusRaw };
      }
    } catch {
      // Try next SasPay verification route
    }
  }

  return { verified: false, paymentId, amount: 0, statusText: lastStatus };
}

function normalizePhoneDigits(phone?: string | null): string {
  return (phone || '').replace(/\D/g, '').slice(-8);
}

async function detectRecentSaspayPaymentForCheckout(
  secretKey: string,
  checkout: PendingCheckoutRecord
): Promise<{ verified: boolean; paymentId?: string; statusText: string }> {
  const base = getSaspayApiBase(secretKey);

  // 1. If we already have a specific SasPay checkout/payment ID, verify it directly first
  if (checkout.gatewayTxId && checkout.gatewayTxId !== checkout.reference) {
    const direct = await verifySaspayTransactionById(secretKey, checkout.gatewayTxId);
    if (direct.verified && !consumedTxIds.has(direct.paymentId)) {
      return { verified: true, paymentId: direct.paymentId, statusText: direct.statusText };
    }
  }

  // 2. Scan recent SasPay merchant payments (captures direct payments via link.saspay.me/tgca56tziak)
  try {
    const res = await fetch(`${base}/payments/?limit=20`, {
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      return { verified: false, statusText: `http_${res.status}` };
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, any>;
    const list: Record<string, any>[] = Array.isArray(json?.data?.results)
      ? json.data.results
      : Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.results)
      ? json.results
      : [];

    const checkoutCreatedMs = new Date(checkout.createdAt).getTime();
    const targetEmail = (checkout.customerEmail || '').trim().toLowerCase();
    const targetPhone = normalizePhoneDigits(checkout.customerPhone);

    const eligible = list.filter((tx) => {
      const txId = String(tx?.id || tx?.reference || '');
      if (!txId || consumedTxIds.has(txId)) return false;
      const statusRaw = String(tx?.status || '').toUpperCase();
      const isPaid =
        statusRaw === 'SUCCESS' ||
        statusRaw === 'SUCCEEDED' ||
        statusRaw === 'COMPLETED' ||
        statusRaw === 'PAID' ||
        statusRaw === 'APPROVED';
      if (!isPaid) return false;
      const amount = Number(tx?.amount ?? tx?.net_amount ?? 0);
      if (amount < ANNUAL_PRICE_AMOUNT) return false;
      const txCreated = tx?.created_at ? new Date(tx.created_at).getTime() : Date.now();
      return !Number.isFinite(txCreated) || txCreated >= checkoutCreatedMs - 120_000;
    });

    // Priority 1: metadata match
    const metaMatch = eligible.find((tx) => {
      const meta = tx?.metadata || {};
      return (
        meta?.reference === checkout.reference ||
        meta?.workspaceId === checkout.workspaceId
      );
    });
    if (metaMatch) {
      const id = String(metaMatch.id || metaMatch.reference);
      return { verified: true, paymentId: id, statusText: 'SUCCESS' };
    }

    // Priority 2: customer email or phone match
    if (targetEmail || targetPhone.length >= 8) {
      const customerMatch = eligible.find((tx) => {
        const txEmail = String(tx?.customer?.email || tx?.customer_email || '').trim().toLowerCase();
        const txPhone = normalizePhoneDigits(tx?.customer?.phone || tx?.customer_phone);
        return (
          (targetEmail && txEmail === targetEmail) ||
          (targetPhone.length >= 8 && txPhone === targetPhone)
        );
      });
      if (customerMatch) {
        const id = String(customerMatch.id || customerMatch.reference);
        return { verified: true, paymentId: id, statusText: 'SUCCESS' };
      }
    }

    // Priority 3: single recent unclaimed payment matching exact subscription window
    if (eligible.length === 1) {
      const onlyMatch = eligible[0];
      const id = String(onlyMatch.id || onlyMatch.reference);
      return { verified: true, paymentId: id, statusText: 'SUCCESS' };
    }
  } catch {
    // Ignore transient network errors during polling
  }

  return { verified: false, statusText: 'pending' };
}

function isSaspayLinkUrlSafe(candidate?: string | null): candidate is string {
  if (!candidate) return false;
  try {
    const u = new URL(candidate);
    return (
      u.protocol === 'https:' &&
      (u.hostname === 'link.saspay.me' || u.hostname.endsWith('.saspay.me'))
    );
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // SasPay Webhook Endpoint (raw body HMAC-SHA256 signature verification)
  app.post(
    '/api/webhooks/saspay',
    express.raw({ type: 'application/json', limit: '128kb' }),
    (req, res) => {
      const webhookSecret = getSaspayWebhookSecret();
      if (!webhookSecret) {
        res.status(503).json({ error: 'SASPAY_WEBHOOK_SECRET non configuré.' });
        return;
      }

      const signature = (req.header('x-webhook-signature') || '').trim();
      const timestamp = (req.header('x-webhook-timestamp') || '').trim();
      if (!signature || !timestamp) {
        res.status(400).json({ error: 'En-têtes de signature manquants.' });
        return;
      }

      const tsNum = Number(timestamp);
      const tsSec = tsNum > 1e12 ? Math.floor(tsNum / 1000) : tsNum;
      const nowSec = Math.floor(Date.now() / 1000);
      if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 300) {
        res.status(401).json({ error: 'Horodatage webhook expiré.' });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      const signedPayload = `${timestamp}.${rawBody}`;
      const computedHex = crypto
        .createHmac('sha256', webhookSecret)
        .update(signedPayload)
        .digest('hex');

      const sigBuf = Buffer.from(signature.toLowerCase(), 'utf8');
      const expectedBuf = Buffer.from(computedHex.toLowerCase(), 'utf8');
      if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        res.status(401).json({ error: 'Signature webhook invalide.' });
        return;
      }

      let event: Record<string, any>;
      try {
        event = JSON.parse(rawBody) as Record<string, any>;
      } catch {
        res.status(400).json({ error: 'Corps JSON invalide.' });
        return;
      }

      const eventType = String(event?.type || event?.event || '').toLowerCase();
      const data = event?.data || event;
      const txStatus = String(data?.status || '').toUpperCase();
      const amount = Number(data?.amount ?? data?.net_amount ?? 0);
      const isSuccess =
        eventType === 'transaction.success' ||
        eventType === 'payment.success' ||
        txStatus === 'SUCCESS' ||
        txStatus === 'COMPLETED' ||
        txStatus === 'PAID';

      if (!isSuccess || amount < ANNUAL_PRICE_AMOUNT) {
        res.json({ received: true, activated: false });
        return;
      }

      const paymentId = String(data?.payment_id || data?.id || data?.reference || `SP-WH-${Date.now()}`);
      if (consumedTxIds.has(paymentId)) {
        res.json({ received: true, activated: true, duplicate: true });
        return;
      }

      const meta = data?.metadata || {};
      let targetWorkspaceId =
        typeof meta?.workspaceId === 'string' && WORKSPACE_ID_REGEX.test(meta.workspaceId)
          ? meta.workspaceId
          : '';
      let matchedCheckoutRef: string | undefined;

      if (!targetWorkspaceId && typeof meta?.reference === 'string') {
        const chk = pendingCheckouts.get(meta.reference);
        if (chk) {
          targetWorkspaceId = chk.workspaceId;
          matchedCheckoutRef = chk.reference;
        }
      }

      if (!targetWorkspaceId) {
        const txEmail = String(data?.customer?.email || data?.customer_email || '').trim().toLowerCase();
        const txPhone = normalizePhoneDigits(data?.customer?.phone || data?.customer_phone);
        const candidates = Array.from(pendingCheckouts.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        const matched = candidates.find(
          (chk) =>
            (txEmail && chk.customerEmail?.toLowerCase() === txEmail) ||
            (txPhone.length >= 8 && normalizePhoneDigits(chk.customerPhone) === txPhone)
        );
        if (matched) {
          targetWorkspaceId = matched.workspaceId;
          matchedCheckoutRef = matched.reference;
        }
      }

      if (targetWorkspaceId) {
        activateWorkspaceSubscription({
          workspaceId: targetWorkspaceId,
          paymentRef: paymentId,
          provider: 'saspay',
          activatedByEmail: data?.customer?.email || null,
          checkoutRefToRemove: matchedCheckoutRef,
        });
        res.json({ received: true, activated: true });
        return;
      }

      res.json({ received: true, activated: false });
    }
  );

  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/subscription/status', requireWorkspaceAuth, (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const record = getOrCreateWorkspaceRecord(session.workspaceId);
    res.json(buildStatusResponse(record));
  });

  app.get('/api/subscription/check-payment', requireWorkspaceAuth, async (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const record = getOrCreateWorkspaceRecord(session.workspaceId);
    const isAlreadyPro =
      record.plan === 'ANNUAL_PRO' &&
      (!record.expiresAt || new Date(record.expiresAt).getTime() > Date.now());

    if (isAlreadyPro) {
      res.json({
        paid: true,
        activated: true,
        status: buildStatusResponse(record),
      });
      return;
    }

    const requestedRef =
      typeof req.query?.reference === 'string' ? req.query.reference.trim() : '';
    const requestedPaymentId =
      typeof req.query?.paymentId === 'string' ? req.query.paymentId.trim() : '';

    let checkout =
      requestedRef && TX_REFERENCE_REGEX.test(requestedRef)
        ? pendingCheckouts.get(requestedRef)
        : undefined;
    if (checkout && checkout.workspaceId !== session.workspaceId) {
      checkout = undefined;
    }
    if (!checkout) {
      checkout = Array.from(pendingCheckouts.values())
        .filter((c) => c.workspaceId === session.workspaceId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
    }

    const secretKey = getPaymentSecretKey();

    if (secretKey) {
      if (requestedPaymentId && TX_REFERENCE_REGEX.test(requestedPaymentId) && !consumedTxIds.has(requestedPaymentId)) {
        const direct = await verifySaspayTransactionById(secretKey, requestedPaymentId);
        if (direct.verified && !consumedTxIds.has(direct.paymentId)) {
          const activated = activateWorkspaceSubscription({
            workspaceId: session.workspaceId,
            paymentRef: direct.paymentId,
            provider: 'saspay',
            activatedByEmail: session.email || null,
            checkoutRefToRemove: checkout?.reference,
          });
          res.json({
            paid: true,
            activated: true,
            status: buildStatusResponse(activated),
          });
          return;
        }
      }

      if (checkout) {
        if (checkout.provider === 'saspay') {
          const detected = await detectRecentSaspayPaymentForCheckout(secretKey, checkout);
          if (detected.verified && detected.paymentId && !consumedTxIds.has(detected.paymentId)) {
            const activated = activateWorkspaceSubscription({
              workspaceId: session.workspaceId,
              paymentRef: detected.paymentId,
              provider: 'saspay',
              activatedByEmail: session.email || null,
              checkoutRefToRemove: checkout.reference,
            });
            res.json({
              paid: true,
              activated: true,
              status: buildStatusResponse(activated),
            });
            return;
          }
        } else if (checkout.mode === 'live') {
          const verification = await verifyLiveGatewayPayment({
            provider: checkout.provider,
            secretKey,
            gatewayTxId: checkout.gatewayTxId,
          }).catch(() => ({ verified: false, statusText: 'pending' }));
          if (verification.verified) {
            const activated = activateWorkspaceSubscription({
              workspaceId: session.workspaceId,
              paymentRef: checkout.gatewayTxId,
              provider: checkout.provider,
              activatedByEmail: session.email || null,
              checkoutRefToRemove: checkout.reference,
            });
            res.json({
              paid: true,
              activated: true,
              status: buildStatusResponse(activated),
            });
            return;
          }
        }
      }
    }

    res.json({
      paid: false,
      activated: false,
      status: buildStatusResponse(record),
    });
  });

  app.post('/api/subscription/consume', requireWorkspaceAuth, (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const record = getOrCreateWorkspaceRecord(session.workspaceId);
    const operationType =
      typeof req.body?.operationType === 'string' && req.body.operationType.trim()
        ? req.body.operationType.trim().slice(0, 64)
        : 'OPERATION';

    const isPro =
      record.plan === 'ANNUAL_PRO' &&
      (!record.expiresAt || new Date(record.expiresAt).getTime() > Date.now());

    if (!isPro && record.operationsUsed >= FREE_OPERATIONS_LIMIT) {
      res.status(402).json({
        error: 'QUOTA_EXCEEDED',
        message: `Limite de ${FREE_OPERATIONS_LIMIT} opérations gratuites atteinte. Activez l’abonnement annuel de 25 000 FCFA/an pour continuer.`,
        status: buildStatusResponse(record),
      });
      return;
    }

    const updated: SubscriptionRecord = {
      ...record,
      operationsUsed: record.operationsUsed + 1,
      updatedAt: new Date().toISOString(),
    };
    subscriptionStore.set(session.workspaceId, updated);
    persistSubscriptions();

    res.json({
      allowed: true,
      operationType,
      status: buildStatusResponse(updated),
    });
  });

  app.post('/api/subscription/checkout', requireWorkspaceAuth, async (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const requestedProvider = normalizeProvider(
      typeof req.body?.provider === 'string' ? req.body.provider : process.env.PAYMENT_PROVIDER
    );
    const customerEmail =
      typeof req.body?.email === 'string' && req.body.email.trim()
        ? req.body.email.trim().slice(0, 120)
        : session.email;
    const customerPhone =
      typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 32) : '';
    const customerName =
      typeof req.body?.customerName === 'string' && req.body.customerName.trim()
        ? req.body.customerName.trim().slice(0, 80)
        : session.name;

    const secretKey = getPaymentSecretKey();
    const reference = `SUB-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    if (requestedProvider === 'saspay') {
      const paymentLinkUrl = getPaymentLinkUrl();
      let checkoutUrl = paymentLinkUrl;
      let gatewayTxId = reference;
      let mode: 'live' | 'link' = 'link';

      // If SasPay API secret key is configured, also try creating a tracked SasPay checkout session
      if (secretKey) {
        try {
          const base = getSaspayApiBase(secretKey);
          const callbackUrl = getSafeCallbackUrl();
          const [firstName, ...restName] = (customerName || 'Client Pro').split(' ');
          const lastName = restName.join(' ') || 'Gestion';
          const sessionRes = await fetch(`${base}/checkout-sessions/`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${secretKey}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'Idempotency-Key': reference,
            },
            body: JSON.stringify({
              amount: `${ANNUAL_PRICE_AMOUNT}.00`,
              currency: 'XOF',
              description: `Abonnement Annuel Pro (${session.workspaceId})`,
              ...(callbackUrl
                ? { return_url: `${callbackUrl}?subscription_ref=${encodeURIComponent(reference)}` }
                : {}),
              customer: {
                email: customerEmail || 'facturation@entreprise.local',
                first_name: firstName,
                last_name: lastName,
                ...(customerPhone ? { phone: customerPhone } : {}),
              },
              metadata: {
                workspaceId: session.workspaceId,
                reference,
              },
            }),
          });
          if (sessionRes.ok) {
            const sessionJson = (await sessionRes.json().catch(() => ({}))) as Record<string, any>;
            const data = sessionJson?.data || sessionJson;
            const sessionUrl = data?.url || data?.checkout_url;
            const sessionId = String(data?.id || data?.session_id || '');
            if (isSaspayLinkUrlSafe(sessionUrl) && sessionId && TX_REFERENCE_REGEX.test(sessionId)) {
              checkoutUrl = sessionUrl;
              gatewayTxId = sessionId;
              mode = 'live';
            }
          }
        } catch {
          // Keep direct SasPay payment link fallback
        }
      }

      const linkCheckout: PendingCheckoutRecord = {
        reference,
        gatewayTxId,
        workspaceId: session.workspaceId,
        provider: 'saspay',
        mode,
        amount: ANNUAL_PRICE_AMOUNT,
        currency: 'FCFA',
        customerEmail: customerEmail || undefined,
        customerPhone: customerPhone || undefined,
        createdAt: new Date().toISOString(),
      };
      pendingCheckouts.set(reference, linkCheckout);
      persistSubscriptions();

      res.json({
        mode,
        reference,
        gatewayTxId,
        provider: 'saspay',
        amount: ANNUAL_PRICE_AMOUNT,
        currency: 'FCFA',
        checkoutUrl,
        autoDetectEnabled: Boolean(secretKey || getSaspayWebhookSecret()),
        message:
          'Réglez 25 000 FCFA sur SasPay via le lien ci-dessous. La détection automatique vérifiera votre paiement et activera votre abonnement dès confirmation.',
      });
      return;
    }

    if (!secretKey) {
      const previewCheckout: PendingCheckoutRecord = {
        reference,
        gatewayTxId: reference,
        workspaceId: session.workspaceId,
        provider: requestedProvider,
        mode: 'preview',
        amount: ANNUAL_PRICE_AMOUNT,
        currency: 'FCFA',
        customerEmail: customerEmail || undefined,
        customerPhone: customerPhone || undefined,
        createdAt: new Date().toISOString(),
      };
      pendingCheckouts.set(reference, previewCheckout);
      persistSubscriptions();

      res.json({
        mode: 'preview',
        reference,
        provider: requestedProvider,
        amount: ANNUAL_PRICE_AMOUNT,
        currency: 'FCFA',
        checkoutUrl: null,
        message:
          'Mode aperçu : aucune clé PAYMENT_SECRET_KEY configurée côté serveur. Confirmez pour tester l’activation ou configurez votre clé dans Settings -> Secrets.',
      });
      return;
    }

    try {
      const gatewayResult = await initiateLiveGatewayCheckout({
        provider: requestedProvider,
        secretKey,
        reference,
        customerEmail,
        customerName,
        customerPhone,
        workspaceId: session.workspaceId,
      });

      const liveCheckout: PendingCheckoutRecord = {
        reference,
        gatewayTxId: gatewayResult.gatewayTxId,
        workspaceId: session.workspaceId,
        provider: requestedProvider,
        mode: 'live',
        amount: ANNUAL_PRICE_AMOUNT,
        currency: 'FCFA',
        customerEmail: customerEmail || undefined,
        customerPhone: customerPhone || undefined,
        createdAt: new Date().toISOString(),
      };
      pendingCheckouts.set(reference, liveCheckout);
      persistSubscriptions();

      res.json({
        mode: 'live',
        reference,
        gatewayTxId: gatewayResult.gatewayTxId,
        provider: requestedProvider,
        amount: ANNUAL_PRICE_AMOUNT,
        currency: 'FCFA',
        checkoutUrl: gatewayResult.checkoutUrl,
        message: 'Session de paiement initialisée auprès de la passerelle sécurisée.',
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Échec de l’initialisation du paiement.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/subscription/verify', requireWorkspaceAuth, async (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';
    if (!reference || !TX_REFERENCE_REGEX.test(reference)) {
      res.status(400).json({ error: 'Référence de paiement invalide.' });
      return;
    }

    const existingRecord = getOrCreateWorkspaceRecord(session.workspaceId);
    if (
      existingRecord.plan === 'ANNUAL_PRO' &&
      (!existingRecord.expiresAt || new Date(existingRecord.expiresAt).getTime() > Date.now())
    ) {
      res.json({
        activated: true,
        status: buildStatusResponse(existingRecord),
      });
      return;
    }

    const checkout = pendingCheckouts.get(reference);
    if (!checkout || checkout.workspaceId !== session.workspaceId) {
      res.status(404).json({ error: 'Session de paiement introuvable pour cette organisation.' });
      return;
    }

    const secretKey = getPaymentSecretKey();
    const externalRef =
      typeof req.body?.externalRef === 'string' ? req.body.externalRef.trim() : '';
    let resolvedPaymentRef = externalRef || checkout.gatewayTxId || checkout.reference;

    if (checkout.provider === 'saspay') {
      if (secretKey) {
        // Verify either the provided SasPay transaction ID or auto-detect recent SasPay payment
        if (externalRef && TX_REFERENCE_REGEX.test(externalRef)) {
          if (consumedTxIds.has(externalRef)) {
            res.status(409).json({ error: 'Cette référence de paiement SasPay a déjà été utilisée.' });
            return;
          }
          const direct = await verifySaspayTransactionById(secretKey, externalRef);
          if (direct.verified) {
            if (consumedTxIds.has(direct.paymentId)) {
              res.status(409).json({ error: 'Cette référence de paiement SasPay a déjà été utilisée.' });
              return;
            }
            resolvedPaymentRef = direct.paymentId;
          } else {
            const auto = await detectRecentSaspayPaymentForCheckout(secretKey, checkout);
            if (!auto.verified || !auto.paymentId) {
              res.status(402).json({
                error: `Paiement SasPay non encore confirmé (statut : ${direct.statusText}). Finalisez le paiement puis réessayez.`,
              });
              return;
            }
            resolvedPaymentRef = auto.paymentId;
          }
        } else {
          const auto = await detectRecentSaspayPaymentForCheckout(secretKey, checkout);
          if (!auto.verified || !auto.paymentId) {
            res.status(402).json({
              error: 'Paiement SasPay en attente de confirmation. Dès validation sur SasPay, l’activation sera automatique.',
            });
            return;
          }
          resolvedPaymentRef = auto.paymentId;
        }
      } else if (!externalRef || !/^[a-zA-Z0-9._:-]{6,120}$/.test(externalRef)) {
        res.status(400).json({
          error:
            'Veuillez saisir une référence de transaction SasPay valide (minimum 6 caractères alphanumériques).',
        });
        return;
      } else if (consumedTxIds.has(externalRef)) {
        res.status(409).json({ error: 'Cette référence de paiement SasPay a déjà été utilisée.' });
        return;
      }
    } else if (checkout.mode === 'preview') {
      if (secretKey) {
        res.status(403).json({
          error: 'Une clé de paiement live est configurée : utilisez une transaction passerelle vérifiée.',
        });
        return;
      }
    } else {
      if (!secretKey) {
        res.status(500).json({
          error: 'Clé serveur PAYMENT_SECRET_KEY manquante pour vérifier la transaction.',
        });
        return;
      }

      try {
        const verification = await verifyLiveGatewayPayment({
          provider: checkout.provider,
          secretKey,
          gatewayTxId: checkout.gatewayTxId,
        });

        if (!verification.verified) {
          res.status(402).json({
            error: `Paiement non confirmé par la passerelle (statut : ${verification.statusText}). Finalisez le règlement puis réessayez.`,
          });
          return;
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Erreur lors de la vérification du paiement.';
        res.status(502).json({ error: msg });
        return;
      }
    }

    const activated = activateWorkspaceSubscription({
      workspaceId: session.workspaceId,
      paymentRef: resolvedPaymentRef,
      provider: checkout.provider,
      activatedByEmail: session.email || null,
      checkoutRefToRemove: reference,
    });

    res.json({
      activated: true,
      status: buildStatusResponse(activated),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
