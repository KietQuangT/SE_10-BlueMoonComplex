import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory } from '../api/client';
import { messageForError } from '../api/errors';
import {
  approveFundEntry,
  cancelFundEntry,
  createFund,
  createFundEntry,
  deleteFundEntry,
  fetchFundEntries,
  fetchFundPublications,
  fetchFunds,
  fundAction,
  FundActorChangedError,
  FundUnknownOutcomeError,
  rejectFundEntry,
  updateFundEntry,
  type FundActor,
  type FundEntryInput,
} from '../api/funds';
import {
  checkEntryForm,
  checkFundForm,
  checkReason,
  isLocked,
  lockedThroughOf,
  vnDateOf,
  type EntryForm,
} from '../screens/funds/fundValidation';

const actor: FundActor = { username: 'qa-accountant', role: 'ACCOUNTANT' };
const HUGE = '999999999999999999';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let me: () => Promise<Response>;
let writeReply: (url: string, init: RequestInit) => Promise<Response>;
const fetchMock = vi.fn();

beforeEach(() => {
  me = async () => json({ ...actor, fullName: 'QA', householdId: null, mustChangePassword: false });
  writeReply = async (url, init) =>
    init.method === 'DELETE' ? new Response(null, { status: 204 }) : json({ url });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/api/v1/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 'qa-csrf' });
    if (url === '/api/v1/auth/me') return me();
    if (init && init.method && init.method !== 'GET') return writeReply(url, init);
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  clearCsrfMemory();
  vi.unstubAllGlobals();
});

const writes = () =>
  fetchMock.mock.calls.filter(([, init]) => ['POST', 'PUT', 'DELETE'].includes((init as RequestInit)?.method ?? ''));
const lastWrite = () => {
  const [url, init] = writes().at(-1) as [string, RequestInit];
  return { url, method: init.method, raw: init.body, body: init.body ? JSON.parse(String(init.body)) : undefined, headers: init.headers };
};

const entryBody: FundEntryInput = {
  type: 'EXPENSE',
  amount: HUGE,
  entryDate: '2026-12-10',
  category: 'Sửa chữa',
  voucherNo: 'PC-1',
  description: 'Mô tả',
  lateReason: 'Đối chiếu',
};

const form: EntryForm = {
  type: 'EXPENSE',
  amount: '5',
  entryDate: '2026-12-13',
  category: 'Bảo trì',
  voucherNo: 'PC-1',
  description: 'Mô tả',
  lateReason: '',
};
const rules = { startDate: '2026-09-01', createdDate: '2026-12-13', today: '2026-12-13', lockedThrough: null };
const entryErrors = (patch: Partial<EntryForm>, extra: object = {}) =>
  Object.keys(checkEntryForm({ ...form, ...patch }, { ...rules, ...extra }).errors ?? {});

