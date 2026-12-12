import { ApiHttpError, getAuthenticated, getAuthenticatedBlob, sendAuthenticatedWrite } from './client';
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

/** Gửi multipart: `description` + lặp `images` (không phải `images[]`). Máy chủ xác định chủ sở hữu từ session. */
export function submitFeedback(description: string, images: readonly File[]): Promise<FeedbackDto> {
  const form = new FormData();
  form.append('description', description);
  for (const image of images) form.append('images', image);
  return sendAuthenticatedWrite<FeedbackDto>('/api/v1/resident/feedback', 'POST', form);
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
export function startFeedback(id: number, assignee: string): Promise<FeedbackDto> {
  return sendAuthenticatedWrite<FeedbackDto>(`/api/v1/feedback/${id}/start`, 'POST', { assignee });
}

export function completeFeedback(id: number): Promise<FeedbackDto> {
  return sendAuthenticatedWrite<FeedbackDto>(`/api/v1/feedback/${id}/complete`, 'POST');
}

export function purgeFeedback(): Promise<FeedbackPurgeResult> {
  return sendAuthenticatedWrite<FeedbackPurgeResult>('/api/v1/feedback/purge', 'POST');
}

/**
 * Kết quả ghi không xác định: không có phản hồi từ máy chủ (mạng/ngắt kết nối) hoặc 5xx.
 * Lúc này không biết bản ghi đã được tạo hay chưa, nên không được tự gửi lại.
 */
export function isUncertainWriteOutcome(err: unknown): boolean {
  if (!(err instanceof ApiHttpError)) return true;
  return err.problem.status >= 500;
}

/** Thông báo riêng của phản ánh; các mã còn lại dùng messageForError chung. */
export function feedbackErrorMessage(err: unknown): string {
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
