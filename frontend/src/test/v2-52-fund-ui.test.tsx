import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCsrfMemory } from '../api/client';
import type { Fund, FundEntry, FundEntryStatus, FundPublication } from '../api/funds';
import { FundWorkspace } from '../screens/funds/FundWorkspace';

const app = vi.hoisted(() => ({
  user: { username: 'qa-accountant', fullName: 'QA', role: 'ACCOUNTANT', householdId: null, mustChangePassword: false },
  handleCallFailure: vi.fn(),
}));
vi.mock('../state/AppStateContext', () => ({ useAppState: () => app }));

const HUGE = '999999999999999999';
const UNKNOWN = 'Chưa xác định được kết quả. Khoản có thể đã được lưu. Hãy kiểm tra sổ quỹ trước khi thực hiện lại.';

const fund = (patch: Partial<Fund> = {}): Fund => ({
  id: 1,
  name: 'Quỹ QA',
  status: 'APPROVED',
  openingBalance: HUGE,
  startDate: '2026-09-01',
  balance: '1999999999999999998',
  negative: false,
  reason: null,
  createdAt: '2026-09-01T02:00:00Z',
  decidedAt: '2026-09-02T02:00:00Z',
  ...patch,
});
const F1 = fund();
const F2 = fund({ id: 2, name: 'Quỹ chờ', status: 'PENDING', balance: null, decidedAt: null });
const F3 = fund({ id: 3, name: 'Quỹ âm', balance: '-100000', negative: true });
const F4 = fund({ id: 4, name: 'Quỹ ngừng', status: 'STOPPED' });
const F5 = fund({ id: 5, name: 'Quỹ từ chối', status: 'REJECTED', balance: null, reason: 'Lý do QA' });

const entry = (patch: Partial<FundEntry> = {}): FundEntry => ({
  id: 108,
  fundId: 1,
  type: 'EXPENSE',
  amount: HUGE,
  entryDate: '2026-12-08',
  category: 'Sửa chữa',
  voucherNo: 'PC-040',
  description: 'Thay khóa',
  lateReason: null,
  status: 'PENDING',
  version: 3,
  reason: null,
  createdAt: '2026-12-08T02:00:00Z',
  decidedAt: null,
  cancelledAt: null,
  ...patch,
});
const E1 = entry();
const E3 = entry({ id: 90, entryDate: '2026-11-20', description: 'Khoản tháng khóa' });
const P: FundPublication[] = [
  { month: '2026-09', publishedAt: '2026-10-02T01:00:00Z', hiddenAt: null, hiddenReason: null },
  { month: '2026-11', publishedAt: '2026-12-01T03:00:00Z', hiddenAt: '2026-12-02T01:30:00Z', hiddenReason: 'x' },
];

type Reply = Response | Promise<Response>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const problem = (status: number, code: string) => json({ status, code }, status);
const page = (content: FundEntry[], totalElements = content.length) =>
  json({ content, page: 0, size: 20, totalElements, totalPages: Math.ceil(totalElements / 20) });

interface Server {
  funds: Fund[];
  entries: (query: URLSearchParams, fundId: number) => Reply;
  publications: (fundId: number) => Reply;
  write: (url: string, method: string) => Reply;
  me: () => unknown;
}
let server: Server;
const fetchMock = vi.fn();

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T10:00:00+07:00'));
  app.user.username = 'qa-accountant';
  app.user.role = 'ACCOUNTANT';
  app.handleCallFailure.mockReset();
  server = {
    funds: [F1],
    entries: () => page([E1]),
    publications: () => json([]),
    write: (_url, method) => (method === 'DELETE' ? new Response(null, { status: 204 }) : json({ id: 1 })),
    me: () => app.user,
  };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url === '/api/v1/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 'qa-csrf' });
    if (url === '/api/v1/auth/me') return json(server.me());
    if (method !== 'GET') return server.write(url, method);
    if (url === '/api/v1/funds') return json(server.funds);
    const match = /^\/api\/v1\/funds\/(\d+)\/(entries\?(.*)|publications)$/.exec(url);
    if (match?.[2] === 'publications') return server.publications(Number(match[1]));
    if (match) return server.entries(new URLSearchParams(match[3]), Number(match[1]));
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  clearCsrfMemory();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const gets = () => fetchMock.mock.calls.filter(([, init]) => !init?.method || init.method === 'GET').map(([url]) => String(url));
const writes = () => fetchMock.mock.calls.filter(([, init]) => init?.method && init.method !== 'GET') as [string, RequestInit][];
const sentBody = (index = -1) => JSON.parse(String(writes().at(index)![1].body));
const count = (part: string) => gets().filter((url) => url.includes(part)).length;

