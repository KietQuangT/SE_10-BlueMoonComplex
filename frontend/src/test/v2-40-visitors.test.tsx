import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import * as api from '../api/visitors';
import { ApiHttpError, clearCsrfMemory } from '../api/client';
import { AdminVisitorsPage } from '../screens/visitors/AdminVisitorsPage';
import { ResidentVisitorsPage } from '../screens/visitors/ResidentVisitorsPage';
import { VisitorRegistrationPage } from '../screens/visitors/VisitorRegistrationPage';
import { vnDateString } from '../screens/visitors/visitorTime';
import * as appState from '../state/AppStateContext';

// Kho trạng thái tối thiểu thay AppStateContext: cùng hình dạng với phần mà màn khách thăm dùng.
const store = vi.hoisted(() => {
  type Draft = { name: string; date: string; time: string; plate: string; owner: string | null; uncertain: boolean };
  type TestUser = { username: string; role: string; householdId: number | null };
  const empty: Draft = { name: '', date: '', time: '', plate: '', owner: null, uncertain: false };
  const listeners = new Set<() => void>();
  const state = {
    snap: { user: { username: 'cudan1', role: 'RESIDENT', householdId: 7 } as TestUser | null, draft: empty },
    failure: vi.fn(() => 'fail'),
  };
  const emit = () => listeners.forEach((l) => l());
  return {
    empty,
    state,
    subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
    getSnapshot: () => state.snap,
    setDraft: (next: unknown) => {
      const draft = typeof next === 'function' ? (next as (d: Draft) => Draft)(state.snap.draft) : (next as Draft);
      state.snap = { ...state.snap, draft };
      emit();
    },
    setUser: (user: TestUser | null) => {
      state.snap = { ...state.snap, user };
      emit();
    },
  };
});