describe('V2-52 fund API and validation', () => {
  it('qa01 reads with exact URLs and credentials', async () => {
    await fetchFunds();
    await fetchFundEntries(1, { page: 0, size: 20, status: '', month: '' });
    await fetchFundEntries(1, { page: 1, size: 50, status: 'PENDING', month: '2026-12' });
    await fetchFundPublications(1);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/funds',
      '/api/v1/funds/1/entries?page=0&size=20',
      '/api/v1/funds/1/entries?page=1&size=50&status=PENDING&month=2026-12',
      '/api/v1/funds/1/publications',
    ]);
    for (const [, init] of fetchMock.mock.calls) expect((init as RequestInit).credentials).toBe('include');
  });

  it('qa02 writes funds with exact methods, URLs and bodies', async () => {
    const admin: FundActor = { username: actor.username, role: 'ACCOUNTANT' };
    await createFund({ name: 'Quỹ QA', openingBalance: HUGE, startDate: '2026-09-01' }, actor);
    expect(lastWrite()).toMatchObject({ url: '/api/v1/funds', method: 'POST' });
    expect(lastWrite().body).toEqual({ name: 'Quỹ QA', openingBalance: HUGE, startDate: '2026-09-01' });
    expect(lastWrite().headers).toMatchObject({ 'X-CSRF-TOKEN': 'qa-csrf' });
    await fundAction(1, 'reject', admin, 'Lý do');
    expect(lastWrite()).toMatchObject({ url: '/api/v1/funds/1/reject', method: 'POST' });
    expect(lastWrite().body).toEqual({ reason: 'Lý do' });
    for (const action of ['approve', 'stop', 'reopen'] as const) {
      await fundAction(1, action, admin);
      expect(lastWrite()).toMatchObject({ url: `/api/v1/funds/1/${action}`, method: 'POST' });
      expect(lastWrite().raw).toBeUndefined();
    }
  });

  it('qa03 writes entries with exact bodies', async () => {
    await createFundEntry(1, entryBody, actor);
    expect(lastWrite()).toMatchObject({ url: '/api/v1/funds/1/entries', method: 'POST' });
    expect(lastWrite().body).toEqual(entryBody);

    const income = checkEntryForm({ ...form, type: 'INCOME' }, rules).body!;
    await createFundEntry(1, income, actor);
    expect(lastWrite().body).not.toHaveProperty('category');
    expect(lastWrite().body.lateReason).toBeNull();

    await updateFundEntry(8, entryBody, actor);
    expect(lastWrite()).toMatchObject({ url: '/api/v1/fund-entries/8', method: 'PUT' });
    expect(Object.keys(lastWrite().body).sort()).toEqual(Object.keys(entryBody).sort());

    await expect(deleteFundEntry(8, actor)).resolves.toBeUndefined();
    expect(lastWrite()).toMatchObject({ url: '/api/v1/fund-entries/8', method: 'DELETE' });
    expect(lastWrite().raw).toBeUndefined();

    await approveFundEntry(8, 3, actor);
    expect(lastWrite().url).toBe('/api/v1/fund-entries/8/approve');
    expect(lastWrite().body).toEqual({ version: 3 });
    await rejectFundEntry(8, 3, 'Sai', actor);
    expect(lastWrite().url).toBe('/api/v1/fund-entries/8/reject');
    expect(lastWrite().body).toEqual({ version: 3, reason: 'Sai' });
    await cancelFundEntry(8, 'Nhầm', actor);
    expect(lastWrite().url).toBe('/api/v1/fund-entries/8/cancel');
    expect(lastWrite().body).toEqual({ reason: 'Nhầm' });
  });

  it('qa04 sends nothing when the signed-in account changed', async () => {
    for (const changed of [{ username: 'other', role: 'ACCOUNTANT' }, { username: actor.username, role: 'ADMIN' }]) {
      me = async () => json(changed);
      await expect(createFundEntry(1, entryBody, actor)).rejects.toBeInstanceOf(FundActorChangedError);
    }
    expect(writes()).toHaveLength(0);
  });

  it('qa05 marks only sent writes with no answer as unknown', async () => {
    writeReply = async () => {
      throw new TypeError('network');
    };
    await expect(deleteFundEntry(8, actor)).rejects.toBeInstanceOf(FundUnknownOutcomeError);
    writeReply = async () => json({ status: 500 }, 500);
    await expect(deleteFundEntry(8, actor)).rejects.toBeInstanceOf(FundUnknownOutcomeError);
    writeReply = async () => json({ status: 409, code: 'FUND_STOPPED' }, 409);
    const conflict = await deleteFundEntry(8, actor).catch((err) => err);
    expect(conflict).toBeInstanceOf(ApiHttpError);
    expect(conflict.problem.code).toBe('FUND_STOPPED');

    const before = writes().length;
    me = async () => {
      throw new TypeError('network');
    };
    const notSent = await deleteFundEntry(8, actor).catch((err) => err);
    expect(notSent).toBeInstanceOf(TypeError);
    expect(writes()).toHaveLength(before);
  });

  it('qa06 validates money, dates and names', () => {
    const fund = (patch: object) =>
      Object.keys(
        checkFundForm({ name: 'Quỹ', openingBalance: '0', startDate: '2026-12-13', ...patch }, '2026-12-13').errors ?? {},
      );
    expect(fund({})).toEqual([]);
    expect(fund({ openingBalance: HUGE })).toEqual([]);
    for (const openingBalance of ['', '-1', '1.5', '1e3', '007', ' 5', '1'.repeat(19)]) {
      expect(fund({ openingBalance })).toEqual(['openingBalance']);
    }
    expect(entryErrors({ amount: '0' })).toEqual(['amount']);
    for (const startDate of ['1999-12-31', '2026-12-14', '2026-02-30']) {
      expect(fund({ startDate })).toEqual(['startDate']);
    }
    expect(fund({ name: '😀'.repeat(100) })).toEqual([]);
    expect(fund({ name: '😀'.repeat(101) })).toEqual(['name']);
    expect(fund({ name: '  \n ' })).toEqual(['name']);
    // NBSP không bị cắt, khớp String.strip() của máy chủ (khác String.trim() của JavaScript).
    const nbsp = String.fromCharCode(0xa0);
    const padded = `${nbsp}Quỹ${nbsp}`;
    expect(checkFundForm({ name: padded, openingBalance: '0', startDate: '2026-12-13' }, '2026-12-13').body?.name)
      .toBe(padded);
  });

  it('qa07 validates entry limits, category, dates and locks', () => {
    expect(entryErrors({ category: 'a'.repeat(100) })).toEqual([]);
    expect(entryErrors({ category: 'a'.repeat(101) })).toEqual(['category']);
    expect(entryErrors({ category: '' })).toEqual(['category']);
    expect(entryErrors({ voucherNo: 'a'.repeat(50) })).toEqual([]);
    expect(entryErrors({ voucherNo: 'a'.repeat(51) })).toEqual(['voucherNo']);
    expect(entryErrors({ description: 'a'.repeat(500) })).toEqual([]);
    expect(entryErrors({ description: 'a'.repeat(501) })).toEqual(['description']);
    expect(entryErrors({ lateReason: 'a'.repeat(255) })).toEqual([]);
    expect(entryErrors({ lateReason: 'a'.repeat(256) })).toEqual(['lateReason']);
    expect(checkReason('  ').error).toBeDefined();
    expect(checkReason('a'.repeat(255)).error).toBeUndefined();
    expect(checkReason('a'.repeat(256)).error).toBeDefined();
    expect(checkEntryForm({ ...form, type: 'INCOME', category: 'x' }, rules).body).not.toHaveProperty('category');
    expect(entryErrors({ entryDate: '2026-08-31', lateReason: 'x' })).toEqual(['entryDate']);
    expect(entryErrors({ entryDate: '2026-11-30', lateReason: 'x' }, { lockedThrough: '2026-11' })).toEqual(['entryDate']);
    expect(entryErrors({}, { lockedThrough: '2026-11', originalDate: '2026-11-20' })).toEqual(['entryDate']);
    // Cả bốn ô chữ: cắt khoảng trắng kiểu Java, giữ NBSP (String.trim() sẽ làm đỏ ca này).
    const nbsp = String.fromCharCode(0xa0);
    const pad = (value: string) => `\t ${nbsp}${value}${nbsp} \n`;
    const kept = (value: string) => `${nbsp}${value}${nbsp}`;
    expect(checkReason(pad('Lý do')).reason).toBe(kept('Lý do'));
    const sent = checkEntryForm(
      { ...form, category: pad('Loại'), voucherNo: pad('PC-9'), description: pad('Mô tả'), lateReason: pad('Muộn') },
      rules,
    ).body;
    expect(sent).toMatchObject({
      category: kept('Loại'),
      voucherNo: kept('PC-9'),
      description: kept('Mô tả'),
      lateReason: kept('Muộn'),
    });
  });

  it('qa08 uses Vietnam dates, lock boundary and fund error sentences', () => {
    expect(vnDateOf('2026-12-12T18:00:00Z')).toBe('2026-12-13');
    const publication = (month: string, hiddenAt: string | null) => ({ month, publishedAt: '', hiddenAt, hiddenReason: null });
    expect(lockedThroughOf([publication('2026-09', null), publication('2026-11', '2026-12-02T01:30:00Z')])).toBe('2026-11');
    expect(lockedThroughOf([])).toBeNull();
    expect(isLocked('2026-11-30', '2026-11')).toBe(true);
    expect(isLocked('2026-12-01', '2026-11')).toBe(false);
    const expected: Record<string, string> = {
      FUND_NAME_EXISTS: 'Tên quỹ đã tồn tại.',
      LATE_REASON_REQUIRED: 'Nhập lý do ghi muộn.',
      FUND_ENTRY_BEFORE_START: 'Ngày khoản trước ngày bắt đầu quỹ.',
      FUND_MONTH_LOCKED: 'Tháng đã khóa, không thể thực hiện thao tác này.',
      FUND_ENTRY_CHANGED: 'Khoản đã được sửa sau khi bạn xem. Mở lại khoản, kiểm tra bản mới rồi xác nhận lại.',
      FUND_NOT_PENDING: 'Quỹ không còn chờ duyệt.',
      FUND_NOT_APPROVED: 'Quỹ chưa được duyệt.',
      FUND_STOPPED: 'Quỹ đã ngừng hoạt động.',
      FUND_NOT_STOPPED: 'Quỹ không ở trạng thái ngừng.',
      FUND_ENTRY_NOT_PENDING: 'Khoản không còn chờ duyệt.',
      FUND_ENTRY_NOT_APPROVED: 'Khoản không còn ở trạng thái đã duyệt.',
      FUND_NOT_FOUND: 'Không tìm thấy quỹ.',
      FUND_ENTRY_NOT_FOUND: 'Không tìm thấy khoản.',
    };
    for (const [code, sentence] of Object.entries(expected)) {
      expect(messageForError(new ApiHttpError({ status: 409, code }))).toBe(sentence);
    }
  });
});
