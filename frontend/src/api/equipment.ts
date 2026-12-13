import { ApiHttpError, fetchCurrentUser, getAuthenticated, sendAuthenticatedWrite } from './client';
import { messageForError } from './errors';
import type { PageResponse } from './residentBilling';

export type EquipmentRole = 'ADMIN' | 'RESIDENT';

export interface EquipmentDto {
  id: number;
  name: string;
  active: boolean;
}

export interface EquipmentSlotsDto {
  id: number;
  name: string;
  takenSlots: string[];
}

export type EquipmentBookingStatus = 'BOOKED' | 'CANCELLED' | 'RETURNED';

export interface EquipmentBookingDto {
  id: number;
  equipmentId: number;
  equipmentName: string;
  householdCode: string;
  slotStart: string;
  status: EquipmentBookingStatus;
  createdAt: string;
  returnedAt: string | null;
}

export interface CreateEquipmentRequest {
  name: string;
}

export interface CreateEquipmentBookingRequest {
  equipmentId: number;
  slotStart: string;
}

export interface EquipmentActor {
  username: string;
  role: EquipmentRole;
  householdId: number | null;
}

/** Tài khoản đăng nhập đã đổi trước khi gửi: chưa có yêu cầu nào được thực thi. */
export class EquipmentActorChangedError extends Error {
  constructor() {
    super('Tài khoản đang đăng nhập đã thay đổi.');
    this.name = 'EquipmentActorChangedError';
  }
}

function verifyActor(actor: EquipmentActor) {
  return async (): Promise<void> => {
    const current = await fetchCurrentUser();
    if (current.username !== actor.username || current.role !== actor.role) {
      throw new EquipmentActorChangedError();
    }
    if (actor.role === 'RESIDENT' && (current.householdId ?? null) !== actor.householdId) {
      throw new EquipmentActorChangedError();
    }
  };
}

/** RESIDENT — Lịch ca đã chiếm theo ngày (YYYY-MM-DD, giờ Asia/Ho_Chi_Minh). */
export function fetchResidentEquipmentSlots(date: string): Promise<EquipmentSlotsDto[]> {
  return getAuthenticated<EquipmentSlotsDto[]>(
    `/api/v1/resident/equipment?date=${encodeURIComponent(date)}`,
  );
}

/** RESIDENT — Tạo đơn đặt ca 1 giờ tròn. Chỉ gửi equipmentId và slotStart. */
export function createEquipmentBookingApi(
  payload: CreateEquipmentBookingRequest,
  actor: EquipmentActor,
): Promise<EquipmentBookingDto> {
  return sendAuthenticatedWrite<EquipmentBookingDto>(
    '/api/v1/resident/equipment-bookings',
    'POST',
    { equipmentId: payload.equipmentId, slotStart: payload.slotStart },
    undefined,
    verifyActor(actor),
  );
}

/** RESIDENT — Danh sách đơn mượn của hộ (phân trang, page 0-based). */
export function fetchResidentEquipmentBookings(
  page = 0,
  size = 20,
): Promise<PageResponse<EquipmentBookingDto>> {
  return getAuthenticated<PageResponse<EquipmentBookingDto>>(
    `/api/v1/resident/equipment-bookings?page=${page}&size=${size}`,
  );
}

/** RESIDENT — Hủy đơn mượn trước giờ bắt đầu (không body). */
export function cancelEquipmentBookingApi(
  id: number,
  actor: EquipmentActor,
): Promise<EquipmentBookingDto> {
  return sendAuthenticatedWrite<EquipmentBookingDto>(
    `/api/v1/resident/equipment-bookings/${id}/cancel`,
    'POST',
    undefined,
    undefined,
    verifyActor(actor),
  );
}

/** ADMIN — Toàn bộ danh mục dụng cụ (gồm đang dùng và đã ngừng, xếp theo id). */
export function fetchAdminEquipmentCatalogue(): Promise<EquipmentDto[]> {
  return getAuthenticated<EquipmentDto[]>('/api/v1/equipment');
}

