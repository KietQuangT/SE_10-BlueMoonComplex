import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import { clearCsrfMemory } from '../api/client';
import { AppStateProvider, useAppState } from '../state/AppStateContext';

const resident = {
  username: 'qa-resident',
  fullName: 'Cư dân QA',
  role: 'RESIDENT',
  householdId: 7,
  mustChangePassword: false,
};
const availability = '/api/v1/resident/equipment?date=';
const emptyPage = { content: [], page: 0, size: 20, totalPages: 0, totalElements: 0 };
const textOnlyName = '<img src="/qa-inert-marker">';

type Fixture = {
  user?: typeof resident | null;
  firstRead?: [number, string?];
  paginated?: boolean;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const equipmentRoute = /\/api\/v1\/(resident\/)?equipment/;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T10:00:00+07:00'));
  sessionStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  clearCsrfMemory();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open(path: string, { user = resident, firstRead, paginated }: Fixture = {}) {
  let nextReadError = firstRead;
  let signedInUser = user;
  const fetchMock = vi.fn(async (input: string, _init?: RequestInit) => {
    if (input === '/api/v1/auth/me') {
      return signedInUser ? json(signedInUser) : json({}, 401);
    }
    if (input === '/api/v1/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 'qa-csrf' });
    if (input === '/api/v1/auth/login') {
      signedInUser = resident;
      return json(resident);
    }
    if (input.startsWith(availability)) {
      if (nextReadError) {
        const [status, code] = nextReadError;
        nextReadError = undefined;
        if (status === 401) signedInUser = null;
        return json({ status, code, detail: 'QA server-only detail' }, status);
      }
      return json([{ id: 3, name: textOnlyName, takenSlots: ['2026-12-13T08:00:00Z'] }]);
    }
    if (input === '/api/v1/equipment') return json([{ id: 3, name: 'Thang QA', active: true }]);
    if (paginated && input.startsWith('/api/v1/resident/equipment-bookings?')) {
      const params = new URLSearchParams(input.split('?')[1]);
      const page = Number(params.get('page'));
      const size = Number(params.get('size'));
      return json({
        content: [{
          id: page + 1,
          equipmentId: 3,
          equipmentName: page === 0 ? 'Món QA trang đầu' : 'Món QA trang sau',
          householdCode: 'QA-HOUSE-A',
          slotStart: '2026-12-13T11:00:00+07:00',
          status: 'BOOKED',
          createdAt: '2026-12-12T00:00:00Z',
          returnedAt: null,
        }],
        page,
        size,
        totalPages: Math.ceil(21 / size),
        totalElements: 21,
      });
    }
    if (/\/equipment-bookings\?|\/residency-declarations\//.test(input)) return json(emptyPage);
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  window.history.replaceState({}, '', path);
  render(<AppStateProvider><SessionProbe /><App /></AppStateProvider>);
  return fetchMock;
}

function SessionProbe() {
  const { returnToPath, loginDemoAs } = useAppState();
  return (
    <>
      <output aria-label="return path">{returnToPath}</output>
      <button type="button" onClick={() => loginDemoAs('resident')}>QA demo resident</button>
    </>
  );
}

it('UIQ-02 renders the full Vietnam date window and disables the first slot over 168 h', async () => {
  const fetchMock = open('/resident/equipment');
  await screen.findByRole('button', { name: /11:00–12:00, còn trống/ });
  const periods = ['Đêm', 'Buổi sáng', 'Buổi chiều', 'Buổi tối'];
  for (const period of periods) {
    expect(within(screen.getByRole('region', { name: period })).getAllByRole('button')).toHaveLength(6);
  }
  const hour = (value: number) => `${String(value).padStart(2, '0')}:00`;
  for (let start = 0; start < 24; start++) {
    expect(screen.getByRole('button', { name: new RegExp(`^${hour(start)}–${hour(start + 1)},`) })).toBeVisible();
  }
  const dates = within(screen.getByRole('group', { name: 'Ngày mượn' })).getAllByRole('button');
  expect(dates.map((date) => date.getAttribute('aria-label')?.split(', ').at(-1))).toEqual([
    '13/12/2026', '14/12/2026', '15/12/2026', '16/12/2026',
    '17/12/2026', '18/12/2026', '19/12/2026', '20/12/2026',
  ]);
  fireEvent.click(dates[7]);
  expect(await screen.findByRole('button', { name: /10:00–11:00, còn trống/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /11:00–12:00, ngoài 7 ngày/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /23:00–24:00, ngoài 7 ngày/ })).toBeDisabled();
  expect(fetchMock).toHaveBeenCalledWith(availability + '2026-12-20', expect.anything());
});

it('UIQ-03 makes a zero-based request on Next and resets to the first page on resizing', async () => {
  const fetchMock = open('/resident/equipment/bookings', { paginated: true });
  expect(await screen.findByText('Món QA trang đầu')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
  expect(await screen.findByText('Món QA trang sau')).toBeVisible();
  expect(screen.queryByText('Món QA trang đầu')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();

  const size = screen.getByRole('combobox', { name: 'Số dòng:' });
  expect(within(size).getAllByRole('option').map((option) => option.getAttribute('value'))).toEqual([
    '10', '20', '50', '100',
  ]);
  fireEvent.change(size, { target: { value: '50' } });
  expect(await screen.findByText('Món QA trang đầu')).toBeVisible();
  expect(fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/v1/resident/equipment-bookings?'))
    .map(([url]) => new URLSearchParams(url.split('?')[1]).toString())).toEqual([
    'page=0&size=20', 'page=1&size=20', 'page=0&size=50',
  ]);
});

it.each([
  ['ACCOUNTANT', '/admin/equipment'],
  ['ACCOUNTANT', '/admin/equipment/bookings'],
  ['ACCOUNTANT', '/resident/equipment'],
  ['ACCOUNTANT', '/resident/equipment/bookings'],
  ['RESIDENT', '/admin/equipment'],
  ['RESIDENT', '/admin/equipment/bookings'],
  ['ADMIN', '/resident/equipment'],
  ['ADMIN', '/resident/equipment/bookings'],
])('UIQ-05 rejects %s at %s before the equipment request', async (role, path) => {
  const fetchMock = open(path, { user: { ...resident, role } });
  expect(await screen.findByText('Bạn không có quyền truy cập trang này.')).toBeVisible();
  expect(fetchMock.mock.calls.some(([url]) => equipmentRoute.test(url))).toBe(false);
});

it('UIQ-06 sends an expired equipment session to Login and returns after signing in', async () => {
  const fetchMock = open('/resident/equipment', { firstRead: [401] });
  expect(await screen.findByText(/Phiên đăng nhập đã hết hạn. Đăng nhập lại để quay về/)).toBeVisible();
  expect(window.location.pathname).toBe('/login');
  expect(screen.getByLabelText('return path')).toHaveTextContent('/resident/equipment');

  fireEvent.change(screen.getByLabelText('Tên đăng nhập'), { target: { value: resident.username } });
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'synthetic' } });
  fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
  expect(await screen.findByRole('button', { name: /11:00–12:00, còn trống/ })).toBeVisible();
  expect(window.location.pathname).toBe('/resident/equipment');
  expect(fetchMock.mock.calls.filter(([url, init]) => equipmentRoute.test(url) && init?.method === 'POST')).toHaveLength(0);
});

it('UIQ-06 shows a known permission error if availability returns 403', async () => {
  open('/resident/equipment', { firstRead: [403, 'FORBIDDEN'] });
  expect(await screen.findByText(/Bạn không có quyền thực hiện thao tác này/)).toBeVisible();
  expect(screen.queryByText('QA server-only detail')).not.toBeInTheDocument();
  expect(window.location.pathname).toBe('/resident/equipment');
  expect(screen.queryByRole('button', { name: 'Đặt ca' })).not.toBeInTheDocument();
});

it('UIQ-06 directs a resident with a known password change requirement to Profile', async () => {
  const fetchMock = open('/resident/equipment', { user: { ...resident, mustChangePassword: true } });
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/profile?tab=password'));
  expect(fetchMock.mock.calls.some(([url]) => equipmentRoute.test(url))).toBe(false);
});

it('UIQ-06 directs a resident to change password when the equipment request first detects it', async () => {
  open('/resident/equipment', { firstRead: [403, 'PASSWORD_CHANGE_REQUIRED'] });
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/profile?tab=password'));
  expect(await screen.findByRole('heading', { name: 'Đổi mật khẩu' })).toBeVisible();
});

it('UIQ-10 renders equipment markup as text only and keeps demo mode out of equipment APIs', async () => {
  const fetchMock = open('/resident/equipment');
  expect(await screen.findByRole('button', { name: textOnlyName })).toBeVisible();
  expect(document.querySelector('img[src="/qa-inert-marker"]')).toBeNull();
  expect(screen.queryByText(/chỉ khả dụng trong chế độ kết nối máy chủ/)).not.toBeInTheDocument();

  fetchMock.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'QA demo resident' }));
  expect(await screen.findByText(/chỉ khả dụng trong chế độ kết nối máy chủ/)).toBeVisible();
  expect(screen.queryByRole('button', { name: textOnlyName })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => equipmentRoute.test(url))).toBe(false);
});

