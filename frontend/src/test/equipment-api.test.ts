import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory } from '../api/client';
import {
  cancelEquipmentBookingApi,
  createEquipmentApi,
  createEquipmentBookingApi,
  EquipmentActorChangedError,
  equipmentErrorMessage,
  fetchAdminEquipmentBookings,
  fetchAdminEquipmentCatalogue,
  fetchResidentEquipmentBookings,
  fetchResidentEquipmentSlots,
  isUncertainEquipmentOutcome,
  returnEquipmentBookingApi,
  stopEquipmentApi,
  type EquipmentActor,
} from '../api/equipment';

const csrf = () =>
  new Response(JSON.stringify({ headerName: 'X-CSRF-TOKEN', token: 'csrf-token' }), { status: 200 });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const me = (username = 'resident1', role = 'RESIDENT', householdId: number | null = 7) =>
  json({ username, fullName: 'Resident One', role, householdId, mustChangePassword: false });

const residentActor: EquipmentActor = { username: 'resident1', role: 'RESIDENT', householdId: 7 };
const adminActor: EquipmentActor = { username: 'admin1', role: 'ADMIN', householdId: null };

afterEach(() => {
  clearCsrfMemory();
  vi.unstubAllGlobals();
});

describe('equipment API contracts', () => {
  it('calls all 4 GET endpoints with exact URLs and zero-based pagination', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => json([]));
    vi.stubGlobal('fetch', fetchMock);

    await fetchResidentEquipmentSlots('2026-12-20');
    await fetchResidentEquipmentBookings(1, 20);
    await fetchAdminEquipmentCatalogue();
    await fetchAdminEquipmentBookings(2, 50);

    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/resident/equipment?date=2026-12-20');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/resident/equipment-bookings?page=1&size=20');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/equipment');
    expect(fetchMock.mock.calls[3][0]).toBe('/api/v1/equipment-bookings?page=2&size=50');
  });

  it('sends exact JSON payloads for createEquipment and createBooking without extra fields', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.includes('/auth/csrf')) return csrf();
      if (url.includes('/auth/me')) return me('resident1', 'RESIDENT', 7);
      return json({ id: 10 }, 201);
    });
    vi.stubGlobal('fetch', fetchMock);

    await createEquipmentBookingApi(
      { equipmentId: 3, slotStart: '2026-12-20T18:00:00+07:00' },
      residentActor,
    );
    const bookCall = fetchMock.mock.calls.find((c) => c[0] === '/api/v1/resident/equipment-bookings');
    expect(bookCall?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(bookCall?.[1]?.body))).toEqual({
      equipmentId: 3,
      slotStart: '2026-12-20T18:00:00+07:00',
    });

    fetchMock.mockImplementation(async (url: string, _init?: RequestInit) => {
      if (url.includes('/auth/csrf')) return csrf();
      if (url.includes('/auth/me')) return me('admin1', 'ADMIN', null);
      return json({ id: 4, name: 'Máy khoan', active: true }, 201);
    });

    await createEquipmentApi({ name: 'Máy khoan' }, adminActor);
    const createCall = fetchMock.mock.calls.find((c) => c[0] === '/api/v1/equipment');
    expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({ name: 'Máy khoan' });
  });

  it('sends no body for cancel, stop, and return', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.includes('/auth/csrf')) return csrf();
      if (url.includes('/auth/me')) {
        return url.includes('resident') ? me('resident1', 'RESIDENT', 7) : me('admin1', 'ADMIN', null);
      }
      return json({ id: 1 });
    });
    vi.stubGlobal('fetch', fetchMock);

    // Override /auth/me to match resident then admin
    let callCount = 0;
    fetchMock.mockImplementation(async (url: string, _init?: RequestInit) => {
      if (url.includes('/auth/csrf')) return csrf();
      if (url.includes('/auth/me')) {
        callCount += 1;
        return callCount === 1 ? me('resident1', 'RESIDENT', 7) : me('admin1', 'ADMIN', null);
      }
      return json({ id: 1 });
    });

    await cancelEquipmentBookingApi(12, residentActor);
    await stopEquipmentApi(5, adminActor);
    await returnEquipmentBookingApi(12, adminActor);

    const cancelCall = fetchMock.mock.calls.find(
      (c) => c[0] === '/api/v1/resident/equipment-bookings/12/cancel',
    );
    const stopCall = fetchMock.mock.calls.find((c) => c[0] === '/api/v1/equipment/5/stop');
    const returnCall = fetchMock.mock.calls.find(
      (c) => c[0] === '/api/v1/equipment-bookings/12/return',
    );
    expect(cancelCall?.[1]?.body).toBeUndefined();
    expect(stopCall?.[1]?.body).toBeUndefined();
    expect(returnCall?.[1]?.body).toBeUndefined();
  });

  it('blocks mutation before POST if actor changed', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.includes('/auth/csrf')) return csrf();
      if (url.includes('/auth/me')) return me('other-user', 'RESIDENT', 99);
      throw new Error(`unexpected POST to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      createEquipmentBookingApi(
        { equipmentId: 1, slotStart: '2026-12-20T10:00:00+07:00' },
        residentActor,
      ),
    ).rejects.toBeInstanceOf(EquipmentActorChangedError);
  });

  it('classifies uncertain outcomes vs confirmed business errors', () => {
    expect(isUncertainEquipmentOutcome(new TypeError('Failed to fetch'))).toBe(true);
    expect(isUncertainEquipmentOutcome(new ApiHttpError({ status: 500 }))).toBe(true);
    expect(isUncertainEquipmentOutcome(new ApiHttpError({ status: 409, code: 'EQUIPMENT_SLOT_TAKEN' }))).toBe(false);
    expect(isUncertainEquipmentOutcome(new EquipmentActorChangedError())).toBe(false);
  });

  it('maps all V2-41 error codes to required Vietnamese messages', () => {
    const err = (status: number, code: string) => new ApiHttpError({ status, code });
    expect(equipmentErrorMessage(err(400, 'VALIDATION'), 'booking')).toBe(
      'Chọn ca đúng giờ tròn, chưa bắt đầu và trong 7 ngày tới.',
    );
    expect(equipmentErrorMessage(err(400, 'VALIDATION'), 'catalogue')).toBe(
      'Nhập tên dụng cụ từ 1 đến 100 ký tự.',
    );
    expect(equipmentErrorMessage(err(400, 'INVALID_FILTER'), 'booking')).toBe(
      'Ngày hoặc thông số danh sách không hợp lệ. Hãy tải lại.',
    );
    expect(equipmentErrorMessage(err(409, 'EQUIPMENT_SLOT_TAKEN'), 'booking')).toBe(
      'Ca này vừa được đặt. Vui lòng chọn giờ khác.',
    );
    expect(equipmentErrorMessage(err(409, 'EQUIPMENT_BOOKING_LIMIT_EXCEEDED'), 'booking')).toBe(
      'Hộ đã có đủ 2 đơn chưa tới giờ. Hãy kiểm tra đơn của hộ.',
    );
    expect(equipmentErrorMessage(err(409, 'EQUIPMENT_STOPPED'), 'booking')).toBe(
      'Dụng cụ này đã ngừng sử dụng. Vui lòng chọn dụng cụ khác.',
    );
    expect(equipmentErrorMessage(err(409, 'EQUIPMENT_STOPPED'), 'catalogue')).toBe(
      'Dụng cụ này đã ngừng sử dụng. Hãy kiểm tra lại danh mục.',
    );
    expect(equipmentErrorMessage(err(409, 'EQUIPMENT_NAME_EXISTS'), 'catalogue')).toBe(
      'Tên dụng cụ này đã tồn tại trong danh mục đang dùng. Vui lòng nhập tên khác.',
    );
    expect(equipmentErrorMessage(err(409, 'EQUIPMENT_SLOT_STARTED'), 'booking')).toBe(
      'Ca đã tới giờ bắt đầu nên không thể hủy. Hãy kiểm tra đơn của hộ.',
    );
    expect(equipmentErrorMessage(err(409, 'EQUIPMENT_SLOT_NOT_STARTED'), 'booking')).toBe(
      'Chưa tới giờ bắt đầu, chưa thể ghi nhận trả. Hãy quay lại từ giờ bắt đầu ca.',
    );
    expect(equipmentErrorMessage(err(409, 'EQUIPMENT_BOOKING_NOT_ACTIVE'), 'booking')).toBe(
      'Đơn đã hủy hoặc đã trả. Hãy tải lại danh sách.',
    );
    expect(equipmentErrorMessage(err(409, 'HOUSEHOLD_INACTIVE'), 'booking')).toBe(
      'Hộ đã ngừng hoạt động. Bạn không thể đặt ca mới. Bạn vẫn có thể xem và hủy đơn ở Đơn của hộ.',
    );
    expect(equipmentErrorMessage(err(404, 'EQUIPMENT_NOT_FOUND'), 'catalogue')).toBe(
      'Không tìm thấy dụng cụ. Hãy tải lại danh mục.',
    );
    expect(equipmentErrorMessage(err(404, 'EQUIPMENT_BOOKING_NOT_FOUND'), 'booking')).toBe(
      'Không tìm thấy đơn mượn hoặc bạn không có quyền xem. Hãy kiểm tra lại danh sách.',
    );
    expect(equipmentErrorMessage(err(403, 'HOUSEHOLD_REQUIRED'), 'booking')).toBe(
      'Tài khoản chưa được gắn hộ. Vui lòng liên hệ Ban quản trị.',
    );
  });
});
