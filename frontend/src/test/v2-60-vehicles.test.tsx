import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCsrfMemory } from '../api/client';
import { normalizeVehiclePlate, type VehicleDto } from '../api/vehicles';
import { HouseholdDetailPage } from '../screens/admin/HouseholdDetailPage';
import { MyHouseholdPage } from '../screens/resident/MyHouseholdPage';
import { ApiCollectionsPage } from '../screens/s09/ApiCollectionsPage';
import { AppStateProvider } from '../state/AppStateContext';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function activeDialog(): HTMLElement {
  const body = document.querySelector('dialog .dialog-body');
  const dialog = body?.closest('dialog');
  if (!dialog) {
    throw new Error('Expected an open dialog with .dialog-body');
  }
  return dialog as HTMLElement;
}

const ADMIN_USER = {
  username: 'admin.demo',
  fullName: 'Quản trị Demo',
  role: 'ADMIN',
  householdId: null,
  mustChangePassword: false,
};

const RESIDENT_USER = {
  username: 'cudan.a1203',
  fullName: 'Nguyễn Thị Lan',
  role: 'RESIDENT',
  householdId: 12,
  mustChangePassword: false,
};

const ACCOUNTANT_USER = {
  username: 'ketoan.demo',
  fullName: 'Kế toán Demo',
  role: 'ACCOUNTANT',
  householdId: null,
  mustChangePassword: false,
};

const CSRF = { headerName: 'X-CSRF-TOKEN', token: 'csrf-tok' };

const HOUSEHOLDS = [
  {
    id: 12,
    householdCode: 'HK-A1203',
    apartmentCode: 'A-1203',
    areaM2: 78.5,
    address: 'Tòa A',
    status: 'ACTIVE',
  },
  {
    id: 15,
    householdCode: 'HK-B0901',
    apartmentCode: 'B-0901',
    areaM2: 55,
    address: 'Tòa B',
    status: 'INACTIVE',
  },
];

const INITIAL_VEHICLES: VehicleDto[] = [
  {
    id: 101,
    householdId: 12,
    vehicleType: 'CAR',
    plate: '29A12345',
    status: 'ACTIVE',
    createdAt: '2026-10-01T08:00:00Z',
    stoppedAt: null,
  },
  {
    id: 102,
    householdId: 12,
    vehicleType: 'MOTORBIKE',
    plate: '29MĐ112345',
    status: 'ACTIVE',
    createdAt: '2026-10-02T08:00:00Z',
    stoppedAt: null,
  },
  {
    id: 103,
    householdId: 12,
    vehicleType: 'MOTORBIKE',
    plate: '29B99999',
    status: 'INACTIVE',
    createdAt: '2026-08-01T08:00:00Z',
    stoppedAt: '2026-09-15T09:30:00Z',
  },
];

