import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { clearCsrfMemory } from '../api/client';
import {
  countUnicodeCodePoints,
  getPendingNotificationSend,
  resetAllPendingNotificationSends,
  stripJavaWhitespace,
  validateNotificationDraft,
} from '../api/notifications';
import * as residencyApi from '../api/residency';
import { App } from '../App';
import { AdminNotificationsPage } from '../screens/notifications/AdminNotificationsPage';
import { NotificationComposerPage } from '../screens/notifications/NotificationComposerPage';
import { ResidentNotificationsPage } from '../screens/notifications/ResidentNotificationsPage';
import { messageForError } from '../api/errors';
import type { Household } from '../types/domain';

const TEST_HOUSEHOLDS: Household[] = [
  {
    id: 1,
    householdCode: 'HD-001',
    apartmentCode: 'A-01-01',
    areaM2: '65',
    address: 'Tòa A',
    status: 'ACTIVE',
    currentResidents: 3,
  },
  {
    id: 2,
    householdCode: 'HD-004',
    apartmentCode: 'A-04-01',
    areaM2: '80',
    address: 'Tòa A',
    status: 'ACTIVE',
    currentResidents: 2,
  },
  {
    id: 4,
    householdCode: 'HD-015',
    apartmentCode: 'B-05-01',
    areaM2: '85',
    address: 'Tòa B',
    status: 'INACTIVE',
    currentResidents: 0,
  },
];

const appState = vi.hoisted(() => ({
  mode: 'api' as 'api' | 'demo',
  role: 'ADMIN' as 'ADMIN' | 'RESIDENT' | 'ACCOUNTANT',
  username: 'admin01',
  householdId: null as number | null,
  households: [] as Household[],
  handleCallFailure: vi.fn((err: unknown) => messageForError(err)),
}));

vi.mock('../state/AppStateContext', () => ({
  useAppState: () => ({
    mode: appState.mode,
    user: {
      role: appState.role,
      username: appState.username,
      householdId: appState.householdId,
      fullName: 'Người kiểm thử',
      mustChangePassword: false,
    },
    authLoading: false,
    households: appState.households,
    invoices: [],
    residencyChanges: [],
    absenceCount: 0,
    forcedUiState: 'normal',
    logout: vi.fn(),
    setQaDrawerOpen: vi.fn(),
    handleCallFailure: appState.handleCallFailure,
  }),
}));

const jsonResp = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const activeDialog = () =>
  document.querySelector('dialog .dialog-body')!.closest('dialog') as HTMLElement;