const tree = () => <MemoryRouter><FundWorkspace /></MemoryRouter>;
async function open(role: 'ACCOUNTANT' | 'ADMIN' = 'ACCOUNTANT') {
  app.user.role = role;
  app.user.username = role === 'ADMIN' ? 'qa-admin' : 'qa-accountant';
  const view = render(tree());
  await screen.findByRole('heading', { level: 2, name: 'Sổ giao dịch' });
  await waitFor(() => expect(screen.queryByText('Đang kiểm tra kỳ đã khóa…')).not.toBeInTheDocument());
  await settle();
  return view;
}
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

const dialog = () => screen.getByRole('dialog');
const click = (name: string | RegExp, scope: HTMLElement = document.body) =>
  fireEvent.click(within(scope).getByRole('button', { name }));
const has = (name: string | RegExp, scope: HTMLElement = document.body) =>
  within(scope).queryByRole('button', { name }) !== null;
const type = (label: string, value: string) =>
  fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });
const openEntry = (id: number) => click(new RegExp(`khoản #${id}$`));
const chooseFund = async (id: number) => {
  fireEvent.change(screen.getByLabelText('Chọn quỹ'), { target: { value: String(id) } });
  await settle();
};

function fillNewEntry(patch: { amount?: string; date?: string } = {}) {
  click('Ghi khoản');
  type('Số tiền (đ)', patch.amount ?? '5000');
  if (patch.date) type('Ngày khoản', patch.date);
  if (within(dialog()).queryByLabelText('Loại chi phí')) type('Loại chi phí', 'Vật tư');
  type('Số chứng từ', 'PC-1');
  type('Mô tả', 'Mua vật tư');
}
const submit = async (label: string) => {
  click(label, dialog());
  await settle();
};

