import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory } from '../api/client';
import { messageForError } from '../api/errors';
import { ApiBillingPage } from '../screens/s08/ApiBillingPage';
import { FeeRatesPage } from '../screens/accountant/FeeRatesPage';
import { FeeTypesSection } from '../screens/accountant/FeeTypesSection';
import { formatResidentQuantity } from '../screens/resident/ResidentBillingHistory';

const state = vi.hoisted(() => ({ role: 'ACCOUNTANT' }));
vi.mock('../state/AppStateContext', () => ({
  useAppState: () => ({ user: { role: state.role, username: 'user' }, mode: 'api' as const, handleCallFailure: messageForError }),
}));

const BASE = '/api/v1/billing-periods';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const page = <T,>(content: T[]) => ({ content, page: 0, size: 10, totalElements: content.length, totalPages: 1 });
const flush = () => new Promise((r) => setTimeout(r, 20));

let period: Record<string, unknown>;
let exclusions: unknown[];
let homes: unknown[];
let createError: string;
let billed: unknown[];
let putError: string;
let missingImports: unknown[];

const charge = (feeTypeId: number, code: string, name: string, excludable: boolean) => ({ feeTypeId, code, name, calculationMethod: excludable ? 'PER_HOUSEHOLD' : 'AREA', excludable, excludedCount: 0, importMode: null });
const home = (householdId: number, householdCode: string, apartmentCode: string) => ({ householdId, householdCode, apartmentCode, selected: true, reason: null, amount: null });
const CHARGES = [charge(1, 'MANAGEMENT_FEE', 'Phí quản lý', false), charge(9, 'CUSTOM_A', 'Phí vệ sinh', true), charge(5, 'ELECTRICITY_FEE', 'Tiền điện', true)];
const HOMES = [home(1, 'HD-001', 'A101'), home(2, 'HD-002', 'B202'), home(3, 'HD-003', 'C303')];

const line = (feeTypeCode: string, feeTypeName: string) => ({ feeTypeCode, feeTypeName, calculationMethod: 'AREA', quantity: '50', unit: 'M2', areaM2: '50', unitPrice: '7000', amount: '350000' });
const BILLED = [1, 2, 3].map((n) => ({ householdId: n, householdCode: `HD-00${n}`, apartmentCode: `A10${n}`, areaM2: '50', total: '350000', lines: [line('MANAGEMENT_FEE', 'Phí quản lý')] }));

const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
  const method = init.method ?? 'GET';
  if (url === '/api/v1/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 't1' });
  if (url === '/api/v1/fee-types' && method === 'GET') return json(TYPES);
  if (url === '/api/v1/fee-types') return createError ? json({ code: createError }, 409) : json({ id: 9 }, 201);
  if (url.startsWith('/api/v1/fee-rates')) return json(page([]));
  if (url.endsWith('/stop')) return json({ id: 9 });
  if (url.startsWith(`${BASE}/missing-rates?`)) return json([]);
  if (url.startsWith(`${BASE}?`)) return json(page([period]));
  if (url === `${BASE}/1` && method === 'PATCH') return json({ ...period, dueDate: '2027-01-25', version: 3 });
  if (url === `${BASE}/1`) return json({ ...period, version: 3 });
  if (url.startsWith(`${BASE}/1/preview`)) return json({ revision: null, householdCount: 3, total: '530000', version: fetchMock.mock.calls.some(([, i]) => i?.method === 'PUT') ? 3 : 2, households: page(billed), missingImports, exclusions });
  if (url.startsWith(`${BASE}/1/submissions`)) return json({ revision: 1, householdCount: 3, total: '530000', version: 2, households: page([]), exclusions });
  if (url === `${BASE}/1/imports`) return json([{ service: 'ELECTRICITY', mode: null, rowCount: 0, updatedAt: null }]);
  if (url === `${BASE}/1/charges`) return json(CHARGES);
  if (method === 'PUT' && putError) return json({ code: putError }, 409);
  if (url.startsWith(`${BASE}/1/charges/`)) return json({ version: method === 'PUT' ? 3 : 2, households: homes });
  if (url.endsWith('/submit')) return json(period);
  if (url === `${BASE}/1/cancel` && method === 'POST') return json({ ...period, status: 'CANCELLED', version: 3 });
  return json({}, 404);
});