vi.mock('../state/AppStateContext', async () => {
  const React = await import('react');
  const actual = await vi.importActual<typeof import('../state/AppStateContext')>('../state/AppStateContext');
  return {
    ...actual,
    EMPTY_VISITOR_DRAFT: store.empty,
    useAppState: () => {
      const snap = React.useSyncExternalStore(store.subscribe, store.getSnapshot);
      return {
        user: snap.user,
        households: [{ id: 7, householdCode: 'HD-007' }],
        handleCallFailure: store.state.failure,
        visitorDraft: snap.draft,
        setVisitorDraft: store.setDraft,
      };
    },
  };
});

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const RESIDENT = { username: 'cudan1', role: 'RESIDENT', householdId: 7 };
const ADMIN = { username: 'admin', role: 'ADMIN', householdId: null };
beforeEach(() => {
  store.state.snap = { user: RESIDENT, draft: store.empty };
  store.state.failure.mockClear();
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  clearCsrfMemory();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const dto = (over: Partial<api.VisitorDto> = {}): api.VisitorDto => ({
  id: 41,
  householdCode: 'HD-007',
  visitorName: 'Nguyễn Văn An',
  visitAt: '2026-12-20T11:30:00Z',
  plate: '29A12345',
  createdAt: '2026-12-13T03:00:00Z',
  ...over,
});
const page = (content: api.VisitorDto[], over: Partial<api.VisitorPage> = {}): api.VisitorPage => ({
  content,
  page: 0,
  size: 20,
  totalElements: content.length,
  totalPages: content.length ? 1 : 0,
  ...over,
});
const problem = (status: number, code?: string) => new ApiHttpError({ status, code });
const cp = (...codes: number[]) => String.fromCodePoint(...codes);

function Probe() {
  const loc = useLocation();
  const created = (loc.state as { createdId?: number } | null)?.createdId;
  return <div data-testid="loc">{loc.pathname}{created ? `#${created}` : ''}</div>;
}

function renderAt(initial: string) {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Probe />
      <Routes>
        <Route path="/resident/visitors" element={<ResidentVisitorsPage />} />
        <Route path="/resident/visitors/new" element={<VisitorRegistrationPage />} />
        <Route path="/admin/visitors" element={<AdminVisitorsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}
const loc = () => screen.getByTestId('loc').textContent;

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('danh sách khách thăm của hộ', () => {
  it('đọc /resident/visitors trang 0, 20 dòng; hiển thị đúng thứ tự máy chủ, mã đăng ký, biển số và giờ Việt Nam', async () => {
    const spy = vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(
      page([
        dto({ id: 52, visitorName: 'Trần Thu Hà', plate: null, visitAt: '2026-12-25T02:00:00Z' }),
        dto({ id: 41, visitorName: 'Nguyễn Văn An', visitAt: '2026-12-20T11:30:00Z' }),
        dto({ id: 60, visitorName: 'Lê Hoàng Nam', visitAt: '2026-12-01T01:00:00Z', plate: '29MĐ112345' }),
      ]),
    );
    renderAt('/resident/visitors');
    expect(await screen.findByText('Trần Thu Hà')).toBeTruthy();
    expect(spy).toHaveBeenCalledWith('RESIDENT', 0, 20);
    // Giữ thứ tự của máy chủ (không sắp lại theo createdAt hay id)
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((r) => r.querySelector('.vis-id')?.textContent)).toEqual(['#52', '#41', '#60']);
    const first = rows[0].textContent ?? '';
    expect(first).toContain('25/12/2026');
    expect(first).toContain('09:00'); // 02:00Z = 09:00 giờ VN
    expect(first).toContain('Không có');
    expect(rows[1].textContent).toContain('20/12/2026');
    expect(rows[1].textContent).toContain('18:30');
    expect(rows[1].textContent).toContain('29A12345');
    expect(rows[2].textContent).toContain('29MĐ112345');
    expect(screen.getByText('Danh sách đăng ký của hộ HD-007.')).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: 'Mã hộ' })).toBeNull();
    for (const h of ['Tên khách', 'Giờ đến', 'Biển số', 'Ngày đăng ký']) expect(screen.getByRole('columnheader', { name: h })).toBeTruthy();
    expect(screen.getByText(/Danh sách không hiển thị các lượt khách đã qua giờ đến từ đủ 30 ngày\./)).toBeTruthy();
  });

  it('không có tab lưu trữ, tìm kiếm, bộ lọc hay thao tác theo từng dòng', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    renderAt('/resident/visitors');
    await screen.findByText('Nguyễn Văn An');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    const row = screen.getAllByRole('row')[1];
    expect(within(row).queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByText(/đã duyệt|đã báo bảo vệ|đang ở chung cư|cấp quyền/i)).toBeNull();
  });

  it('trạng thái đang tải rồi rỗng, có nút Đăng ký khách dẫn tới form', async () => {
    const d = deferred<api.VisitorPage>();
    vi.spyOn(api, 'fetchVisitorPage').mockReturnValue(d.promise);
    renderAt('/resident/visitors');
    expect(document.querySelector('[aria-busy="true"], .skeleton-stack, .skeleton-line')).not.toBeNull();
    await act(async () => d.resolve(page([])));
    expect(await screen.findByText('Hộ của bạn chưa có lượt khách đăng ký.')).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: /Đăng ký khách/ });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(loc()).toBe('/resident/visitors/new');
  });

  it('lỗi đọc: báo lỗi và Thử lại gọi lại API', async () => {
    const spy = vi.spyOn(api, 'fetchVisitorPage').mockRejectedValueOnce(new TypeError('x')).mockResolvedValue(page([dto()]));
    renderAt('/resident/visitors');
    expect(await screen.findByText(/Không kết nối được máy chủ/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Nguyễn Văn An')).toBeTruthy();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('HOUSEHOLD_REQUIRED: thông báo chưa gắn hộ và khóa nút đăng ký', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockRejectedValue(problem(403, 'HOUSEHOLD_REQUIRED'));
    renderAt('/resident/visitors');
    expect(await screen.findByText('Tài khoản chưa được gắn với hộ gia đình. Vui lòng liên hệ Ban quản trị.')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Đăng ký khách/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('tài khoản chưa có hộ: không đăng ký được ngay từ dữ liệu phiên', async () => {
    store.state.snap = { user: { ...RESIDENT, householdId: null }, draft: store.empty };
    vi.spyOn(api, 'fetchVisitorPage').mockRejectedValue(problem(403, 'HOUSEHOLD_REQUIRED'));
    renderAt('/resident/visitors');
    expect(await screen.findByText('Chưa gắn hộ gia đình')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Đăng ký khách/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('phân trang theo máy chủ (trang từ 0), hiển thị khoảng "a–b / tổng", đổi số dòng về trang 0', async () => {
    const spy = vi.spyOn(api, 'fetchVisitorPage').mockImplementation(async (_role, p, size) =>
      page([dto({ id: 100 + p }), dto({ id: 200 + p })], { page: p, size, totalElements: 45, totalPages: 3 }),
    );
    renderAt('/resident/visitors');
    await screen.findByText('1–2 / 45 lượt');
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await screen.findByText('21–22 / 45 lượt');
    expect(spy).toHaveBeenLastCalledWith('RESIDENT', 1, 20);
    expect(screen.getByText('2/3')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Số lượt mỗi trang'), { target: { value: '50' } });
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith('RESIDENT', 0, 50));
    const options = Array.from((screen.getByLabelText('Số lượt mỗi trang') as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(['10', '20', '50', '100']);
  });

  it('trang không còn hợp lệ thì quay về trang cuối thật', async () => {
    const spy = vi
      .spyOn(api, 'fetchVisitorPage')
      .mockImplementation(async (_r, p) => (p >= 2 ? page([], { page: p, totalElements: 21, totalPages: 2 }) : page([dto({ id: 300 + p })], { page: p, totalElements: 21, totalPages: 2 })));
    renderAt('/resident/visitors');
    await screen.findByText('#300');
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await screen.findByText('#301');
    // dữ liệu đổi: tải lại trang 1 nhưng chỉ còn 1 trang
    spy.mockImplementation(async (_r, p) => page([dto({ id: 400 })], { page: Math.min(p, 0), totalElements: 1, totalPages: 1 }));
    fireEvent.click(screen.getByRole('button', { name: /Tải lại/ }));
    await screen.findByText('#400');
  });

  it('phản hồi cũ đến muộn sau khi đổi tài khoản không được hiện', async () => {
    const old = deferred<api.VisitorPage>();
    const fresh = deferred<api.VisitorPage>();
    vi.spyOn(api, 'fetchVisitorPage').mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    renderAt('/resident/visitors');
    await act(async () => store.setUser({ username: 'cudan3', role: 'RESIDENT', householdId: 8 }));
    await act(async () => fresh.resolve(page([dto({ id: 77, visitorName: 'Khách hộ khác', householdCode: 'HD-008' })])));
    await screen.findByText('Khách hộ khác');
    await act(async () => old.resolve(page([dto({ id: 1, visitorName: 'Dữ liệu tài khoản cũ' })])));
    expect(screen.queryByText('Dữ liệu tài khoản cũ')).toBeNull();
    expect(screen.getByText('Khách hộ khác')).toBeTruthy();
  });

  it('phản hồi đến sau khi rời màn hình bị bỏ, không gây lỗi cập nhật trạng thái', async () => {
    const late = deferred<api.VisitorPage>();
    vi.spyOn(api, 'fetchVisitorPage').mockReturnValue(late.promise);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = renderAt('/resident/visitors');
    view.unmount();
    await act(async () => late.resolve(page([dto({ visitorName: 'Đến muộn' })])));
    expect(screen.queryByText('Đến muộn')).toBeNull();
    expect(errors).not.toHaveBeenCalled();
  });

  it('thông báo thành công chỉ nêu mã thật, không khẳng định bản ghi nằm ở trang đầu', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto({ id: 5, visitorName: 'Khách khác' })]));
    render(
      <MemoryRouter initialEntries={[{ pathname: '/resident/visitors', state: { createdId: 57 } }]}>
        <Routes>
          <Route path="/resident/visitors" element={<ResidentVisitorsPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Đã đăng ký khách #57.')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Đã đăng ký khách #57.');
    expect(screen.queryByText('#57', { selector: '.vis-id' })).toBeNull(); // không có trên trang này và cũng không bị coi là lỗi
    expect(screen.queryByText(/chưa lưu|thất bại|không thành công/i)).toBeNull();
  });

  it('tên có HTML hoặc ký tự điều khiển được hiển thị an toàn trong danh sách', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(
      page([
        dto({ id: 1, visitorName: '<img src=x onerror=alert(1)>' }),
        dto({ id: 2, visitorName: `An${cp(0x202e)}gnirts` }),
        dto({ id: 3, visitorName: `Bell${cp(7)}` }),
        dto({ id: 4, visitorName: 'Phạm Gia Linh' }),
        dto({ id: 5, visitorName: `${cp(0x1f600)} Ân` }),
      ]),
    );
    const { container } = renderAt('/resident/visitors');
    await screen.findByText('Phạm Gia Linh');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(container.textContent).toContain('An[U+202E]gnirts');
    expect(container.textContent).toContain('Bell[U+0007]');
    expect(container.textContent).not.toContain(cp(0x202e));
    expect(container.querySelectorAll('td.vis-cell-name bdi').length).toBe(5);
  });

  it('tên dài 100 ký tự không phá bố cục (nằm trong ô có thể xuống dòng)', async () => {
    const long = 'Nguyễn '.repeat(14) + 'A'.repeat(2);
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto({ visitorName: long })]));
    const { container } = renderAt('/resident/visitors');
    await screen.findByText(long.trim());
    expect(container.querySelector('td.vis-cell-name')).not.toBeNull();
  });

  it('bản nháp chưa xác định của chính tài khoản hiện cảnh báo, của tài khoản khác thì không', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    store.state.snap = {
      user: RESIDENT,
      draft: { name: 'An', date: '2026-12-20', time: '10:00', plate: '', owner: 'cudan1|RESIDENT|7', uncertain: true },
    };
    renderAt('/resident/visitors');
    expect(await screen.findByText('Chưa xác định được kết quả đăng ký.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ bản nháp' }));
    await waitFor(() => expect(screen.queryByText('Chưa xác định được kết quả đăng ký.')).toBeNull());
    cleanup();
    store.state.snap = {
      user: RESIDENT,
      draft: { name: 'An', date: '2026-12-20', time: '10:00', plate: '', owner: 'cudan2|RESIDENT|7', uncertain: true },
    };
    renderAt('/resident/visitors');
    await screen.findByText('Nguyễn Văn An');
    expect(screen.queryByText('Chưa xác định được kết quả đăng ký.')).toBeNull();
  });
});

