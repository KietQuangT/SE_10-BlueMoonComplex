import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { clearCsrfMemory } from '../api/client';
import type { Fund, FundPublication, FundReport, ResidentFund } from '../api/funds';
import { AppStateProvider } from '../state/AppStateContext';

type Role = 'ADMIN' | 'ACCOUNTANT' | 'RESIDENT';
type Reply = Response | Promise<Response>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const problem = (status: number, code: string) => json({ status, code }, status);
const emptyPage = () => json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
const deferred = () => {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { promise, resolve };
};

const fund = (patch: Partial<Fund> = {}): Fund => ({
  id: 1,
  name: 'Quỹ QA',
  status: 'APPROVED',
  openingBalance: '1000000',
  startDate: '2026-09-15',
  balance: '1000000',
  negative: false,
  reason: null,
  createdAt: '2026-09-15T01:00:00Z',
  decidedAt: '2026-09-15T02:00:00Z',
  ...patch,
});
const F1 = fund();
const F2 = fund({ id: 2, name: 'Quỹ ngừng', status: 'STOPPED' });
const F3 = fund({ id: 3, name: 'Quỹ chờ', status: 'PENDING', balance: null, decidedAt: null });

const HIDDEN_11: FundPublication = {
  month: '2026-11',
  publishedAt: '2026-12-01T03:00:00Z',
  hiddenAt: '2026-12-02T03:00:00Z',
  hiddenReason: 'Lý do ẩn QA',
};
const SHOWN_09: FundPublication = { month: '2026-09', publishedAt: '2026-10-01T03:00:00Z', hiddenAt: null, hiddenReason: null };
const PA = [HIDDEN_11, SHOWN_09];

const report = (patch: Partial<FundReport> = {}): FundReport => ({
  fundId: 1,
  fundName: 'Quỹ QA',
  month: '2026-11',
  openingBalance: '1200000',
  totalIncome: '200000',
  totalExpense: '2000000',
  closingBalance: '-600000',
  negative: true,
  publishedAt: '2026-12-01T03:00:00Z',
  expenses: [{ entryDate: '2026-11-30', category: 'Sửa chữa', description: 'Thay bơm QA', amount: '2000000' }],
  ...patch,
});
const R11 = report();
const R10 = report({ month: '2026-10', openingBalance: '900000', totalIncome: '400000', totalExpense: '100000', closingBalance: '1200000', negative: false, expenses: [] });
const L: ResidentFund[] = [
  { id: 1, name: 'Quỹ QA', months: ['2026-11', '2026-10'] },
  { id: 4, name: 'Quỹ B', months: ['2026-09'] },
];
const REPORT_B = report({ fundId: 4, fundName: 'Quỹ B', month: '2026-09', openingBalance: '10', totalIncome: '20', totalExpense: '5', closingBalance: '25', negative: false, expenses: [] });

interface Server {
  role: Role;
  funds: Fund[];
  publications: (fundId: number) => Reply;
  write: (url: string) => Reply;
  residentFunds: () => Reply;
  report: (fundId: number, month: string) => Reply;
  entries: () => Reply;
  me: () => unknown;
}
let server: Server;
const fetchMock = vi.fn();

