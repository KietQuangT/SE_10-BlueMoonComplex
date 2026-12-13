import { ApiHttpError, fetchCurrentUser, getAuthenticated, sendAuthenticatedWrite } from './client';
import { messageForError } from './errors';
import type { PageResponse } from './residentBilling';

/** Đúng VisitorController.VisitorResponse; không thêm trường mà máy chủ không trả. */
export interface VisitorDto {
  id: number;
  householdCode: string;
  visitorName: string;
  visitAt: string;
  plate: string | null;
  createdAt: string;
}

/** Chỉ ba trường này được phép gửi; máy chủ trả 400 VALIDATION khi có khóa lạ. */
export interface CreateVisitorRequest {
  visitorName: string;
  visitAt: string;
  plate?: string | null;
}

export type VisitorPage = PageResponse<VisitorDto>;

export interface VisitorPurgeResult {
  deleted: number;
}

export type VisitorRole = 'RESIDENT' | 'ADMIN';

export const VISITOR_PAGE_SIZES = [10, 20, 50, 100] as const;
export const VISITOR_DEFAULT_SIZE = 20;

/** Phản hồi không đúng hợp đồng: không biết máy chủ đã làm gì nên với lệnh ghi phải coi là kết quả chưa xác định. */
export class MalformedVisitorResponseError extends Error {
  constructor() {
    super('Dữ liệu khách thăm từ máy chủ không đúng định dạng.');
    this.name = 'MalformedVisitorResponseError';
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export function parseVisitor(raw: unknown): VisitorDto {
  if (
    !isRecord(raw) ||
    typeof raw.id !== 'number' ||
    !Number.isSafeInteger(raw.id) ||
    raw.id < 1 ||
    typeof raw.householdCode !== 'string' ||
    typeof raw.visitorName !== 'string' ||
    typeof raw.visitAt !== 'string' ||
    typeof raw.createdAt !== 'string' ||
    (raw.plate !== null && typeof raw.plate !== 'string')
  ) {
    throw new MalformedVisitorResponseError();
  }
  return {
    id: raw.id,
    householdCode: raw.householdCode,
    visitorName: raw.visitorName,
    visitAt: raw.visitAt,
    plate: raw.plate,
    createdAt: raw.createdAt,
  };
}

function parsePage(raw: unknown): VisitorPage {
  if (
    !isRecord(raw) ||
    !Array.isArray(raw.content) ||
    !isCount(raw.page) ||
    !isCount(raw.size) ||
    !isCount(raw.totalElements) ||
    !isCount(raw.totalPages)
  ) {
    throw new MalformedVisitorResponseError();
  }
  return {
    content: raw.content.map(parseVisitor),
    page: raw.page,
    size: raw.size,
    totalElements: raw.totalElements,
    totalPages: raw.totalPages,
  };
}

function listUrl(role: VisitorRole): string {
  return role === 'ADMIN' ? '/api/v1/visitors' : '/api/v1/resident/visitors';
}

/** Chỉ `page` (từ 0) và `size` (1–100); máy chủ tự xác định hộ của cư dân. */
export async function fetchVisitorPage(role: VisitorRole, page: number, size: number): Promise<VisitorPage> {
  return parsePage(await getAuthenticated<unknown>(`${listUrl(role)}?page=${page}&size=${size}`));
}

/** Tài khoản đã mở màn hình; mọi lần ghi phải xác nhận vẫn đúng tài khoản này. */
export interface VisitorActor {
  username: string;
  role: VisitorRole;
  householdId: number | null;
}

/** Tài khoản đăng nhập đã đổi (ví dụ ở tab khác) TRƯỚC khi gửi: chưa có gì được gửi đi. */
export class VisitorActorChangedError extends Error {
  constructor() {
    super('Tài khoản đang đăng nhập đã thay đổi.');
    this.name = 'VisitorActorChangedError';
  }
}

/** Chạy trước MỖI lần gửi (kể cả lần gửi lại sau khi làm mới CSRF). */
function verifyActor(actor: VisitorActor) {
  return async (): Promise<void> => {
    const current = await fetchCurrentUser();
    if (current.username !== actor.username || current.role !== actor.role) throw new VisitorActorChangedError();
    if (actor.role === 'RESIDENT' && (current.householdId ?? null) !== actor.householdId) throw new VisitorActorChangedError();
  };
}

/** Thân yêu cầu đúng ba trường; thiếu biển số thì bỏ hẳn trường `plate` (không gửi chuỗi rỗng). */
export function buildRegisterBody(visitorName: string, visitAt: string, plate: string | null): CreateVisitorRequest {
  return plate === null ? { visitorName, visitAt } : { visitorName, visitAt, plate };
}

/** Không có Idempotency-Key: gửi hai lần sẽ ra hai lượt khách. Nơi gọi tuyệt đối không tự gửi lại. */
export async function registerVisitor(body: CreateVisitorRequest, actor: VisitorActor): Promise<VisitorDto> {
  const created = await sendAuthenticatedWrite<unknown>('/api/v1/resident/visitors', 'POST', body, undefined, verifyActor(actor));
  return parseVisitor(created);
}

/** Không có thân yêu cầu; áp dụng cho toàn chung cư. */
export async function purgeVisitors(actor: VisitorActor): Promise<VisitorPurgeResult> {
  const res = await sendAuthenticatedWrite<unknown>('/api/v1/visitors/purge', 'POST', undefined, undefined, verifyActor(actor));
  if (!isRecord(res) || !isCount(res.deleted)) throw new MalformedVisitorResponseError();
  return { deleted: res.deleted };
}

/**
 * Kết quả ghi không xác định: mất kết nối, phản hồi sai định dạng hoặc 5xx. Không biết bản ghi đã được
 * tạo/xóa hay chưa nên không bao giờ được tự gửi lại.
 */
export function isUncertainVisitorWrite(err: unknown): boolean {
  if (err instanceof VisitorActorChangedError) return false; // bị chặn trước khi gửi
  if (!(err instanceof ApiHttpError)) return true;
  return err.problem.status >= 500;
}

const MESSAGES: Record<string, string> = {
  VALIDATION: 'Vui lòng kiểm tra thông tin đã nhập.',
  VISITOR_LIMIT_EXCEEDED: 'Hộ đã có đủ 10 lượt đăng ký cho ngày đến này. Vui lòng chọn ngày khác.',
  HOUSEHOLD_INACTIVE: 'Hộ của bạn đã ngừng hoạt động, không thể đăng ký khách mới.',
  HOUSEHOLD_REQUIRED: 'Tài khoản chưa được gắn với hộ gia đình. Vui lòng liên hệ Ban quản trị.',
  INVALID_FILTER: 'Không thể tải danh sách với thông số hiện tại. Hãy tải lại.',
};

/** Thông báo riêng của khách thăm (đúng bảng của brief); các lỗi còn lại dùng messageForError chung. */
export function visitorErrorMessage(err: unknown): string {
  if (err instanceof VisitorActorChangedError) {
    return 'Tài khoản đang đăng nhập đã thay đổi nên chưa gửi gì. Hãy tải lại trang rồi thử lại.';
  }
  if (err instanceof MalformedVisitorResponseError) {
    return 'Dữ liệu khách thăm từ máy chủ không đúng định dạng. Hãy tải lại.';
  }
  if (err instanceof ApiHttpError) {
    const { status, code } = err.problem;
    if (status < 500) {
      if (code && MESSAGES[code]) return MESSAGES[code];
      // Chỉ khi không có mã nghiệp vụ; 403 có mã (ví dụ PASSWORD_CHANGE_REQUIRED) dùng thông báo chung theo mã.
      if (!code && status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.';
      if (!code && status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
    }
  }
  return messageForError(err);
}