describe('V2-52 fund ledger screen', () => {
  it('qa11 shows exact, missing and negative balances', async () => {
    server.funds = [F1, F2, F3, F5];
    await open();
    expect(screen.getAllByText('1.999.999.999.999.999.998 đ').length).toBeGreaterThan(0);
    expect(screen.getByText('999.999.999.999.999.999 đ', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('01/09/2026')).toBeInTheDocument();

    await chooseFund(2);
    expect(screen.getByText('—', { selector: 'dd.is-big' })).toBeInTheDocument();
    expect(screen.getAllByText('Chưa ghi nhận').length).toBeGreaterThan(0);
    expect(screen.queryByText('0 đ')).not.toBeInTheDocument();

    await chooseFund(3);
    expect(screen.getByText('-100.000 đ', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('Số dư quỹ đang âm.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ghi khoản' })).toBeEnabled();

    await chooseFund(5);
    expect(screen.getByText('Lý do QA')).toBeInTheDocument();
  });

  it('qa12 puts income and expense in separate columns in server order', async () => {
    server.entries = () =>
      page([entry({ id: 2, type: 'INCOME', category: null, amount: '700' }), entry({ id: 1, amount: '300' })]);
    await open();
    const [, income, expense] = within(screen.getByRole('table')).getAllByRole('row');
    const cells = (row: HTMLElement) => within(row).getAllByRole('cell').map((cell) => [cell.dataset.label, cell.textContent]);
    expect(cells(income)).toEqual(expect.arrayContaining([['Thu', '700\u00a0đ'], ['Chi', '—']]));
    expect(cells(expense)).toEqual(expect.arrayContaining([['Thu', '—'], ['Chi', '300\u00a0đ']]));
    expect(cells(income).map(([label]) => label)).toEqual(['Ngày khoản', 'Nội dung', 'Thu', 'Chi', 'Trạng thái', 'Thao tác']);
  });

  it('qa13 sends filters and pages to the server', async () => {
    server.funds = [F1, F3];
    server.entries = () => page([E1], 120);
    await open();
    const last = () => gets().filter((url) => url.includes('/entries?')).at(-1);
    const nextPage = async () => {
      click('Trang sau');
      await settle();
    };
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'PENDING' } });
    await settle();
    expect(last()).toBe('/api/v1/funds/1/entries?page=0&size=20&status=PENDING');
    fireEvent.change(screen.getByLabelText('Kỳ ghi khoản'), { target: { value: '2026-12' } });
    await settle();
    expect(last()).toBe('/api/v1/funds/1/entries?page=0&size=20&status=PENDING&month=2026-12');
    fireEvent.change(screen.getByLabelText('Số dòng:'), { target: { value: '50' } });
    await settle();
    expect(last()).toBe('/api/v1/funds/1/entries?page=0&size=50&status=PENDING&month=2026-12');
    await nextPage();
    expect(last()).toBe('/api/v1/funds/1/entries?page=1&size=50&status=PENDING&month=2026-12');
    // Đổi lọc khi đang ở trang 2 thì về trang đầu.
    click('Xóa lọc');
    await settle();
    expect(last()).toBe('/api/v1/funds/1/entries?page=0&size=50');
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'APPROVED' } });
    await settle();
    await nextPage();
    expect(last()).toBe('/api/v1/funds/1/entries?page=1&size=50&status=APPROVED');
    // Đổi quỹ khi đang ở trang 2 có lọc thì về trang đầu, không lọc.
    await chooseFund(3);
    expect(last()).toBe('/api/v1/funds/3/entries?page=0&size=50');
  });

  it('qa14 steps back when the last page becomes empty', async () => {
    let removed = false;
    server.entries = (query) =>
      query.get('page') === '0' ? page([entry({ id: 1 })], removed ? 20 : 21) : page(removed ? [] : [E1], removed ? 20 : 21);
    server.write = () => {
      removed = true;
      return new Response(null, { status: 204 });
    };
    await open();
    click('Trang sau');
    await settle();
    openEntry(108);
    click('Xóa khoản', dialog());
    await submit('Xác nhận xóa');
    await waitFor(() => expect(screen.getByRole('button', { name: /khoản #1$/ })).toBeInTheDocument());
    expect(gets().filter((url) => url.includes('/entries?')).at(-1)).toContain('page=0');
  });

  const statuses: FundEntryStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];
  const matrix = [F1, F4, F2, F5].flatMap((item) =>
    statuses.flatMap((status) => [false, true].map((locked) => [item.status, status, locked, item] as const)),
  );
  const writeButtons = ['Sửa', 'Xóa khoản', 'Duyệt khoản', 'Từ chối', 'Hủy khoản'];
  const fundLevelButtons = ['Duyệt quỹ', 'Từ chối', 'Ngừng quỹ', 'Mở lại quỹ'];

  it.each(matrix)('qa15 accountant actions: fund %s, entry %s, locked %s', async (fundStatus, status, locked, item) => {
    server.funds = [item];
    server.entries = () => page([entry({ status, entryDate: locked ? '2026-11-20' : '2026-12-08' })]);
    server.publications = () => json(P);
    await open();
    const create = screen.getByRole('button', { name: 'Ghi khoản' });
    expect((create as HTMLButtonElement).disabled).toBe(fundStatus !== 'APPROVED');
    // Kế toán không bao giờ có nút cấp quỹ.
    expect(fundLevelButtons.filter((name) => has(name))).toEqual([]);
    openEntry(108);
    const expected =
      status !== 'PENDING' ? [] : fundStatus === 'APPROVED' && !locked ? ['Sửa', 'Xóa khoản'] : ['Xóa khoản'];
    expect(writeButtons.filter((name) => has(name, dialog()))).toEqual(expected);
  });

  it.each(matrix)('qa16 admin actions: fund %s, entry %s, locked %s', async (fundStatus, status, locked, item) => {
    server.funds = [item];
    server.entries = () => page([entry({ status, entryDate: locked ? '2026-11-20' : '2026-12-08' })]);
    server.publications = () => json(P);
    await open('ADMIN');
    const fundActions = {
      PENDING: ['Duyệt quỹ', 'Từ chối'],
      APPROVED: ['Ngừng quỹ'],
      STOPPED: ['Mở lại quỹ'],
      REJECTED: [],
    };
    expect(fundLevelButtons.filter((name) => has(name))).toEqual(fundActions[fundStatus]);
    expect(has('Ghi khoản')).toBe(false);
    openEntry(108);
    const open_ = fundStatus === 'APPROVED' && !locked;
    const expected =
      status === 'PENDING'
        ? open_ ? ['Duyệt khoản', 'Từ chối'] : ['Từ chối']
        : status === 'APPROVED' && open_ ? ['Hủy khoản'] : [];
    expect(writeButtons.filter((name) => has(name, dialog())).sort()).toEqual([...expected].sort());
  });

  it.each([
    [F2, 'Duyệt quỹ', 'Xác nhận duyệt', 'approve', false],
    [F2, 'Từ chối', 'Xác nhận từ chối', 'reject', true],
    [F1, 'Ngừng quỹ', 'Xác nhận ngừng', 'stop', false],
    [F4, 'Mở lại quỹ', 'Xác nhận mở lại', 'reopen', false],
  ] as const)('qa17 fund action %#: confirms before writing', async (item, button, confirm, path, reason) => {
    server.funds = [item];
    await open('ADMIN');
    click(button);
    expect(writes()).toHaveLength(0);
    if (reason) {
      await submit(confirm);
      expect(writes()).toHaveLength(0);
      type('Lý do', 'Không đúng phạm vi');
    }
    const fundReads = () => gets().filter((url) => url === '/api/v1/funds').length;
    const before = fundReads();
    await submit(confirm);
    expect(writes().map(([url]) => url)).toEqual([`/api/v1/funds/${item.id}/${path}`]);
    expect(fundReads()).toBe(before + 1);
  });

  it('qa18 creates a fund and keeps the draft on a duplicate name', async () => {
    await open();
    click('Tạo quỹ');
    expect(within(dialog()).getByText(/công khai cho tất cả cư dân/)).toBeInTheDocument();
    type('Tên quỹ', 'Quỹ mới');
    type('Số dư đầu (đ)', '1.5');
    await submit('Tạo quỹ');
    expect(within(dialog()).getByText(/số nguyên đồng không âm/)).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
    server.write = () => problem(409, 'FUND_NAME_EXISTS');
    type('Số dư đầu (đ)', HUGE);
    await submit('Tạo quỹ');
    expect(sentBody()).toEqual({ name: 'Quỹ mới', openingBalance: HUGE, startDate: '2026-12-13' });
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('Tên quỹ đã tồn tại.');
    expect(within(dialog()).getByLabelText('Tên quỹ')).toHaveValue('Quỹ mới');
  });

  it('qa19 records an income without a category and reloads', async () => {
    await open();
    click('Ghi khoản');
    expect(within(dialog()).getByText(/có thể công khai cho mọi cư dân/)).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByLabelText('Khoản thu'));
    expect(within(dialog()).queryByLabelText('Loại chi phí')).not.toBeInTheDocument();
    type('Số tiền (đ)', HUGE);
    type('Số chứng từ', 'PT-1');
    type('Mô tả', 'Bổ sung quỹ');
    const before = [count('/entries?'), count('/publications')];
    const fundsBefore = gets().filter((url) => url === '/api/v1/funds').length;
    server.write = () => json(entry(), 201);
    await submit('Ghi khoản');
    expect(sentBody()).not.toHaveProperty('category');
    expect(sentBody().amount).toBe(HUGE);
    expect(gets().filter((url) => url === '/api/v1/funds').length).toBe(fundsBefore + 1);
    expect(count('/entries?')).toBe(before[0] + 1);
    expect(count('/publications')).toBe(before[1] + 1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('qa20 requires a late reason against the original recording date', async () => {
    server.entries = () =>
      page([
        entry({ id: 5, createdAt: '2026-12-12T18:00:00Z', entryDate: '2026-12-13' }),
        entry({ id: 6, createdAt: '2026-12-01T02:00:00Z', entryDate: '2026-12-01' }),
      ]);
    await open();
    openEntry(5);
    click('Sửa', dialog());
    type('Ngày khoản', '2026-12-12');
    await submit('Lưu thay đổi');
    expect(writes()).toHaveLength(0);
    type('Lý do ghi muộn', 'Đối chiếu chứng từ');
    await submit('Lưu thay đổi');
    expect(writes()[0][1].method).toBe('PUT');
    expect(sentBody().lateReason).toBe('Đối chiếu chứng từ');

    openEntry(6);
    click('Sửa', dialog());
    await submit('Lưu thay đổi');
    expect(writes()).toHaveLength(2);
    expect(sentBody().lateReason).toBeNull();
  });

  it('qa21 keeps the draft for server errors on save', async () => {
    await open();
    fillNewEntry();
    server.write = () => problem(400, 'LATE_REASON_REQUIRED');
    await submit('Ghi khoản');
    expect(within(dialog()).getByLabelText('Mô tả')).toHaveValue('Mua vật tư');
    expect(within(dialog()).getByLabelText('Lý do ghi muộn')).toBeRequired();

    server.write = () => problem(409, 'FUND_MONTH_LOCKED');
    const before = count('/publications');
    await submit('Ghi khoản');
    expect(within(dialog()).getByText('Tháng đã khóa, không thể thực hiện thao tác này.')).toBeInTheDocument();
    expect(within(dialog()).getByLabelText('Số tiền (đ)')).toHaveValue('5000');
    expect(count('/publications')).toBe(before + 1);
  });

  it('qa22 never approves a version the admin has not seen', async () => {
    let current = E1;
    server.entries = () => page([current]);
    server.write = () => {
      current = entry({ version: 4, description: 'Mô tả đã sửa' });
      return problem(409, 'FUND_ENTRY_CHANGED');
    };
    await open('ADMIN');
    openEntry(108);
    click('Duyệt khoản', dialog());
    await submit('Xác nhận duyệt');
    expect(writes()).toHaveLength(1);
    expect(sentBody()).toEqual({ version: 3 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('alert').textContent).toBe(
      'Khoản đã được sửa sau khi bạn xem. Mở lại khoản, kiểm tra bản mới rồi xác nhận lại.',
    );

    openEntry(108);
    expect(within(dialog()).getByText('Mô tả đã sửa')).toBeInTheDocument();
    click('Duyệt khoản', dialog());
    expect(writes()).toHaveLength(1);
    server.write = () => json(current);
    await submit('Xác nhận duyệt');
    expect(sentBody()).toEqual({ version: 4 });
  });

  it.each([
    ['PENDING', 'Từ chối', 'Xác nhận từ chối', { version: 3, reason: 'Sai chứng từ' }],
    ['APPROVED', 'Hủy khoản', 'Xác nhận hủy', { reason: 'Sai chứng từ' }],
  ] as const)('qa23 %s entry decision needs a reason', async (status, button, confirm, body) => {
    server.entries = () => page([entry({ status })]);
    await open('ADMIN');
    openEntry(108);
    click(button, dialog());
    expect(has('Quay lại', dialog())).toBe(true);
    await submit(confirm);
    expect(writes()).toHaveLength(0);
    type('Lý do', 'Sai chứng từ');
    await submit(confirm);
    expect(sentBody()).toEqual(body);
  });

  it.each([
    [409, 'FUND_ENTRY_NOT_PENDING', 'Khoản không còn chờ duyệt.'],
    [409, 'FUND_STOPPED', 'Quỹ đã ngừng hoạt động.'],
    [409, 'FUND_NOT_APPROVED', 'Quỹ chưa được duyệt.'],
    [409, 'FUND_MONTH_LOCKED', 'Tháng đã khóa, không thể thực hiện thao tác này.'],
    [404, 'FUND_ENTRY_NOT_FOUND', 'Không tìm thấy khoản.'],
  ] as const)('qa24 closes and reloads on %s %s', async (status, code, sentence) => {
    server.write = () => problem(status, code);
    await open('ADMIN');
    openEntry(108);
    click('Duyệt khoản', dialog());
    const before = count('/entries?');
    await submit('Xác nhận duyệt');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(sentence);
    expect(count('/entries?')).toBe(before + 1);
    expect(writes()).toHaveLength(1);
  });

  it('qa25 sends one write for a double click', async () => {
    let resolve!: (response: Response) => void;
    server.write = () => new Promise<Response>((done) => { resolve = done; });
    await open();
    fillNewEntry();
    const form = dialog().querySelector('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await settle();
    expect(writes()).toHaveLength(1);
    expect(within(dialog()).getByRole('button', { name: 'Đang xử lý...' })).toBeDisabled();
    await act(async () => resolve(json(entry(), 201)));
  });

  it.each([
    ['network failure', () => Promise.reject(new TypeError('network'))],
    ['HTTP 500', () => json({ status: 500 }, 500)],
  ] as const)('qa26 blocks writes after %s until the ledger is checked', async (_name, reply) => {
    server.write = reply;
    await open();
    fillNewEntry();
    await submit('Ghi khoản');
    expect(screen.getByRole('alert')).toHaveTextContent(UNKNOWN);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ghi khoản' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tạo quỹ' })).toBeDisabled();
    openEntry(108);
    expect(within(dialog()).getByRole('button', { name: 'Xóa khoản' })).toBeDisabled();
    click('Quay lại', dialog());
    const before = count('/entries?');
    click('Kiểm tra sổ quỹ');
    await settle();
    expect(count('/entries?')).toBe(before + 1);
    expect(screen.getByRole('button', { name: 'Ghi khoản' })).toBeEnabled();
    expect(writes()).toHaveLength(1);
  });

  it.each(['ACCOUNTANT', 'ADMIN'] as const)('qa27 %s: unknown lock boundary blocks dependent writes', async (role) => {
    let broken = true;
    const approved = entry({ id: 107, status: 'APPROVED', description: 'Khoản đã duyệt' });
    server.entries = () => page([E1, approved, E3]);
    server.publications = () => (broken ? json({ status: 500 }, 500) : json(P));
    await open(role);
    if (role === 'ACCOUNTANT') expect(screen.getByRole('button', { name: 'Ghi khoản' })).toBeDisabled();
    openEntry(108);
    for (const name of ['Sửa', 'Duyệt khoản']) expect(has(name, dialog())).toBe(false);
    expect(has(role === 'ACCOUNTANT' ? 'Xóa khoản' : 'Từ chối', dialog())).toBe(true);
    click('Quay lại', dialog());
    // Khoản đã duyệt mới là nơi nút Hủy có thể xuất hiện.
    openEntry(107);
    expect(has('Hủy khoản', dialog())).toBe(false);
    click('Quay lại', dialog());
    expect(screen.queryByText(/Chưa có kỳ công bố/)).not.toBeInTheDocument();

    broken = false;
    click('Thử lại');
    await settle();
    expect(screen.getByText(/Đã khóa sổ đến hết 11\/2026/)).toBeInTheDocument();
    expect(screen.getByText('Khoản tháng khóa').closest('td')).toHaveTextContent('Đã khóa');
    expect(screen.getByText('Thay khóa').closest('td')).not.toHaveTextContent('Đã khóa');
    openEntry(107);
    expect(has('Hủy khoản', dialog())).toBe(role === 'ADMIN');
  });

  it('qa28 ignores responses of a previous fund or filter', async () => {
    server.funds = [F1, F3];
    const held: (() => void)[] = [];
    const hold = (response: Response) => new Promise<Response>((done) => held.push(() => done(response)));
    server.entries = (query, fundId) => {
      if (fundId === 1) return hold(page([entry({ description: 'Của quỹ 1' })]));
      if (query.get('status') === 'APPROVED') return hold(page([entry({ fundId: 3, description: 'Bộ lọc cũ' })]));
      return page([entry({ fundId: 3, description: 'Của quỹ 3' })]);
    };
    server.publications = (fundId) => (fundId === 1 ? hold(json(P)) : json([]));
    render(tree());
    await screen.findByLabelText('Chọn quỹ');
    await settle();
    await chooseFund(3);
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'APPROVED' } });
    await settle();
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: '' } });
    await settle();
    await act(async () => held.forEach((release) => release()));
    await settle();
    expect(screen.getByText('Của quỹ 3')).toBeInTheDocument();
    expect(screen.queryByText('Của quỹ 1')).not.toBeInTheDocument();
    expect(screen.queryByText('Bộ lọc cũ')).not.toBeInTheDocument();
    expect(screen.getByText('Chưa có kỳ công bố ghi nhận.')).toBeInTheDocument();
  });

  it('qa29 drops data on account change and never replays writes', async () => {
    const view = await open();
    app.user.username = 'qa-second';
    server.entries = () => page([entry({ description: 'Sổ của phiên mới' })]);
    const before = count('/entries?');
    view.rerender(tree());
    // Ngay khi đổi tài khoản, dữ liệu của người trước phải biến mất.
    expect(screen.queryByText('Thay khóa')).not.toBeInTheDocument();
    await settle();
    expect(count('/entries?')).toBeGreaterThan(before);
    expect(screen.getByText('Sổ của phiên mới')).toBeInTheDocument();

    server.write = () => problem(401, 'UNAUTHENTICATED');
    fillNewEntry();
    await submit('Ghi khoản');
    expect(app.handleCallFailure).toHaveBeenCalledWith(expect.objectContaining({ problem: expect.objectContaining({ status: 401 }) }));
    expect(writes()).toHaveLength(1);
    expect(within(dialog()).getByLabelText('Mô tả')).toHaveValue('Mua vật tư');

    server.me = () => ({ ...app.user, username: 'someone-else' });
    await submit('Ghi khoản');
    expect(writes()).toHaveLength(1);
    expect(within(dialog()).getByText(/chưa gửi gì/)).toBeInTheDocument();
  });

  it('qa30 renders free text as inert text and reveals direction controls', async () => {
    server.entries = () => page([entry({ description: '<img src=x onerror=1> \u202E' })]);
    await open();
    expect(screen.getByText('<img src=x onerror=1> ⟦U+202E⟧')).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    openEntry(108);
    expect(dialog().querySelector('img')).toBeNull();
  });

  it('review N1 reveals direction controls in every free-text field, including the fund select', async () => {
    const mark = '\u202E';
    const shown = '⟦U+202E⟧';
    server.funds = [fund({ name: `Quỹ ${mark}` })];
    server.entries = () => page([entry({ category: `Loại ${mark}`, voucherNo: `CT ${mark}`, lateReason: `Muộn ${mark}` })]);
    await open();
    expect(screen.getByRole('option', { name: `Quỹ ${shown} · Đã duyệt` })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: `Quỹ ${shown}` })).toBeInTheDocument();
    openEntry(108);
    for (const value of [`Loại ${shown}`, `CT ${shown}`, `Muộn ${shown}`]) {
      expect(dialog()).toHaveTextContent(value);
    }
    expect(document.body.textContent).not.toContain(mark);
  });

  it('review N3 disables the confirm button when the lock month cannot be reloaded', async () => {
    let broken = false;
    server.publications = () => (broken ? json({ status: 500 }, 500) : json([]));
    server.write = () => {
      broken = true;
      return problem(409, 'FUND_MONTH_LOCKED');
    };
    await open();
    fillNewEntry();
    await submit('Ghi khoản');
    expect(within(dialog()).getByRole('button', { name: 'Ghi khoản' })).toBeDisabled();
    expect(within(dialog()).getByLabelText('Số tiền (đ)')).toHaveValue('5000');
  });
});