const account = (role: Role, username = `qa-${role}`) => ({
  username,
  fullName: 'QA',
  role,
  householdId: role === 'RESIDENT' ? 7 : null,
  mustChangePassword: false,
});

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T10:00:00+07:00'));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  server = {
    role: 'ADMIN',
    funds: [F1],
    publications: () => json(PA),
    write: () => json(R10, 201),
    residentFunds: () => json(L),
    report: (id) => json(id === 4 ? REPORT_B : R11),
    entries: emptyPage,
    me: () => account(server.role),
  };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url === '/api/v1/auth/me') return json(server.me());
    if (url === '/api/v1/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 'qa-csrf' });
    if (method !== 'GET') return server.write(url);
    if (url === '/api/v1/funds') return json(server.funds);
    if (url === '/api/v1/resident/funds') return server.residentFunds();
    const resident = /^\/api\/v1\/resident\/funds\/(\d+)\/reports\/(.+)$/.exec(url);
    if (resident) return server.report(Number(resident[1]), resident[2]);
    const staff = /^\/api\/v1\/funds\/(\d+)\/publications$/.exec(url);
    if (staff) return server.publications(Number(staff[1]));
    if (url.includes('/entries?')) return server.entries();
    if (/\/(households|residency-declarations|invoices)/.test(url)) return emptyPage();
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  clearCsrfMemory();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const gets = () => fetchMock.mock.calls.filter(([, init]) => !init?.method || init.method === 'GET').map(([url]) => String(url));
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST') as [string, RequestInit][];
const countOf = (url: string) => gets().filter((item) => item === url).length;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

function start(path: string, role: Role) {
  server.role = role;
  window.history.replaceState({}, '', path);
  render(<AppStateProvider><App /></AppStateProvider>);
}

const dialog = () => screen.getByRole('dialog');
const click = (name: string, scope: HTMLElement = document.body) =>
  fireEvent.click(within(scope).getByRole('button', { name }));
const has = (name: string) => screen.queryByRole('button', { name }) !== null;
const button = (name: string, scope: HTMLElement = document.body) =>
  within(scope).getByRole('button', { name }) as HTMLButtonElement;
const row = (month: string) => screen.getByRole('cell', { name: month }).closest('tr')!;
const fact = (label: string, scope: HTMLElement) => within(scope).getByText(label, { selector: 'dt' }).nextElementSibling!.textContent!.replace(/\u00a0/g, ' ');
const choose = async (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await settle();
};
const submit = async (label: string) => {
  click(label, dialog());
  await settle();
};
/** Chữ trên trang, coi dấu cách không ngắt như dấu cách thường. */
const pageText = () => document.body.textContent!.replace(/\u00a0/g, ' ');

/** Trang của nhân viên, đang mở tab công bố và đã tải xong danh sách. */
async function openPublications(role: 'ADMIN' | 'ACCOUNTANT' = 'ADMIN') {
  start(role === 'ADMIN' ? '/admin/funds' : '/accountant/funds', role);
  fireEvent.click(await screen.findByRole('button', { name: 'Công bố theo tháng' }));
  await waitFor(() => expect(screen.queryByText('Đang kiểm tra kỳ đã khóa…')).not.toBeInTheDocument());
  await settle();
}

async function openReport() {
  start('/resident/funds', 'RESIDENT');
  await screen.findByRole('heading', { level: 1, name: 'Báo cáo quỹ' });
  await screen.findByRole('article');
}

const optionValues = () => [...(within(dialog()).getByLabelText('Tháng công bố') as HTMLSelectElement).options].map((item) => item.value);
const optionTexts = () => [...(within(dialog()).getByLabelText('Tháng công bố') as HTMLSelectElement).options].map((item) => item.textContent);

describe('V2-51 resident report', () => {
  it('qa01 reaches the report from the household shortcut and keeps four bottom tabs', async () => {
    start('/resident/household', 'RESIDENT');
    const main = await screen.findByRole('main');
    fireEvent.click(await within(main).findByRole('link', { name: 'Báo cáo quỹ' }));
    await screen.findByRole('article');
    expect(window.location.pathname).toBe('/resident/funds');
    const tabs = [...document.querySelectorAll('a.mobile-nav-item')];
    expect(tabs.map((tab) => tab.getAttribute('href'))).toEqual([
      '/resident/invoices', '/resident/household', '/resident/absence', '/resident/voluntary',
    ]);
    expect(tabs.filter((tab) => tab.classList.contains('active')).map((tab) => tab.textContent)).toEqual(['Hộ của tôi']);
    const active = screen.getAllByRole('link', { name: 'Báo cáo quỹ' }).filter((link) => link.classList.contains('active'));
    expect(active.map((link) => link.getAttribute('href'))).toEqual(['/resident/funds']);
  });

  it.each(['ADMIN', 'ACCOUNTANT'] as const)('qa02 denies the resident report route to %s', async (role) => {
    start('/resident/funds', role);
    expect((await screen.findAllByText(/403/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: 'Báo cáo quỹ' })).not.toBeInTheDocument();
    expect(gets().filter((url) => url.startsWith('/api/v1/resident/funds'))).toEqual([]);
  });

  it('qa03 shows the newest month of the first fund with server figures', async () => {
    await openReport();
    expect(countOf('/api/v1/resident/funds/1/reports/2026-11')).toBe(1);
    const article = screen.getByRole('article');
    expect(fact('Số dư đầu tháng', article)).toBe('1.200.000 đ');
    expect(fact('Tổng thu', article)).toBe('200.000 đ');
    expect(fact('Tổng chi', article)).toBe('2.000.000 đ');
    expect(fact('Số dư cuối tháng', article)).toBe('-600.000 đ');
    for (const text of ['Số dư cuối tháng đang âm.', '30/11/2026', 'Sửa chữa', 'Thay bơm QA', 'Công bố: 01/12/2026 10:00']) {
      expect(within(article).getByText(text)).toBeInTheDocument();
    }
    const cells = [...article.querySelectorAll('.fund-expenses tbody td')].map((cell) => cell.textContent!.replace(/\u00a0/g, ' '));
    expect(cells).toEqual(['30/11/2026', 'Sửa chữaThay bơm QA', '2.000.000 đ']);
    expect(within(article).getByText('1 khoản')).toBeInTheDocument();
    expect(within(article).getByText('Khoản thu chỉ được công khai dưới dạng tổng. Số liệu của kỳ đã khóa sổ.')).toBeInTheDocument();
    expect(gets().filter((url) => url === '/api/v1/funds' || url.startsWith('/api/v1/funds/'))).toEqual([]);
  });

  it('qa04 switches fund and only offers its months', async () => {
    await openReport();
    await choose('Chọn quỹ', '4');
    expect(countOf('/api/v1/resident/funds/4/reports/2026-09')).toBe(1);
    const months = [...(screen.getByLabelText('Chọn tháng') as HTMLSelectElement).options].map((item) => item.textContent);
    expect(months).toEqual(['09/2026']);
  });

  it('qa05 keeps very large amounts exact and reports no expense', async () => {
    server.report = () => json(report({ openingBalance: '1999999999999999998', closingBalance: '1999999999999999998', totalIncome: '0', totalExpense: '0', negative: false, expenses: [] }));
    await openReport();
    const article = screen.getByRole('article');
    expect(fact('Số dư đầu tháng', article)).toBe('1.999.999.999.999.999.998 đ');
    expect(fact('Số dư cuối tháng', article)).toBe('1.999.999.999.999.999.998 đ');
    expect(within(article).getByText('Không có khoản chi')).toBeInTheDocument();
    expect(screen.queryByText('Số dư cuối tháng đang âm.')).not.toBeInTheDocument();
  });

  it('qa06 renders free text as inert text and reveals direction controls', async () => {
    const mark = String.fromCharCode(0x202e);
    const bad = `<img src="/qa-x">${mark}`;
    const shown = '<img src="/qa-x">⟦U+202E⟧';
    server.residentFunds = () => json([{ id: 1, name: bad, months: ['2026-11'] }]);
    server.report = () => json(report({ fundName: bad, expenses: [{ entryDate: '2026-11-30', category: `Loại ${bad}`, description: `Mô tả ${bad}`, amount: '1' }] }));
    await openReport();
    expect(document.querySelector('img[src="/qa-x"]')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: shown })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: shown })).toBeInTheDocument();
    expect(screen.getByText(`Loại ${shown}`)).toBeInTheDocument();
    expect(screen.getByText(`Mô tả ${shown}`)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(mark);
  });

  it('qa07 drops a report that was hidden and reloads the list', async () => {
    let lists = 0;
    server.residentFunds = () => json(lists++ === 0 ? L : []);
    server.report = (_id, month) => (month === '2026-11' ? json(R11) : problem(404, 'FUND_REPORT_NOT_FOUND'));
    await openReport();
    await choose('Chọn tháng', '2026-10');
    await screen.findByText('Chưa có báo cáo công khai');
    expect(screen.getByRole('alert').textContent).toBe('Không tìm thấy báo cáo hoặc báo cáo đã ẩn.');
    expect(pageText()).not.toContain('-600.000 đ');
    expect(countOf('/api/v1/resident/funds')).toBe(2);
  });

  it('qa07 ignores a late hidden answer for a month already left', async () => {
    const slow = deferred();
    server.report = (_id, month) => (month === '2026-10' ? slow.promise : json(R11));
    await openReport();
    await choose('Chọn tháng', '2026-10');
    await choose('Chọn tháng', '2026-11');
    await screen.findByRole('article');
    slow.resolve(problem(404, 'FUND_REPORT_NOT_FOUND'));
    await settle();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(countOf('/api/v1/resident/funds')).toBe(1);
    expect(fact('Số dư cuối tháng', screen.getByRole('article'))).toBe('-600.000 đ');
  });

  it('qa07 explains an invalid month with the report sentence', async () => {
    server.report = () => problem(400, 'INVALID_FILTER');
    start('/resident/funds', 'RESIDENT');
    expect(await screen.findByText('Tháng báo cáo không hợp lệ. Hãy tải lại.')).toBeInTheDocument();
  });

  it('qa09 reloads the list and the report on demand', async () => {
    await openReport();
    click('Tải lại');
    await settle();
    expect(countOf('/api/v1/resident/funds')).toBe(2);
    expect(countOf('/api/v1/resident/funds/1/reports/2026-11')).toBe(2);
  });

  it('qa08 ignores a slow report of the previous fund', async () => {
    const slow = deferred();
    server.report = (id) => (id === 1 ? slow.promise : json(REPORT_B));
    start('/resident/funds', 'RESIDENT');
    await screen.findByLabelText('Chọn quỹ');
    await choose('Chọn quỹ', '4');
    await screen.findByRole('article');
    slow.resolve(json(R11));
    await settle();
    expect(fact('Số dư cuối tháng', screen.getByRole('article'))).toBe('25 đ');
    expect(pageText()).not.toContain('-600.000 đ');
  });

  it('qa09 shows the empty state without reading a report', async () => {
    server.residentFunds = () => json([]);
    start('/resident/funds', 'RESIDENT');
    await screen.findByText('Chưa có báo cáo công khai');
    expect(gets().filter((url) => url.includes('/reports/'))).toEqual([]);
  });

  it('qa09 retries after the list fails', async () => {
    let lists = 0;
    server.residentFunds = () => (lists++ === 0 ? json({ status: 500 }, 500) : json(L));
    start('/resident/funds', 'RESIDENT');
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    await screen.findByRole('article');
    expect(fact('Số dư cuối tháng', screen.getByRole('article'))).toBe('-600.000 đ');
  });
});