it('UIQ-11 preserves the household page and resident tabs while following the new equipment link', async () => {
  open('/resident/household');
  const heading = await screen.findByRole('heading', { name: 'Hộ gia đình của tôi' });
  expect(heading).toBeVisible();
  expect(screen.getByRole('button', { name: 'Thành viên và căn hộ' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Phương tiện' })).toBeVisible();
  const main = within(screen.getByRole('main'));
  expect(main.getByRole('link', { name: 'Phản ánh của tôi' })).toHaveAttribute('href', '/resident/feedback');
  fireEvent.click(main.getByRole('link', { name: 'Mượn dụng cụ' }));
  expect(await screen.findByRole('button', { name: /11:00–12:00, còn trống/ })).toBeVisible();

  const tabs = within(screen.getByRole('navigation', { name: 'Điều hướng cư dân' }));
  expect(tabs.getAllByRole('link').map((link) => link.textContent?.trim())).toEqual([
    'Hóa đơn', 'Hộ của tôi', 'Khai báo', 'Đóng góp',
  ]);
  expect(tabs.getByRole('link', { name: 'Hộ của tôi' })).toHaveClass('active');
  fireEvent.click(tabs.getByRole('link', { name: 'Hộ của tôi' }));
  expect(await screen.findByRole('heading', { name: 'Hộ gia đình của tôi' })).toBeVisible();
});