describe('V2-30 Notifications — contracts, Unicode, idempotency, privacy, and roles', () => {
  beforeEach(() => {
    clearCsrfMemory();
    resetAllPendingNotificationSends();
    sessionStorage.clear();
    if (typeof localStorage !== 'undefined' && typeof localStorage.clear === 'function') {
      localStorage.clear();
    }
    appState.mode = 'api';
    appState.role = 'ADMIN';
    appState.username = 'admin01';
    appState.householdId = null;
    appState.households = TEST_HOUSEHOLDS;
    appState.handleCallFailure.mockClear();
  });

  afterEach(() => {
    cleanup();
    resetAllPendingNotificationSends();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('counts Unicode code points accurately, preserves internal newlines, and matches Java strip()', () => {
    const twoHundredEmoji = '😀'.repeat(200);
    expect(twoHundredEmoji.length).toBe(400);
    expect(countUnicodeCodePoints(twoHundredEmoji)).toBe(200);

    const valid = validateNotificationDraft({
      title: `  ${twoHundredEmoji}  `,
      body: 'Dòng 1\n\nDòng 2',
      urgent: true,
      targetType: 'ALL',
      householdId: null,
      userId: null,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(countUnicodeCodePoints(valid.normalized.title)).toBe(200);
      expect(valid.normalized.body).toBe('Dòng 1\n\nDòng 2');
    }

    const tooLongEmoji = validateNotificationDraft({
      title: '😀'.repeat(201),
      body: 'Nội dung',
      urgent: false,
      targetType: 'ALL',
      householdId: null,
      userId: null,
    });
    expect(tooLongEmoji.ok).toBe(false);

    // Java String.strip() does not strip NBSP (\u00A0)
    expect(stripJavaWhitespace('\u00A0Tiêu đề\u00A0')).toBe('\u00A0Tiêu đề\u00A0');
    expect(stripJavaWhitespace(' \t\nTiêu đề\r ')).toBe('Tiêu đề');
  });

  it('filters eligible households and accounts and sends an ACCOUNT notification with a header-based UUID', async () => {
    const sentRequests: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      const method = init.method ?? 'GET';
      if (url === '/api/v1/auth/csrf') {
        return jsonResp({ headerName: 'X-CSRF-TOKEN', token: 'csrf-1' });
      }
      if (url === '/api/v1/auth/me') {
        return jsonResp({
          username: 'admin01',
          fullName: 'Quản trị 01',
          role: 'ADMIN',
          householdId: null,
          mustChangePassword: false,
        });
      }
      if (url === '/api/v1/accounts?page=0&size=100') {
        return jsonResp({
          content: [
            {
              id: 101,
              username: 'admin01',
              fullName: 'Quản trị',
              email: 'a@test.local',
              role: 'ADMIN',
              householdId: null,
              status: 'ACTIVE',
              locked: false,
            },
            {
              id: 202,
              username: 'resident_locked',
              fullName: 'Cư dân khóa tạm',
              email: 'r1@test.local',
              role: 'RESIDENT',
              householdId: 1,
              status: 'ACTIVE',
              locked: true,
            },
            {
              id: 203,
              username: 'resident_inactive',
              fullName: 'Cư dân ngừng',
              email: 'r2@test.local',
              role: 'RESIDENT',
              householdId: 1,
              status: 'INACTIVE',
              locked: false,
            },
          ],
          page: 0,
          totalPages: 2,
          totalElements: 4,
        });
      }
      if (url === '/api/v1/accounts?page=1&size=100') {
        return jsonResp({
          content: [
            {
              id: 204,
              username: 'resident_page2',
              fullName: 'Cư dân trang 2',
              email: 'r3@test.local',
              role: 'RESIDENT',
              householdId: 4,
              status: 'ACTIVE',
              locked: false,
            },
          ],
          page: 1,
          totalPages: 2,
          totalElements: 4,
        });
      }
      if (url === '/api/v1/notifications' && method === 'POST') {
        const headers = (init.headers ?? {}) as Record<string, string>;
        const parsedBody = JSON.parse(String(init.body));
        sentRequests.push({ url, headers, body: parsedBody });
        return jsonResp(
          {
            id: 77,
            title: 'Thông báo tài khoản thử nghiệm',
            body: 'Nội dung dòng 1\nNội dung dòng 2',
            urgent: true,
            targetType: 'ACCOUNT',
            householdId: null,
            userId: 202,
            createdAt: '2026-12-12T08:00:00Z',
            createdBy: 101,
            status: 'ACTIVE',
            revokedAt: null,
            revokedBy: null,
            reminder: null,
          },
          201,
        );
      }
      if (url.startsWith('/api/v1/notifications?')) {
        return jsonResp({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
      }
      return jsonResp({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin/notifications/new']}>
        <Routes>
          <Route path="/admin/notifications/new" element={<NotificationComposerPage />} />
          <Route path="/admin/notifications" element={<div>ADMIN_LIST_RETURNED</div>} />
        </Routes>
      </MemoryRouter>,
    );

    // Switch to HOUSEHOLD: only ACTIVE households (HD-001, HD-004), not INACTIVE HD-015
    fireEvent.click(screen.getByRole('radio', { name: 'Một hộ gia đình' }));
    expect(screen.getByRole('button', { name: /HD-001/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /HD-015/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /HD-004/i }));

    // Switch to ACCOUNT: clears householdId, loads both account pages, keeps locked ACTIVE resident, excludes ADMIN & INACTIVE
    fireEvent.click(screen.getByRole('radio', { name: 'Một tài khoản cư dân' }));
    expect(await screen.findByRole('button', { name: /resident_locked/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resident_page2/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /resident_inactive/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /admin01/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /resident_locked/i }));
    fireEvent.change(screen.getByLabelText('Tiêu đề'), {
      target: { value: 'Thông báo tài khoản thử nghiệm' },
    });
    fireEvent.change(screen.getByLabelText('Nội dung'), {
      target: { value: 'Nội dung dòng 1\nNội dung dòng 2' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /Đánh dấu thông báo khẩn/i }));

    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra và gửi/i }));
    const dialog = activeDialog();
    expect(within(dialog).getByText('Gửi thông báo?')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi thông báo', hidden: true }));

    expect(await screen.findByText('ADMIN_LIST_RETURNED')).toBeInTheDocument();
    expect(sentRequests).toHaveLength(1);
    const req = sentRequests[0];
    expect(req.headers['Idempotency-Key']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(req.body).toEqual({
      title: 'Thông báo tài khoản thử nghiệm',
      body: 'Nội dung dòng 1\nNội dung dòng 2',
      urgent: true,
      targetType: 'ACCOUNT',
      householdId: null,
      userId: 202,
    });
    expect('idempotencyKey' in (req.body as Record<string, unknown>)).toBe(false);
  });

  it('loads an empty household list once, including after reopening the picker', async () => {
    appState.households = [];
    let resolveHouseholds!: (households: Household[]) => void;
    const loadHouseholds = vi.spyOn(residencyApi, 'fetchHouseholds')
      .mockImplementation(() => new Promise(() => {}))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveHouseholds = resolve; }));

    render(<MemoryRouter><NotificationComposerPage /></MemoryRouter>);

    const householdOption = screen.getByRole('radio', { name: 'Một hộ gia đình' });
    fireEvent.click(householdOption);
    await act(async () => resolveHouseholds([]));
    expect(loadHouseholds).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Không có hộ đang hoạt động phù hợp.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Tất cả cư dân' }));
    fireEvent.click(householdOption);
    expect(loadHouseholds).toHaveBeenCalledTimes(1);
  });

  it('shows a household load error and fetches again only after clicking Thử lại', async () => {
    appState.households = [];
    let rejectHouseholds!: (error: Error) => void;
    const loadHouseholds = vi.spyOn(residencyApi, 'fetchHouseholds')
      .mockImplementation(() => new Promise(() => {}))
      .mockImplementationOnce(() => new Promise((_, reject) => { rejectHouseholds = reject; }));

    render(<MemoryRouter><NotificationComposerPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('radio', { name: 'Một hộ gia đình' }));
    await act(async () => rejectHouseholds(new TypeError('network down')));
    expect(loadHouseholds).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được danh sách hộ');
    expect(screen.getByRole('alert')).toHaveTextContent('Không kết nối được máy chủ.');

    loadHouseholds.mockResolvedValueOnce(TEST_HOUSEHOLDS);
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('button', { name: /HD-001/i })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(loadHouseholds).toHaveBeenCalledTimes(2);
  });

  it('locks draft on uncertain send, never persists sensitive text to Web Storage or console, retries with same UUID even if REVOKED, and blocks actor change & IDEMPOTENCY_CONFLICT', async () => {
    const consoleLogSpy = vi.spyOn(console, 'log');
    const consoleErrorSpy = vi.spyOn(console, 'error');
    const consoleWarnSpy = vi.spyOn(console, 'warn');

    const seenPosts: Array<{ key: string; body: unknown }> = [];
    const checkedActors: string[] = [];
    let postOutcome: 'timeout' | 'replay-revoked' | 'conflict' = 'timeout';
    let meUsername = 'admin01';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const url = String(input);
        if (url === '/api/v1/auth/csrf') {
          return jsonResp({ headerName: 'X-CSRF-TOKEN', token: 'csrf-1' });
        }
        if (url === '/api/v1/auth/me') {
          checkedActors.push(meUsername);
          return jsonResp({
            username: meUsername,
            fullName: 'Quản trị',
            role: 'ADMIN',
            householdId: null,
            mustChangePassword: false,
          });
        }
        if (url === '/api/v1/notifications' && init.method === 'POST') {
          const headers = (init.headers ?? {}) as Record<string, string>;
          seenPosts.push({ key: headers['Idempotency-Key'], body: JSON.parse(String(init.body)) });
          if (postOutcome === 'timeout') {
            throw new TypeError('Failed to fetch');
          }
          if (postOutcome === 'conflict') {
            return jsonResp({ status: 409, code: 'IDEMPOTENCY_CONFLICT' }, 409);
          }
          return jsonResp(
            {
              id: 88,
              title: 'BẢO MẬT NỘI DUNG 999',
              body: 'CHI TIẾT MẬT 888',
              urgent: false,
              targetType: 'ALL',
              householdId: null,
              userId: null,
              createdAt: '2026-12-12T08:00:00Z',
              createdBy: 1,
              status: 'REVOKED',
              revokedAt: '2026-12-12T08:01:00Z',
              revokedBy: 2,
              reminder: null,
            },
            200,
          );
        }
        if (url.startsWith('/api/v1/notifications?')) {
          return jsonResp({
            content: [
              {
                id: 88,
                title: 'BẢO MẬT NỘI DUNG 999',
                body: 'CHI TIẾT MẬT 888',
                urgent: false,
                targetType: 'ALL',
                householdId: null,
                userId: null,
                createdAt: '2026-12-12T08:00:00Z',
                createdBy: 1,
                status: 'REVOKED',
                revokedAt: '2026-12-12T08:01:00Z',
                revokedBy: 2,
                reminder: null,
              },
            ],
            page: 0,
            size: 20,
            totalElements: 1,
            totalPages: 1,
          });
        }
        return jsonResp({}, 404);
      }),
    );

    const view = render(
      <MemoryRouter initialEntries={['/admin/notifications/new']}>
        <Routes>
          <Route path="/admin/notifications/new" element={<NotificationComposerPage />} />
          <Route path="/admin/notifications" element={<AdminNotificationsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Tiêu đề'), {
      target: { value: 'BẢO MẬT NỘI DUNG 999' },
    });
    fireEvent.change(screen.getByLabelText('Nội dung'), {
      target: { value: 'CHI TIẾT MẬT 888' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra và gửi/i }));
    fireEvent.click(
      within(activeDialog()).getByRole('button', {
        name: 'Gửi thông báo',
        hidden: true,
      }),
    );

    expect(
      await screen.findByText(
        'Chưa xác định được kết quả gửi. Thử lại để kiểm tra mà không tạo thông báo trùng.',
      ),
    ).toBeInTheDocument();

    // Form fields are frozen while outcome is unresolved
    expect(screen.getByLabelText('Tiêu đề')).toBeDisabled();
    expect(screen.getByLabelText('Nội dung')).toBeDisabled();

    // Zero notification content in localStorage, sessionStorage, or console logs
    if (typeof localStorage !== 'undefined' && typeof localStorage.length === 'number') {
      expect(localStorage.length).toBe(0);
    }
    expect(sessionStorage.length).toBe(0);
    const loggedText = [
      ...consoleLogSpy.mock.calls,
      ...consoleWarnSpy.mock.calls,
      ...consoleErrorSpy.mock.calls,
    ]
      .flat()
      .map(String)
      .join(' ');
    expect(loggedText).not.toContain('BẢO MẬT NỘI DUNG 999');
    expect(loggedText).not.toContain('CHI TIẾT MẬT 888');

    // Actor changed mid-session blocks replay
    meUsername = 'admin02';
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Thử gửi lại/i }));
    });
    expect(checkedActors).toEqual(['admin01', 'admin02']);
    expect(seenPosts).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Thử gửi lại/i })).toBeEnabled();

    // Restore original actor and replay 200 OK with REVOKED status
    meUsername = 'admin01';
    postOutcome = 'replay-revoked';
    fireEvent.click(screen.getByRole('button', { name: /Thử gửi lại/i }));

    expect(await screen.findByText(/hiện ở trạng thái Đã thu hồi/i)).toBeInTheDocument();
    expect(seenPosts).toHaveLength(2);
    expect(seenPosts[1].key).toBe(seenPosts[0].key);
    expect(seenPosts[1].body).toEqual(seenPosts[0].body);
    expect(getPendingNotificationSend('admin01')).toBeNull();
    view.unmount();

    // IDEMPOTENCY_CONFLICT does not silently generate a new UUID
    postOutcome = 'conflict';
    render(
      <MemoryRouter initialEntries={['/admin/notifications/new']}>
        <NotificationComposerPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Tiêu đề'), { target: { value: 'Tin mới' } });
    fireEvent.change(screen.getByLabelText('Nội dung'), { target: { value: 'Nội dung mới' } });
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra và gửi/i }));
    fireEvent.click(
      within(activeDialog()).getByRole('button', {
        name: 'Gửi thông báo',
        hidden: true,
      }),
    );
    expect(
      await screen.findByText(/xung đột nội dung trên máy chủ/i),
    ).toBeInTheDocument();
    expect(seenPosts).toHaveLength(3);
  });

  it('renders Admin Notification Desk, handles masked feedback-status ACCOUNT notifications, and reconciles concurrent NOTIFICATION_ALREADY_REVOKED', async () => {
    let revokedOnServer = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      if (url === '/api/v1/auth/csrf') {
        return jsonResp({ headerName: 'X-CSRF-TOKEN', token: 'csrf-1' });
      }
      if (url === '/api/v1/auth/me') {
        return jsonResp({
          username: 'admin01',
          fullName: 'Quản trị',
          role: 'ADMIN',
          householdId: null,
          mustChangePassword: false,
        });
      }
      if (url.startsWith('/api/v1/accounts?')) {
        return jsonResp({ content: [], page: 0, totalPages: 1, totalElements: 0 });
      }
      if (url === '/api/v1/notifications?page=0&size=20') {
        return jsonResp({
          content: [
            {
              id: 31,
              title: 'Bảo trì điện tòa A',
              body: 'Ngừng cấp điện 30 phút.',
              urgent: true,
              targetType: 'HOUSEHOLD',
              householdId: 1,
              userId: null,
              createdAt: '2026-12-12T09:00:00Z',
              createdBy: 1,
              status: revokedOnServer ? 'REVOKED' : 'ACTIVE',
              revokedAt: revokedOnServer ? '2026-12-12T09:05:00Z' : null,
              revokedBy: revokedOnServer ? 2 : null,
              reminder: null,
            },
            {
              id: 30,
              title: 'Phản ánh đang được xử lý',
              body: 'Phản ánh số 5 của bạn đã chuyển sang trạng thái Đang xử lý.',
              urgent: false,
              targetType: 'ACCOUNT',
              householdId: null,
              userId: null,
              createdAt: '2026-12-12T08:00:00Z',
              createdBy: null,
              status: 'ACTIVE',
              revokedAt: null,
              revokedBy: null,
              reminder: null,
            },
          ],
          page: 0,
          size: 20,
          totalElements: 2,
          totalPages: 1,
        });
      }
      if (url === '/api/v1/notifications/31/revoke' && init.method === 'POST') {
        revokedOnServer = true;
        return jsonResp({ status: 409, code: 'NOTIFICATION_ALREADY_REVOKED' }, 409);
      }
      return jsonResp({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin/notifications']}>
        <AdminNotificationsPage />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText('Bảo trì điện tòa A')).length).toBeGreaterThan(0);
    // V2-33 masked userId=null never renders #null
    expect(screen.getByText('Một tài khoản cư dân')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('#null');

    fireEvent.click(screen.getByRole('button', { name: 'Thu hồi' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(within(dialog).getByText('Thu hồi thông báo này?')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thu hồi', hidden: true }));

    expect(
      await screen.findByText(/đã được thu hồi trước đó\. Đã đồng bộ trạng thái mới nhất/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thu hồi' })).not.toBeInTheDocument();
  });

  it('renders Resident Bulletin without unread counters or mutations on expand, and enforces role guards & bell visibility', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/resident/notifications?page=0&size=20&archived=false') {
        return jsonResp({
          content: [
            {
              id: 50,
              title: 'Lịch bảo trì thang máy',
              body: 'Chi tiết bảo trì thang máy tầng 1 đến tầng 15.\nVui lòng sử dụng thang phụ.',
              urgent: false,
              createdAt: '2026-12-12T10:00:00Z',
              archived: false,
              reminder: null,
            },
            {
              id: 49,
              title: 'Cảnh báo mất nước khẩn',
              body: 'Tạm khóa van tổng tòa A.',
              urgent: true,
              createdAt: '2026-12-12T09:00:00Z',
              archived: false,
              reminder: null,
            },
          ],
          page: 0,
          size: 20,
          totalElements: 2,
          totalPages: 1,
        });
      }
      return jsonResp({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    });
    vi.stubGlobal('fetch', fetchMock);

    // RESIDENT sees bell in header, 4 bottom tabs, and bulletin without unread state
    appState.role = 'RESIDENT';
    appState.username = 'cudan01';
    appState.householdId = 1;
    window.history.pushState({}, '', '/resident/notifications');
    const resView = render(<App />);

    expect(await screen.findByText('Lịch bảo trì thang máy')).toBeInTheDocument();
    expect(screen.getByText('Cảnh báo mất nước khẩn')).toBeInTheDocument();
    expect(screen.getByText('Khẩn')).toBeInTheDocument();

    // Bell exists in header with zero unread counter; 4 bottom tabs remain intact
    const topbarBell = document.querySelector('.app-topbar .v260-bell-btn');
    expect(topbarBell).not.toBeNull();
    expect(topbarBell?.textContent).toBe('');
    const bottomNav = document.querySelector('.mobile-bottom-nav');
    expect(bottomNav).not.toBeNull();
    expect(within(bottomNav as HTMLElement).getAllByRole('link')).toHaveLength(4);
    expect(
      screen.queryByText(/Chưa đọc|Đánh dấu đã đọc|Đọc tất cả/i),
    ).not.toBeInTheDocument();

    // Expanding an item performs zero POST/PATCH/PUT mutation
    const expandBtn = screen.getByRole('button', { name: /Lịch bảo trì thang máy/i });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(expandBtn);
    expect(expandBtn).toHaveAttribute('aria-expanded', 'true');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // RESIDENT denied on /admin/notifications
    resView.unmount();
    window.history.pushState({}, '', '/admin/notifications');
    const resAdminDenied = render(<App />);
    expect(screen.getByText(/không có quyền/i)).toBeInTheDocument();
    resAdminDenied.unmount();

    // ACCOUNTANT has no notification bell and is denied on both admin and resident notification routes
    appState.role = 'ACCOUNTANT';
    appState.username = 'ketoan01';
    appState.householdId = null;
    window.history.pushState({}, '', '/resident/notifications');
    const accResDenied = render(<App />);
    expect(document.querySelector('.app-topbar .v260-bell-btn')).toBeNull();
    expect(screen.getByText(/không có quyền/i)).toBeInTheDocument();
    accResDenied.unmount();

    window.history.pushState({}, '', '/admin/notifications');
    const accAdminDenied = render(<App />);
    expect(screen.getByText(/không có quyền/i)).toBeInTheDocument();
    accAdminDenied.unmount();
  });

  it('clears the previous tab while loading and ignores its late response', async () => {
    appState.role = 'RESIDENT';
    appState.username = 'cudan01';
    appState.householdId = 1;

    const response = (id: number, title: string, archived: boolean) => jsonResp({
      content: [{
        id,
        title,
        body: 'Nội dung',
        urgent: false,
        createdAt: '2026-12-12T09:00:00Z',
        archived,
        reminder: null,
      }],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });
    let resolveCurrent!: (response: Response) => void;
    let resolveArchive!: (response: Response) => void;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(50, 'Tin hiện tại', false))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveCurrent = resolve; }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveArchive = resolve; }));
    vi.stubGlobal('fetch', fetchMock);

    render(<MemoryRouter><ResidentNotificationsPage /></MemoryRouter>);

    expect(await screen.findByText('Tin hiện tại')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đã lưu trữ' }));
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/resident/notifications?page=0&size=20&archived=true');
    expect(screen.queryByText('Tin hiện tại')).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa có tin lưu trữ')).not.toBeInTheDocument();

    await act(async () => resolveArchive(response(40, 'Tin lưu trữ', true)));
    expect(screen.getByText('Tin lưu trữ')).toBeInTheDocument();

    await act(async () => resolveCurrent(response(51, 'Tin hiện tại trả về muộn', false)));
    expect(screen.getByText('Tin lưu trữ')).toBeInTheDocument();
    expect(screen.queryByText('Tin hiện tại trả về muộn')).not.toBeInTheDocument();
  });

  it('handles loading, empty, and error states on ResidentNotificationsPage', async () => {
    appState.role = 'RESIDENT';
    appState.username = 'cudan01';
    appState.householdId = 1;

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network down'))
      .mockResolvedValueOnce(
        jsonResp({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/resident/notifications']}>
        <ResidentNotificationsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Không thể tải dữ liệu')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa có thông báo')).toBeInTheDocument();
  });
});
