import {
  ApiHttpError,
  fetchCurrentUser,
  getAuthenticated,
  sendAuthenticatedWrite,
} from './client';
import { generateIdempotencyKey, isValidUuid } from './paymentRequests';

export type NotificationTargetType = 'ALL' | 'HOUSEHOLD' | 'ACCOUNT';
export type NotificationStatus = 'ACTIVE' | 'REVOKED';

export interface NotificationReminderDto {
  debtAmount: string;
  creditAmount: string;
  dueDate: string;
  qrAvailable: boolean;
}

export interface SendNotificationPayload {
  title: string;
  body: string;
  urgent: boolean;
  targetType: NotificationTargetType;
  householdId: number | null;
  userId: number | null;
}

export interface AdminNotificationDto {
  id: number;
  title: string;
  body: string;
  urgent: boolean;
  targetType: NotificationTargetType;
  householdId: number | null;
  userId: number | null;
  createdAt: string;
  createdBy: number | null;
  status: NotificationStatus;
  revokedAt: string | null;
  revokedBy: number | null;
  reminder: NotificationReminderDto | null;
}

export interface ResidentNotificationDto {
  id: number;
  title: string;
  body: string;
  urgent: boolean;
  createdAt: string;
  archived: boolean;
  reminder: NotificationReminderDto | null;
}

export interface NotificationPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface PendingNotificationSendCommand {
  actor: string;
  idempotencyKey: string;
  payload: Readonly<SendNotificationPayload>;
  targetSummary: string;
}

export class NotificationActorChangedError extends Error {
  constructor(message = 'Tài khoản quản trị đang đăng nhập đã thay đổi.') {
    super(message);
    this.name = 'NotificationActorChangedError';
  }
}

export class MalformedNotificationResponseError extends Error {
  constructor(message = 'Dữ liệu máy chủ trả về không đúng định dạng. Vui lòng thử lại.') {
    super(message);
    this.name = 'MalformedNotificationResponseError';
  }
}

/**
 * Matches Java Character.isWhitespace used by String.strip() in NotificationService.normalize().
 * Intentionally excludes NBSP (\u00A0), figure space (\u2007), and narrow NBSP (\u202F),
 * matching OpenJDK CharacterDataLatin1 / CharacterData00.
 */
const JAVA_WHITESPACE_EDGE_RE =
  /^[\t\n\v\f\r\u001c-\u001f\u0020\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]+|[\t\n\v\f\r\u001c-\u001f\u0020\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]+$/g;

export function stripJavaWhitespace(value: string): string {
  return value.replace(JAVA_WHITESPACE_EDGE_RE, '');
}

/** Counts Unicode code points (matching Java String.codePointCount), never UTF-16 code units. */
export function countUnicodeCodePoints(value: string): number {
  return Array.from(value).length;
}

export function validateNotificationDraft(input: {
  title: string;
  body: string;
  urgent: boolean;
  targetType: NotificationTargetType;
  householdId: number | null;
  userId: number | null;
}): { ok: true; normalized: SendNotificationPayload } | { ok: false; error: string } {
  const title = stripJavaWhitespace(input.title);
  const body = stripJavaWhitespace(input.body);
  const titleLen = countUnicodeCodePoints(title);
  const bodyLen = countUnicodeCodePoints(body);

  if (titleLen < 1 || titleLen > 200) {
    return { ok: false, error: 'Tiêu đề phải từ 1 đến 200 ký tự.' };
  }
  if (bodyLen < 1 || bodyLen > 2000) {
    return { ok: false, error: 'Nội dung phải từ 1 đến 2.000 ký tự.' };
  }
  if (input.targetType === 'HOUSEHOLD') {
    if (input.householdId == null || !Number.isSafeInteger(input.householdId) || input.householdId <= 0) {
      return { ok: false, error: 'Vui lòng chọn một hộ gia đình đang hoạt động.' };
    }
    return {
      ok: true,
      normalized: {
        title,
        body,
        urgent: Boolean(input.urgent),
        targetType: 'HOUSEHOLD',
        householdId: input.householdId,
        userId: null,
      },
    };
  }
  if (input.targetType === 'ACCOUNT') {
    if (input.userId == null || !Number.isSafeInteger(input.userId) || input.userId <= 0) {
      return { ok: false, error: 'Vui lòng chọn một tài khoản cư dân.' };
    }
    return {
      ok: true,
      normalized: {
        title,
        body,
        urgent: Boolean(input.urgent),
        targetType: 'ACCOUNT',
        householdId: null,
        userId: input.userId,
      },
    };
  }
  return {
    ok: true,
    normalized: {
      title,
      body,
      urgent: Boolean(input.urgent),
      targetType: 'ALL',
      householdId: null,
      userId: null,
    },
  };
}

