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
const SASPAY_API_BASE = 'https://api.saspay.me/api/v1';
const DEFAULT_SASPAY_LINK = 'https://link.saspay.me/tgca56tziak';
const WORKSPACE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const TX_REFERENCE_REGEX = /^[a-zA-Z0-9._:-]{4,160}$/;

type PaymentProvider = 'saspay';
type SubscriptionPlan = 'FREE' | 'ANNUAL_PRO';
type SaspayPaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';

interface SubscriptionRecord {
  workspaceId: string;
  plan: SubscriptionPlan;
  operationsUsed: number;
  activatedAt: string | null;
  expiresAt: string | null;
  lastPaymentRef: string | null;
  lastPaymentProvider: PaymentProvider | null;
  lastChargedAmount?: string | null;
  lastNetAmount?: string | null;
  activatedByEmail: string | null;
  updatedAt: string;
}

interface PendingCheckoutRecord {
  reference: string;
  gatewayTxId: string;
  idempotencyKey: string;
  workspaceId: string;
  provider: PaymentProvider;
  mode: 'softpay' | 'checkout' | 'link';
  amount: number;
  amountDecimal: string;
  currency: string;
  country?: string;
  network?: string;
  customerEmail?: string;
  customerPhone?: string;
  checkoutUrl?: string | null;
  createdAt: string;
}

interface SaspayTrackedPayment {
  paymentId: string;
  reference: string;
  idempotencyKey: string;
  workspaceId: string;
  scope: 'subscription' | 'pos';
  amountDecimal: string;
  charged?: string | null;
  netAmount?: string | null;
  currency: string;
  country: string;
  network: string;
  status: SaspayPaymentStatus;
  checkoutUrl?: string | null;
  delivered: boolean;
  customerEmail?: string;
  customerPhone?: string;
  createdAt: string;
  updatedAt: string;
}

interface MobileMoneyNetworkOption {
  code: string;
  name: string;
  country: string;
  currency: string;
  otpRequired: boolean;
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

const FALLBACK_MOBILE_MONEY_NETWORKS: MobileMoneyNetworkOption[] = [
  { code: 'mtn_cm', name: 'MTN Mobile Money (Cameroun)', country: 'CM', currency: 'XAF', otpRequired: false },
  { code: 'orange_cm', name: 'Orange Money (Cameroun)', country: 'CM', currency: 'XAF', otpRequired: false },
  { code: 'wave_sn', name: 'Wave (Sénégal)', country: 'SN', currency: 'XOF', otpRequired: false },
  { code: 'orange_sn', name: 'Orange Money (Sénégal)', country: 'SN', currency: 'XOF', otpRequired: true },
  { code: 'free_sn', name: 'Free Money (Sénégal)', country: 'SN', currency: 'XOF', otpRequired: false },
  { code: 'orange_ci', name: "Orange Money (Côte d'Ivoire)", country: 'CI', currency: 'XOF', otpRequired: true },
  { code: 'mtn_ci', name: "MTN MoMo (Côte d'Ivoire)", country: 'CI', currency: 'XOF', otpRequired: false },
  { code: 'wave_ci', name: "Wave (Côte d'Ivoire)", country: 'CI', currency: 'XOF', otpRequired: false },
  { code: 'moov_ci', name: "Moov Money (Côte d'Ivoire)", country: 'CI', currency: 'XOF', otpRequired: false },
  { code: 'mtn_bj', name: 'MTN MoMo (Bénin)', country: 'BJ', currency: 'XOF', otpRequired: false },
  { code: 'moov_bj', name: 'Moov Money (Bénin)', country: 'BJ', currency: 'XOF', otpRequired: false },
  { code: 'tmoney_tg', name: 'Mixx by Yas / TMoney (Togo)', country: 'TG', currency: 'XOF', otpRequired: false },
  { code: 'moov_tg', name: 'Moov Money (Togo)', country: 'TG', currency: 'XOF', otpRequired: false },
];

const FALLBACK_COUNTRIES = [
  { code: 'CM', name: 'Cameroun', currency: 'XAF' },
  { code: 'SN', name: 'Sénégal', currency: 'XOF' },
  { code: 'CI', name: "Côte d'Ivoire", currency: 'XOF' },
  { code: 'BJ', name: 'Bénin', currency: 'XOF' },
  { code: 'TG', name: 'Togo', currency: 'XOF' },
];

function isNonMobileMoneyMethod(rawCode?: string | null, rawName?: string | null): boolean {
  const combined = `${rawCode || ''} ${rawName || ''}`.toLowerCase();
  return (
    combined.includes('card') ||
    combined.includes('carte') ||
    combined.includes('visa') ||
    combined.includes('mastercard') ||
    combined.includes('paypal') ||
    combined.includes('bank_transfer') ||
    combined.includes('virement')
  );
}

function getSaspayApiKey(): string {
  return (process.env.SASPAY_API_KEY || process.env.PAYMENT_SECRET_KEY || '').trim();
}

function getSaspayWebhookSecret(): string {
  return (process.env.SASPAY_WEBHOOK_SECRET || '').trim();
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

function getSafeAppUrl(): string | undefined {
  const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      return parsed.toString().replace(/\/+$/, '');
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function isSafeSaspayRedirectUrl(candidate?: string | null): candidate is string {
  if (!candidate) return false;
  try {
    const u = new URL(candidate);
    return (
      u.protocol === 'https:' &&
      (u.hostname === 'saspay.me' || u.hostname.endsWith('.saspay.me'))
    );
  } catch {
    return false;
  }
}

function formatSaspayDecimalAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Montant SasPay invalide.');
  }
  return amount.toFixed(2);
}

function normalizeSaspayStatus(raw?: unknown): SaspayPaymentStatus {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'SUCCESS') return 'SUCCESS';
  if (upper === 'FAILED') return 'FAILED';
  if (upper === 'CANCELLED') return 'CANCELLED';
  return 'PENDING';
}

function normalizePhoneDigits(phone?: string | null): string {
  return (phone || '').replace(/\D/g, '').slice(-8);
}

