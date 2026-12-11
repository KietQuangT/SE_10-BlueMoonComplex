import {
  ApiHttpError,
  fetchCurrentUser,
  getAuthenticated,
  sendAuthenticatedWrite,
} from './client';
import type { RoleCode } from '../types/domain';

export type PaymentRequestStatus =
  | 'PENDING'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'CONFIRMED'
  | 'REJECTED';

export type PaymentRequestScope = 'ALL' | 'SINGLE';
export type ReceiptMethod = 'CASH' | 'QR_SIM';

export interface PaymentRequestItem {
  invoiceId: number;
  period: string;
  amount: string;
}

export interface ResidentPaymentRequest {
  requestId: number;
  status: PaymentRequestStatus;
  amount: string;
  householdCode: string;
  accountNumber: string;
  qrPayload?: string;
  notice: string;
  stale: boolean;
  createdAt: string;
  expiresAt: string;
  items: PaymentRequestItem[];
}

export interface PendingPaymentRequest {
  requestId: number;
  householdId: number;
  householdCode: string;
  scope: PaymentRequestScope;
  amount: string;
  status: PaymentRequestStatus;
  createdAt: string;
  expiresAt: string;
  items: PaymentRequestItem[];
}

export interface PaymentRequestPage {
  content: PendingPaymentRequest[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface DecisionReceipt {
  receiptId: number;
  invoiceId: number;
  amount: string;
}

export interface PaymentRequestDecision {
  requestId: number;
  status: 'CONFIRMED' | 'REJECTED';
  amount: string;
  receipts: DecisionReceipt[];
}

export interface PrintableReceipt {
  receiptId: number;
  householdCode: string;
  apartmentCode: string;
  period: string;
  paidOn: string;
  method: ReceiptMethod;
  amount: string;
  appliedAmount: string;
  creditAmount: string;
  disclaimer: string;
  notice: string | null;
}

export type PendingV223Scope = 'resident' | 'accountant';
export type PendingV223Kind = 'create' | 'cancel' | 'confirm' | 'reject';

export interface PendingV223CommandMeta {
  requestId?: number;
  invoiceId?: number | null;
  householdCode?: string;
  amount?: string;
  items?: Array<{ invoiceId: number; period: string }>;
}

export interface PendingV223Command {
  kind: PendingV223Kind;
  url: string;
  body: Record<string, string | number>;
  label: string;
  meta?: PendingV223CommandMeta;
}

export class PaymentRequestActorChangedError extends Error {
  constructor(message = 'Tài khoản hoặc hộ gia đình đang đăng nhập đã thay đổi.') {
    super(message);
    this.name = 'PaymentRequestActorChangedError';
  }
}

export class MalformedPaymentResponseError extends Error {
  constructor(message = 'Dữ liệu máy chủ trả về không đúng định dạng. Vui lòng thử lại.') {
    super(message);
    this.name = 'MalformedPaymentResponseError';
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMAND_URL_BY_KIND: Record<PendingV223Kind, RegExp> = {
  create: /^\/api\/v1\/resident\/payment-requests$/,
  cancel: /^\/api\/v1\/resident\/payment-requests\/\d+\/cancel$/,
  confirm: /^\/api\/v1\/payment-requests\/\d+\/confirm$/,
  reject: /^\/api\/v1\/payment-requests\/\d+\/reject$/,
};

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function isUnknownWriteOutcome(err: unknown): boolean {
  if (err instanceof PaymentRequestActorChangedError) return false;
  if (err instanceof MalformedPaymentResponseError) return true;
  return !(err instanceof ApiHttpError) || err.problem.status >= 500 || err.problem.status === 401;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function assertItems(raw: unknown): PaymentRequestItem[] {
  if (!Array.isArray(raw)) throw new MalformedPaymentResponseError();
  return raw.map((item) => {
    if (
      !isObject(item) ||
      !isPositiveInt(item.invoiceId) ||
      typeof item.period !== 'string' ||
      typeof item.amount !== 'string'
    ) {
      throw new MalformedPaymentResponseError();
    }
    return { invoiceId: item.invoiceId, period: item.period, amount: item.amount };
  });
}

export function validateResidentPaymentRequest(raw: unknown): ResidentPaymentRequest {
  if (
    !isObject(raw) ||
    !isPositiveInt(raw.requestId) ||
    !isNonEmptyString(raw.status) ||
    typeof raw.amount !== 'string' ||
    typeof raw.householdCode !== 'string' ||
    typeof raw.accountNumber !== 'string' ||
    typeof raw.notice !== 'string' ||
    typeof raw.stale !== 'boolean' ||
    typeof raw.createdAt !== 'string' ||
    typeof raw.expiresAt !== 'string'
  ) {
    throw new MalformedPaymentResponseError();
  }
  const qrPayload =
    raw.qrPayload === undefined || raw.qrPayload === null
      ? undefined
      : typeof raw.qrPayload === 'string'
        ? raw.qrPayload
        : (() => {
            throw new MalformedPaymentResponseError();
          })();
  return {
    requestId: raw.requestId,
    status: raw.status as PaymentRequestStatus,
    amount: raw.amount,
    householdCode: raw.householdCode,
    accountNumber: raw.accountNumber,
    qrPayload,
    notice: raw.notice,
    stale: raw.stale,
    createdAt: raw.createdAt,
    expiresAt: raw.expiresAt,
    items: assertItems(raw.items),
  };
}

export function validateDecisionPage(raw: unknown): PaymentRequestPage {
  if (
    !isObject(raw) ||
    !Array.isArray(raw.content) ||
    typeof raw.page !== 'number' ||
    typeof raw.size !== 'number' ||
    typeof raw.totalElements !== 'number' ||
    typeof raw.totalPages !== 'number'
  ) {
    throw new MalformedPaymentResponseError();
  }
  const content: PendingPaymentRequest[] = raw.content.map((entry) => {
    if (
      !isObject(entry) ||
      !isPositiveInt(entry.requestId) ||
      !isPositiveInt(entry.householdId) ||
      typeof entry.householdCode !== 'string' ||
      (entry.scope !== 'ALL' && entry.scope !== 'SINGLE') ||
      typeof entry.amount !== 'string' ||
      !isNonEmptyString(entry.status) ||
      typeof entry.createdAt !== 'string' ||
      typeof entry.expiresAt !== 'string'
    ) {
      throw new MalformedPaymentResponseError();
    }
    return {
      requestId: entry.requestId,
      householdId: entry.householdId,
      householdCode: entry.householdCode,
      scope: entry.scope,
      amount: entry.amount,
      status: entry.status as PaymentRequestStatus,
      createdAt: entry.createdAt,
      expiresAt: entry.expiresAt,
      items: assertItems(entry.items),
    };
  });
  return {
    content,
    page: raw.page,
    size: raw.size,
    totalElements: raw.totalElements,
    totalPages: raw.totalPages,
  };
}

export function validateDecision(raw: unknown): PaymentRequestDecision {
  if (
    !isObject(raw) ||
    !isPositiveInt(raw.requestId) ||
    (raw.status !== 'CONFIRMED' && raw.status !== 'REJECTED') ||
    typeof raw.amount !== 'string' ||
    !Array.isArray(raw.receipts)
  ) {
    throw new MalformedPaymentResponseError();
  }
  const receipts: DecisionReceipt[] = raw.receipts.map((item) => {
    if (
      !isObject(item) ||
      !isPositiveInt(item.receiptId) ||
      !isPositiveInt(item.invoiceId) ||
      typeof item.amount !== 'string'
    ) {
      throw new MalformedPaymentResponseError();
    }
    return {
      receiptId: item.receiptId,
      invoiceId: item.invoiceId,
      amount: item.amount,
    };
  });
  return {
    requestId: raw.requestId,
    status: raw.status,
    amount: raw.amount,
    receipts,
  };
}

export function validatePrintableReceipt(raw: unknown): PrintableReceipt {
  if (
    !isObject(raw) ||
    !isPositiveInt(raw.receiptId) ||
    typeof raw.householdCode !== 'string' ||
    typeof raw.apartmentCode !== 'string' ||
    typeof raw.period !== 'string' ||
    typeof raw.paidOn !== 'string' ||
    (raw.method !== 'CASH' && raw.method !== 'QR_SIM') ||
    typeof raw.amount !== 'string' ||
    typeof raw.appliedAmount !== 'string' ||
    typeof raw.creditAmount !== 'string' ||
    typeof raw.disclaimer !== 'string' ||
    (raw.notice !== null && raw.notice !== undefined && typeof raw.notice !== 'string')
  ) {
    throw new MalformedPaymentResponseError();
  }
  return {
    receiptId: raw.receiptId,
    householdCode: raw.householdCode,
    apartmentCode: raw.apartmentCode,
    period: raw.period,
    paidOn: raw.paidOn,
    method: raw.method,
    amount: raw.amount,
    appliedAmount: raw.appliedAmount,
    creditAmount: raw.creditAmount,
    disclaimer: raw.disclaimer,
    notice: raw.notice ?? null,
  };
}

function pendingStorageKey(
  scope: PendingV223Scope,
  actor: string,
  householdId?: number | null,
): string {
  if (scope === 'resident') {
    return `bluemoon.v223.pending.resident.${encodeURIComponent(actor)}:${householdId ?? ''}`;
  }
  return `bluemoon.v223.pending.accountant.${encodeURIComponent(actor)}`;
}

export function savePendingV223Command(
  scope: PendingV223Scope,
  actor: string,
  command: PendingV223Command,
  householdId?: number | null,
): void {
  sessionStorage.setItem(pendingStorageKey(scope, actor, householdId), JSON.stringify(command));
}

export function loadPendingV223Command(
  scope: PendingV223Scope,
  actor: string,
  householdId?: number | null,
): PendingV223Command | null {
  if (!actor) return null;
  if (scope === 'resident' && householdId == null) return null;
  const raw = sessionStorage.getItem(pendingStorageKey(scope, actor, householdId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isObject(parsed)) throw new Error('invalid');
    const kind = parsed.kind;
    const url = parsed.url;
    const body = parsed.body;
    const label = parsed.label;
    const allowedKinds: PendingV223Kind[] =
      scope === 'resident' ? ['create', 'cancel'] : ['confirm', 'reject'];

    if (
      typeof kind !== 'string' ||
      !allowedKinds.includes(kind as PendingV223Kind) ||
      typeof url !== 'string' ||
      !COMMAND_URL_BY_KIND[kind as PendingV223Kind].test(url) ||
      !isObject(body) ||
      !isValidUuid(body.idempotencyKey) ||
      typeof label !== 'string'
    ) {
      throw new Error('invalid');
    }

    if (kind === 'create' && body.invoiceId !== undefined && !isPositiveInt(body.invoiceId)) {
      throw new Error('invalid');
    }

    if (kind === 'reject') {
      if (typeof body.reason !== 'string' || !body.reason.trim() || body.reason.trim().length > 255) {
        throw new Error('invalid');
      }
    }

    return parsed as unknown as PendingV223Command;
  } catch {
    throw new Error(
      'Không đọc được thao tác đang chờ đối soát. Không tạo thao tác mới; tải lại trang hoặc liên hệ quản trị viên để kiểm tra.',
    );
  }
}

export function clearPendingV223Command(
  scope: PendingV223Scope,
  actor: string,
  householdId?: number | null,
): void {
  if (!actor) return;
  sessionStorage.removeItem(pendingStorageKey(scope, actor, householdId));
}

export function buildCreatePaymentRequestCommand(options: {
  invoiceId?: number | null;
  label: string;
  idempotencyKey?: string;
}): PendingV223Command {
  const idempotencyKey = options.idempotencyKey ?? generateIdempotencyKey();
  const body: Record<string, string | number> =
    options.invoiceId != null
      ? { invoiceId: options.invoiceId, idempotencyKey }
      : { idempotencyKey };
  return {
    kind: 'create',
    url: '/api/v1/resident/payment-requests',
    body,
    label: options.label,
    meta: { invoiceId: options.invoiceId ?? null },
  };
}

export function buildCancelPaymentRequestCommand(options: {
  requestId: number;
  amount: string;
  idempotencyKey?: string;
}): PendingV223Command {
  const idempotencyKey = options.idempotencyKey ?? generateIdempotencyKey();
  return {
    kind: 'cancel',
    url: `/api/v1/resident/payment-requests/${options.requestId}/cancel`,
    body: { idempotencyKey },
    label: `Hủy yêu cầu #${options.requestId}`,
    meta: { requestId: options.requestId, amount: options.amount },
  };
}

export function buildConfirmPaymentRequestCommand(options: {
  request: PendingPaymentRequest;
  idempotencyKey?: string;
}): PendingV223Command {
  const idempotencyKey = options.idempotencyKey ?? generateIdempotencyKey();
  return {
    kind: 'confirm',
    url: `/api/v1/payment-requests/${options.request.requestId}/confirm`,
    body: { idempotencyKey },
    label: `Xác nhận yêu cầu #${options.request.requestId} · ${options.request.householdCode}`,
    meta: {
      requestId: options.request.requestId,
      householdCode: options.request.householdCode,
      amount: options.request.amount,
      items: options.request.items.map((item) => ({
        invoiceId: item.invoiceId,
        period: item.period,
      })),
    },
  };
}

export function buildRejectPaymentRequestCommand(options: {
  request: PendingPaymentRequest;
  reason: string;
  idempotencyKey?: string;
}): PendingV223Command {
  const idempotencyKey = options.idempotencyKey ?? generateIdempotencyKey();
  const trimmedReason = options.reason.trim();
  return {
    kind: 'reject',
    url: `/api/v1/payment-requests/${options.request.requestId}/reject`,
    body: { reason: trimmedReason, idempotencyKey },
    label: `Từ chối yêu cầu #${options.request.requestId} · ${options.request.householdCode}`,
    meta: {
      requestId: options.request.requestId,
      householdCode: options.request.householdCode,
      amount: options.request.amount,
    },
  };
}

async function verifyActorBeforeSend(
  expectedActor: string,
  expectedRole: RoleCode,
  expectedHouseholdId?: number | null,
): Promise<void> {
  const current = await fetchCurrentUser();
  if (current.username !== expectedActor || current.role !== expectedRole) {
    throw new PaymentRequestActorChangedError();
  }
  if (expectedRole === 'RESIDENT' && (expectedHouseholdId == null || current.householdId !== expectedHouseholdId)) {
    throw new PaymentRequestActorChangedError();
  }
}

export async function sendPendingResidentCommand(
  command: PendingV223Command,
  actor: string,
  householdId: number | null,
): Promise<ResidentPaymentRequest> {
  if (!isValidUuid(command.body.idempotencyKey)) {
    throw new ApiHttpError({ status: 400, code: 'INVALID_IDEMPOTENCY_KEY' });
  }
  const raw = await sendAuthenticatedWrite<unknown>(
    command.url,
    'POST',
    command.body,
    undefined,
    () => verifyActorBeforeSend(actor, 'RESIDENT', householdId),
  );
  return validateResidentPaymentRequest(raw);
}

export async function sendPendingAccountantCommand(
  command: PendingV223Command,
  actor: string,
): Promise<PaymentRequestDecision> {
  if (!isValidUuid(command.body.idempotencyKey)) {
    throw new ApiHttpError({ status: 400, code: 'INVALID_IDEMPOTENCY_KEY' });
  }
  const raw = await sendAuthenticatedWrite<unknown>(
    command.url,
    'POST',
    command.body,
    undefined,
    () => verifyActorBeforeSend(actor, 'ACCOUNTANT'),
  );
  return validateDecision(raw);
}

/**
 * GET /api/v1/resident/payment-requests/current
 * Never sends any query parameters (backend rejects any query key with INVALID_FILTER).
 */
export async function fetchCurrentPaymentRequest(): Promise<ResidentPaymentRequest> {
  const raw = await getAuthenticated<unknown>('/api/v1/resident/payment-requests/current');
  return validateResidentPaymentRequest(raw);
}

/**
 * GET /api/v1/payment-requests?page={page}&size={size}
 * Allowed for ACCOUNTANT and ADMIN. Returns oldest-first pending unexpired requests.
 */
export async function fetchPendingPaymentRequests(
  page = 0,
  size = 20,
): Promise<PaymentRequestPage> {
  const params = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  const raw = await getAuthenticated<unknown>(`/api/v1/payment-requests?${params.toString()}`);
  return validateDecisionPage(raw);
}

/**
 * GET /api/v1/resident/receipts/{receiptId}
 * Allowed for RESIDENT (same household only).
 */
export async function fetchResidentPrintableReceipt(receiptId: number): Promise<PrintableReceipt> {
  const raw = await getAuthenticated<unknown>(
    `/api/v1/resident/receipts/${encodeURIComponent(receiptId)}`,
  );
  return validatePrintableReceipt(raw);
}

/**
 * GET /api/v1/receipts/{receiptId}
 * Allowed for ACCOUNTANT only (ADMIN receives 403).
 */
export async function fetchAccountantPrintableReceipt(receiptId: number): Promise<PrintableReceipt> {
  const raw = await getAuthenticated<unknown>(
    `/api/v1/receipts/${encodeURIComponent(receiptId)}`,
  );
  return validatePrintableReceipt(raw);
}

/**
 * Lightweight session marker indicating this resident recently interacted with a pending
 * payment request in the current browser session (used strictly for D44 empty-state copy,
 * never as fake history or status inference).
 */
const HAD_REQUEST_PREFIX = 'bluemoon.v223.had_request.';

export function markResidentHadRequest(actor: string, householdId: number | null): void {
  if (!actor) return;
  try {
    sessionStorage.setItem(`${HAD_REQUEST_PREFIX}${encodeURIComponent(actor)}:${householdId ?? ''}`, '1');
  } catch {
    // Ignore storage quota/availability errors for non-critical copy hint
  }
}

export function getResidentHadRequest(actor: string, householdId: number | null): boolean {
  if (!actor) return false;
  try {
    return (
      sessionStorage.getItem(`${HAD_REQUEST_PREFIX}${encodeURIComponent(actor)}:${householdId ?? ''}`) === '1'
    );
  } catch {
    return false;
  }
}

export function isLocallyExpired(expiresAt: string, nowMs = Date.now()): boolean {
  const ts = Date.parse(expiresAt);
  return Number.isFinite(ts) && nowMs >= ts;
}