/**
 * Privacy-conscious in-memory command recovery for notification sending.
 * Notification titles and bodies are never persisted to localStorage, sessionStorage, or logs.
 */
const pendingSendByAdmin = new Map<string, PendingNotificationSendCommand>();

export function getPendingNotificationSend(actor: string): PendingNotificationSendCommand | null {
  if (!actor) return null;
  return pendingSendByAdmin.get(actor) ?? null;
}

export function clearOtherAdminPendingNotificationSends(currentActor: string | null): void {
  if (!currentActor) {
    pendingSendByAdmin.clear();
    return;
  }
  for (const key of Array.from(pendingSendByAdmin.keys())) {
    if (key !== currentActor) {
      pendingSendByAdmin.delete(key);
    }
  }
}

export function savePendingNotificationSend(command: PendingNotificationSendCommand): void {
  if (!command.actor) return;
  clearOtherAdminPendingNotificationSends(command.actor);
  pendingSendByAdmin.set(command.actor, {
    actor: command.actor,
    idempotencyKey: command.idempotencyKey,
    payload: Object.freeze({ ...command.payload }),
    targetSummary: command.targetSummary,
  });
}

export function clearPendingNotificationSend(actor: string): void {
  if (!actor) return;
  pendingSendByAdmin.delete(actor);
}

export function resetAllPendingNotificationSends(): void {
  pendingSendByAdmin.clear();
}

export function buildNotificationSendCommand(options: {
  actor: string;
  payload: SendNotificationPayload;
  targetSummary: string;
  idempotencyKey?: string;
}): PendingNotificationSendCommand {
  const idempotencyKey = options.idempotencyKey ?? generateIdempotencyKey();
  return {
    actor: options.actor,
    idempotencyKey,
    payload: Object.freeze({ ...options.payload }),
    targetSummary: options.targetSummary,
  };
}