const calls = (method: string, part: string) => fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === method && url.includes(part));
const footer = () => within(document.querySelector<HTMLElement>('dialog .dialog-footer')!).getAllByRole('button', { hidden: true });
const box = (code: string) => screen.getByRole('checkbox', { name: new RegExp(code) });
const saveList = () => fireEvent.click(screen.getByRole('button', { name: 'Lưu danh sách' }));
const putBody = () => JSON.parse(String(calls('PUT', '/charges/')[0][1]?.body));

async function openPeriod(month = '12/2026') {
  render(<ApiBillingPage />);
  fireEvent.click(await screen.findByRole('button', { name: `Mở kỳ thu ${month}` }));
}
const openCard = async (name: string) => fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name}:`) }));
async function openCharge(name: string) {
  await openPeriod();
  await openCard(name);
  await screen.findByRole('checkbox', { name: /HD-001/ });
}
const search = () => screen.getByLabelText('Tìm mã hộ hoặc mã căn');

beforeEach(() => {
  vi.setSystemTime(new Date('2026-11-30T17:00:00Z'));
  clearCsrfMemory();
  vi.stubGlobal('fetch', fetchMock);
  state.role = 'ACCOUNTANT';
  period = { id: 1, period: '2026-12', dueDate: '2026-12-31', status: 'DRAFT', version: 2, latestRevision: 0, expired: false, editable: true, allowedActions: ['PREVIEW', 'UPDATE', 'SUBMIT'], householdCount: null, total: null, returnReason: null, cancelReason: null };
  exclusions = [];
  homes = HOMES;
  createError = '';
  billed = BILLED;
  putError = '';
  missingImports = [];
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function futureDraft(allowedActions = ['PREVIEW', 'UPDATE', 'CANCEL']) {
  period = { ...period, period: '2027-01', dueDate: '2027-01-31', editable: allowedActions.includes('UPDATE'), allowedActions };
}

it('qa07 bounds new billing months at the Vietnam month boundary', async () => {
  render(<ApiBillingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  const month = screen.getByLabelText<HTMLInputElement>('Tháng thu');
  expect(month).toHaveValue('2026-12');
  expect(month).toHaveAttribute('min', '2026-12');
  expect(month).toHaveAttribute('max', '2027-12');
  fireEvent.change(month, { target: { value: '2026-11' } });
  expect(month.validity.rangeUnderflow).toBe(true);
  fireEvent.change(month, { target: { value: '2028-01' } });
  expect(month.validity.rangeOverflow).toBe(true);
  fireEvent.change(month, { target: { value: '2027-12' } });
  expect(month).toBeValid();
  await waitFor(() => expect(footer()[1]).toBeEnabled());
});

it('qa07 allows editing, CSV and preview for the future draft without submission', async () => {
  futureDraft();
  missingImports = [{ service: 'ELECTRICITY', householdCodes: ['HD-001'] }];
  await openPeriod('01/2027');
  expect(screen.getByText('Trình được từ 01/01/2027')).toBeInTheDocument();
  expect(await screen.findByText(/Còn thiếu dữ liệu import/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sửa hạn nộp' }));
  fireEvent.change(screen.getByLabelText('Hạn nộp'), { target: { value: '2027-01-25' } });
  fireEvent.click(footer()[1]);
  expect(await screen.findByText(/Hạn nộp 25\/01\/2027/)).toBeInTheDocument();
  expect(JSON.parse(String(calls('PATCH', `${BASE}/1`)[0][1]?.body))).toEqual({ version: 2, dueDate: '2027-01-25' });
  fireEvent.click(screen.getByRole('button', { name: 'Xem bản trình' }));
  expect(await screen.findByRole('heading', { name: 'Hóa đơn dự kiến' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Trình duyệt' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Hủy nháp' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
  await openCard('Phí vệ sinh');
  expect(await screen.findByRole('checkbox', { name: /HD-001/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Lưu danh sách' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Các khoản phí của kỳ' }));
  await openCard('Tiền điện');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Tải CSV' })).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Không thu kỳ này' })).toBeEnabled();
});

it('qa07 cancels the future draft with its version, reason and CSRF', async () => {
  futureDraft();
  await openPeriod('01/2027');
  fireEvent.click(screen.getByRole('button', { name: 'Hủy nháp' }));
  expect(screen.getByText(/CSV, lựa chọn “Không thu” và danh sách loại trừ hộ/)).toBeInTheDocument();
  const reason = screen.getByLabelText('Lý do');
  const confirm = footer()[1];
  expect(reason).toBeRequired();
  expect(confirm).toBeDisabled();
  fireEvent.change(reason, { target: { value: '   ' } });
  expect(confirm).toBeDisabled();
  expect(calls('POST', '/cancel')).toHaveLength(0);
  fireEvent.change(reason, { target: { value: '  Lập lại sau  ' } });
  fireEvent.click(confirm);
  expect(await screen.findByText('Đã hủy nháp kỳ 01/2027.')).toBeInTheDocument();
  const writes = calls('POST', `${BASE}/1/cancel`);
  expect(writes).toHaveLength(1);
  expect(JSON.parse(String(writes[0][1]?.body))).toEqual({ version: 2, reason: 'Lập lại sau' });
  expect(new Headers(writes[0][1]?.headers).get('X-CSRF-TOKEN')).toBe('t1');
});

it.each(['ACCOUNTANT', 'ADMIN'])('qa07 hides cancellation when the server omits CANCEL for %s', async (role) => {
  state.role = role;
  if (role === 'ADMIN') futureDraft(['PREVIEW']);
  await openPeriod(role === 'ADMIN' ? '01/2027' : '12/2026');
  expect(screen.queryByRole('button', { name: 'Hủy nháp' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Xem bản trình' }));
  await screen.findByRole('heading', { name: 'Hóa đơn dự kiến' });
  expect(screen.queryByRole('button', { name: /^Hủy (nháp|kỳ)$/ })).not.toBeInTheDocument();
});

it('qa07 keeps the cancellation reason when the session expires', async () => {
  futureDraft();
  const view = render(<ApiBillingPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Mở kỳ thu 01/2027' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hủy nháp' }));
  fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: 'Lập lại sau' } });
  fetchMock.mockImplementationOnce(async () => json({ headerName: 'X-CSRF-TOKEN', token: 't1' }))
    .mockImplementationOnce(async () => json({}, 401));
  fireEvent.click(footer()[1]);
  await waitFor(() => expect(calls('POST', `${BASE}/1/cancel`)).toHaveLength(1));
  await flush();
  view.unmount();
  render(<ApiBillingPage />);
  expect(screen.getByLabelText('Lý do')).toHaveValue('Lập lại sau');
  fireEvent.click(footer()[0]);
});

it('qa07 gives the administrator no draft editing controls on a future draft', async () => {
  state.role = 'ADMIN';
  futureDraft(['PREVIEW']);
  await openPeriod('01/2027');
  expect(screen.queryByRole('button', { name: 'Sửa hạn nộp' })).not.toBeInTheDocument();
  await openCard('Phí vệ sinh');
  expect(await screen.findAllByText(/HD-001/)).not.toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Lưu danh sách' })).not.toBeInTheDocument();
});

it('qa07 explains billing month errors in Vietnamese', () => {
  expect(messageForError(new ApiHttpError({ status: 409, code: 'BILLING_PERIOD_NOT_STARTED' })))
    .toBe('Chưa đến tháng của kỳ thu. Hãy mở lại kỳ và trình duyệt khi đến tháng.');
  expect(messageForError(new ApiHttpError({ status: 400, code: 'INVALID_PERIOD' })))
    .toContain('Chọn từ tháng hiện tại đến 12 tháng sau.');
});

const TYPES = [
  { id: 1, code: 'MANAGEMENT_FEE', name: 'Phí quản lý', calculationMethod: 'AREA' as const, unit: 'm²/tháng', custom: false, stoppedAt: null },
  { id: 9, code: 'CUSTOM_A', name: 'Phí vệ sinh', calculationMethod: 'PER_HOUSEHOLD' as const, unit: 'hộ/tháng', custom: true, stoppedAt: null },
  { id: 8, code: 'CUSTOM_B', name: 'Phí cũ', calculationMethod: 'AREA' as const, unit: 'm²/tháng', custom: true, stoppedAt: '2026-11-01T00:00:00Z' },
];

it('qa41 creates a fee type only after confirmation', async () => {
  const changed = vi.fn();
  render(<FeeTypesSection types={TYPES} canWrite version={0} onChanged={changed} onSetPrice={() => {}} />);
  const create = () => fireEvent.click(screen.getByRole('button', { name: 'Tạo loại phí' }));
  create();
  expect(screen.getByText('Loại phí mới có hiệu lực từ tháng này, kể cả kỳ tháng này chưa phát hành. Không muốn thu tháng này thì loại trừ hộ trong kỳ.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Tên loại phí'), { target: { value: 'Phí bơm nước' } });
  fireEvent.change(screen.getByLabelText('Cách tính'), { target: { value: 'PER_MEMBER' } });
  fireEvent.change(screen.getByLabelText('Đơn giá mỗi tháng'), { target: { value: '10000,5' } });
  fireEvent.click(footer()[1]);
  fireEvent.click(footer()[0]);
  await flush();
  expect(calls('POST', '/fee-types')).toHaveLength(0);
  fireEvent.click(footer()[1]);
  fireEvent.click(footer()[1]);
  await screen.findByText('Đã tạo loại phí Phí bơm nước.');
  expect(calls('POST', '/fee-types')).toHaveLength(1);
  expect(JSON.parse(String(calls('POST', '/fee-types')[0][1]?.body))).toEqual({ name: 'Phí bơm nước', calculationMethod: 'PER_MEMBER', unitPrice: '10000.5' });
  expect(changed).toHaveBeenCalledTimes(1);
  createError = 'FEE_TYPE_NAME_EXISTS';
  create();
  fireEvent.change(screen.getByLabelText('Tên loại phí'), { target: { value: 'Phí vệ sinh' } });
  fireEvent.change(screen.getByLabelText('Đơn giá mỗi tháng'), { target: { value: '1' } });
  fireEvent.click(footer()[1]);
  fireEvent.click(footer()[1]);
  expect(await screen.findByText('Tên loại phí đã được dùng.')).toBeInTheDocument();
  expect(screen.getByLabelText('Tên loại phí')).toHaveValue('Phí vệ sinh');
  expect(screen.queryByText('Đã tạo loại phí Phí vệ sinh.')).not.toBeInTheDocument();
  expect(changed).toHaveBeenCalledTimes(1);
});

it('qa42 stops only an active custom fee type, after confirmation', async () => {
  const view = render(<FeeTypesSection types={TYPES} canWrite version={0} onChanged={() => {}} onSetPrice={() => {}} />);
  expect(screen.getAllByRole('button', { name: /^Ngừng / }).map((b) => b.getAttribute('aria-label'))).toEqual(['Ngừng Phí vệ sinh']);
  const stop = () => fireEvent.click(screen.getByRole('button', { name: 'Ngừng Phí vệ sinh' }));
  stop();
  fireEvent.click(footer()[0]);
  await flush();
  expect(calls('POST', '/stop')).toHaveLength(0);
  stop();
  fireEvent.click(footer()[1]);
  await screen.findByText('Đã ngừng loại phí Phí vệ sinh.');
  expect(calls('POST', '/stop')).toHaveLength(1);
  view.unmount();
  render(<FeeTypesSection types={TYPES} canWrite={false} version={0} onChanged={() => {}} onSetPrice={() => {}} />);
  expect(screen.queryByRole('button', { name: /Ngừng|Tạo loại phí/ })).not.toBeInTheDocument();
});

it('qa42 hides stopped types from new rates and gives the administrator no controls', async () => {
  const view = render(<FeeRatesPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Thêm đơn giá' }));
  const options = [...document.querySelectorAll('#fee-type option')].map((o) => o.textContent);
  expect(options).toEqual(['Chọn loại phí', 'Phí quản lý', 'Phí vệ sinh']);
  view.unmount();
  state.role = 'ADMIN';
  render(<FeeRatesPage />);
  expect(await screen.findByRole('row', { name: /Phí cũ/ })).toHaveTextContent('Đã ngừng');
  expect(screen.queryByRole('button', { name: /Ngừng|Tạo loại phí/ })).not.toBeInTheDocument();
});

it('opens the add-rate form for a custom fee and next month', async () => {
  render(<FeeRatesPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Đặt giá sau cho Phí vệ sinh' }));
  expect(document.querySelector<HTMLSelectElement>('#fee-type')).toHaveValue('9');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).format(new Date());
  expect(document.querySelector<HTMLInputElement>('#fee-month')!.value > today).toBe(true);
});

it('qa43 lists charges and ticks every household by default', async () => {
  await openCharge('Phí vệ sinh');
  expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  screen.getAllByRole('checkbox').forEach((c) => expect(c).toBeChecked());
});

it('qa43 shows a mandatory fee as a read-only list without a write control', async () => {
  await openPeriod();
  await openCard('Phí quản lý');
  expect(await screen.findByText(/Khoản phí bắt buộc\./)).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'A101' })).toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Lưu danh sách|chọn tất cả/i })).not.toBeInTheDocument();
  expect(calls('GET', '/charges/')).toHaveLength(0);
});

it('qa44 searches by household or apartment code and keeps ticks', async () => {
  await openCharge('Phí vệ sinh');
  const search = screen.getByLabelText('Tìm mã hộ hoặc mã căn');
  fireEvent.click(box('HD-002'));
  fireEvent.change(search, { target: { value: 'hd-002' } });
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(box('HD-002')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'c303' } });
  expect(box('HD-003')).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: /HD-002/ })).not.toBeInTheDocument();
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  fireEvent.change(search, { target: { value: '' } });
  expect(box('HD-002')).not.toBeChecked();
  expect(box('HD-001')).toBeChecked();
});

it('qa45 requires a reason before saving an exclusion', async () => {
  await openCharge('Phí vệ sinh');
  fireEvent.click(box('HD-002'));
  saveList();
  await flush();
  expect(calls('PUT', '/charges/')).toHaveLength(0);
  expect(screen.getByRole('alert')).toHaveTextContent('Nhập lý do cho mọi hộ bị bỏ tick.');
  fireEvent.change(screen.getByLabelText('Lý do HD-002'), { target: { value: ' Miễn ' } });
  saveList();
  await screen.findByText('Đã lưu Phí vệ sinh.');
  expect(calls('PUT', '/charges/')).toHaveLength(1);
  expect(putBody()).toEqual({ version: 2, excluded: [{ householdId: 2, reason: 'Miễn' }], amounts: [] });
});

it('qa46 tick all and untick all only touch the filtered households', async () => {
  await openCharge('Phí vệ sinh');
  const search = screen.getByLabelText('Tìm mã hộ hoặc mã căn');
  fireEvent.change(search, { target: { value: 'HD-001' } });
  fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn tất cả' }));
  fireEvent.change(search, { target: { value: '' } });
  expect(box('HD-001')).not.toBeChecked();
  expect(box('HD-002')).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn tất cả' }));
  fireEvent.change(search, { target: { value: 'HD-003' } });
  fireEvent.click(screen.getByRole('button', { name: 'Chọn tất cả' }));
  fireEvent.change(search, { target: { value: '' } });
  expect(box('HD-003')).toBeChecked();
  expect(box('HD-001')).not.toBeChecked();
});

it('qa45 keeps households the server already excluded when saving again', async () => {
  homes = [HOMES[0], { ...HOMES[1], selected: false, reason: 'Miễn cũ' }, HOMES[2]];
  await openCharge('Phí vệ sinh');
  expect(box('HD-002')).not.toBeChecked();
  expect(screen.getByLabelText('Lý do HD-002')).toHaveValue('Miễn cũ');
  saveList();
  await screen.findByText('Đã lưu Phí vệ sinh.');
  expect(putBody().excluded).toEqual([{ householdId: 2, reason: 'Miễn cũ' }]);
});

it('qa46 fills the shared reason only into filtered, unticked households', async () => {
  await openCharge('Phí vệ sinh');
  fireEvent.click(box('HD-001'));
  fireEvent.click(box('HD-002'));
  fireEvent.change(screen.getByLabelText('Tìm mã hộ hoặc mã căn'), { target: { value: 'HD-002' } });
  fireEvent.change(screen.getByLabelText('Lý do chung'), { target: { value: 'Đi vắng' } });
  fireEvent.click(screen.getByRole('button', { name: 'Điền lý do cho hộ bỏ tick' }));
  fireEvent.change(screen.getByLabelText('Tìm mã hộ hoặc mã căn'), { target: { value: '' } });
  expect(screen.getByLabelText('Lý do HD-002')).toHaveValue('Đi vắng');
  expect(screen.getByLabelText('Lý do HD-001')).toHaveValue('');
  expect(screen.queryByLabelText('Lý do HD-003')).not.toBeInTheDocument();
});

it('qa47 fills import amounts, skips unticked households and rejects decimals', async () => {
  await openCharge('Tiền điện');
  fireEvent.change(screen.getByLabelText('Số tiền chung'), { target: { value: '150000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Điền số tiền cho hộ đang tick' }));
  fireEvent.click(box('HD-002'));
  expect(screen.queryByLabelText('Số tiền HD-002')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Lý do HD-002'), { target: { value: 'Trống' } });
  fireEvent.change(screen.getByLabelText('Số tiền HD-003'), { target: { value: '1.5' } });
  saveList();
  await flush();
  expect(calls('PUT', '/charges/')).toHaveLength(0);
  fireEvent.change(screen.getByLabelText('Số tiền HD-003'), { target: { value: '0' } });
  saveList();
  await screen.findByText('Đã lưu Tiền điện.');
  expect(putBody()).toEqual({ version: 2, excluded: [{ householdId: 2, reason: 'Trống' }], amounts: [{ householdId: 1, amount: '150000' }, { householdId: 3, amount: '0' }] });
});

it('qa46 bulk actions reach filtered households on every page', async () => {
  homes = Array.from({ length: 23 }, (_, i) => home(i + 1, `HD-${String(i + 1).padStart(3, '0')}`, `A${100 + i}`));
  await openCharge('Phí vệ sinh');
  expect(screen.getAllByRole('checkbox')).toHaveLength(10);
  fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn tất cả' }));
  fireEvent.click(screen.getByRole('button', { name: 'Trang 3' }));
  expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  screen.getAllByRole('checkbox').forEach((c) => expect(c).not.toBeChecked());
  fireEvent.change(screen.getByLabelText('Mỗi trang'), { target: { value: '20' } });
  expect(screen.getAllByRole('checkbox')).toHaveLength(20);
  fireEvent.change(screen.getByLabelText('Lọc hộ'), { target: { value: 'on' } });
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});

it('qa45 jumps to the page of the first household without a reason', async () => {
  homes = Array.from({ length: 23 }, (_, i) => home(i + 1, `HD-${String(i + 1).padStart(3, '0')}`, `A${100 + i}`));
  await openCharge('Phí vệ sinh');
  fireEvent.click(screen.getByRole('button', { name: 'Trang 2' }));
  fireEvent.click(box('HD-015'));
  fireEvent.change(search(), { target: { value: 'HD-001' } });
  saveList();
  expect(screen.getByLabelText('Lý do HD-015')).toHaveFocus();
  expect(screen.getByText('Chưa có lý do')).toBeInTheDocument();
  expect(search()).toHaveValue('');
  expect(calls('PUT', '/charges/')).toHaveLength(0);
});

it('asks before dropping unsaved ticks, from the footer, a link or a reload', async () => {
  const link = document.body.appendChild(Object.assign(document.createElement('a'), { href: '/profile', textContent: 'Hồ sơ' }));
  const followed = vi.fn((e: Event) => e.preventDefault());
  link.addEventListener('click', followed);
  await openCharge('Phí vệ sinh');
  const unload = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
  expect(unload()).toBe(false);
  fireEvent.click(box('HD-002'));
  expect(unload()).toBe(true);
  fireEvent.click(link);
  expect(followed).not.toHaveBeenCalled();
  expect(screen.getByText('Bỏ thay đổi chưa lưu?')).toBeInTheDocument();
  fireEvent.click(footer()[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
  fireEvent.click(footer()[0]);
  expect(box('HD-002')).not.toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
  fireEvent.click(footer()[1]);
  expect(screen.getByRole('heading', { name: 'Kỳ thu tháng 12/2026' })).toBeInTheDocument();
  expect(unload()).toBe(false);
  link.remove();
});

it('rereads the household list when the period changed on the server', async () => {
  await openCharge('Phí vệ sinh');
  putError = 'STALE_VERSION';
  saveList();
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  await waitFor(() => expect(calls('GET', '/1/charges/')).toHaveLength(2));
  expect(screen.queryByText('Đã lưu Phí vệ sinh.')).not.toBeInTheDocument();
});

it('qa48 reloads the period after saving and submits the new version', async () => {
  await openCharge('Phí vệ sinh');
  saveList();
  await screen.findByText('Đã lưu Phí vệ sinh.');
  await waitFor(() => expect(fetchMock.mock.calls.filter(([u]) => u === `${BASE}/1/charges`)).toHaveLength(2));
  expect(fetchMock.mock.calls.filter(([u]) => u === `${BASE}/1`)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Xem bản trình' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Trình duyệt' }));
  fireEvent.click(document.querySelector('dialog .dialog-footer button:last-child')!);
  await waitFor(() => expect(calls('POST', '/submit')).toHaveLength(1));
  expect(calls('POST', '/submit')[0][1]?.body).toBe('{"version":3}');
});

it('qa49 shows the administrator the submitted exclusions without live data or write controls', async () => {
  state.role = 'ADMIN';
  period = { ...period, status: 'PENDING_APPROVAL', latestRevision: 1, allowedActions: ['PREVIEW', 'RETURN', 'ISSUE'] };
  exclusions = [{ feeTypeCode: 'CUSTOM_A', feeTypeName: 'Phí vệ sinh', householdId: 2, householdCode: 'HD-002', apartmentCode: 'B202', reason: 'Miễn' }];
  await openPeriod();
  await openCard('Phí vệ sinh');
  expect(await screen.findByLabelText('Lý do HD-002')).toHaveValue('Miễn');
  expect(screen.getByLabelText('Lý do HD-002')).toHaveAttribute('readonly');
  screen.getAllByRole('checkbox').forEach((c) => expect(c).toBeDisabled());
  expect(screen.queryByRole('button', { name: /Lưu danh sách|chọn tất cả/i })).not.toBeInTheDocument();
  expect(calls('GET', '/charges/')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xem bản trình' }));
  expect(await screen.findByRole('row', { name: /Phí vệ sinh HD-002 B202 Miễn/ })).toBeInTheDocument();
  expect(screen.getByText('Hộ được loại trừ (1)')).toBeInTheDocument();
});

it('qa50 shows per-member lines in people, not square metres', () => {
  expect(formatResidentQuantity({ calculationMethod: 'PER_MEMBER', unit: 'MEMBER', quantity: '3.00', areaM2: null })).toBe('3 người');
});

it.each([
  ['FEE_TYPE_NAME_EXISTS', 'Tên loại phí đã được dùng.'],
  ['FEE_TYPE_NOT_CUSTOM', 'Không thể ngừng loại phí hệ thống.'],
  ['FEE_TYPE_ALREADY_STOPPED', 'Loại phí đã ngừng.'],
  ['FEE_TYPE_STOPPED', 'Loại phí đã ngừng.'],
  ['FEE_NOT_EXCLUDABLE', 'Khoản này bắt buộc, không thể bỏ hộ.'],
  ['FEE_NOT_APPLICABLE', 'Khoản phí không áp dụng cho kỳ này.'],
  ['EXCLUSION_INVALID', 'Danh sách hộ không hợp lệ. Tải lại rồi thử lại.'],
  ['REASON_REQUIRED', 'Nhập lý do, tối đa 255 ký tự, trước khi xác nhận.'],
])('qa51 maps %s', (code, text) => {
  expect(messageForError(new ApiHttpError({ status: 409, code }))).toBe(text);
});

it('keeps the fee view open while a save is still running', async () => {
  await openCharge('Phí vệ sinh');
  const real = fetchMock.getMockImplementation()!;
  let release = () => {};
  fetchMock.mockImplementation(async (url, init = {}) => {
    if (init.method === 'PUT') await new Promise<void>((r) => { release = r; });
    return real(url, init);
  });
  saveList();
  await waitFor(() => expect(calls('PUT', '/charges/')).toHaveLength(1));
  expect(screen.getByRole('button', { name: /Các khoản phí của kỳ/ })).toBeDisabled();
  release();
  await screen.findByText('Đã lưu Phí vệ sinh.');
  fetchMock.mockImplementation(real);
});

it('shows no amount, not zero, when the preview cannot be computed', async () => {
  const real = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url, init = {}) => (url.startsWith(`${BASE}/1/preview`) ? json({ code: 'FEE_RATE_UNAVAILABLE' }, 409) : real(url, init)));
  await openCharge('Phí vệ sinh');
  expect(screen.getAllByText('Chưa tính được')).toHaveLength(3);
  expect(document.body).not.toHaveTextContent('0 đ');
  fetchMock.mockImplementation(real);
});

it('labels fees of an issued period by their real rule, including one where every household is exempt', async () => {
  period = { ...period, status: 'ISSUED', latestRevision: 1, allowedActions: ['CANCEL'] };
  exclusions = [{ feeTypeCode: 'CUSTOM_A', feeTypeName: 'Phí vệ sinh', householdId: 2, householdCode: 'HD-002', apartmentCode: 'B202', reason: 'Miễn' }];
  const real = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url, init = {}) => (url.startsWith(`${BASE}/1/invoices`)
    ? json(page([{ id: 1, householdCode: 'HD-001', apartmentCode: 'A101', dueDate: '2026-12-31', status: 'ISSUED', lines: [line('MANAGEMENT_FEE', 'Phí quản lý')], total: '350000.00' }]))
    : real(url, init)));
  await openPeriod();
  expect(await screen.findByRole('button', { name: /^Phí vệ sinh:/ })).toHaveTextContent('Tự tạo');
  expect(screen.getByRole('button', { name: /^Phí quản lý:/ })).toHaveTextContent('Bắt buộc');
  expect(screen.getByRole('region', { name: 'Kỳ 12/2026' })).toHaveTextContent('350.000 đ');
  expect(document.body).not.toHaveTextContent('35.000.000');
  fireEvent.click(screen.getByRole('button', { name: 'Xem bản trình' }));
  expect(await screen.findByRole('article')).toHaveTextContent('Đã phát hành');
  fetchMock.mockImplementation(real);
});
