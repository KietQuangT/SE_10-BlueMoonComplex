import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory } from '../api/client';
import { equipmentErrorMessage } from '../api/equipment';
import { AdminEquipmentBookings } from '../screens/equipment/AdminEquipmentBookings';
import { AdminEquipmentPage } from '../screens/equipment/AdminEquipmentPage';
import { ResidentEquipmentBookings } from '../screens/equipment/ResidentEquipmentBookings';
import { ResidentEquipmentPage } from '../screens/equipment/ResidentEquipmentPage';

const app = vi.hoisted(() => ({
  user: {
    username: 'qa.resident@example.invalid',
    fullName: 'Tên Kiểm Thử',
    role: 'RESIDENT' as 'RESIDENT' | 'ADMIN',
    householdId: 731 as number | null,
    mustChangePassword: false,
  },
  households: [],
  handleCallFailure: vi.fn(),
}));

vi.mock('../state/AppStateContext', () => ({ useAppState: () => app }));

const booking = {
  id: 41,
  equipmentId: 3,
  equipmentName: 'Thang QA',
  householdCode: 'QA-HOUSE-731',
  slotStart: '2026-12-13T11:00:00+07:00',
  status: 'BOOKED',
  createdAt: '2026-12-12T00:00:00Z',
  returnedAt: null,
};

const paths = {
  book: '/api/v1/resident/equipment-bookings',
  cancel: '/api/v1/resident/equipment-bookings/41/cancel',
  create: '/api/v1/equipment',
  stop: '/api/v1/equipment/3/stop',
  return: '/api/v1/equipment-bookings/41/return',
};

