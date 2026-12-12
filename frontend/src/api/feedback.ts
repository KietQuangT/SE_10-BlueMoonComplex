import { ApiHttpError, fetchCurrentUser, getAuthenticated, getAuthenticatedBlob, sendAuthenticatedWrite } from './client';
import { messageForError } from './errors';
import type { PageResponse } from './residentBilling';

export type FeedbackStatus = 'NEW' | 'IN_PROGRESS' | 'COMPLETED';
export type FeedbackRole = 'RESIDENT' | 'ADMIN';

export interface FeedbackImageInfo {
  id: number;
  contentType: string;
}

/** Đúng FeedbackController.FeedbackResponse; không thêm trường mà máy chủ không trả. */
export interface FeedbackDto {
  id: number;
  householdCode: string;
  description: string | null;
  status: FeedbackStatus;
  createdAt: string;
  completedAt: string | null;
  images: FeedbackImageInfo[];
  assignee: string | null;
}

export type FeedbackPage = PageResponse<FeedbackDto>;

export interface FeedbackPurgeResult {
  imagesDeleted: number;
  descriptionsCleared: number;
}

export const FEEDBACK_MAX_IMAGES = 3;
export const FEEDBACK_MAX_IMAGE_BYTES = 5_242_880;
export const FEEDBACK_MAX_PIXELS = 20_000_000;
export const FEEDBACK_MAX_DESCRIPTION = 2000;
export const FEEDBACK_MAX_ASSIGNEE = 100;
export const FEEDBACK_PAGE_SIZE = 20;

/** Đếm theo code point Unicode (emoji và chữ có dấu tổ hợp không bị đếm đôi như `.length`). */
export function codePointLength(value: string): number {
  let n = 0;
  for (const _ of value) n += 1;
  return n;
}

function listUrl(role: FeedbackRole): string {
  return role === 'ADMIN' ? '/api/v1/feedback' : '/api/v1/resident/feedback';
}

export function feedbackImageUrl(role: FeedbackRole, feedbackId: number, imageId: number): string {
  return `${listUrl(role)}/${feedbackId}/images/${imageId}`;
}

export function fetchFeedbackPage(role: FeedbackRole, page: number, size = FEEDBACK_PAGE_SIZE): Promise<FeedbackPage> {
  return getAuthenticated<FeedbackPage>(`${listUrl(role)}?page=${page}&size=${size}`);
}

/** Tài khoản đã mở màn hình/hộp thoại; mọi lần ghi phải xác nhận vẫn đúng tài khoản này. */
export interface FeedbackActor {
  username: string;
  role: FeedbackRole;
  householdId: number | null;
}

/** Tài khoản đăng nhập đã đổi (ví dụ ở tab khác) TRƯỚC khi gửi: chưa có gì được gửi đi. */
export class FeedbackActorChangedError extends Error {
  constructor() {
    super('Tài khoản đang đăng nhập đã thay đổi.');
    this.name = 'FeedbackActorChangedError';
  }
}

/**
 * Chạy trước MỖI lần gửi, kể cả lần gửi lại sau khi làm mới CSRF, để một yêu cầu bị từ chối 403
 * không bao giờ được gửi lại dưới danh nghĩa tài khoản khác.
 */
function verifyActor(actor: FeedbackActor) {
  return async (): Promise<void> => {
    const current = await fetchCurrentUser();
    if (current.username !== actor.username || current.role !== actor.role) throw new FeedbackActorChangedError();
    if (actor.role === 'RESIDENT' && (current.householdId ?? null) !== actor.householdId) throw new FeedbackActorChangedError();
  };
}

/** Gửi multipart: `description` + lặp `images` (không phải `images[]`). Máy chủ xác định chủ sở hữu từ session. */
export function submitFeedback(description: string, images: readonly File[], actor: FeedbackActor): Promise<FeedbackDto> {
  const form = new FormData();
  form.append('description', description);
  for (const image of images) form.append('images', image);
  return sendAuthenticatedWrite<FeedbackDto>('/api/v1/resident/feedback', 'POST', form, undefined, verifyActor(actor));
}

export function fetchFeedbackImage(
  role: FeedbackRole,
  feedbackId: number,
  imageId: number,
  signal?: AbortSignal,
): Promise<Blob> {
  return getAuthenticatedBlob(feedbackImageUrl(role, feedbackId, imageId), signal);
}

/** Body đúng một trường `assignee`. */
export function startFeedback(id: number, assignee: string, actor: FeedbackActor): Promise<FeedbackDto> {
  return sendAuthenticatedWrite<FeedbackDto>(`/api/v1/feedback/${id}/start`, 'POST', { assignee }, undefined, verifyActor(actor));
}

export function completeFeedback(id: number, actor: FeedbackActor): Promise<FeedbackDto> {
  return sendAuthenticatedWrite<FeedbackDto>(`/api/v1/feedback/${id}/complete`, 'POST', undefined, undefined, verifyActor(actor));
}

export function purgeFeedback(actor: FeedbackActor): Promise<FeedbackPurgeResult> {
  return sendAuthenticatedWrite<FeedbackPurgeResult>('/api/v1/feedback/purge', 'POST', undefined, undefined, verifyActor(actor));
}

/**
 * Kết quả ghi không xác định: không có phản hồi từ máy chủ (mạng/ngắt kết nối) hoặc 5xx.
 * Lúc này không biết bản ghi đã được tạo hay chưa, nên không được tự gửi lại.
 */
export function isUncertainWriteOutcome(err: unknown): boolean {
  if (err instanceof FeedbackActorChangedError) return false; // bị chặn trước khi gửi
  if (!(err instanceof ApiHttpError)) return true;
  return err.problem.status >= 500;
}

/** Thông báo riêng của phản ánh; các mã còn lại dùng messageForError chung. */
export function feedbackErrorMessage(err: unknown): string {
  if (err instanceof FeedbackActorChangedError) {
    return 'Tài khoản đang đăng nhập đã thay đổi nên chưa gửi gì. Hãy tải lại trang rồi thử lại.';
  }
  if (err instanceof ApiHttpError) {
    const { status, code } = err.problem;
    if (status < 500) {
      if (code === 'VALIDATION') return 'Vui lòng kiểm tra thông tin đã nhập.';
      if (code === 'INVALID_FILTER') return 'Không thể tải danh sách với thông số hiện tại. Hãy tải lại.';
      if (!code && status === 413) return 'Tệp tải lên vượt giới hạn. Mỗi ảnh tối đa 5 MB.';
    }
  }
  return messageForError(err);
}