describe('V2-60 Phase B — V2-10 Vehicle Registry', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    clearCsrfMemory();
    if (typeof localStorage !== 'undefined' && typeof localStorage.clear === 'function') {
      localStorage.clear();
    }
    if (typeof sessionStorage !== 'undefined' && typeof sessionStorage.clear === 'function') {
      sessionStorage.clear();
    }
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it('matches backend VehiclePlate.normalize() rules precisely including Đ vs D, invalid Unicode, and NBSP', () => {
    expect(normalizeVehiclePlate('29-a.12345')).toEqual({ normalized: '29A12345', error: null });
    expect(normalizeVehiclePlate('29mđ1 123.45')).toEqual({ normalized: '29MĐ112345', error: null });
    // Preserves Đ distinct from D
    expect(normalizeVehiclePlate('29d1-123.45').normalized).toBe('29D112345');
    expect(normalizeVehiclePlate('29đ1-123.45').normalized).toBe('29Đ112345');
    expect(normalizeVehiclePlate('29đ1-123.45').normalized).not.toBe(
      normalizeVehiclePlate('29d1-123.45').normalized,
    );
    // Formatted input longer than 15 raw chars but <= 15 normalized chars is valid
    expect(normalizeVehiclePlate('29-mđ1 123.456-78')).toEqual({
      normalized: '29MĐ112345678',
      error: null,
    });
    // Rejects characters that uppercase to ASCII/Latin (ß, ı, ﬁ, Ê)
    expect(normalizeVehiclePlate('29ß12345').normalized).toBeNull();
    expect(normalizeVehiclePlate('29ı12345').normalized).toBeNull();
    expect(normalizeVehiclePlate('29ﬁ12345').normalized).toBeNull();
    expect(normalizeVehiclePlate('29Ê12345').normalized).toBeNull();
    // Rejects NBSP (\u00A0) matching Java \p{javaWhitespace}
    expect(normalizeVehiclePlate('29A\u00A012345').normalized).toBeNull();
    // Length bounds (4..15)
    expect(normalizeVehiclePlate('29A').normalized).toBeNull();
    expect(normalizeVehiclePlate('29A1234567890123').normalized).toBeNull();
  });

  it('lazy-loads Admin household vehicles, enforces limits, registers/stops without Idempotency-Key, handles conflicts, and never logs plates', async () => {
    const user = userEvent.setup();
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let serverVehicles: VehicleDto[] = [...INITIAL_VEHICLES];
    let vehicleGets = 0;
    const postCalls: Array<{ url: string; headers: Headers; body: RequestInit['body'] }> = [];
    let duplicateNext = true;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url === '/api/v1/auth/me') return jsonResponse(ADMIN_USER);
      if (url === '/api/v1/auth/csrf') return jsonResponse(CSRF);
      if (url.startsWith('/api/v1/households?')) {
        return jsonResponse({ content: HOUSEHOLDS, page: 0, size: 100, totalElements: 2, totalPages: 1 });
      }
      if (url.startsWith('/api/v1/households/12/residents')) {
        return jsonResponse({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 });
      }
      if (url.startsWith('/api/v1/households/12/residency-changes')) {
        return jsonResponse({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 });
      }
      if (url.startsWith('/api/v1/residency-declarations')) {
        return jsonResponse({ content: [], page: 0, size: 1, totalElements: 0, totalPages: 0 });
      }
      if (url.startsWith('/api/v1/accounts')) {
        return jsonResponse({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 });
      }
      if (url === '/api/v1/households/12/vehicles' && method === 'GET') {
        vehicleGets += 1;
        return jsonResponse(serverVehicles);
      }
      if (url === '/api/v1/households/12/vehicles' && method === 'POST') {
        postCalls.push({
          url,
          headers: new Headers(init?.headers),
          body: init?.body,
        });
        if (duplicateNext) {
          duplicateNext = false;
          return jsonResponse(
            { status: 409, code: 'VEHICLE_PLATE_EXISTS', detail: 'Duplicate plate' },
            409,
          );
        }
        const created: VehicleDto = {
          id: 104,
          householdId: 12,
          vehicleType: 'CAR',
          plate: '30K88888',
          status: 'ACTIVE',
          createdAt: '2026-12-12T10:00:00Z',
          stoppedAt: null,
        };
        serverVehicles = [...serverVehicles, created];
        return jsonResponse(created, 201);
      }
      if (url === '/api/v1/vehicles/101/stop' && method === 'POST') {
        postCalls.push({
          url,
          headers: new Headers(init?.headers),
          body: init?.body,
        });
        serverVehicles = serverVehicles.map((v) =>
          v.id === 101 ? { ...v, status: 'INACTIVE', stoppedAt: '2026-12-12T11:00:00Z' } : v,
        );
        return jsonResponse(serverVehicles.find((v) => v.id === 101));
      }
      return jsonResponse({ status: 404, code: 'NOT_FOUND' }, 404);
    }) as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/admin/households/12']}>
        <AppStateProvider>
          <Routes>
            <Route path="/admin/households/:id" element={<HouseholdDetailPage />} />
          </Routes>
        </AppStateProvider>
      </MemoryRouter>,
    );

    // Default tab is overview; vehicles are NOT eagerly fetched
    await screen.findByText(/Hộ HK-A1203/);
    expect(vehicleGets).toBe(0);

    // Open Phương tiện tab
    await user.click(screen.getByRole('button', { name: 'Phương tiện' }));
    await screen.findByText('29A12345');
    expect(vehicleGets).toBe(1);
    expect(screen.getByText('29MĐ112345')).toBeInTheDocument();
    expect(screen.getByText('1 / 2 xe đang hoạt động')).toBeInTheDocument();
    expect(screen.getByText('1 / 3 xe đang hoạt động')).toBeInTheDocument();

    // Register car via available slot (1st attempt -> 409 VEHICLE_PLATE_EXISTS, 2nd -> 201)
    await user.click(screen.getByRole('button', { name: /Thêm ô tô/ }));
    const regDialog = activeDialog();
    const plateInput = within(regDialog).getByLabelText(/Biển số xe/);
    const rawPlate = `30${'.'.repeat(34)}k88888`;
    await user.type(plateInput, rawPlate);
    expect(plateInput).toHaveValue(rawPlate);
    expect(within(regDialog).getByText('30K88888')).toBeInTheDocument();
    await user.click(regDialog.querySelector('.dialog-footer .btn-primary') as HTMLElement);
    await within(regDialog).findByText(/Biển số này đang được đăng ký hoạt động/);

    // Submit again -> 201 Created, now 2/2 cars (no more Thêm ô tô button!)
    await user.click(regDialog.querySelector('.dialog-footer .btn-primary') as HTMLElement);
    await screen.findByText('30K88888');
    expect(screen.getByText('2 / 2 xe đang hoạt động')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thêm ô tô/ })).toBeNull();
    // Motorbike limit is independent (still has 2 slots available)
    expect(screen.getAllByRole('button', { name: /Thêm xe máy/ }).length).toBe(2);

    // Stop vehicle 101 (no reason field)
    const carCard = screen.getByText('29A12345').closest('article')!;
    await user.click(within(carCard).getByRole('button', { name: 'Ngừng xe' }));
    const stopDialog = activeDialog();
    expect(within(stopDialog).queryByLabelText(/Lý do/i)).toBeNull();
    await user.click(stopDialog.querySelector('.dialog-footer .btn-danger') as HTMLElement);
    await waitFor(() => {
      expect(screen.getByText('1 / 2 xe đang hoạt động')).toBeInTheDocument();
    });

    // Stopped vehicle appears in collapsible history
    await user.click(screen.getByRole('button', { name: /Xe đã ngừng \(2\)/ }));
    expect(screen.getByText('29A12345')).toBeInTheDocument();
    expect(screen.getByText('29B99999')).toBeInTheDocument();

    expect(postCalls.map(({ url, body }) => ({
      url,
      body: typeof body === 'string' ? JSON.parse(body) : body,
    }))).toStrictEqual([
      { url: '/api/v1/households/12/vehicles', body: { vehicleType: 'CAR', plate: rawPlate } },
      { url: '/api/v1/households/12/vehicles', body: { vehicleType: 'CAR', plate: rawPlate } },
      { url: '/api/v1/vehicles/101/stop', body: undefined },
    ]);
    for (const call of postCalls) {
      expect(call.headers.get(CSRF.headerName)).toBe(CSRF.token);
      expect(call.headers.has('Idempotency-Key')).toBe(false);
    }

    // Privacy: verify zero plates were logged to console
    const allLogs = [
      ...logSpy.mock.calls.flat(),
      ...warnSpy.mock.calls.flat(),
      ...errorSpy.mock.calls.flat(),
    ].join(' ');
    expect(allLogs).not.toContain('29A12345');
    expect(allLogs).not.toContain('30K88888');
    expect(allLogs).not.toContain('29MĐ112345');
  });

  it('disables registration on INACTIVE household while keeping stop enabled, and reconciles ambiguous network failure without blind retry', async () => {
    const user = userEvent.setup();
    let vehicleGets = 0;
    let stopPosts = 0;
    const inactiveHouseholdVehicles: VehicleDto[] = [
      {
        id: 201,
        householdId: 15,
        vehicleType: 'CAR',
        plate: '51G55555',
        status: 'ACTIVE',
        createdAt: '2026-09-01T08:00:00Z',
        stoppedAt: null,
      },
    ];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url === '/api/v1/auth/me') return jsonResponse(ADMIN_USER);
      if (url === '/api/v1/auth/csrf') return jsonResponse(CSRF);
      if (url.startsWith('/api/v1/households?')) {
        return jsonResponse({ content: HOUSEHOLDS, page: 0, size: 100, totalElements: 2, totalPages: 1 });
      }
      if (url.startsWith('/api/v1/households/15/residents')) {
        return jsonResponse({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 });
      }
      if (url.startsWith('/api/v1/households/15/residency-changes')) {
        return jsonResponse({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 });
      }
      if (url.startsWith('/api/v1/residency-declarations') || url.startsWith('/api/v1/accounts')) {
        return jsonResponse({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 });
      }
      if (url === '/api/v1/households/15/vehicles' && method === 'GET') {
        vehicleGets += 1;
        return jsonResponse(inactiveHouseholdVehicles);
      }
      if (url === '/api/v1/vehicles/201/stop' && method === 'POST') {
        stopPosts += 1;
        throw new TypeError('Failed to fetch');
      }
      return jsonResponse({ status: 404 }, 404);
    }) as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/admin/households/15']}>
        <AppStateProvider>
          <Routes>
            <Route path="/admin/households/:id" element={<HouseholdDetailPage />} />
          </Routes>
        </AppStateProvider>
      </MemoryRouter>,
    );

    await screen.findByText(/Hộ HK-B0901/);
    await user.click(screen.getByRole('button', { name: 'Phương tiện' }));
    await screen.findByText('51G55555');

    // Registration slots are disabled/absent for INACTIVE household
    expect(screen.queryByRole('button', { name: /Thêm ô tô/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Thêm xe máy/ })).toBeNull();

    // Stop action IS still available; ambiguous network error triggers reconciliation GET without blind retry
    await user.click(screen.getByRole('button', { name: 'Ngừng xe' }));
    const stopDialog = activeDialog();
    await user.click(stopDialog.querySelector('.dialog-footer .btn-danger') as HTMLElement);
    await screen.findByText(/Chưa xác định được kết quả ngừng phương tiện/);
    expect(stopPosts).toBe(1);
    expect(vehicleGets).toBe(2);
  });

  it('fetches resident vehicles strictly from GET /api/v1/resident/vehicles with zero query params, active-only, and exact empty state', async () => {
    const user = userEvent.setup();
    const fetchedUrls: string[] = [];
    let residentList: VehicleDto[] = [INITIAL_VEHICLES[0]];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      fetchedUrls.push(url);
      if (url === '/api/v1/auth/me') return jsonResponse(RESIDENT_USER);
      if (url === '/api/v1/households/me/residents') return jsonResponse([]);
      if (url.startsWith('/api/v1/residency-declarations')) {
        return jsonResponse({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 });
      }
      if (url === '/api/v1/resident/vehicles') return jsonResponse(residentList);
      return jsonResponse({ status: 404 }, 404);
    }) as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/resident/household']}>
        <AppStateProvider>
          <Routes>
            <Route path="/resident/household" element={<MyHouseholdPage />} />
          </Routes>
        </AppStateProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Hộ gia đình của tôi');
    await user.click(screen.getByRole('button', { name: 'Phương tiện' }));
    await screen.findByText('29A12345');

    // Strictly zero query params and never calls admin household endpoint
    expect(fetchedUrls).toContain('/api/v1/resident/vehicles');
    expect(fetchedUrls.some((u) => u.includes('/api/v1/resident/vehicles?'))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes('/api/v1/households/12/vehicles'))).toBe(false);
    // No mutations, no stopped history
    expect(screen.queryByRole('button', { name: /Thêm/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Ngừng xe/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Xe đã ngừng/ })).toBeNull();

    // Reload empty state -> exact required copy
    residentList = [];
    await user.click(screen.getByRole('button', { name: /Tải lại/ }));
    await screen.findByText('Hộ của bạn chưa có phương tiện đăng ký.');
  });

  it('opens read-only Accountant vehicle view by selected.householdId (never invoiceId) and isolates vehicle fetch errors from collections', async () => {
    const user = userEvent.setup();
    const vehicleUrls: string[] = [];
    let failVehicleLoad = false;

    const invoiceRow = {
      invoiceId: 999,
      periodId: 4,
      householdId: 12,
      householdCode: 'HK-A1203',
      apartmentCode: 'A-1203',
      period: '2026-11',
      dueDate: '2026-11-30',
      total: '1850000',
      settled: '0',
      remaining: '1850000',
      paymentStatus: 'UNPAID',
    };

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/auth/me') return jsonResponse(ACCOUNTANT_USER);
      if (url.startsWith('/api/v1/payment-invoices?')) {
        return jsonResponse({ content: [invoiceRow], page: 0, size: 20, totalElements: 1, totalPages: 1 });
      }
      if (url === '/api/v1/invoices/999') {
        return jsonResponse({
          id: invoiceRow.invoiceId,
          billingPeriodId: invoiceRow.periodId,
          householdId: invoiceRow.householdId,
          householdCode: invoiceRow.householdCode,
          apartmentCode: invoiceRow.apartmentCode,
          period: invoiceRow.period,
          dueDate: invoiceRow.dueDate,
          status: 'ISSUED',
          issuedAt: '2026-11-01T00:00:00Z',
          cancelledAt: null,
          lines: [{
            feeTypeCode: 'SERVICE', feeTypeName: 'Phí dịch vụ', calculationMethod: 'PER_HOUSEHOLD',
            quantity: '1', unit: 'HOUSEHOLD', areaM2: null, unitPrice: '1850000', feeRateId: 5,
            amount: '1850000',
          }],
          total: invoiceRow.total,
        });
      }
      if (url === '/api/v1/invoices/999/payment-summary') {
        return jsonResponse({
          invoiceId: invoiceRow.invoiceId,
          total: invoiceRow.total,
          settled: invoiceRow.settled,
          remaining: invoiceRow.remaining,
          status: invoiceRow.paymentStatus,
        });
      }
      if (url === '/api/v1/households/12/credit-balance') {
        return jsonResponse({ householdId: invoiceRow.householdId, balance: '0' });
      }
      if (url.startsWith('/api/v1/invoices/999/receipts')) {
        return jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
      }
      if (url.startsWith('/api/v1/households/12/credit-allocations')) {
        return jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
      }
      if (url.includes('/vehicles')) {
        vehicleUrls.push(url);
        if (failVehicleLoad) {
          return jsonResponse({ status: 500, code: 'INTERNAL_ERROR' }, 500);
        }
        return jsonResponse(INITIAL_VEHICLES);
      }
      return jsonResponse({ status: 404 }, 404);
    }) as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/accountant/collections']}>
        <AppStateProvider>
          <Routes>
            <Route path="/accountant/collections" element={<ApiCollectionsPage />} />
          </Routes>
        </AppStateProvider>
      </MemoryRouter>,
    );

    await screen.findByText('HK-A1203', { exact: false });
    await user.click(screen.getByRole('button', { name: /Xem A-1203/ }));
    await screen.findByRole('button', { name: 'Ghi nhận tiền' });

    // Open read-only vehicle panel using selected.householdId (12), NEVER invoiceId (999)
    const vehicleToggle = screen.getByRole('button', { name: 'Xem phương tiện' });
    await user.click(vehicleToggle);
    await screen.findByText('29A12345');
    expect(vehicleUrls).toEqual(['/api/v1/households/12/vehicles']);
    expect(screen.queryByRole('button', { name: /Thêm/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Ngừng xe/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Xe đã ngừng \(1\)/ })).toBeInTheDocument();

    // Vehicle fetch error remains isolated from cash collection action
    failVehicleLoad = true;
    await user.click(screen.getByRole('button', { name: /Tải lại/ }));
    await screen.findByText(/Có lỗi xảy ra/);
    expect(screen.getByRole('button', { name: 'Ghi nhận tiền' })).toBeEnabled();

    // Closing with the keyboard preserves the selected invoice and restores focus.
    screen.getByRole('button', { name: 'Đóng' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('region', { name: 'Phương tiện hộ HK-A1203' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Xem phương tiện' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Ghi nhận tiền' })).toBeInTheDocument();
  });
});