function sanitizePhoneE164(phone?: string | null, country = 'CM'): string {
  const cleaned = (phone || '').trim().replace(/[\s()-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  const digits = cleaned.replace(/\D/g, '');
  const prefixMap: Record<string, string> = {
    CM: '+237',
    SN: '+221',
    CI: '+225',
    BJ: '+229',
    TG: '+228',
    BF: '+226',
    ML: '+223',
    GA: '+241',
  };
  const prefix = prefixMap[country.toUpperCase()] || '+237';
  const rawPrefixDigits = prefix.slice(1);
  if (digits.startsWith(rawPrefixDigits)) {
    return `+${digits}`;
  }
  return `${prefix}${digits}`;
}

interface SaspayHttpResult {
  ok: boolean;
  status: number;
  data: Record<string, any>;
  raw: Record<string, any>;
  errorMessage?: string;
  errorCode?: string;
}

function extractSaspayError(status: number, json: Record<string, any>): {
  message: string;
  code?: string;
} {
  const errObj = json?.error;
  const code = typeof errObj?.code === 'string' ? errObj.code : undefined;

  if (status === 401) {
    return { message: 'Clé API SasPay absente, invalide ou expirée (401).', code };
  }
  if (status === 403) {
    if (code === 'ip_not_whitelisted') {
      return { message: 'Adresse IP du serveur non autorisée dans SasPay (403 ip_not_whitelisted).', code };
    }
    return { message: errObj?.message || 'Accès SasPay refusé pour ce compte (403).', code };
  }
  if (status === 404) {
    return { message: 'Transaction ou ressource SasPay introuvable (404).', code };
  }
  if (status === 409) {
    return {
      message: 'Conflit d’idempotence ou opération déjà en cours sur SasPay (409).',
      code,
    };
  }
  if (status === 410) {
    return { message: 'Session de paiement SasPay expirée (410).', code };
  }
  if (status === 422) {
    if (code === 'prepayment_otp_missing') {
      return {
        message: 'Un code OTP généré par le client est requis avant d’initier ce réseau Mobile Money.',
        code,
      };
    }
    if (code === 'currency_country_mismatch') {
      return { message: 'La devise sélectionnée ne correspond pas au pays Mobile Money.', code };
    }
    return {
      message: errObj?.message || 'Opération Mobile Money refusée par SasPay (422).',
      code,
    };
  }
  if (status === 429) {
    return {
      message: 'Limite de débit SasPay atteinte (429). Patientez quelques secondes avant de réessayer.',
      code,
    };
  }

  if (typeof errObj?.message === 'string' && errObj.message) {
    return { message: errObj.message, code };
  }
  if (typeof json?.detail === 'string' && json.detail) {
    return { message: json.detail, code };
  }
  // Field validation dictionary {"champ": ["message"]}
  const fieldMsgs = Object.entries(json || {})
    .filter(([k, v]) => k !== 'success' && k !== 'code' && (Array.isArray(v) || typeof v === 'string'))
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
  if (fieldMsgs.length > 0) {
    return { message: fieldMsgs.join(' | '), code };
  }
  return { message: `Erreur SasPay (${status}).`, code };
}

async function saspayRequest(params: {
  method: 'GET' | 'POST';
  path: string;
  apiKey?: string;
  body?: Record<string, unknown>;
  idempotencyKey?: string;
  allowPublic?: boolean;
}): Promise<SaspayHttpResult> {
  const key = (params.apiKey ?? getSaspayApiKey()).trim();
  if (!key && !params.allowPublic) {
    return {
      ok: false,
      status: 503,
      data: {},
      raw: {},
      errorMessage: 'SASPAY_API_KEY non configurée côté serveur.',
      errorCode: 'missing_api_key',
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  if (params.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (params.idempotencyKey) {
    headers['Idempotency-Key'] = params.idempotencyKey;
  }

  const execute = () =>
    fetch(`${SASPAY_API_BASE}${params.path}`, {
      method: params.method,
      headers,
      ...(params.body ? { body: JSON.stringify(params.body) } : {}),
    });

  let res = await execute();
  // Respect 429 rate-limit politely once if Retry-After is short (<= 2s), never tight-loop
  if (res.status === 429) {
    const retryAfterSec = Number(res.headers.get('retry-after') || '1');
    if (Number.isFinite(retryAfterSec) && retryAfterSec > 0 && retryAfterSec <= 2) {
      await new Promise((r) => setTimeout(r, retryAfterSec * 1000));
      res = await execute();
    }
  }

  const raw = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok || raw?.success === false) {
    const err = extractSaspayError(res.status, raw);
    return {
      ok: false,
      status: res.status || raw?.code || 500,
      data: (raw?.data as Record<string, any>) || {},
      raw,
      errorMessage: err.message,
      errorCode: err.code,
    };
  }

  const data =
    raw?.data && typeof raw.data === 'object' ? (raw.data as Record<string, any>) : raw;
  return {
    ok: true,
    status: res.status,
    data,
    raw,
  };
}

// Fixed server-side persistence file (never interpolated with user input)
const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'subscriptions.json');

const subscriptionStore = new Map<string, SubscriptionRecord>();
const pendingCheckouts = new Map<string, PendingCheckoutRecord>();
const saspayPayments = new Map<string, SaspayTrackedPayment>();
const consumedTxIds = new Set<string>();

function loadPersistedSubscriptions(): void {
  try {
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      subscriptions?: Record<string, SubscriptionRecord>;
      checkouts?: Record<string, PendingCheckoutRecord>;
      saspayPayments?: Record<string, SaspayTrackedPayment>;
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
    if (parsed.saspayPayments && typeof parsed.saspayPayments === 'object') {
      for (const [key, val] of Object.entries(parsed.saspayPayments)) {
        if (TX_REFERENCE_REGEX.test(key) && val && WORKSPACE_ID_REGEX.test(val.workspaceId)) {
          saspayPayments.set(key, val);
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
      saspayPayments: Object.fromEntries(saspayPayments.entries()),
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
    lastChargedAmount: null,
    lastNetAmount: null,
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
    lastChargedAmount: record.lastChargedAmount || null,
    lastNetAmount: record.lastNetAmount || null,
    gatewayConfigured: getSaspayApiKey().length > 0,
    webhookConfigured: getSaspayWebhookSecret().length > 0,
    paymentLinkUrl: getPaymentLinkUrl(),
    defaultProvider: 'saspay' as const,
  };
}

function activateWorkspaceSubscription(params: {
  workspaceId: string;
  paymentRef: string;
  chargedAmount?: string | null;
  netAmount?: string | null;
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
    lastPaymentProvider: 'saspay',
    lastChargedAmount: params.chargedAmount ?? record.lastChargedAmount ?? null,
    lastNetAmount: params.netAmount ?? record.lastNetAmount ?? null,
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
  const tracked = saspayPayments.get(params.paymentRef);
  if (tracked) {
    saspayPayments.set(params.paymentRef, {
      ...tracked,
      status: 'SUCCESS',
      delivered: true,
      charged: params.chargedAmount ?? tracked.charged ?? null,
      netAmount: params.netAmount ?? tracked.netAmount ?? null,
      updatedAt: now.toISOString(),
    });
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

async function verifySaspayPaymentStrictly(
  apiKey: string,
  paymentId: string
): Promise<{
  verified: boolean;
  status: SaspayPaymentStatus;
  paymentId: string;
  charged: string | null;
  netAmount: string | null;
  currency: string;
  errorMessage?: string;
  httpStatus?: number;
}> {
  if (!TX_REFERENCE_REGEX.test(paymentId)) {
    return {
      verified: false,
      status: 'FAILED',
      paymentId,
      charged: null,
      netAmount: null,
      currency: 'XAF',
      errorMessage: 'Identifiant de paiement SasPay invalide.',
      httpStatus: 400,
    };
  }

  const verifyRes = await saspayRequest({
    method: 'GET',
    path: `/payments/${encodeURIComponent(paymentId)}/verify/`,
    apiKey,
  });

  if (!verifyRes.ok) {
    return {
      verified: false,
      status: 'PENDING',
      paymentId,
      charged: null,
      netAmount: null,
      currency: 'XAF',
      errorMessage: verifyRes.errorMessage,
      httpStatus: verifyRes.status,
    };
  }

  const data = verifyRes.data;
  const status = normalizeSaspayStatus(data?.status);
  const resolvedId = String(data?.payment_id || data?.id || paymentId);
  const charged = data?.charged != null ? String(data.charged) : null;
  const netAmount = data?.net_amount != null ? String(data.net_amount) : null;
  const currency = String(data?.currency || 'XAF');

  return {
    verified: status === 'SUCCESS',
    status,
    paymentId: resolvedId,
    charged,
    netAmount,
    currency,
  };
}

async function verifySaspayCheckoutSessionStatus(
  apiKey: string,
  sessionId: string
): Promise<{
  verified: boolean;
  status: SaspayPaymentStatus;
  paymentId: string | null;
  charged: string | null;
  netAmount: string | null;
  currency: string;
}> {
  if (!TX_REFERENCE_REGEX.test(sessionId)) {
    return {
      verified: false,
      status: 'PENDING',
      paymentId: null,
      charged: null,
      netAmount: null,
      currency: 'XAF',
    };
  }

  const statusRes = await saspayRequest({
    method: 'GET',
    path: `/checkout-sessions/${encodeURIComponent(sessionId)}/status/`,
    apiKey,
  });

  if (!statusRes.ok) {
    return {
      verified: false,
      status: 'PENDING',
      paymentId: null,
      charged: null,
      netAmount: null,
      currency: 'XAF',
    };
  }

  const data = statusRes.data;
  const paymentId = data?.payment_id ? String(data.payment_id) : null;
  if (paymentId) {
    // Always verify final payment truth via GET /payments/{payment_id}/verify/
    const verified = await verifySaspayPaymentStrictly(apiKey, paymentId);
    return {
      verified: verified.verified,
      status: verified.status,
      paymentId: verified.paymentId,
      charged: verified.charged,
      netAmount: verified.netAmount,
      currency: verified.currency,
    };
  }

  return {
    verified: false,
    status: normalizeSaspayStatus(data?.status),
    paymentId: null,
    charged: data?.charged != null ? String(data.charged) : null,
    netAmount: data?.net_amount != null ? String(data.net_amount) : null,
    currency: String(data?.currency || 'XAF'),
  };
}

async function detectRecentSaspayPaymentForCheckout(
  apiKey: string,
  checkout: PendingCheckoutRecord
): Promise<{
  verified: boolean;
  paymentId?: string;
  charged?: string | null;
  netAmount?: string | null;
  statusText: SaspayPaymentStatus;
}> {
  if (checkout.gatewayTxId && checkout.gatewayTxId !== checkout.reference) {
    if (checkout.mode === 'checkout') {
      const sessionCheck = await verifySaspayCheckoutSessionStatus(apiKey, checkout.gatewayTxId);
      if (sessionCheck.verified && sessionCheck.paymentId && !consumedTxIds.has(sessionCheck.paymentId)) {
        return {
          verified: true,
          paymentId: sessionCheck.paymentId,
          charged: sessionCheck.charged,
          netAmount: sessionCheck.netAmount,
          statusText: sessionCheck.status,
        };
      }
    } else {
      const direct = await verifySaspayPaymentStrictly(apiKey, checkout.gatewayTxId);
      if (direct.verified && !consumedTxIds.has(direct.paymentId)) {
        return {
          verified: true,
          paymentId: direct.paymentId,
          charged: direct.charged,
          netAmount: direct.netAmount,
          statusText: direct.status,
        };
      }
    }
  }

  // Fallback: check if webhook already updated any tracked payment or scan recent SasPay payments
  const listRes = await saspayRequest({
    method: 'GET',
    path: '/payments/?limit=20',
    apiKey,
  });
  if (!listRes.ok) {
    return { verified: false, statusText: 'PENDING' };
  }

  const raw = listRes.raw;
  const list: Record<string, any>[] = Array.isArray(raw?.data?.results)
    ? raw.data.results
    : Array.isArray(raw?.data)
    ? raw.data
    : Array.isArray(raw?.results)
    ? raw.results
    : [];

  const checkoutCreatedMs = new Date(checkout.createdAt).getTime();
  const targetEmail = (checkout.customerEmail || '').trim().toLowerCase();
  const targetPhone = normalizePhoneDigits(checkout.customerPhone);

  const candidates = list.filter((tx) => {
    const txId = String(tx?.id || tx?.payment_id || '');
    if (!txId || consumedTxIds.has(txId)) return false;
    if (normalizeSaspayStatus(tx?.status) !== 'SUCCESS') return false;
    const paidAmount = Number(tx?.charged ?? tx?.amount ?? tx?.net_amount ?? 0);
    if (paidAmount < checkout.amount) return false;
    const txCreated = tx?.created_at ? new Date(tx.created_at).getTime() : Date.now();
    return !Number.isFinite(txCreated) || txCreated >= checkoutCreatedMs - 120_000;
  });

  const matched =
    candidates.find((tx) => {
      const meta = tx?.metadata || {};
      return meta?.reference === checkout.reference || meta?.workspaceId === checkout.workspaceId;
    }) ||
    candidates.find((tx) => {
      const txEmail = String(tx?.customer?.email || tx?.customer_email || '').trim().toLowerCase();
      const txPhone = normalizePhoneDigits(tx?.customer?.phone || tx?.customer_phone);
      return (
        (targetEmail && txEmail === targetEmail) ||
        (targetPhone.length >= 8 && txPhone === targetPhone)
      );
    }) ||
    (candidates.length === 1 ? candidates[0] : undefined);

  if (!matched) {
    return { verified: false, statusText: 'PENDING' };
  }

  const candidateId = String(matched.id || matched.payment_id);
  const confirmed = await verifySaspayPaymentStrictly(apiKey, candidateId);
  if (confirmed.verified && !consumedTxIds.has(confirmed.paymentId)) {
    return {
      verified: true,
      paymentId: confirmed.paymentId,
      charged: confirmed.charged,
      netAmount: confirmed.netAmount,
      statusText: 'SUCCESS',
    };
  }

  return { verified: false, statusText: confirmed.status };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // 1. SasPay Webhook Endpoint (raw body HMAC-SHA256 verification, timestamp <= 300s)
  app.post(
    '/api/webhooks/saspay',
    express.raw({ type: 'application/json', limit: '128kb' }),
    (req, res) => {
      const webhookSecret = getSaspayWebhookSecret();
      if (!webhookSecret) {
        res.status(503).json({ error: 'SASPAY_WEBHOOK_SECRET non configuré.' });
        return;
      }

      const signature = (req.header('x-webhook-signature') || '').trim().toLowerCase();
      const timestamp = (req.header('x-webhook-timestamp') || '').trim();
      const headerEvent = (req.header('x-webhook-event') || '').trim().toLowerCase();

      if (!signature || !timestamp) {
        res.status(400).json({ error: 'En-têtes de signature manquants.' });
        return;
      }

      const tsNum = Number(timestamp);
      const tsSec = tsNum > 1e12 ? Math.floor(tsNum / 1000) : tsNum;
      const nowSec = Math.floor(Date.now() / 1000);
      if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 300) {
        res.status(401).json({ error: 'Horodatage webhook expiré (> 300s).' });
        return;
      }

      const rawBodyBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from('', 'utf8');
      const signedPayload = Buffer.concat([
        Buffer.from(`${timestamp}.`, 'utf8'),
        rawBodyBuffer,
      ]);
      const computedHex = crypto
        .createHmac('sha256', webhookSecret)
        .update(signedPayload)
        .digest('hex')
        .toLowerCase();

      const sigBuf = Buffer.from(signature, 'utf8');
      const expectedBuf = Buffer.from(computedHex, 'utf8');
      if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        res.status(401).json({ error: 'Signature webhook invalide.' });
        return;
      }

      let payload: Record<string, any>;
      try {
        payload = JSON.parse(rawBodyBuffer.toString('utf8')) as Record<string, any>;
      } catch {
        res.status(400).json({ error: 'Corps JSON invalide.' });
        return;
      }

      const eventName = String(payload?.event || headerEvent || '').toLowerCase();
      const data = (payload?.data && typeof payload.data === 'object' ? payload.data : {}) as Record<
        string,
        any
      >;

      // Respond immediately for webhook.test
      if (eventName === 'webhook.test') {
        res.json({ received: true, event: 'webhook.test' });
        return;
      }

      const paymentId = String(data?.payment_id || data?.id || data?.reference || '').trim();
      const tracked = paymentId ? saspayPayments.get(paymentId) : undefined;

      if (eventName === 'transaction.failed' || eventName === 'transaction.cancelled') {
        if (tracked && !tracked.delivered) {
          saspayPayments.set(paymentId, {
            ...tracked,
            status: eventName === 'transaction.cancelled' ? 'CANCELLED' : 'FAILED',
            updatedAt: new Date().toISOString(),
          });
          persistSubscriptions();
        }
        res.json({ received: true, event: eventName, delivered: false });
        return;
      }

      const txStatus = normalizeSaspayStatus(data?.status);
      const isSuccessEvent = eventName === 'transaction.success' || txStatus === 'SUCCESS';
      if (!isSuccessEvent || !paymentId) {
        res.json({ received: true, event: eventName, delivered: false });
        return;
      }

      // Idempotent guard: never deliver twice
      if (consumedTxIds.has(paymentId) || tracked?.delivered) {
        res.json({ received: true, duplicate: true, delivered: true });
        return;
      }

      const charged = data?.charged != null ? String(data.charged) : null;
      const netAmount = data?.net_amount != null ? String(data.net_amount) : null;

      if (tracked) {
        const updatedTracked: SaspayTrackedPayment = {
          ...tracked,
          status: 'SUCCESS',
          charged: charged ?? tracked.charged ?? null,
          netAmount: netAmount ?? tracked.netAmount ?? null,
          delivered: true,
          updatedAt: new Date().toISOString(),
        };
        saspayPayments.set(paymentId, updatedTracked);
        consumedTxIds.add(paymentId);

        if (tracked.scope === 'subscription') {
          activateWorkspaceSubscription({
            workspaceId: tracked.workspaceId,
            paymentRef: paymentId,
            chargedAmount: updatedTracked.charged,
            netAmount: updatedTracked.netAmount,
            activatedByEmail: tracked.customerEmail || data?.customer?.email || null,
            checkoutRefToRemove: tracked.reference,
          });
        } else {
          persistSubscriptions();
        }
        res.json({ received: true, delivered: true });
        return;
      }

      // Match pending subscription checkout if webhook came from hosted link or checkout-session
      const paidNumeric = Number(data?.charged ?? data?.amount ?? data?.net_amount ?? 0);
      const meta = (data?.metadata && typeof data.metadata === 'object' ? data.metadata : {}) as Record<
        string,
        any
      >;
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
        const txEmail = String(data?.customer?.email || data?.customer_email || '')
          .trim()
          .toLowerCase();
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

      if (targetWorkspaceId && paidNumeric >= ANNUAL_PRICE_AMOUNT) {
        activateWorkspaceSubscription({
          workspaceId: targetWorkspaceId,
          paymentRef: paymentId,
          chargedAmount: charged,
          netAmount,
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

  // 2. SasPay Mobile Money Configuration (Countries & Mobile Money-only Rates)
  app.get('/api/saspay/config', requireWorkspaceAuth, async (_req: AuthenticatedRequest, res) => {
    const apiKey = getSaspayApiKey();
    const webhookSecret = getSaspayWebhookSecret();
    let countries = FALLBACK_COUNTRIES;
    let networks = FALLBACK_MOBILE_MONEY_NETWORKS;
    let liveCatalogLoaded = false;

    const countriesRes = await saspayRequest({
      method: 'GET',
      path: '/countries/',
      allowPublic: true,
    }).catch(() => null);

    if (countriesRes?.ok) {
      const list = Array.isArray(countriesRes.raw?.data)
        ? countriesRes.raw.data
        : Array.isArray(countriesRes.raw?.results)
        ? countriesRes.raw.results
        : Array.isArray(countriesRes.raw)
        ? countriesRes.raw
        : [];
      if (list.length > 0) {
        countries = list
          .map((c: Record<string, any>) => ({
            code: String(c?.code || c?.iso_code || '').toUpperCase(),
            name: String(c?.name || c?.label || c?.code || ''),
            currency: String(c?.currency || 'XOF').toUpperCase(),
          }))
          .filter((c) => c.code.length === 2);
      }
    }

    if (apiKey) {
      const ratesRes = await saspayRequest({
        method: 'GET',
        path: '/pricing/my-rates/',
        apiKey,
      }).catch(() => null);

      if (ratesRes?.ok) {
        const list = Array.isArray(ratesRes.raw?.data)
          ? ratesRes.raw.data
          : Array.isArray(ratesRes.raw?.results)
          ? ratesRes.raw.results
          : Array.isArray(ratesRes.data?.networks)
          ? ratesRes.data.networks
          : [];
        const mobileMoneyOnly = list
          .filter((item: Record<string, any>) => {
            const code = String(item?.network || item?.code || '');
            const label = String(item?.name || item?.network_name || item?.method || '');
            return code && !isNonMobileMoneyMethod(code, label);
          })
          .map((item: Record<string, any>) => ({
            code: String(item?.network || item?.code),
            name: String(item?.name || item?.network_name || item?.network || item?.code),
            country: String(item?.country || 'CM').toUpperCase(),
            currency: String(item?.currency || 'XOF').toUpperCase(),
            otpRequired: Boolean(item?.otp_required),
          }));

        if (mobileMoneyOnly.length > 0) {
          networks = mobileMoneyOnly;
          liveCatalogLoaded = true;
        }
      }
    }

    res.json({
      provider: 'saspay',
      channelType: 'mobile_money_only',
      apiConfigured: apiKey.length > 0,
      webhookConfigured: webhookSecret.length > 0,
      isTestMode: apiKey.startsWith('sk_test_'),
      liveCatalogLoaded,
      countries,
      networks,
      paymentLinkUrl: getPaymentLinkUrl(),
    });
  });

  // 3. SasPay Softpay Mobile Money Push (POST /payments/softpay/)
  app.post('/api/saspay/payments/softpay', requireWorkspaceAuth, async (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const apiKey = getSaspayApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'SASPAY_API_KEY non configurée côté serveur. Ajoutez votre clé SasPay dans Settings -> Secrets.',
      });
      return;
    }

    const scope: 'subscription' | 'pos' = req.body?.scope === 'subscription' ? 'subscription' : 'pos';
    const rawAmount = scope === 'subscription' ? ANNUAL_PRICE_AMOUNT : Number(req.body?.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      res.status(400).json({ error: 'Montant Mobile Money invalide.' });
      return;
    }

    const country = String(req.body?.country || 'CM').trim().toUpperCase().slice(0, 2);
    const network = String(req.body?.network || '').trim();
    if (!network || isNonMobileMoneyMethod(network, network)) {
      res.status(400).json({ error: 'Réseau Mobile Money invalide (cartes et PayPal désactivés).' });
      return;
    }

    const currency = String(req.body?.currency || (country === 'CM' || country === 'GA' ? 'XAF' : 'XOF'))
      .trim()
      .toUpperCase()
      .slice(0, 3);

    const customerPhoneRaw = String(req.body?.customer?.phone || req.body?.phone || '').trim();
    const customerPhone = sanitizePhoneE164(customerPhoneRaw, country);
    if (!customerPhone || customerPhone.replace(/\D/g, '').length < 8) {
      res.status(400).json({ error: 'Numéro de téléphone Mobile Money invalide.' });
      return;
    }

    const customerEmail = String(
      req.body?.customer?.email || req.body?.email || session.email || 'client@entreprise.local'
    )
      .trim()
      .slice(0, 120);
    const fullName = String(
      req.body?.customer?.name ||
        [req.body?.customer?.first_name, req.body?.customer?.last_name].filter(Boolean).join(' ') ||
        session.name ||
        'Client Mobile Money'
    ).trim();
    const [firstName, ...restName] = fullName.split(/\s+/);
    const lastName = restName.join(' ') || 'Client';

    const otp = typeof req.body?.otp === 'string' && req.body.otp.trim() ? req.body.otp.trim() : undefined;
    const feeChargeMode =
      req.body?.fee_charge_mode === 'ADD_ON' || req.body?.fee_charge_mode === 'DEDUCTED'
        ? req.body.fee_charge_mode
        : undefined;

    const reference =
      typeof req.body?.reference === 'string' && TX_REFERENCE_REGEX.test(req.body.reference.trim())
        ? req.body.reference.trim()
        : `${scope === 'subscription' ? 'SUB' : 'POS'}-${Date.now()}-${crypto
            .randomBytes(3)
            .toString('hex')
            .toUpperCase()}`;

    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim().length >= 8
        ? req.body.idempotencyKey.trim().slice(0, 128)
        : crypto.randomUUID();

    const amountDecimal = formatSaspayDecimalAmount(rawAmount);
    const description =
      typeof req.body?.description === 'string' && req.body.description.trim()
        ? req.body.description.trim().slice(0, 160)
        : scope === 'subscription'
        ? `Abonnement Annuel Pro (${session.workspaceId})`
        : `Vente POS Mobile Money (${reference})`;

    const saspayPayload: Record<string, unknown> = {
      amount: amountDecimal,
      currency,
      country,
      network,
      description,
      customer: {
        email: customerEmail,
        first_name: firstName || 'Client',
        last_name: lastName,
        phone: customerPhone,
      },
      metadata: {
        workspaceId: session.workspaceId,
        reference,
        scope,
        ...(req.body?.metadata && typeof req.body.metadata === 'object' ? req.body.metadata : {}),
      },
      ...(otp ? { otp } : {}),
      ...(feeChargeMode ? { fee_charge_mode: feeChargeMode } : {}),
    };

    const result = await saspayRequest({
      method: 'POST',
      path: '/payments/softpay/',
      apiKey,
      idempotencyKey,
      body: saspayPayload,
    });

    if (!result.ok) {
      res.status(result.status >= 400 && result.status < 600 ? result.status : 502).json({
        error: result.errorMessage || 'Échec du paiement Mobile Money SasPay.',
        code: result.errorCode,
      });
      return;
    }

    const paymentId = String(result.data?.id || result.data?.payment_id || reference);
    const status = normalizeSaspayStatus(result.data?.status);
    const rawCheckoutUrl =
      typeof result.data?.checkout_url === 'string' ? result.data.checkout_url.trim() : '';
    const checkoutUrl = rawCheckoutUrl && isSafeSaspayRedirectUrl(rawCheckoutUrl) ? rawCheckoutUrl : null;
    const charged = result.data?.charged != null ? String(result.data.charged) : null;
    const netAmount = result.data?.net_amount != null ? String(result.data.net_amount) : null;
    const nowIso = new Date().toISOString();

    const tracked: SaspayTrackedPayment = {
      paymentId,
      reference,
      idempotencyKey,
      workspaceId: session.workspaceId,
      scope,
      amountDecimal,
      charged,
      netAmount,
      currency,
      country,
      network,
      status,
      checkoutUrl,
      delivered: false,
      customerEmail,
      customerPhone,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saspayPayments.set(paymentId, tracked);

    if (scope === 'subscription') {
      pendingCheckouts.set(reference, {
        reference,
        gatewayTxId: paymentId,
        idempotencyKey,
        workspaceId: session.workspaceId,
        provider: 'saspay',
        mode: 'softpay',
        amount: rawAmount,
        amountDecimal,
        currency,
        country,
        network,
        customerEmail,
        customerPhone,
        checkoutUrl,
        createdAt: nowIso,
      });
    }
    persistSubscriptions();

    res.json({
      ok: true,
      paymentId,
      reference,
      idempotencyKey,
      status,
      checkoutUrl,
      charged,
      netAmount,
      currency,
      requiresOtpConfirmation: Boolean(result.data?.requires_otp || result.data?.otp_required),
      message: checkoutUrl
        ? 'Redirection requise vers SasPay pour finaliser votre paiement Mobile Money.'
        : 'Demande Mobile Money envoyée sur votre téléphone. Validez avec votre code secret puis vérifiez le statut.',
    });
  });

  // 4. SasPay OTP Confirmation (POST /payments/{payment_id}/confirm-otp/)
  app.post(
    '/api/saspay/payments/:paymentId/confirm-otp',
    requireWorkspaceAuth,
    async (req: AuthenticatedRequest, res) => {
      const session = req.session!;
      const apiKey = getSaspayApiKey();
      const paymentId = String(req.params.paymentId || '').trim();
      const otp = String(req.body?.otp || '').trim();

      if (!TX_REFERENCE_REGEX.test(paymentId) || !otp) {
        res.status(400).json({ error: 'Identifiant de paiement ou code OTP manquant.' });
        return;
      }

      const tracked = saspayPayments.get(paymentId);
      if (tracked && tracked.workspaceId !== session.workspaceId) {
        res.status(403).json({ error: 'Accès non autorisé à ce paiement.' });
        return;
      }

      const result = await saspayRequest({
        method: 'POST',
        path: `/payments/${encodeURIComponent(paymentId)}/confirm-otp/`,
        apiKey,
        body: { otp },
      });

      if (!result.ok) {
        res.status(result.status >= 400 && result.status < 600 ? result.status : 502).json({
          error: result.errorMessage || 'Code OTP invalide ou expiré.',
          code: result.errorCode,
        });
        return;
      }

      res.json({
        ok: true,
        paymentId,
        status: normalizeSaspayStatus(result.data?.status),
        message: 'OTP transmis. Vérification du statut SasPay en cours.',
      });
    }
  );

  // 5. SasPay Retry Payment (POST /payments/{payment_id}/retry/ with SAME Idempotency-Key)
  app.post(
    '/api/saspay/payments/:paymentId/retry',
    requireWorkspaceAuth,
    async (req: AuthenticatedRequest, res) => {
      const session = req.session!;
      const apiKey = getSaspayApiKey();
      const paymentId = String(req.params.paymentId || '').trim();
      if (!TX_REFERENCE_REGEX.test(paymentId)) {
        res.status(400).json({ error: 'Identifiant de paiement invalide.' });
        return;
      }

      const tracked = saspayPayments.get(paymentId);
      if (tracked && tracked.workspaceId !== session.workspaceId) {
        res.status(403).json({ error: 'Accès non autorisé à ce paiement.' });
        return;
      }

      const idempotencyKey =
        tracked?.idempotencyKey ||
        (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) ||
        crypto.randomUUID();

      const result = await saspayRequest({
        method: 'POST',
        path: `/payments/${encodeURIComponent(paymentId)}/retry/`,
        apiKey,
        idempotencyKey,
        body: {},
      });

      if (!result.ok) {
        res.status(result.status >= 400 && result.status < 600 ? result.status : 502).json({
          error: result.errorMessage || 'Impossible de relancer le paiement SasPay.',
          code: result.errorCode,
        });
        return;
      }

      const status = normalizeSaspayStatus(result.data?.status);
      const rawCheckoutUrl =
        typeof result.data?.checkout_url === 'string' ? result.data.checkout_url.trim() : '';
      const checkoutUrl = rawCheckoutUrl && isSafeSaspayRedirectUrl(rawCheckoutUrl) ? rawCheckoutUrl : null;

      if (tracked) {
        saspayPayments.set(paymentId, {
          ...tracked,
          status,
          checkoutUrl: checkoutUrl ?? tracked.checkoutUrl,
          updatedAt: new Date().toISOString(),
        });
        persistSubscriptions();
      }

      res.json({
        ok: true,
        paymentId,
        status,
        checkoutUrl,
      });
    }
  );

  // 6. SasPay Strict Payment Verification (GET /payments/{payment_id}/verify/ -> SUCCESS only!)
  app.get(
    '/api/saspay/payments/:paymentId/verify',
    requireWorkspaceAuth,
    async (req: AuthenticatedRequest, res) => {
      const session = req.session!;
      const apiKey = getSaspayApiKey();
      const paymentId = String(req.params.paymentId || '').trim();

      if (!TX_REFERENCE_REGEX.test(paymentId)) {
        res.status(400).json({ error: 'Identifiant de paiement SasPay invalide.' });
        return;
      }

      const tracked = saspayPayments.get(paymentId);
      if (tracked && tracked.workspaceId !== session.workspaceId) {
        res.status(403).json({ error: 'Accès non autorisé à ce paiement.' });
        return;
      }

      if (!apiKey) {
        res.status(503).json({ error: 'SASPAY_API_KEY non configurée côté serveur.' });
        return;
      }

      const verified = await verifySaspayPaymentStrictly(apiKey, paymentId);
      if (verified.httpStatus && verified.httpStatus >= 400 && verified.errorMessage) {
        res.status(verified.httpStatus).json({
          verified: false,
          status: verified.status,
          error: verified.errorMessage,
        });
        return;
      }

      let subscriptionStatus: ReturnType<typeof buildStatusResponse> | undefined;
      let alreadyDelivered = Boolean(tracked?.delivered || consumedTxIds.has(verified.paymentId));

      if (verified.verified) {
        if (tracked) {
          const updated: SaspayTrackedPayment = {
            ...tracked,
            status: 'SUCCESS',
            charged: verified.charged,
            netAmount: verified.netAmount,
            delivered: true,
            updatedAt: new Date().toISOString(),
          };
          saspayPayments.set(paymentId, updated);
          if (!alreadyDelivered && tracked.scope === 'subscription') {
            const activated = activateWorkspaceSubscription({
              workspaceId: session.workspaceId,
              paymentRef: verified.paymentId,
              chargedAmount: verified.charged,
              netAmount: verified.netAmount,
              activatedByEmail: tracked.customerEmail || session.email || null,
              checkoutRefToRemove: tracked.reference,
            });
            subscriptionStatus = buildStatusResponse(activated);
          } else {
            consumedTxIds.add(verified.paymentId);
            persistSubscriptions();
          }
        } else {
          consumedTxIds.add(verified.paymentId);
          persistSubscriptions();
        }
      } else if (tracked && (verified.status === 'FAILED' || verified.status === 'CANCELLED')) {
        saspayPayments.set(paymentId, {
          ...tracked,
          status: verified.status,
          updatedAt: new Date().toISOString(),
        });
        persistSubscriptions();
      }

      res.json({
        verified: verified.verified,
        status: verified.status,
        paymentId: verified.paymentId,
        charged: verified.charged,
        netAmount: verified.netAmount,
        currency: verified.currency,
        delivered: verified.verified,
        alreadyDelivered,
        ...(subscriptionStatus ? { subscriptionStatus } : {}),
      });
    }
  );

  // 7. Hosted SasPay Checkout Session (POST /checkout-sessions/ per OpenAPI spec)
  app.post(
    '/api/saspay/checkout-sessions',
    requireWorkspaceAuth,
    async (req: AuthenticatedRequest, res) => {
      const session = req.session!;
      const apiKey = getSaspayApiKey();
      if (!apiKey) {
        res.status(503).json({
          error: 'SASPAY_API_KEY non configurée côté serveur.',
        });
        return;
      }

      const scope: 'subscription' | 'pos' = req.body?.scope === 'subscription' ? 'subscription' : 'pos';
      const rawAmount = scope === 'subscription' ? ANNUAL_PRICE_AMOUNT : Number(req.body?.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        res.status(400).json({ error: 'Montant invalide.' });
        return;
      }

      const country = String(req.body?.country || 'CM').trim().toUpperCase().slice(0, 2);
      const currency = String(req.body?.currency || (country === 'CM' || country === 'GA' ? 'XAF' : 'XOF'))
        .trim()
        .toUpperCase()
        .slice(0, 3);
      const customerEmail = String(req.body?.customer_email || req.body?.email || session.email || 'client@entreprise.local')
        .trim()
        .slice(0, 120);
      const customerName = String(req.body?.customer_name || req.body?.customerName || session.name || 'Client Pro')
        .trim()
        .slice(0, 80);
      const customerPhone = sanitizePhoneE164(req.body?.customer_phone || req.body?.phone, country);
      const reference = `CHK-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const appUrl = getSafeAppUrl();

      const body: Record<string, unknown> = {
        amount: formatSaspayDecimalAmount(rawAmount),
        currency,
        country,
        description:
          typeof req.body?.description === 'string' && req.body.description.trim()
            ? req.body.description.trim().slice(0, 160)
            : `Paiement Mobile Money (${reference})`,
        customer_email: customerEmail,
        customer_name: customerName,
        ...(customerPhone ? { customer_phone: customerPhone } : {}),
        ...(appUrl ? { return_url: `${appUrl}?subscription_ref=${encodeURIComponent(reference)}` } : {}),
        metadata: {
          workspaceId: session.workspaceId,
          reference,
          scope,
        },
      };

      const result = await saspayRequest({
        method: 'POST',
        path: '/checkout-sessions/',
        apiKey,
        body,
      });

      if (!result.ok) {
        res.status(result.status >= 400 && result.status < 600 ? result.status : 502).json({
          error: result.errorMessage || 'Impossible de créer la session SasPay.',
          code: result.errorCode,
        });
        return;
      }

      const sessionId = String(result.data?.id || result.data?.slug || reference);
      const rawUrl = String(result.data?.checkout_url || '').trim();
      const checkoutUrl = isSafeSaspayRedirectUrl(rawUrl) ? rawUrl : null;
      if (!checkoutUrl) {
        res.status(502).json({ error: 'URL de paiement SasPay invalide ou manquante.' });
        return;
      }

      const nowIso = new Date().toISOString();
      if (scope === 'subscription') {
        pendingCheckouts.set(reference, {
          reference,
          gatewayTxId: sessionId,
          idempotencyKey: reference,
          workspaceId: session.workspaceId,
          provider: 'saspay',
          mode: 'checkout',
          amount: rawAmount,
          amountDecimal: formatSaspayDecimalAmount(rawAmount),
          currency,
          country,
          customerEmail,
          customerPhone: customerPhone || undefined,
          checkoutUrl,
          createdAt: nowIso,
        });
        persistSubscriptions();
      }

      res.json({
        ok: true,
        sessionId,
        slug: result.data?.slug || null,
        reference,
        checkoutUrl,
      });
    }
  );

  // 8. Subscription Routes (SasPay Mobile Money Only)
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

    const apiKey = getSaspayApiKey();
    if (apiKey) {
      if (requestedPaymentId && TX_REFERENCE_REGEX.test(requestedPaymentId) && !consumedTxIds.has(requestedPaymentId)) {
        const direct = await verifySaspayPaymentStrictly(apiKey, requestedPaymentId);
        if (direct.verified && !consumedTxIds.has(direct.paymentId)) {
          const activated = activateWorkspaceSubscription({
            workspaceId: session.workspaceId,
            paymentRef: direct.paymentId,
            chargedAmount: direct.charged,
            netAmount: direct.netAmount,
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
        const detected = await detectRecentSaspayPaymentForCheckout(apiKey, checkout);
        if (detected.verified && detected.paymentId && !consumedTxIds.has(detected.paymentId)) {
          const activated = activateWorkspaceSubscription({
            workspaceId: session.workspaceId,
            paymentRef: detected.paymentId,
            chargedAmount: detected.charged,
            netAmount: detected.netAmount,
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
        message: `Limite de ${FREE_OPERATIONS_LIMIT} opérations gratuites atteinte. Activez l’abonnement annuel de 25 000 FCFA/an via SasPay Mobile Money pour continuer.`,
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
    const apiKey = getSaspayApiKey();
    const customerEmail =
      typeof req.body?.email === 'string' && req.body.email.trim()
        ? req.body.email.trim().slice(0, 120)
        : session.email || 'facturation@entreprise.local';
    const customerName =
      typeof req.body?.customerName === 'string' && req.body.customerName.trim()
        ? req.body.customerName.trim().slice(0, 80)
        : session.name || 'Client Pro';
    const country = String(req.body?.country || 'CM').trim().toUpperCase().slice(0, 2);
    const network = typeof req.body?.network === 'string' ? req.body.network.trim() : '';
    const otp = typeof req.body?.otp === 'string' && req.body.otp.trim() ? req.body.otp.trim() : undefined;
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 32) : '';
    const customerPhone = rawPhone ? sanitizePhoneE164(rawPhone, country) : '';

    if (network && isNonMobileMoneyMethod(network, network)) {
      res.status(400).json({ error: 'Seul le paiement Mobile Money SasPay est autorisé (pas de carte ni PayPal).' });
      return;
    }

    const reference = `SUB-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim().length >= 8
        ? req.body.idempotencyKey.trim().slice(0, 128)
        : crypto.randomUUID();

    const amountDecimal = formatSaspayDecimalAmount(ANNUAL_PRICE_AMOUNT);
    const currency = country === 'CM' || country === 'GA' ? 'XAF' : 'XOF';
    const paymentLinkUrl = getPaymentLinkUrl();

    let checkoutUrl: string | null = paymentLinkUrl;
    let gatewayTxId = reference;
    let mode: 'softpay' | 'checkout' | 'link' = 'link';
    let saspayMessage =
      'Réglez 25 000 FCFA via SasPay Mobile Money. Votre abonnement sera activé dès confirmation SUCCESS.';

    if (apiKey) {
      // Flow A: Direct Mobile Money Softpay when network + phone are provided
      if (network && customerPhone && customerPhone.replace(/\D/g, '').length >= 8) {
        const [firstName, ...restName] = customerName.split(/\s+/);
        const lastName = restName.join(' ') || 'Client';

        const softpayRes = await saspayRequest({
          method: 'POST',
          path: '/payments/softpay/',
          apiKey,
          idempotencyKey,
          body: {
            amount: amountDecimal,
            currency,
            country,
            network,
            description: `Abonnement Annuel Pro (${session.workspaceId})`,
            customer: {
              email: customerEmail,
              first_name: firstName || 'Client',
              last_name: lastName,
              phone: customerPhone,
            },
            metadata: {
              workspaceId: session.workspaceId,
              reference,
              scope: 'subscription',
            },
            ...(otp ? { otp } : {}),
          },
        });

        if (!softpayRes.ok) {
          res.status(softpayRes.status >= 400 && softpayRes.status < 600 ? softpayRes.status : 502).json({
            error: softpayRes.errorMessage || 'Échec de l’initiation Mobile Money SasPay.',
            code: softpayRes.errorCode,
          });
          return;
        }

        gatewayTxId = String(softpayRes.data?.id || softpayRes.data?.payment_id || reference);
        const rawUrl =
          typeof softpayRes.data?.checkout_url === 'string' ? softpayRes.data.checkout_url.trim() : '';
        checkoutUrl = rawUrl && isSafeSaspayRedirectUrl(rawUrl) ? rawUrl : null;
        mode = 'softpay';
        saspayMessage = checkoutUrl
          ? 'Ouvrez le lien SasPay Mobile Money ci-dessous pour finaliser le paiement.'
          : 'Demande Mobile Money envoyée sur votre téléphone. Confirmez le paiement pour activer votre abonnement.';

        saspayPayments.set(gatewayTxId, {
          paymentId: gatewayTxId,
          reference,
          idempotencyKey,
          workspaceId: session.workspaceId,
          scope: 'subscription',
          amountDecimal,
          charged: softpayRes.data?.charged != null ? String(softpayRes.data.charged) : null,
          netAmount: softpayRes.data?.net_amount != null ? String(softpayRes.data.net_amount) : null,
          currency,
          country,
          network,
          status: normalizeSaspayStatus(softpayRes.data?.status),
          checkoutUrl,
          delivered: false,
          customerEmail,
          customerPhone,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      } else {
        // Flow B: Hosted SasPay Checkout Session (POST /checkout-sessions/)
        const appUrl = getSafeAppUrl();
        const sessionRes = await saspayRequest({
          method: 'POST',
          path: '/checkout-sessions/',
          apiKey,
          body: {
            amount: amountDecimal,
            currency,
            country,
            description: `Abonnement Annuel Pro (${session.workspaceId})`,
            customer_email: customerEmail,
            customer_name: customerName,
            ...(customerPhone ? { customer_phone: customerPhone } : {}),
            ...(appUrl ? { return_url: `${appUrl}?subscription_ref=${encodeURIComponent(reference)}` } : {}),
            metadata: {
              workspaceId: session.workspaceId,
              reference,
              scope: 'subscription',
            },
          },
        });

        if (sessionRes.ok) {
          const sessionUrl = String(sessionRes.data?.checkout_url || '').trim();
          const sessionId = String(sessionRes.data?.id || sessionRes.data?.slug || '');
          if (isSafeSaspayRedirectUrl(sessionUrl) && sessionId && TX_REFERENCE_REGEX.test(sessionId)) {
            checkoutUrl = sessionUrl;
            gatewayTxId = sessionId;
            mode = 'checkout';
          }
        }
      }
    }

    const pendingRecord: PendingCheckoutRecord = {
      reference,
      gatewayTxId,
      idempotencyKey,
      workspaceId: session.workspaceId,
      provider: 'saspay',
      mode,
      amount: ANNUAL_PRICE_AMOUNT,
      amountDecimal,
      currency,
      country,
      network: network || undefined,
      customerEmail: customerEmail || undefined,
      customerPhone: customerPhone || undefined,
      checkoutUrl,
      createdAt: new Date().toISOString(),
    };
    pendingCheckouts.set(reference, pendingRecord);
    persistSubscriptions();

    res.json({
      mode,
      reference,
      gatewayTxId,
      idempotencyKey,
      provider: 'saspay',
      amount: ANNUAL_PRICE_AMOUNT,
      amountDecimal,
      currency,
      checkoutUrl,
      autoDetectEnabled: Boolean(apiKey || getSaspayWebhookSecret()),
      message: saspayMessage,
    });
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

    const apiKey = getSaspayApiKey();
    const externalRef =
      typeof req.body?.externalRef === 'string' ? req.body.externalRef.trim() : '';
    let resolvedPaymentRef = externalRef || checkout.gatewayTxId || checkout.reference;
    let chargedAmount: string | null = null;
    let netAmount: string | null = null;

    if (apiKey) {
      if (externalRef && TX_REFERENCE_REGEX.test(externalRef)) {
        if (consumedTxIds.has(externalRef)) {
          res.status(409).json({ error: 'Cette référence de paiement SasPay a déjà été utilisée.' });
          return;
        }
        const direct = await verifySaspayPaymentStrictly(apiKey, externalRef);
        if (direct.verified) {
          if (consumedTxIds.has(direct.paymentId)) {
            res.status(409).json({ error: 'Cette référence de paiement SasPay a déjà été utilisée.' });
            return;
          }
          resolvedPaymentRef = direct.paymentId;
          chargedAmount = direct.charged;
          netAmount = direct.netAmount;
        } else {
          const auto = await detectRecentSaspayPaymentForCheckout(apiKey, checkout);
          if (!auto.verified || !auto.paymentId) {
            res.status(402).json({
              error: `Paiement SasPay non encore confirmé (statut : ${direct.status}). Seul le statut SUCCESS active l’abonnement.`,
            });
            return;
          }
          resolvedPaymentRef = auto.paymentId;
          chargedAmount = auto.charged ?? null;
          netAmount = auto.netAmount ?? null;
        }
      } else {
        const auto = await detectRecentSaspayPaymentForCheckout(apiKey, checkout);
        if (!auto.verified || !auto.paymentId) {
          res.status(402).json({
            error: 'Paiement SasPay en attente de confirmation (PENDING). L’activation se fera automatiquement dès réception du statut SUCCESS.',
          });
          return;
        }
        resolvedPaymentRef = auto.paymentId;
        chargedAmount = auto.charged ?? null;
        netAmount = auto.netAmount ?? null;
      }
    } else {
      res.status(503).json({
        error:
          'SASPAY_API_KEY non configurée côté serveur. La vérification SasPay (statut SUCCESS) est requise pour activer l’abonnement.',
      });
      return;
    }

    const activated = activateWorkspaceSubscription({
      workspaceId: session.workspaceId,
      paymentRef: resolvedPaymentRef,
      chargedAmount,
      netAmount,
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
      server: { middlewareMode: true, hmr: false },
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