const csrf = { headerName: 'X-QA-CSRF', token: 'qa-transient-csrf' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T10:00:00+07:00'));
  app.user.role = 'RESIDENT';
  app.user.householdId = 731;
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  clearCsrfMemory();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mockFetch(post: () => Promise<Response>) {
  const fetchMock = vi.mocked(fetch);
  fetchMock.mockImplementation(async (input, init) => {
    const path = String(input);
    if (init?.method === 'POST') return post();
    if (path === '/api/v1/auth/csrf') return json(csrf);
    if (path === '/api/v1/auth/me') return json(app.user);
    if (path === paths.create) return json([{ id: 3, name: 'Thang QA', active: true }]);
    if (path.startsWith('/api/v1/resident/equipment?')) {
      return json([{ id: 3, name: 'Thang QA', takenSlots: [] }]);
    }
    if (/\/equipment-bookings\?/.test(path)) {
      const listBooking = app.user.role === 'ADMIN'
        ? { ...booking, slotStart: '2026-12-13T10:00:00+07:00' }
        : booking;
      return json({ content: [listBooking], page: 0, size: 20, totalPages: 1, totalElements: 1 });
    }
    throw new Error(`Unexpected request: ${path}`);
  });
  return fetchMock;
}

async function openWrite(action: keyof typeof paths) {
  if (action === 'create' || action === 'stop' || action === 'return') {
    app.user.role = 'ADMIN';
    app.user.householdId = null;
  }

  const pages = {
    book: <ResidentEquipmentPage />,
    cancel: <ResidentEquipmentBookings />,
    create: <AdminEquipmentPage />,
    stop: <AdminEquipmentPage />,
    return: <AdminEquipmentBookings />,
  };
  render(<MemoryRouter>{pages[action]}</MemoryRouter>);

  if (action === 'book') {
    fireEvent.click(await screen.findByRole('button', { name: /11:00–12:00, còn trống/ }));
  }

  const buttons = {
    book: ['Đặt ca', 'Xác nhận đặt'],
    cancel: ['Hủy đơn', 'Xác nhận hủy'],
    create: ['Thêm dụng cụ', 'Thêm dụng cụ'],
    stop: ['Ngừng', 'Xác nhận ngừng'],
    return: ['Ghi trả', 'Xác nhận ghi trả'],
  };
  const [open, confirm] = buttons[action];
  const opener = await screen.findByRole('button', { name: open });
  opener.focus();
  fireEvent.click(opener);
  const dialog = within(screen.getByRole('dialog'));
  if (action === 'create') {
    fireEvent.change(dialog.getByLabelText('Tên dụng cụ *'), { target: { value: '  Xe đẩy QA  ' } });
  }
  return dialog.getByRole('button', { name: confirm });
}

const actions = [
  ['book', /Chưa xác định được kết quả đặt ca/],
  ['cancel', /Chưa xác định được kết quả hủy đơn/],
  ['create', /Chưa xác định được kết quả thêm dụng cụ/],
  ['stop', /Chưa xác định được kết quả ngừng dụng cụ/],
  ['return', /Chưa xác định được kết quả ghi nhận trả/],
] as const;

it('UIQ-04 rejects zero and 101 code points and sends a stripped one-code-point name', async () => {
  const post = vi.fn(async () => json({ id: 4, name: '🔧', active: true }, 201));
  const fetchMock = mockFetch(post);
  const confirm = await openWrite('create');
  const input = screen.getByLabelText('Tên dụng cụ *');

  for (const invalid of ['\u3000\u2003 ', '🔧'.repeat(101)]) {
    fireEvent.change(input, { target: { value: invalid } });
    fireEvent.click(confirm);
    expect(screen.getByText(/Nhập tên dụng cụ từ 1 đến 100 ký tự/)).toBeVisible();
    expect(post).not.toHaveBeenCalled();
  }

  fireEvent.change(input, { target: { value: '\u3000🔧\u2003' } });
  fireEvent.click(confirm);
  expect(await screen.findByText(/Đã thêm dụng cụ "🔧"/)).toBeVisible();
  const [, request] = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
  expect(JSON.parse(String(request?.body))).toEqual({ name: '🔧' });
});

it('UIQ-05 disables new slots and keeps the orders link when the server reports an inactive household', async () => {
  mockFetch(async () => json({ status: 409, code: 'HOUSEHOLD_INACTIVE' }, 409));
  fireEvent.click(await openWrite('book'));
  expect(await screen.findByText('Hộ đã ngừng hoạt động')).toBeVisible();
  expect(screen.getByRole('button', { name: /11:00–12:00, hộ đã ngừng/ })).toBeDisabled();
  expect(screen.getByRole('link', { name: 'Đơn của hộ' })).toHaveAttribute('href', '/resident/equipment/bookings');
});

describe.each(['network', 'HTTP 503'] as const)('uncertain write from %s', (failure) => {
  it.each(actions)('UIQ-08 sends one CSRF-protected POST for %s and does not retry', async (action, warning) => {
    let finish!: () => void;
    const pending = new Promise<Response>((resolve, reject) => {
      finish = () => failure === 'network'
        ? reject(new TypeError('network disconnected'))
        : resolve(json({ status: 503 }, 503));
    });
    const posted = vi.fn(() => pending);
    const fetchMock = mockFetch(posted);
    const confirm = await openWrite(action);

    await act(async () => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });
    const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posted).toHaveBeenCalledTimes(1);
    expect(confirm).toBeDisabled();
    const [path, request] = posts()[0];
    expect(path).toBe(paths[action]);
    expect(new Headers(request?.headers).get(csrf.headerName)).toBe(csrf.token);
    expect(request?.credentials).toBe('include');

    await act(async () => { finish(); });
    const result = await screen.findByText(warning);
    expect(result).toBeVisible();
    expect(posts()).toHaveLength(1);
    if (action === 'book') {
      expect(screen.getByRole('button', { name: /11:00–12:00, chờ kiểm tra/ })).toBeDisabled();
      expect(screen.getByRole('link', { name: 'Kiểm tra đơn của hộ' })).toHaveAttribute('href', '/resident/equipment/bookings');
      expect(screen.getByRole('alert')).toHaveFocus();
    } else {
      const readPath = action === 'create' || action === 'stop' ? paths.create : paths[action].replace(/\/41\/[^/]+$/, '');
      const reads = fetchMock.mock.calls
        .filter(([url, init]) => String(url).split('?')[0] === readPath && init?.method === 'GET')
        .map(([url]) => url);
      const expectedRead = action === 'cancel' || action === 'return' ? `${readPath}?page=0&size=20` : readPath;
      expect(reads).toEqual([expectedRead, expectedRead]);
    }
  });
});