describe('V2-51 staff publications', () => {
  it('qa10 lists hidden and shown months and locks to the latest one', async () => {
    await openPublications();
    expect(screen.getByText('Đã khóa sổ đến hết 11/2026 · kể cả tháng đã ẩn hoặc chưa công bố')).toBeInTheDocument();
    const hidden = row('11/2026');
    expect(within(hidden).getByText('Đã ẩn')).toBeInTheDocument();
    expect(within(hidden).getByText('Lý do ẩn QA')).toBeInTheDocument();
    expect(within(hidden).getByText('02/12/2026 10:00')).toBeInTheDocument();
    expect(button('Công bố lại', hidden).disabled).toBe(false);
    const shown = row('09/2026');
    expect(within(shown).getByText('Đã công bố')).toBeInTheDocument();
    expect(button('Ẩn', shown).disabled).toBe(false);
  });

  it('qa11 never treats a failed load as no publications', async () => {
    let loads = 0;
    server.publications = () => (loads++ === 0 ? json({ status: 500 }, 500) : json(PA));
    await openPublications();
    expect(pageText()).not.toContain('Chưa có mốc');
    expect(pageText()).not.toContain('Chưa có kỳ công bố');
    expect(button('Công bố tháng').disabled).toBe(true);
    const box = screen.getByRole('heading', { name: 'Các kỳ đã công bố hoặc ẩn' }).closest('.surface-box') as HTMLElement;
    click('Thử lại', box);
    await settle();
    expect(row('11/2026')).toBeInTheDocument();
    expect(button('Công bố tháng').disabled).toBe(false);
  });

  it('qa12 is read only for the accountant', async () => {
    await openPublications('ACCOUNTANT');
    expect(row('11/2026')).toBeInTheDocument();
    expect(row('09/2026')).toBeInTheDocument();
    for (const name of ['Công bố tháng', 'Công bố lại', 'Ẩn']) expect(has(name)).toBe(false);
    expect(posts()).toEqual([]);
  });

  it('qa13 allows only hiding on a stopped fund', async () => {
    server.funds = [F2];
    await openPublications();
    expect(button('Công bố tháng').disabled).toBe(true);
    expect(button('Công bố lại').disabled).toBe(true);
    expect(button('Ẩn').disabled).toBe(false);
  });

  it('qa13 blocks publishing on a pending fund', async () => {
    server.funds = [F3];
    server.publications = () => json([]);
    await openPublications();
    expect(button('Công bố tháng').disabled).toBe(true);
  });

  it.each([
    ['2026-11-30T16:59:59Z', ['2026-10'], ['10/2026 · Đã khóa, chưa công bố']],
    ['2026-11-30T17:00:00Z', ['2026-11', '2026-10'], ['11/2026 · Đã ẩn', '10/2026 · Đã khóa, chưa công bố']],
  ])('qa14 offers ended months by Vietnam time at %s', async (now, values, texts) => {
    vi.setSystemTime(new Date(now));
    await openPublications();
    click('Công bố tháng');
    expect(optionValues()).toEqual(values);
    expect(optionTexts()).toEqual(texts);
  });

  it('qa14 labels months that were never locked', async () => {
    vi.setSystemTime(new Date('2026-11-30T17:00:00Z'));
    server.publications = () => json([]);
    await openPublications();
    click('Công bố tháng');
    expect(optionTexts()).toEqual(['11/2026 · Chưa công bố', '10/2026 · Chưa công bố', '09/2026 · Chưa công bố']);
    expect(fact('Hiện tại', dialog())).toBe('Chưa có mốc');
  });

  it('qa14 disables confirming when no month is left', async () => {
    vi.setSystemTime(new Date('2026-09-20T10:00:00+07:00'));
    server.publications = () => json([]);
    await openPublications();
    click('Công bố tháng');
    expect(optionTexts()).toEqual(['Không có tháng đủ điều kiện về thời gian']);
    expect(button('Xác nhận công bố', dialog()).disabled).toBe(true);
    expect(fact('Sau công bố', dialog())).toBe('—');
  });

  it.each([
    [PA, '2026-10', '11/2026', '11/2026'],
    [[SHOWN_09], '2026-11', '09/2026', '11/2026'],
  ])('qa15 previews the lock month before confirming (%#)', async (publications, chosen, current, after) => {
    server.publications = () => json(publications);
    await openPublications();
    click('Công bố tháng');
    fireEvent.change(within(dialog()).getByLabelText('Tháng công bố'), { target: { value: chosen } });
    expect(fact('Hiện tại', dialog())).toBe(current);
    expect(fact('Sau công bố', dialog())).toBe(after);
    expect(dialog()).toHaveTextContent('Công bố tháng này sẽ khóa tháng được chọn và mọi tháng trước đó. Không thể mở khóa sau khi công bố.');
    click('Quay lại', dialog());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(posts()).toEqual([]);
  });

  it('qa16 publishes once after checking the actor and shows the returned figures', async () => {
    const pending = deferred();
    server.write = () => pending.promise;
    await openPublications();
    click('Công bố tháng');
    fireEvent.change(within(dialog()).getByLabelText('Tháng công bố'), { target: { value: '2026-10' } });
    const publicationLoads = countOf('/api/v1/funds/1/publications');
    const fundLoads = countOf('/api/v1/funds');
    const form = dialog().querySelector('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await settle();
    expect(posts().map(([url]) => url)).toEqual(['/api/v1/funds/1/publications']);
    const [, init] = posts()[0];
    expect(Object.keys(JSON.parse(String(init.body)))).toEqual(['month']);
    expect(JSON.parse(String(init.body))).toEqual({ month: '2026-10' });
    expect(new Headers(init.headers).get('X-CSRF-TOKEN')).toBe('qa-csrf');
    const order = fetchMock.mock.calls.map(([url, options]) => `${options?.method ?? 'GET'} ${url}`);
    const post = order.indexOf('POST /api/v1/funds/1/publications');
    expect(order[post - 1]).toBe('GET /api/v1/auth/me');
    pending.resolve(json(R10, 201));
    await settle();
    expect(dialog()).toHaveTextContent('Đây là kết quả sau công bố, không phải bản xem trước.');
    expect(fact('Số dư đầu tháng', dialog())).toBe('900.000 đ');
    expect(fact('Tổng thu', dialog())).toBe('400.000 đ');
    expect(fact('Tổng chi', dialog())).toBe('100.000 đ');
    expect(fact('Số dư cuối tháng', dialog())).toBe('1.200.000 đ');
    expect(countOf('/api/v1/funds/1/publications')).toBe(publicationLoads + 1);
    expect(countOf('/api/v1/funds')).toBe(fundLoads + 1);
  });

  it('qa17 republishes a hidden month and reloads its metadata', async () => {
    let republished = false;
    server.publications = () => json(republished ? [{ ...HIDDEN_11, hiddenAt: null, hiddenReason: null }, SHOWN_09] : PA);
    server.write = () => {
      republished = true;
      return json(R11, 201);
    };
    await openPublications();
    click('Công bố lại', row('11/2026'));
    expect(optionValues()).toEqual(['2026-11']);
    await submit('Xác nhận công bố lại');
    expect(posts().map(([url]) => url)).toEqual(['/api/v1/funds/1/publications']);
    expect(JSON.parse(String(posts()[0][1].body))).toEqual({ month: '2026-11' });
    click('Quay lại', dialog());
    expect(within(row('11/2026')).getByText('Đã công bố')).toBeInTheDocument();
    expect(screen.queryByText('Lý do ẩn QA')).not.toBeInTheDocument();
  });

  it('qa18 hides with a stripped reason of at most 255 code points', async () => {
    const nbsp = String.fromCharCode(0xa0);
    const reason = `${nbsp}${'😀'.repeat(253)}${nbsp}`;
    server.funds = [F2];
    server.write = () => json({ ...SHOWN_09, hiddenAt: '2026-12-14T03:00:00Z', hiddenReason: 'x' });
    await openPublications();
    click('Ẩn', row('09/2026'));
    for (const value of ['', '   ', '😀'.repeat(256)]) {
      fireEvent.change(within(dialog()).getByLabelText('Lý do'), { target: { value } });
      await submit('Xác nhận ẩn');
      expect(within(dialog()).getByText('Nhập lý do từ 1 đến 255 ký tự.')).toBeInTheDocument();
      expect(posts()).toEqual([]);
    }
    const loads = countOf('/api/v1/funds/2/publications');
    fireEvent.change(within(dialog()).getByLabelText('Lý do'), { target: { value: `  ${reason}  ` } });
    await submit('Xác nhận ẩn');
    expect(posts().map(([url]) => url)).toEqual(['/api/v1/funds/2/publications/2026-09/hide']);
    expect(Object.keys(JSON.parse(String(posts()[0][1].body)))).toEqual(['reason']);
    expect(JSON.parse(String(posts()[0][1].body))).toEqual({ reason });
    expect(countOf('/api/v1/funds/2/publications')).toBe(loads + 1);
    expect(screen.getByText('Đã khóa sổ đến hết 11/2026 · kể cả tháng đã ẩn hoặc chưa công bố')).toBeInTheDocument();
  });

  it('qa19 sends the admin to the pending entries', async () => {
    server.write = () => problem(409, 'FUND_HAS_PENDING_ENTRIES');
    // Trang phải có dòng, không thì màn hình tự nhảy về trang cuối.
    const pending = {
      id: 9, fundId: 1, type: 'EXPENSE', amount: '1', entryDate: '2026-10-10', category: 'Vật tư', voucherNo: 'QA-9',
      description: 'Khoản chờ QA', lateReason: null, status: 'PENDING', version: 1, reason: null,
      createdAt: '2026-10-10T02:00:00Z', decidedAt: null,
    };
    server.entries = () => json({ content: [pending], page: 0, size: 20, totalElements: 45, totalPages: 3 });
    start('/admin/funds', 'ADMIN');
    await screen.findByRole('heading', { name: 'Sổ giao dịch' });
    await choose('Kỳ ghi khoản', '2026-10');
    fireEvent.click(await screen.findByRole('button', { name: 'Trang sau' }));
    await settle();
    expect(gets().filter((url) => url.includes('/entries?')).at(-1)).toBe('/api/v1/funds/1/entries?page=1&size=20&month=2026-10');
    click('Công bố theo tháng');
    await settle();
    click('Công bố tháng');
    await submit('Xác nhận công bố');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(screen.getByRole('alert')).getByRole('paragraph').textContent).toBe(
      'Còn khoản chờ duyệt đến hết tháng này. Hãy xử lý các khoản chờ trước khi công bố.',
    );
    click('Xem khoản chờ');
    await settle();
    expect(button('Sổ khoản').getAttribute('aria-pressed')).toBe('true');
    const last = gets().filter((url) => url.includes('/entries?')).at(-1);
    expect(last).toBe('/api/v1/funds/1/entries?page=0&size=20&status=PENDING');
    expect(posts()).toHaveLength(1);
  });

  it.each([
    ['publish', 409, 'FUND_STOPPED', 'Quỹ đã ngừng hoạt động.'],
    ['publish', 409, 'FUND_NOT_APPROVED', 'Quỹ chưa được duyệt.'],
    ['publish', 409, 'FUND_MONTH_BEFORE_START', 'Tháng trước ngày bắt đầu quỹ.'],
    ['publish', 409, 'FUND_MONTH_NOT_ENDED', 'Tháng chưa kết thúc.'],
    ['publish', 409, 'FUND_MONTH_PUBLISHED', 'Tháng đã được công bố.'],
    ['publish', 404, 'FUND_NOT_FOUND', 'Không tìm thấy quỹ.'],
    ['publish', 400, 'VALIDATION', 'Thông tin chưa hợp lệ. Kiểm tra các trường rồi thử lại.'],
    ['hide', 409, 'FUND_MONTH_HIDDEN', 'Tháng đã được ẩn.'],
    ['hide', 404, 'FUND_REPORT_NOT_FOUND', 'Không tìm thấy báo cáo hoặc báo cáo đã ẩn.'],
    ['hide', 400, 'INVALID_FILTER', 'Tháng báo cáo không hợp lệ. Hãy tải lại.'],
  ] as const)('qa20 explains %s error %s %s', async (action, status, code, sentence) => {
    server.write = () => problem(status, code);
    await openPublications();
    const loads = countOf('/api/v1/funds/1/publications');
    if (action === 'publish') {
      click('Công bố tháng');
      await submit('Xác nhận công bố');
    } else {
      click('Ẩn', row('09/2026'));
      fireEvent.change(within(dialog()).getByLabelText('Lý do'), { target: { value: 'Sai số liệu' } });
      await submit('Xác nhận ẩn');
    }
    expect(posts()).toHaveLength(1);
    if (code === 'VALIDATION') {
      expect(within(dialog()).getByRole('alert').textContent).toBe(sentence);
      expect(countOf('/api/v1/funds/1/publications')).toBe(loads);
    } else {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('alert').textContent).toBe(sentence);
      expect(countOf('/api/v1/funds/1/publications')).toBe(loads + 1);
    }
  });

  it.each([
    ['network error', () => Promise.reject(new TypeError('mất mạng'))],
    ['server error', () => Promise.resolve(json({ status: 500 }, 500))],
  ])('qa21 blocks writes after an unknown outcome (%s)', async (_name, outcome) => {
    server.write = outcome;
    await openPublications();
    click('Công bố tháng');
    await submit('Xác nhận công bố');
    expect(within(screen.getByRole('alert')).getByRole('paragraph').textContent).toBe(
      'Chưa xác định được kết quả thao tác. Yêu cầu có thể đã được lưu. Kiểm tra dữ liệu trước khi quyết định thực hiện lại; không gửi tự động.',
    );
    for (const name of ['Ngừng quỹ', 'Công bố tháng', 'Công bố lại', 'Ẩn']) expect(button(name).disabled).toBe(true);
    const loads = countOf('/api/v1/funds/1/publications');
    click('Kiểm tra dữ liệu');
    await settle();
    expect(countOf('/api/v1/funds/1/publications')).toBe(loads + 1);
    expect(pageText()).not.toContain('Chưa xác định được kết quả');
    for (const name of ['Ngừng quỹ', 'Công bố tháng', 'Công bố lại', 'Ẩn']) expect(button(name).disabled).toBe(false);
    expect(posts()).toHaveLength(1);
  });

  it('qa22 sends nothing when the signed-in account changed', async () => {
    await openPublications();
    click('Công bố tháng');
    server.me = () => account('ADMIN', 'qa-other');
    await submit('Xác nhận công bố');
    expect(posts()).toEqual([]);
    expect(within(dialog()).getByRole('alert').textContent).toBe(
      'Tài khoản đang đăng nhập đã thay đổi nên chưa gửi gì. Hãy tải lại trang rồi thử lại.',
    );
    expect(pageText()).not.toContain('Chưa xác định được kết quả');
  });
});