export function isUnknownNotificationOutcome(err: unknown): boolean {
  if (err instanceof NotificationActorChangedError) return false;
  if (err instanceof MalformedNotificationResponseError) return true;
  return !(err instanceof ApiHttpError) || err.problem.status >= 500 || err.problem.status === 401;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isNullablePositiveInt(value: unknown): value is number | null {
  return value === null || value === undefined || isPositiveInt(value);
}

function validateReminder(raw: unknown): NotificationReminderDto | null {
  if (raw === null || raw === undefined) return null;
  if (
    !isObject(raw) ||
    typeof raw.debtAmount !== 'string' ||
    typeof raw.creditAmount !== 'string' ||
    typeof raw.dueDate !== 'string' ||
    typeof raw.qrAvailable !== 'boolean'
  ) {
    throw new MalformedNotificationResponseError();
  }
  return {
    debtAmount: raw.debtAmount,
    creditAmount: raw.creditAmount,
    dueDate: raw.dueDate,
    qrAvailable: raw.qrAvailable,
  };
}

export function validateAdminNotification(raw: unknown): AdminNotificationDto {
  if (
    !isObject(raw) ||
    !isPositiveInt(raw.id) ||
    typeof raw.title !== 'string' ||
    typeof raw.body !== 'string' ||
    typeof raw.urgent !== 'boolean' ||
    (raw.targetType !== 'ALL' && raw.targetType !== 'HOUSEHOLD' && raw.targetType !== 'ACCOUNT') ||
    !isNullablePositiveInt(raw.householdId) ||
    !isNullablePositiveInt(raw.userId) ||
    typeof raw.createdAt !== 'string' ||
    !isNullablePositiveInt(raw.createdBy) ||
    (raw.status !== 'ACTIVE' && raw.status !== 'REVOKED') ||
    (raw.revokedAt !== null && raw.revokedAt !== undefined && typeof raw.revokedAt !== 'string') ||
    !isNullablePositiveInt(raw.revokedBy)
  ) {
    throw new MalformedNotificationResponseError();
  }
  return {
    id: raw.id,
    title: raw.title,
    body: raw.body,
    urgent: raw.urgent,
    targetType: raw.targetType,
    householdId: raw.householdId ?? null,
    userId: raw.userId ?? null,
    createdAt: raw.createdAt,
    createdBy: raw.createdBy ?? null,
    status: raw.status,
    revokedAt: raw.revokedAt ?? null,
    revokedBy: raw.revokedBy ?? null,
    reminder: validateReminder(raw.reminder),
  };
}

export function validateResidentNotification(raw: unknown): ResidentNotificationDto {
  if (
    !isObject(raw) ||
    !isPositiveInt(raw.id) ||
    typeof raw.title !== 'string' ||
    typeof raw.body !== 'string' ||
    typeof raw.urgent !== 'boolean' ||
    typeof raw.createdAt !== 'string' ||
    typeof raw.archived !== 'boolean'
  ) {
    throw new MalformedNotificationResponseError();
  }
  return {
    id: raw.id,
    title: raw.title,
    body: raw.body,
    urgent: raw.urgent,
    createdAt: raw.createdAt,
    archived: raw.archived,
    reminder: validateReminder(raw.reminder),
  };
}

function validatePage<T>(raw: unknown, itemValidator: (entry: unknown) => T): NotificationPage<T> {
  if (
    !isObject(raw) ||
    !Array.isArray(raw.content) ||
    typeof raw.page !== 'number' ||
    typeof raw.size !== 'number' ||
    typeof raw.totalElements !== 'number' ||
    typeof raw.totalPages !== 'number'
  ) {
    throw new MalformedNotificationResponseError();
  }
  return {
    content: raw.content.map(itemValidator),
    page: raw.page,
    size: raw.size,
    totalElements: raw.totalElements,
    totalPages: raw.totalPages,
  };
}

async function verifyAdminBeforeSend(expectedActor: string): Promise<void> {
  const current = await fetchCurrentUser();
  if (current.username !== expectedActor || current.role !== 'ADMIN') {
    throw new NotificationActorChangedError();
  }
}

/**
 * GET /api/v1/notifications?page={page}&size={size}
 * Only page and size query parameters are supported.
 */
export async function fetchAdminNotifications(
  page = 0,
  size = 20,
): Promise<NotificationPage<AdminNotificationDto>> {
  const params = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  const raw = await getAuthenticated<unknown>(`/api/v1/notifications?${params.toString()}`);
  return validatePage(raw, validateAdminNotification);
}

/**
 * POST /api/v1/notifications
 * Sends Idempotency-Key strictly in HTTP header (never in JSON body) and verifies ADMIN actor.
 */
export async function sendNotificationCommand(
  command: PendingNotificationSendCommand,
  expectedActor: string,
): Promise<AdminNotificationDto> {
  if (!expectedActor || command.actor !== expectedActor) {
    throw new NotificationActorChangedError();
  }
  if (!isValidUuid(command.idempotencyKey)) {
    throw new ApiHttpError({ status: 400, code: 'INVALID_IDEMPOTENCY_KEY' });
  }
  const bodyPayload: SendNotificationPayload = {
    title: command.payload.title,
    body: command.payload.body,
    urgent: command.payload.urgent,
    targetType: command.payload.targetType,
    householdId: command.payload.householdId,
    userId: command.payload.userId,
  };
  const raw = await sendAuthenticatedWrite<unknown>(
    '/api/v1/notifications',
    'POST',
    bodyPayload,
    { 'Idempotency-Key': command.idempotencyKey },
    () => verifyAdminBeforeSend(expectedActor),
  );
  return validateAdminNotification(raw);
}

/**
 * POST /api/v1/notifications/{id}/revoke
 * No reason payload.
 */
export async function revokeNotificationApi(
  id: number,
  expectedActor: string,
): Promise<AdminNotificationDto> {
  const raw = await sendAuthenticatedWrite<unknown>(
    `/api/v1/notifications/${encodeURIComponent(id)}/revoke`,
    'POST',
    undefined,
    undefined,
    () => verifyAdminBeforeSend(expectedActor),
  );
  return validateAdminNotification(raw);
}

/**
 * GET /api/v1/resident/notifications?page={page}&size={size}&archived={true|false}
 * Uses lowercase boolean strings as required by NotificationController.
 */
export async function fetchResidentNotifications(options: {
  page?: number;
  size?: number;
  archived: boolean;
}): Promise<NotificationPage<ResidentNotificationDto>> {
  const page = options.page ?? 0;
  const size = options.size ?? 20;
  const archived = options.archived ? 'true' : 'false';
  const params = new URLSearchParams({
    page: String(page),
    size: String(size),
    archived,
  });
  const raw = await getAuthenticated<unknown>(
    `/api/v1/resident/notifications?${params.toString()}`,
  );
  return validatePage(raw, validateResidentNotification);
}