/** ADMIN — Tạo dụng cụ mới. Chỉ gửi name. */
export function createEquipmentApi(
  payload: CreateEquipmentRequest,
  actor: EquipmentActor,
): Promise<EquipmentDto> {
  return sendAuthenticatedWrite<EquipmentDto>(
    '/api/v1/equipment',
    'POST',
    { name: payload.name },
    undefined,
    verifyActor(actor),
  );
}

/** ADMIN — Ngừng sử dụng dụng cụ (không body). */
export function stopEquipmentApi(id: number, actor: EquipmentActor): Promise<EquipmentDto> {
  return sendAuthenticatedWrite<EquipmentDto>(
    `/api/v1/equipment/${id}/stop`,
    'POST',
    undefined,
    undefined,
    verifyActor(actor),
  );
}

/** ADMIN — Sổ đơn mượn toàn khu (phân trang, page 0-based). */
export function fetchAdminEquipmentBookings(
  page = 0,
  size = 20,
): Promise<PageResponse<EquipmentBookingDto>> {
  return getAuthenticated<PageResponse<EquipmentBookingDto>>(
    `/api/v1/equipment-bookings?page=${page}&size=${size}`,
  );
}

/** ADMIN — Ghi nhận đã trả dụng cụ từ giờ bắt đầu trở đi (không body). */
export function returnEquipmentBookingApi(
  id: number,
  actor: EquipmentActor,
): Promise<EquipmentBookingDto> {
  return sendAuthenticatedWrite<EquipmentBookingDto>(
    `/api/v1/equipment-bookings/${id}/return`,
    'POST',
    undefined,
    undefined,
    verifyActor(actor),
  );
}

/** Lỗi mạng hoặc HTTP 5xx khiến kết quả ghi không xác định; không được tự gửi lại. */
export function isUncertainEquipmentOutcome(err: unknown): boolean {
  if (err instanceof EquipmentActorChangedError) return false;
  if (!(err instanceof ApiHttpError)) return true;
  return err.problem.status >= 500;
}

export function equipmentErrorMessage(
  err: unknown,
  context: 'booking' | 'catalogue',
): string {
  if (err instanceof EquipmentActorChangedError) {
    return 'Tài khoản đang đăng nhập đã thay đổi nên chưa gửi gì. Hãy tải lại trang rồi thử lại.';
  }
  if (err instanceof ApiHttpError) {
    const { status, code } = err.problem;
    if (status < 500) {
      if (code === 'VALIDATION') {
        return context === 'booking'
          ? 'Chọn ca đúng giờ tròn, chưa bắt đầu và trong 7 ngày tới.'
          : 'Nhập tên dụng cụ từ 1 đến 100 ký tự.';
      }
      if (code === 'INVALID_FILTER') {
        return 'Ngày hoặc thông số danh sách không hợp lệ. Hãy tải lại.';
      }
      if (code === 'HOUSEHOLD_INACTIVE') {
        return 'Hộ đã ngừng hoạt động. Bạn không thể đặt ca mới. Bạn vẫn có thể xem và hủy đơn ở Đơn của hộ.';
      }
      if (code === 'HOUSEHOLD_REQUIRED') {
        return 'Tài khoản chưa được gắn hộ. Vui lòng liên hệ Ban quản trị.';
      }
      if (code === 'EQUIPMENT_STOPPED' && context === 'booking') {
        return 'Dụng cụ này đã ngừng sử dụng. Vui lòng chọn dụng cụ khác.';
      }
      if (status === 403 && (!code || code === 'FORBIDDEN')) {
        return 'Bạn không có quyền thực hiện thao tác này. Hãy quay lại trang được cấp quyền hoặc liên hệ Ban quản trị.';
      }
    }
  }
  return messageForError(err);
}