describe('trang đăng ký khách', () => {
  const tomorrow = () => vnDateString(Date.now() + 86_400_000);
  // Sau khi đăng ký, trang danh sách tải dữ liệu và nhận mã thật qua router state.
  beforeEach(() => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([]));
  });

  function fill(opts: { name?: string; date?: string; time?: string; plate?: string } = {}) {
    const { name = 'Nguyễn Văn An', date = tomorrow(), time = '18:30', plate } = opts;
    if (name !== undefined) fireEvent.change(screen.getByLabelText(/Tên khách/), { target: { value: name } });
    if (date !== '') fireEvent.change(screen.getByLabelText('Ngày đến'), { target: { value: date } });
    if (time !== '') fireEvent.change(screen.getByLabelText('Giờ đến'), { target: { value: time } });
    if (plate !== undefined) fireEvent.change(screen.getByLabelText(/Biển số xe/), { target: { value: plate } });
  }
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Đăng ký khách' }));

  it('form một trang đúng ba nhóm, đủ ngữ cảnh hộ và cảnh báo không sửa/hủy được', () => {
    renderAt('/resident/visitors/new');
    expect(screen.getByRole('heading', { level: 1, name: 'Đăng ký khách' })).toBeTruthy();
    expect(screen.getByText('Hộ HD-007')).toBeTruthy();
    expect(screen.getByText('Thành viên cùng hộ đều xem được đăng ký này.')).toBeTruthy();
    expect(screen.getByText('Không thể sửa hoặc hủy sau khi đăng ký. Vui lòng kiểm tra kỹ tên và giờ đến.')).toBeTruthy();
    expect(screen.getByText('Giờ Việt Nam. Từ 00:00 hôm nay đến đúng 30 ngày kể từ lúc gửi.')).toBeTruthy();
    expect(screen.getAllByRole('textbox')).toHaveLength(2); // tên + biển số
    for (const unwanted of [/CCCD/, /số điện thoại/i, /email/i, /số người/i, /mục đích/i, /ghi chú/i, /loại xe/i]) {
      expect(screen.queryByLabelText(unwanted)).toBeNull();
    }
    const date = screen.getByLabelText('Ngày đến') as HTMLInputElement;
    const time = screen.getByLabelText('Giờ đến') as HTMLInputElement;
    expect(date.type).toBe('date');
    expect(time.type).toBe('time');
    expect(date.min).toBe(vnDateString(Date.now()));
    expect(date.max).toBe(vnDateString(Date.now() + 30 * 86_400_000));
    // Không giới hạn 100 đơn vị UTF-16 bằng maxlength
    expect(screen.getByLabelText(/Tên khách/).hasAttribute('maxlength')).toBe(false);
    expect(screen.getByRole('button', { name: 'Quay lại' })).toBeTruthy();
  });

  it('đếm tên theo code point, dòng xác nhận giờ Việt Nam và xem trước biển số chuẩn hóa', () => {
    renderAt('/resident/visitors/new');
    fireEvent.change(screen.getByLabelText(/Tên khách/), { target: { value: cp(0x1f600, 0x1f600) } });
    expect(screen.getByText('2/100')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Ngày đến'), { target: { value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText('Giờ đến'), { target: { value: '18:30' } });
    expect(screen.getByText('Giờ đến: 20/12/2026 18:30')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Biển số xe/), { target: { value: '29-a.12345' } });
    expect(screen.getByText('Biển số sau chuẩn hóa: 29A12345')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Biển số xe/), { target: { value: '29mđ1 123.45' } });
    expect(screen.getByText('Biển số sau chuẩn hóa: 29MĐ112345')).toBeTruthy();
  });

  it('tên có ký tự điều khiển được báo trước cách sẽ hiển thị', () => {
    renderAt('/resident/visitors/new');
    fireEvent.change(screen.getByLabelText(/Tên khách/), { target: { value: `An${cp(0x202e)}x` } });
    const hint = document.getElementById('vis-name-hidden')!;
    expect(hint.textContent).toMatch(/sẽ hiển thị là: An\[U\+202E\]x/);
    expect(hint.querySelector('bdi')?.textContent).toBe('An[U+202E]x');
    expect(screen.getByLabelText(/Tên khách/).getAttribute('aria-describedby')).toContain('vis-name-hidden');
  });

  it('ký tự ẩn dễ giả tên (soft hyphen, Hangul filler, ký tự thẻ) cũng được hiện nhãn', () => {
    renderAt('/resident/visitors/new');
    fireEvent.change(screen.getByLabelText(/Tên khách/), { target: { value: `A${cp(0xad)}B${cp(0x3164)}C${cp(0xe0041)}` } });
    expect(document.getElementById('vis-name-hidden')!.textContent).toContain('A[U+00AD]B[U+3164]C[U+E0041]');
  });

  it('đăng ký thành công: gửi đúng ba trường, xóa bản nháp và về danh sách với mã thật', async () => {
    const spy = vi.spyOn(api, 'registerVisitor').mockResolvedValue(dto({ id: 88 }));
    renderAt('/resident/visitors/new');
    const date = tomorrow();
    fill({ name: '  Nguyễn Văn An  ', date, time: '18:30', plate: '29-a.12345' });
    submit();
    expect(await screen.findByText('Đã đăng ký khách #88.')).toBeTruthy();
    expect(loc()).toMatch(/^\/resident\/visitors(#\d+)?$/);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toEqual({ visitorName: 'Nguyễn Văn An', visitAt: `${date}T18:30:00+07:00`, plate: '29A12345' });
    expect(spy.mock.calls[0][1]).toEqual({ username: 'cudan1', role: 'RESIDENT', householdId: 7 });
    expect(store.state.snap.draft).toEqual(store.empty);
  });

  it('không nhập biển số hoặc chỉ khoảng trắng thì không gửi trường plate', async () => {
    const spy = vi.spyOn(api, 'registerVisitor').mockResolvedValue(dto({ id: 9 }));
    renderAt('/resident/visitors/new');
    fill({ plate: '   ' });
    submit();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(Object.keys(spy.mock.calls[0][0])).toEqual(['visitorName', 'visitAt']);
  });

  it('chống gửi đôi: nhấn liên tiếp chỉ gửi một yêu cầu, form khóa và hiện "Đang đăng ký…"', async () => {
    const d = deferred<api.VisitorDto>();
    const spy = vi.spyOn(api, 'registerVisitor').mockReturnValue(d.promise);
    renderAt('/resident/visitors/new');
    fill();
    const form = screen.getByRole('button', { name: 'Đăng ký khách' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(spy).toHaveBeenCalledTimes(1);
    const busy = screen.getByRole('button', { name: 'Đang đăng ký…' }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect(screen.getByLabelText(/Tên khách/).matches(':disabled')).toBe(true);
    expect(screen.getByLabelText('Ngày đến').matches(':disabled')).toBe(true);
    expect(screen.getByLabelText('Giờ đến').matches(':disabled')).toBe(true);
    expect(screen.getByLabelText(/Biển số xe/).matches(':disabled')).toBe(true);
    expect((screen.getByRole('button', { name: 'Quay lại' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => d.resolve(dto({ id: 3 })));
    expect(await screen.findByText('Đã đăng ký khách #3.')).toBeTruthy();
    expect(loc()).toMatch(/^\/resident\/visitors(#\d+)?$/);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('kiểm tra phía trình duyệt: không gửi, báo lỗi từng ô, aria-invalid và chuyển tiêu điểm vào ô lỗi đầu tiên', () => {
    const spy = vi.spyOn(api, 'registerVisitor');
    renderAt('/resident/visitors/new');
    submit();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByText('Nhập tên khách từ 1 đến 100 ký tự.')).toBeTruthy();
    expect(screen.getByText('Chọn giờ đến từ 00:00 hôm nay đến đúng 30 ngày kể từ lúc gửi.')).toBeTruthy();
    const name = screen.getByLabelText(/Tên khách/);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(name.getAttribute('aria-describedby')).toContain('vis-name-error');
    expect(document.activeElement).toBe(name);
    expect(screen.getByLabelText('Ngày đến').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Giờ đến').getAttribute('aria-invalid')).toBe('true');
    // Sửa ô thì xóa lỗi của ô đó
    fireEvent.change(name, { target: { value: 'An' } });
    expect(screen.queryByText('Nhập tên khách từ 1 đến 100 ký tự.')).toBeNull();
  });

  it('giờ đến ngoài khoảng, tên 101 ký tự và biển số sai đều bị chặn với đúng thông báo', () => {
    const spy = vi.spyOn(api, 'registerVisitor');
    renderAt('/resident/visitors/new');
    fill({ name: 'a'.repeat(101), date: vnDateString(Date.now() - 86_400_000), time: '10:00', plate: '29A' });
    submit();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByText('Nhập tên khách từ 1 đến 100 ký tự.')).toBeTruthy();
    expect(screen.getByText('Chọn giờ đến từ 00:00 hôm nay đến đúng 30 ngày kể từ lúc gửi.')).toBeTruthy();
    expect(screen.getByText('Biển số phải gồm 4–15 ký tự A–Z, Đ hoặc số sau chuẩn hóa.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Ngày đến'), { target: { value: vnDateString(Date.now() + 31 * 86_400_000) } });
    submit();
    expect(screen.getByText('Chọn giờ đến từ 00:00 hôm nay đến đúng 30 ngày kể từ lúc gửi.')).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
  });

  it('tên 100 emoji (200 đơn vị UTF-16) được gửi đi', async () => {
    const spy = vi.spyOn(api, 'registerVisitor').mockResolvedValue(dto({ id: 2 }));
    renderAt('/resident/visitors/new');
    fill({ name: cp(0x1f600).repeat(100) });
    submit();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls[0][0].visitorName).toBe(cp(0x1f600).repeat(100));
  });

  it('VISITOR_LIMIT_EXCEEDED: giữ nguyên nội dung và cho chọn ngày khác', async () => {
    const spy = vi.spyOn(api, 'registerVisitor').mockRejectedValue(problem(409, 'VISITOR_LIMIT_EXCEEDED'));
    renderAt('/resident/visitors/new');
    fill({ plate: '29A12345' });
    submit();
    expect(await screen.findByText('Hộ đã có đủ 10 lượt đăng ký cho ngày đến này. Vui lòng chọn ngày khác.')).toBeTruthy();
    expect((screen.getByLabelText(/Tên khách/) as HTMLInputElement).value).toBe('Nguyễn Văn An');
    expect((screen.getByLabelText('Giờ đến') as HTMLInputElement).value).toBe('18:30');
    expect((screen.getByLabelText(/Biển số xe/) as HTMLInputElement).value).toBe('29A12345');
    const submitBtn = screen.getByRole('button', { name: 'Đăng ký khách' }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    expect(screen.getByLabelText('Ngày đến').matches(':disabled')).toBe(false);
    expect(screen.queryByText(/còn lại|còn \d+ lượt/i)).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('VALIDATION từ máy chủ: giữ bản nháp để sửa', async () => {
    vi.spyOn(api, 'registerVisitor').mockRejectedValue(problem(400, 'VALIDATION'));
    renderAt('/resident/visitors/new');
    fill();
    submit();
    expect(await screen.findByText('Vui lòng kiểm tra thông tin đã nhập.')).toBeTruthy();
    expect((screen.getByLabelText(/Tên khách/) as HTMLInputElement).value).toBe('Nguyễn Văn An');
    expect(store.state.snap.draft.name).toBe('Nguyễn Văn An');
  });

  it('HOUSEHOLD_INACTIVE: báo hộ ngừng hoạt động, khóa đăng ký mới', async () => {
    vi.spyOn(api, 'registerVisitor').mockRejectedValue(problem(409, 'HOUSEHOLD_INACTIVE'));
    renderAt('/resident/visitors/new');
    fill();
    submit();
    expect(
      await screen.findByText('Hộ của bạn đã ngừng hoạt động. Bạn vẫn có thể xem danh sách khách thăm cũ nhưng không thể đăng ký mới.'),
    ).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Đăng ký khách' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('tài khoản chưa có hộ: không hiện form', () => {
    store.state.snap = { user: { ...RESIDENT, householdId: null }, draft: store.empty };
    renderAt('/resident/visitors/new');
    expect(screen.getByText('Chưa gắn hộ gia đình')).toBeTruthy();
    expect(screen.queryByLabelText(/Tên khách/)).toBeNull();
  });

  it('HTTP 401: giữ bản nháp, chuyển sang xử lý hết phiên, không đánh dấu chưa xác định', async () => {
    vi.spyOn(api, 'registerVisitor').mockRejectedValue(problem(401));
    renderAt('/resident/visitors/new');
    fill({ plate: '29A12345' });
    submit();
    await waitFor(() => expect(store.state.failure).toHaveBeenCalledTimes(1));
    expect(store.state.snap.draft).toMatchObject({ name: 'Nguyễn Văn An', time: '18:30', plate: '29A12345', uncertain: false });
    expect(screen.queryByText('Chưa xác định được kết quả đăng ký.')).toBeNull();
  });

  it('UI-11: 401 muộn của POST đăng ký khách không làm tài khoản mới mất phiên', async () => {
    const actual = await vi.importActual<typeof appState>('../state/AppStateContext');
    vi.spyOn(appState, 'useAppState').mockImplementation(actual.useAppState);
    const pending = deferred<Response>();
    const visitorUrl = '/api/v1/resident/visitors';
    const resident = { ...RESIDENT, fullName: 'Cư dân A', mustChangePassword: false };
    let session: typeof resident | null = resident;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === visitorUrl && init?.method === 'POST') return pending.promise;
      if (url === '/api/v1/auth/csrf') return Response.json({ headerName: 'X-CSRF-TOKEN', token: 'test' });
      if (url === '/api/v1/auth/me') return session ? Response.json(session) : new Response(null, { status: 401 });
      if (url === '/api/v1/auth/logout') {
        session = null;
        return new Response(null, { status: 204 });
      }
      if (url === '/api/v1/auth/login') {
        const { username } = JSON.parse(String(init?.body)) as { username: string };
        session = { ...resident, username, fullName: 'Cư dân B' };
        return Response.json(session);
      }
      if (url.includes('/residency-declarations')) return Response.json({ content: [], totalElements: 0 });
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetchMock);

    window.history.replaceState(null, '', '/resident/visitors/new');
    render(<appState.AppStateProvider><App /></appState.AppStateProvider>);
    await screen.findByText('Cư dân A');
    fill();
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(visitorUrl, expect.objectContaining({ method: 'POST' })));

    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    fireEvent.change(await screen.findByLabelText('Tên đăng nhập'), { target: { value: 'cudan2' } });
    expect(window.location.pathname).toBe('/login');
    expect(screen.queryByLabelText(/Tên khách/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    await screen.findByText('Cư dân B');
    const signedInPath = window.location.pathname;

    await act(async () => pending.resolve(new Response(null, { status: 401 })));

    expect(window.location.pathname).toBe(signedInPath);
    expect(screen.getByText('Cư dân B')).toBeInTheDocument();
    expect(screen.queryByText(/Phiên đăng nhập đã hết hạn/)).toBeNull();
  });

  describe('kết quả chưa xác định', () => {
    async function reachUncertain() {
      const spy = vi.spyOn(api, 'registerVisitor').mockRejectedValue(new TypeError('Failed to fetch'));
      renderAt('/resident/visitors/new');
      fill({ plate: '29A12345' });
      submit();
      await screen.findByText('Chưa xác định được kết quả đăng ký.');
      return spy;
    }

    it('mất phản hồi: giữ bản nháp, báo đúng nội dung, không tự gửi lại', async () => {
      const spy = await reachUncertain();
      expect(screen.getByText('Lượt khách có thể đã được lưu thành công. Hãy kiểm tra danh sách trước khi quyết định đăng ký lại.')).toBeTruthy();
      expect(store.state.snap.draft).toMatchObject({ name: 'Nguyễn Văn An', plate: '29A12345', uncertain: true });
      expect((screen.getByRole('button', { name: 'Đăng ký khách' }) as HTMLButtonElement).disabled).toBe(true);
      // Chờ để chắc chắn không có lần gửi nào xuất hiện sau đó
      await new Promise((r) => setTimeout(r, 30));
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('không thể gửi lại bằng cách submit khi đang chờ kiểm tra', async () => {
      const spy = await reachUncertain();
      fireEvent.submit(screen.getByRole('button', { name: 'Đăng ký khách' }).closest('form')!);
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('"Kiểm tra danh sách" đưa về danh sách mà chưa gửi gì thêm', async () => {
      const spy = await reachUncertain();
      fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra danh sách' }));
      expect(loc()).toMatch(/^\/resident\/visitors(#\d+)?$/);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(store.state.snap.draft.uncertain).toBe(true);
    });

    it('chỉ gửi lại sau khi xác nhận rõ ràng, có cảnh báo có thể trùng lượt', async () => {
      const spy = await reachUncertain();
      spy.mockResolvedValueOnce(dto({ id: 99 }));
      fireEvent.click(screen.getByRole('button', { name: /Vẫn đăng ký lại/ }));
      expect(screen.getByText(/có thể tạo thêm một lượt giống hệt/)).toBeTruthy();
      expect(spy).toHaveBeenCalledTimes(1);
      fireEvent.click(within(document.querySelector('dialog')!).getByRole('button', { name: 'Quay lại' }));
      expect(spy).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', { name: /Vẫn đăng ký lại/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đăng ký lại' }));
      expect(await screen.findByText('Đã đăng ký khách #99.')).toBeTruthy();
    expect(loc()).toMatch(/^\/resident\/visitors(#\d+)?$/);
      expect(spy).toHaveBeenCalledTimes(2);
    });

    it('phản hồi 5xx cũng là chưa xác định', async () => {
      const spy = vi.spyOn(api, 'registerVisitor').mockRejectedValue(problem(500));
      renderAt('/resident/visitors/new');
      fill();
      submit();
      await screen.findByText('Chưa xác định được kết quả đăng ký.');
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('phản hồi 201 sai định dạng cũng là chưa xác định', async () => {
      vi.spyOn(api, 'registerVisitor').mockRejectedValue(new api.MalformedVisitorResponseError());
      renderAt('/resident/visitors/new');
      fill();
      submit();
      await screen.findByText('Chưa xác định được kết quả đăng ký.');
    });

    it('bỏ bản nháp xóa hết nội dung', async () => {
      await reachUncertain();
      fireEvent.click(screen.getByRole('button', { name: 'Bỏ bản nháp' }));
      await waitFor(() => expect(store.state.snap.draft).toEqual(store.empty));
      expect((screen.getByLabelText(/Tên khách/) as HTMLInputElement).value).toBe('');
    });

    it('gửi lại bị chặn bởi kiểm tra ngày thì vẫn giữ trạng thái chưa xác định', async () => {
      const spy = await reachUncertain();
      fireEvent.change(screen.getByLabelText('Ngày đến'), { target: { value: '2020-01-01' } });
      fireEvent.click(screen.getByRole('button', { name: /Vẫn đăng ký lại/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đăng ký lại' }));
      await new Promise((r) => setTimeout(r, 30));
      expect(spy).toHaveBeenCalledTimes(1);
      expect(store.state.snap.draft.uncertain).toBe(true);
    });

    it('phản hồi thành công đến muộn không xóa bản nháp của tài khoản khác', async () => {
      const d = deferred<api.VisitorDto>();
      vi.spyOn(api, 'registerVisitor').mockReturnValue(d.promise);
      const view = renderAt('/resident/visitors/new');
      fill();
      submit();
      view.unmount(); // đăng xuất gỡ màn hình trước khi người khác đăng nhập
      const other = { ...store.empty, name: 'Người khác', owner: 'khac|RESIDENT|9' };
      await act(async () => store.setDraft(other));
      await act(async () => d.resolve(dto({ id: 5 })));
      expect(store.state.snap.draft).toMatchObject({ name: 'Người khác', owner: 'khac|RESIDENT|9' });
    });

    it('màn hình dựng lại khi lượt gửi trước còn chờ: không gửi chồng', async () => {
      const d = deferred<api.VisitorDto>();
      const spy = vi.spyOn(api, 'registerVisitor').mockReturnValue(d.promise);
      const first = renderAt('/resident/visitors/new');
      fill();
      submit();
      first.unmount();
      renderAt('/resident/visitors/new');
      submit();
      expect(spy).toHaveBeenCalledTimes(1);
      expect(await screen.findByText(/Lượt đăng ký trước vẫn đang được gửi/)).toBeTruthy();
      await act(async () => d.resolve(dto({ id: 6 })));
    });

    it('phản hồi lỗi đến muộn sau khi bản nháp đã bị xóa không làm sống lại bản nháp', async () => {
      const d = deferred<api.VisitorDto>();
      vi.spyOn(api, 'registerVisitor').mockReturnValue(d.promise);
      renderAt('/resident/visitors/new');
      fill();
      submit();
      await act(async () => store.setDraft(store.empty)); // đăng xuất/đổi tài khoản trong lúc chờ
      await act(async () => d.reject(new TypeError('lost')));
      expect(store.state.snap.draft).toEqual(store.empty);
    });
  });

  describe('bản nháp thuộc về một tài khoản', () => {
    it('khôi phục sau khi đăng nhập lại cùng tài khoản và hộ', () => {
      store.state.snap = {
        user: RESIDENT,
        draft: { name: 'Lê Hoàng Nam', date: '2026-12-20', time: '09:15', plate: '30F12345', owner: 'cudan1|RESIDENT|7', uncertain: false },
      };
      renderAt('/resident/visitors/new');
      expect((screen.getByLabelText(/Tên khách/) as HTMLInputElement).value).toBe('Lê Hoàng Nam');
      expect((screen.getByLabelText('Giờ đến') as HTMLInputElement).value).toBe('09:15');
      expect((screen.getByLabelText(/Biển số xe/) as HTMLInputElement).value).toBe('30F12345');
    });

    it('giữ nguyên khi phiên hết hạn (chưa có người đăng nhập)', async () => {
      store.state.snap = {
        user: RESIDENT,
        draft: { name: 'Lê Hoàng Nam', date: '2026-12-20', time: '09:15', plate: '', owner: 'cudan1|RESIDENT|7', uncertain: false },
      };
      renderAt('/resident/visitors/new');
      await act(async () => store.setUser(null));
      expect(store.state.snap.draft.name).toBe('Lê Hoàng Nam');
    });

    it('không dùng lại cho người cùng hộ nhưng khác tài khoản', async () => {
      store.state.snap = {
        user: { username: 'cudan2', role: 'RESIDENT', householdId: 7 },
        draft: { name: 'Lê Hoàng Nam', date: '2026-12-20', time: '09:15', plate: '', owner: 'cudan1|RESIDENT|7', uncertain: false },
      };
      renderAt('/resident/visitors/new');
      await waitFor(() => expect((screen.getByLabelText(/Tên khách/) as HTMLInputElement).value).toBe(''));
      expect(store.state.snap.draft).toEqual(store.empty);
    });

    it('bỏ khi cùng tài khoản nhưng đổi hộ', async () => {
      store.state.snap = {
        user: { username: 'cudan1', role: 'RESIDENT', householdId: 9 },
        draft: { name: 'Lê Hoàng Nam', date: '2026-12-20', time: '09:15', plate: '', owner: 'cudan1|RESIDENT|7', uncertain: false },
      };
      renderAt('/resident/visitors/new');
      await waitFor(() => expect(store.state.snap.draft).toEqual(store.empty));
    });

    it('bỏ khi đổi vai', async () => {
      store.state.snap = {
        user: { username: 'cudan1', role: 'RESIDENT', householdId: 7 },
        draft: { name: 'An', date: '', time: '', plate: '', owner: 'cudan1|ADMIN|7', uncertain: false },
      };
      renderAt('/resident/visitors/new');
      await waitFor(() => expect(store.state.snap.draft).toEqual(store.empty));
    });

    it('không ghi nội dung vào localStorage, sessionStorage hay URL', async () => {
      const spy = vi.spyOn(api, 'registerVisitor').mockRejectedValue(new TypeError('x'));
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      renderAt('/resident/visitors/new');
      fill({ name: 'Khách bí mật', plate: '29A12345' });
      submit();
      await screen.findByText('Chưa xác định được kết quả đăng ký.');
      expect(setItem).not.toHaveBeenCalled();
      expect(JSON.stringify({ ...localStorage })).not.toContain('Khách bí mật');
      expect(loc()).toBe('/resident/visitors/new');
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('không ghi tên hay biển số vào console', async () => {
      const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'info'), vi.spyOn(console, 'debug')];
      vi.spyOn(api, 'registerVisitor').mockRejectedValue(problem(400, 'VALIDATION'));
      renderAt('/resident/visitors/new');
      fill({ name: 'Khách bí mật', plate: '29A12345' });
      submit();
      await screen.findByText('Vui lòng kiểm tra thông tin đã nhập.');
      for (const l of logs) expect(JSON.stringify(l.mock.calls)).not.toMatch(/Khách bí mật|29A12345/);
    });
  });
});

describe('sổ đăng ký của Ban quản trị', () => {
  beforeEach(() => {
    store.state.snap = { user: ADMIN, draft: store.empty };
  });

  it('đọc /visitors, hiển thị mã hộ của nhiều hộ, không có thao tác theo từng dòng hay bộ lọc', async () => {
    const spy = vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(
      page([dto({ id: 3, householdCode: 'HD-002', visitorName: 'Khách hộ hai' }), dto({ id: 2, householdCode: 'HD-001', visitorName: 'Khách hộ một' })]),
    );
    const { container } = renderAt('/admin/visitors');
    await screen.findByText('Khách hộ hai');
    expect(spy).toHaveBeenCalledWith('ADMIN', 0, 20);
    expect(screen.getByRole('columnheader', { name: 'Mã hộ' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Đăng ký lúc' })).toBeTruthy();
    expect(screen.getByText('HD-002')).toBeTruthy();
    expect(screen.getByText('HD-001')).toBeTruthy();
    const rows = screen.getAllByRole('row').slice(1);
    for (const row of rows) expect(within(row).queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(container.querySelectorAll('td[data-label]').length).toBe(10); // 5 ô có nhãn cho mỗi dòng (xếp chồng trên điện thoại)
    expect(screen.queryByRole('button', { name: /Đăng ký khách/ })).toBeNull();
  });

  it('phân trang theo máy chủ', async () => {
    const spy = vi.spyOn(api, 'fetchVisitorPage').mockImplementation(async (_r, p, size) =>
      page([dto({ id: 10 + p })], { page: p, size, totalElements: 120, totalPages: 6 }),
    );
    renderAt('/admin/visitors');
    await screen.findByText('1–1 / 120 lượt');
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith('ADMIN', 1, 20));
    fireEvent.change(screen.getByLabelText('Số lượt mỗi trang'), { target: { value: '100' } });
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith('ADMIN', 0, 100));
  });

  it('dọn dữ liệu nằm ở khu riêng; hộp thoại xác nhận nêu rõ phạm vi toàn chung cư và không có số dự đoán', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    const purge = vi.spyOn(api, 'purgeVisitors');
    renderAt('/admin/visitors');
    await screen.findByText('Nguyễn Văn An');
    const section = screen.getByRole('region', { name: 'Dọn dữ liệu cũ' });
    fireEvent.click(within(section).getByRole('button', { name: /Dọn dữ liệu cũ/ }));
    const dialog = document.querySelector('dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(within(dialog).getByRole('heading', { name: 'Dọn dữ liệu khách thăm cũ?' })).toBeTruthy();
    expect(within(dialog).getByText('Thao tác áp dụng cho toàn bộ chung cư, không chỉ danh sách đang xem.')).toBeTruthy();
    expect(within(dialog).getByText('Hệ thống sẽ xóa hẳn những lượt đã qua giờ đến từ đủ 30 ngày. Không thể hoàn tác.')).toBeTruthy();
    expect(within(dialog).getByText('Số lượng đã xóa chỉ được biết sau khi thực hiện.')).toBeTruthy();
    expect(dialog.textContent).not.toMatch(/\d+\s*lượt/);
    const confirm = within(dialog).getByRole('button', { name: 'Xác nhận dọn dữ liệu' });
    expect(confirm.className).toContain('btn-danger');
    expect(confirm.hasAttribute('autofocus')).toBe(false);
    expect(document.activeElement).not.toBe(confirm);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Quay lại' }));
    expect(purge).not.toHaveBeenCalled();
    expect(dialog.hasAttribute('open')).toBe(false);
  });

  async function openAndConfirm() {
    fireEvent.click(screen.getByRole('button', { name: /Dọn dữ liệu cũ/ }));
    fireEvent.click(within(document.querySelector('dialog')!).getByRole('button', { name: 'Xác nhận dọn dữ liệu' }));
  }

  it('thành công: hiện đúng số máy chủ trả và tải lại danh sách (không suy từ độ dài danh sách)', async () => {
    const list = vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    const purge = vi.spyOn(api, 'purgeVisitors').mockResolvedValue({ deleted: 3 });
    renderAt('/admin/visitors');
    await screen.findByText('Nguyễn Văn An');
    await openAndConfirm();
    expect(await screen.findByText('Đã xóa 3 lượt khách cũ.')).toBeTruthy();
    expect(purge).toHaveBeenCalledWith({ username: 'admin', role: 'ADMIN', householdId: null });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    // Danh sách không đổi nhưng số đã xóa vẫn là số thật của máy chủ
    expect(screen.getByText('Nguyễn Văn An')).toBeTruthy();
  });

  it('không có lượt cũ: báo đúng câu', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    vi.spyOn(api, 'purgeVisitors').mockResolvedValue({ deleted: 0 });
    renderAt('/admin/visitors');
    await screen.findByText('Nguyễn Văn An');
    await openAndConfirm();
    expect(await screen.findByText('Không có lượt khách cũ cần dọn.')).toBeTruthy();
  });

  it('khóa xác nhận khi đang chạy: nhấn nhiều lần chỉ gửi một yêu cầu', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    const d = deferred<api.VisitorPurgeResult>();
    const purge = vi.spyOn(api, 'purgeVisitors').mockReturnValue(d.promise);
    renderAt('/admin/visitors');
    await screen.findByText('Nguyễn Văn An');
    fireEvent.click(screen.getByRole('button', { name: /Dọn dữ liệu cũ/ }));
    const dialog = document.querySelector('dialog')!;
    const confirm = within(dialog).getByRole('button', { name: 'Xác nhận dọn dữ liệu' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(purge).toHaveBeenCalledTimes(1);
    expect((within(dialog).getByRole('button', { name: /Đang xử lý/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(dialog).getByRole('button', { name: 'Quay lại' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => d.resolve({ deleted: 1 }));
    expect(await screen.findByText('Đã xóa 1 lượt khách cũ.')).toBeTruthy();
    expect(purge).toHaveBeenCalledTimes(1);
  });

  it('mất phản hồi: không nêu số lượng, không tự dọn lại', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    const purge = vi.spyOn(api, 'purgeVisitors').mockRejectedValue(new TypeError('Failed to fetch'));
    renderAt('/admin/visitors');
    await screen.findByText('Nguyễn Văn An');
    await openAndConfirm();
    expect(await screen.findByText('Chưa xác định được kết quả dọn dữ liệu.')).toBeTruthy();
    expect(screen.queryByText(/Đã xóa \d+/)).toBeNull();
    expect(screen.queryByText('Không có lượt khách cũ cần dọn.')).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    expect(purge).toHaveBeenCalledTimes(1);
    // Dọn lại chỉ khi Ban quản trị chủ động xác nhận lần nữa
    purge.mockResolvedValueOnce({ deleted: 2 });
    await openAndConfirm();
    expect(await screen.findByText('Đã xóa 2 lượt khách cũ.')).toBeTruthy();
    expect(purge).toHaveBeenCalledTimes(2);
  });

  it('phản hồi dọn dữ liệu sai định dạng là chưa xác định', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    vi.spyOn(api, 'purgeVisitors').mockRejectedValue(new api.MalformedVisitorResponseError());
    renderAt('/admin/visitors');
    await screen.findByText('Nguyễn Văn An');
    await openAndConfirm();
    expect(await screen.findByText('Chưa xác định được kết quả dọn dữ liệu.')).toBeTruthy();
  });

  it('lỗi quyền đã biết hiện thông báo và không đánh dấu chưa xác định', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    vi.spyOn(api, 'purgeVisitors').mockRejectedValue(problem(403));
    renderAt('/admin/visitors');
    await screen.findByText('Nguyễn Văn An');
    await openAndConfirm();
    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này.')).toBeTruthy();
    expect(screen.queryByText('Chưa xác định được kết quả dọn dữ liệu.')).toBeNull();
  });

  it('401 khi dọn dữ liệu chuyển sang xử lý hết phiên', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockResolvedValue(page([dto()]));
    vi.spyOn(api, 'purgeVisitors').mockRejectedValue(problem(401));
    renderAt('/admin/visitors');
    await screen.findByText('Nguyễn Văn An');
    await openAndConfirm();
    await waitFor(() => expect(store.state.failure).toHaveBeenCalledTimes(1));
  });

  it('lỗi đọc có nút thử lại; danh sách rỗng có câu riêng', async () => {
    const spy = vi.spyOn(api, 'fetchVisitorPage').mockRejectedValueOnce(problem(500)).mockResolvedValue(page([]));
    renderAt('/admin/visitors');
    fireEvent.click(await screen.findByRole('button', { name: /Thử lại|Tải lại/ }));
    expect(await screen.findByText('Chưa có đăng ký khách thăm')).toBeTruthy();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('401 khi đọc danh sách chuyển sang xử lý hết phiên và xóa dữ liệu hiển thị', async () => {
    vi.spyOn(api, 'fetchVisitorPage').mockRejectedValue(problem(401));
    renderAt('/admin/visitors');
    await waitFor(() => expect(store.state.failure).toHaveBeenCalled());
    expect(screen.queryByRole('table')).toBeNull();
  });
});