it('UIQ-09 keeps account identifiers and tokens out of browser storage after an uncertain booking', async () => {
  const localEntries = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    setItem: (key: string, value: string) => localEntries.set(key, value),
    removeItem: (key: string) => localEntries.delete(key),
    getItem: (key: string) => localEntries.get(key) ?? null,
  });
  mockFetch(async () => { throw new TypeError('network disconnected'); });
  fireEvent.click(await openWrite('book'));
  expect(await screen.findByText(/Chưa xác định được kết quả đặt ca/)).toBeVisible();

  const storedEntries = [
    ...Array.from(localEntries).flat(),
    ...Object.keys(sessionStorage).flatMap((key) => [key, sessionStorage.getItem(key)]),
  ];
  const identifiers = [
    app.user.username, app.user.fullName, String(app.user.householdId), booking.householdCode, csrf.token,
  ];
  expect(storedEntries.filter((entry) => identifiers.some((value) => entry?.includes(value)))).toEqual([]);
  expect(Object.keys(sessionStorage)).toEqual([expect.stringMatching(/^eqp:unknown-book:[a-z]+$/)]);
});

it('isolates uncertain booking flags by account and household in the same tab', async () => {
  const originalUser = { ...app.user };
  const warning = /Chưa xác định được kết quả đặt ca/;
  mockFetch(async () => { throw new TypeError('network disconnected'); });

  fireEvent.click(await openWrite('book'));
  expect(await screen.findByText(warning)).toBeVisible();
  cleanup();

  try {
    app.user.username = 'qa.other-resident@example.invalid';
    const confirm = await openWrite('book');
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    fireEvent.click(confirm);
    expect(await screen.findByText(warning)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Đã kiểm tra, tiếp tục đặt' }));
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    cleanup();

    app.user.username = originalUser.username;
    app.user.householdId = 732;
    render(<MemoryRouter><ResidentEquipmentPage /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: /11:00–12:00, còn trống/ })).toBeEnabled();
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    cleanup();

    app.user.householdId = originalUser.householdId;
    render(<MemoryRouter><ResidentEquipmentPage /></MemoryRouter>);
    expect(await screen.findByText(warning)).toBeVisible();
    expect(await screen.findByRole('button', { name: /11:00–12:00, chờ kiểm tra/ })).toBeDisabled();
  } finally {
    app.user = originalUser;
  }
});

it.each([
  [403, undefined, 'booking', /không có quyền/i, /liên hệ|quay lại/i],
  [403, 'FORBIDDEN', 'catalogue', /không có quyền/i, /liên hệ|quay lại/i],
  [409, 'EQUIPMENT_NAME_EXISTS', 'catalogue', /tên.*tồn tại/i, /tên khác|đổi tên/i],
  [409, 'EQUIPMENT_STOPPED', 'catalogue', /đã ngừng/i, /tải lại|danh mục/i],
  [409, 'HOUSEHOLD_INACTIVE', 'booking', /hộ đã ngừng/i, /Bạn vẫn có thể xem và hủy đơn ở Đơn của hộ\./],
  [409, 'EQUIPMENT_SLOT_STARTED', 'booking', /không thể hủy/i, /kiểm tra|danh sách|liên hệ/i],
  [409, 'EQUIPMENT_SLOT_NOT_STARTED', 'booking', /chưa tới giờ/i, /đợi|chờ|quay lại|thử lại/i],
  [404, 'EQUIPMENT_BOOKING_NOT_FOUND', 'booking', /không tìm thấy/i, /tải lại|kiểm tra|danh sách/i],
] as const)('UIQ-07 explains HTTP %s %s (%s) and gives a next step', (status, code, context, reason, next) => {
  const message = equipmentErrorMessage(new ApiHttpError({ status, code }), context);
  expect(message).toMatch(reason);
  expect(message).toMatch(next);
});
