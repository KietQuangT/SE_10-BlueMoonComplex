import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory, parseProblem } from '../api/client';
import { messageForError } from '../api/errors';
import { ApiBillingPage } from '../screens/s08/ApiBillingPage';
import { formatResidentQuantity } from '../screens/resident/ResidentBillingHistory';

const state = vi.hoisted(() => ({ role: 'ACCOUNTANT' }));
vi.mock('../state/AppStateContext', () => ({
  useAppState: () => ({ user: { role: state.role, username: 'user' }, mode: 'api', handleCallFailure: messageForError }),
}));

const BASE = '/api/v1/billing-periods';
type Reply = { status?: number; body?: unknown };
const json = ({ status = 200, body }: Reply) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const page = <T,>(content: T[]) => ({ content, page: 0, size: 10, totalElements: content.length, totalPages: 1 });

let period: Record<string, unknown>;
let preview: Reply;
let imports: unknown[];
let replies: Record<string, Reply[]>;
let tokens: string[];

const imp = (service: string, mode: string | null = null, rowCount = 0) => ({ service, mode, rowCount, updatedAt: null });
const previewBody = (missingImports: unknown[] = []) => ({ revision: null, householdCount: 2, total: '530000', version: 2, households: page([]), missingImports });

const CHARGES = (['ELECTRICITY', 'WATER', 'INTERNET'] as const).map((s, i) => ({ feeTypeId: i + 5, code: `${s}_FEE`, name: `Tiền ${['điện', 'nước', 'internet'][i]}`, calculationMethod: 'IMPORTED', excludable: true, excludedCount: 0, importMode: null }));
const NAME: Record<string, string> = { 'Điện': 'Tiền điện', 'Nước': 'Tiền nước', 'Internet': 'Tiền internet' };

const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
  const method = init.method ?? 'GET';
  if (url === '/api/v1/auth/csrf') return json({ body: { headerName: 'X-CSRF-TOKEN', token: tokens.shift() ?? 't1' } });
  if (url === '/api/v1/auth/me') return json({ body: { role: state.role, username: 'user' } });
  const queued = replies[`${method} ${url}`]?.shift();
  if (queued) return json(queued);
  if (url.startsWith(`${BASE}?`)) return json({ body: page([period]) });
  if (url.startsWith(`${BASE}/1/preview`)) return json(preview);
  if (url === `${BASE}/1/imports`) return json({ body: imports });
  if (url === `${BASE}/1/charges`) return json({ body: CHARGES });
  if (url.startsWith(`${BASE}/1/charges/`)) return json({ body: { version: 2, households: [] } });
  if (url === `${BASE}/1` && method === 'GET') return json({ body: period });
  if (method === 'PUT') return json({ body: { service: url.split('/').pop(), mode: 'IMPORTED', rowCount: 1 } });
  if (url.endsWith('/not-collected')) return json({ body: { service: 'WATER', mode: 'NOT_COLLECTED', rowCount: 0 } });
  if (url.endsWith('/submit')) return json({ body: period });
  return json({ status: 404 });
});

const calls = (method: string, part: string) => fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === method && url.includes(part));
const group = (name: string) => screen.getByRole('group', { name });
const footer = () => within(document.querySelector<HTMLElement>('dialog .dialog-footer')!).getAllByRole('button', { hidden: true });
const cancelDialog = () => fireEvent.click(footer()[0]);
// Cho request (nếu có) kịp đi trước khi khẳng định là không có.
const flush = () => new Promise((r) => setTimeout(r, 20));
const confirmDialog = () => fireEvent.click(footer()[1]);
const csv = () => new File(['household_code,period,service,amount\nH001,2026-12,ELECTRICITY,0\n'], 'dien.csv', { type: 'application/vnd.ms-excel' });

async function open(service = 'Điện') {
  render(<ApiBillingPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Mở kỳ thu 12/2026' }));
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${NAME[service]}:`) }));
  await screen.findByRole('group', { name: service });
}
const ready = (service: string) => waitFor(() => expect(within(group(service)).queryByText('Đang tải…')).not.toBeInTheDocument());
const openUpload = (service: string) => fireEvent.click(within(group(service)).getByRole('button', { name: 'Tải CSV' }));
async function pick(service: string, file = csv()) {
  await ready(service);
  openUpload(service);
  fireEvent.change(screen.getByLabelText(`Tệp CSV ${service}`), { target: { files: [file] } });
  return file;
}
const upload = () => confirmDialog();
async function failUpload(reply: Reply) {
  replies[`PUT ${BASE}/1/imports/ELECTRICITY`] = [reply];
  await open();
  await pick('Điện');
  upload();
  return screen.findByRole('alert');
}
async function openPreview() {
  render(<ApiBillingPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Mở kỳ thu 12/2026' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Xem bản trình' }));
}

beforeEach(() => {
  clearCsrfMemory();
  vi.stubGlobal('fetch', fetchMock);
  state.role = 'ACCOUNTANT';
  period = { id: 1, period: '2026-12', dueDate: '2026-12-31', status: 'DRAFT', version: 2, latestRevision: 0, expired: false, editable: true, allowedActions: ['PREVIEW', 'UPDATE', 'SUBMIT'], householdCount: null, total: null, returnReason: null, cancelReason: null };
  preview = { body: previewBody() };
  imports = [imp('ELECTRICITY'), imp('WATER'), imp('INTERNET')];
  replies = {};
  tokens = [];
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it('qa01 shows the three import states', async () => {
  imports = [imp('ELECTRICITY', 'IMPORTED', 2), imp('WATER', 'NOT_COLLECTED'), imp('INTERNET')];
  for (const [service, text] of [['Điện', 'Đã nhập 2 dòng'], ['Nước', 'Kỳ này không thu'], ['Internet', 'Chưa nhập']]) {
    await open(service);
    expect(await within(group(service)).findByText(text)).toBeInTheDocument();
    cleanup();
  }
  expect(calls('GET', '/1/imports')).toHaveLength(3);
});

it('qa02 blocks submit and lists missing households', async () => {
  preview = { body: previewBody([{ service: 'INTERNET', householdCodes: ['H001', 'H002'] }]) };
  await openPreview();
  expect(await screen.findByText('Còn thiếu dữ liệu import: Internet.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Trình duyệt' })).toBeDisabled();
  cleanup();
  await open('Internet');
  expect(await within(group('Internet')).findByText('Còn thiếu 2 hộ')).toBeInTheDocument();
  expect(within(group('Internet')).getByText('H001, H002')).toBeInTheDocument();
});

it('qa03 submits once with the version', async () => {
  await openPreview();
  const submit = await screen.findByRole('button', { name: 'Trình duyệt' });
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  confirmDialog();
  await waitFor(() => expect(calls('POST', '/1/submit')).toHaveLength(1));
  expect(calls('POST', '/1/submit')[0][1]?.body).toBe('{"version":2}');
});

it('qa04 uploads the file itself as text/csv with CSRF and reloads', async () => {
  await open();
  const file = await pick('Điện');
  upload();
  expect(await screen.findByText('Đã nhập 1 dòng Điện.')).toBeInTheDocument();
  expect(calls('PUT', '/imports/')).toHaveLength(1);
  const [url, init] = calls('PUT', '/imports/')[0];
  expect(url).toBe(`${BASE}/1/imports/ELECTRICITY`);
  expect(init?.body).toBe(file);
  expect(init?.headers).toMatchObject({ 'Content-Type': 'text/csv', 'X-CSRF-TOKEN': 't1' });
  expect(init?.credentials).toBe('include');
  await waitFor(() => expect(calls('GET', '/1/imports')).toHaveLength(2));
  await waitFor(() => expect(calls('GET', '/1/preview')).toHaveLength(2));
});

it('qa05 asks before replacing imported data', async () => {
  imports = [imp('ELECTRICITY', 'IMPORTED', 2), imp('WATER'), imp('INTERNET')];
  await open();
  await pick('Điện');
  expect(screen.getByText(/Tệp mới thay toàn bộ số tiền/)).toBeInTheDocument();
  cancelDialog();
  await flush();
  expect(calls('PUT', '/imports/')).toHaveLength(0);
  await pick('Điện');
  upload();
  await waitFor(() => expect(calls('PUT', '/imports/')).toHaveLength(1));
  await screen.findByText('Đã nhập 1 dòng Điện.');
});

it('qa06 asks before marking a service as not collected', async () => {
  await open('Nước');
  await within(group('Nước')).findByText('Chưa nhập');
  const skip = () => fireEvent.click(within(group('Nước')).getByRole('button', { name: 'Không thu kỳ này' }));
  skip();
  cancelDialog();
  await flush();
  expect(calls('POST', 'not-collected')).toHaveLength(0);
  skip();
  confirmDialog();
  expect(await screen.findByText('Đã đánh dấu Nước không thu kỳ này.')).toBeInTheDocument();
  expect(calls('POST', 'not-collected')).toHaveLength(1);
  expect(calls('POST', 'not-collected')[0][0]).toBe(`${BASE}/1/imports/WATER/not-collected`);
  expect(calls('POST', 'not-collected')[0][1]?.body).toBeUndefined();
  await waitFor(() => expect(calls('GET', '/1/imports')).toHaveLength(2));
  await waitFor(() => expect(calls('GET', '/1/preview')).toHaveLength(2));
});

it('qa07 shows line errors without cell content', async () => {
  const alert = await failUpload({ status: 400, body: { code: 'IMPORT_INVALID', errors: [{ line: 3, code: 'INVALID_AMOUNT', value: 'SECRET-CELL' }, { line: 5, code: 'HOUSEHOLD_NOT_ACTIVE' }] } });
  expect(alert).toHaveTextContent('Dòng 3: Số tiền phải là số nguyên từ 0 đến 9999999999');
  expect(alert).toHaveTextContent('Dòng 5: Hộ không còn hoạt động');
  expect(document.body).not.toHaveTextContent('SECRET-CELL');
  expect(screen.queryByText(/Đã nhập 1 dòng/)).not.toBeInTheDocument();
  expect(calls('GET', '/1/preview')).toHaveLength(1);
});

it('qa08 explains an unreadable file', async () => {
  const alert = await failUpload({ status: 400, body: { code: 'IMPORT_INVALID', errors: [] } });
  expect(alert).toHaveTextContent('Tệp không đọc được. Kiểm tra UTF-8, dòng tiêu đề household_code,period,service,amount và có ít nhất một dòng dữ liệu.');
});

it('qa09 explains an oversized file', async () => {
  const alert = await failUpload({ status: 400, body: { code: 'IMPORT_TOO_LARGE' } });
  expect(alert).toHaveTextContent('Tệp quá lớn: tối đa 2 MB và 5.000 dòng.');
});

it.each([
  ['IMPORT_INCOMPLETE', 'Còn thiếu dữ liệu điện, nước hoặc internet. Nhập đủ hoặc đánh dấu không thu rồi trình lại.'],
  ['FEE_RATE_UNAVAILABLE', 'Thiếu đơn giá áp dụng cho kỳ này. Kiểm tra màn Đơn giá.'],
  ['BILLING_PERIOD_EXPIRED', 'Kỳ thu đã hết tháng, không thể thay đổi.'],
  ['INVALID_STATE', 'Trạng thái đã thay đổi. Tải lại rồi kiểm tra.'],
  ['NO_ACTIVE_HOUSEHOLDS', 'Không có hộ đang hoạt động để lập kỳ thu.'],
])('qa10 maps %s', (code, text) => {
  expect(messageForError(new ApiHttpError({ status: 409, code }))).toBe(text);
});

it('qa11 keeps submit blocked after the server reports missing imports', async () => {
  replies[`POST ${BASE}/1/submit`] = [{ status: 409, body: { code: 'IMPORT_INCOMPLETE' } }];
  await openPreview();
  fireEvent.click(await screen.findByRole('button', { name: 'Trình duyệt' }));
  preview = { body: previewBody([{ service: 'INTERNET', householdCodes: ['H001'] }]) };
  confirmDialog();
  expect(await screen.findByRole('alert')).toHaveTextContent('Còn thiếu dữ liệu điện, nước hoặc internet.');
  fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
  await screen.findByText('Còn thiếu dữ liệu import: Internet.');
  expect(screen.getByRole('button', { name: 'Trình duyệt' })).toBeDisabled();
  expect(calls('POST', '/1/submit')).toHaveLength(1);
});

async function expectReadOnly() {
  await open();
  await within(group('Điện')).findByText('Chưa nhập');
  expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['Điện']);
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Tải CSV' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Không thu kỳ này' })).not.toBeInTheDocument();
  expect(calls('PUT', '/')).toHaveLength(0);
  expect(calls('POST', '/')).toHaveLength(0);
}

it('qa12 is read-only for the administrator', async () => {
  state.role = 'ADMIN';
  period = { ...period, status: 'PENDING_APPROVAL', allowedActions: ['PREVIEW', 'RETURN', 'ISSUE'] };
  await expectReadOnly();
});

it('qa13 is read-only for an expired period', async () => {
  period = { ...period, expired: true, allowedActions: ['PREVIEW'] };
  await expectReadOnly();
});

it('qa14 warns before re-importing a pending period', async () => {
  period = { ...period, status: 'PENDING_APPROVAL', allowedActions: ['PREVIEW', 'WITHDRAW'] };
  await open();
  expect(within(group('Điện')).getByRole('button', { name: 'Tải CSV' })).toBeInTheDocument();
  expect(screen.getByText('Nhập lại khi đang chờ duyệt sẽ chặn phát hành; cần rút và trình lại.')).toBeInTheDocument();
});

it('qa15 still allows import when the preview has no fee rate', async () => {
  preview = { status: 409, body: { code: 'FEE_RATE_UNAVAILABLE' } };
  await open('Internet');
  expect(await screen.findByRole('alert')).toHaveTextContent('Thiếu đơn giá áp dụng cho kỳ này.');
  await ready('Internet');
  expect(within(group('Internet')).getByRole('button', { name: 'Tải CSV' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Trình duyệt' })).not.toBeInTheDocument();
});

it('qa16 labels the CSV input and writes nothing without a file', async () => {
  for (const name of ['Điện', 'Nước', 'Internet']) {
    await open(name);
    await ready(name);
    openUpload(name);
    expect(screen.getByLabelText(`Tệp CSV ${name}`)).toHaveAttribute('accept', '.csv,text/csv');
    confirmDialog();
    expect(await screen.findByText('Chọn tệp CSV.')).toBeInTheDocument();
    cleanup();
  }
  expect(calls('PUT', '/imports/')).toHaveLength(0);
});

it('qa17 retries a rejected CSRF token with the same file', async () => {
  tokens = ['t1', 't2'];
  replies[`PUT ${BASE}/1/imports/ELECTRICITY`] = [{ status: 403 }];
  await open();
  const file = await pick('Điện');
  upload();
  await screen.findByText('Đã nhập 1 dòng Điện.');
  const puts = calls('PUT', '/imports/');
  expect(puts).toHaveLength(2);
  expect(puts[0][1]?.body).toBe(file);
  expect(puts[1][1]?.body).toBe(file);
  expect(puts[1][1]?.headers).toMatchObject({ 'X-CSRF-TOKEN': 't2' });
});

it('qa20 shows vehicle and imported fees in their own units', () => {
  expect(formatResidentQuantity({ calculationMethod: 'IMPORTED', unit: 'MONTH', quantity: '1.00', areaM2: null })).toBe('1 tháng');
  expect(formatResidentQuantity({ calculationMethod: 'PER_VEHICLE', unit: 'VEHICLE', quantity: '2.00', areaM2: null })).toBe('2 xe');
  expect(formatResidentQuantity({ calculationMethod: 'AREA', unit: 'M2', quantity: '50.00', areaM2: '50.00' })).toBe('50.00 m²');
});

it('does not write before the import state is known, and lets the user retry', async () => {
  replies[`GET ${BASE}/1/imports`] = [{ status: 500 }];
  await open();
  const retry = await screen.findByRole('button', { name: 'Tải lại trạng thái import' });
  expect(within(group('Điện')).getByRole('button', { name: 'Tải CSV' })).toBeDisabled();
  expect(within(group('Điện')).getByRole('button', { name: 'Không thu kỳ này' })).toBeDisabled();
  expect(within(group('Điện')).getByText('Chưa tải được trạng thái')).toBeInTheDocument();
  fireEvent.click(retry);
  await within(group('Điện')).findByText('Chưa nhập');
  expect(within(group('Điện')).getByRole('button', { name: 'Tải CSV' })).toBeEnabled();
});

it('forgets the chosen file after it was sent', async () => {
  await open();
  await pick('Điện');
  upload();
  await screen.findByText('Đã nhập 1 dòng Điện.');
  await ready('Điện');
  openUpload('Điện');
  confirmDialog();
  expect(await screen.findByText('Chọn tệp CSV.')).toBeInTheDocument();
  expect(calls('PUT', '/imports/')).toHaveLength(1);
});

it('translates every line code and keeps only line and code', async () => {
  const codes = ['COLUMN_COUNT', 'FORMULA', 'UNKNOWN_HOUSEHOLD', 'DUPLICATE_HOUSEHOLD', 'PERIOD_MISMATCH', 'SERVICE_MISMATCH'];
  const alert = await failUpload({ status: 400, body: { code: 'IMPORT_INVALID', errors: codes.map((code, i) => ({ line: i + 2, code })) } });
  ['Sai số cột hoặc có dấu nháy', 'Ô bắt đầu bằng ký tự công thức', 'Không tìm thấy mã hộ', 'Hộ bị lặp', 'Kỳ không khớp kỳ thu', 'Dịch vụ không khớp ô tải lên']
    .forEach((text, i) => expect(alert).toHaveTextContent(`Dòng ${i + 2}: ${text}`));
  const problem = await parseProblem(json({ status: 400, body: { errors: [{ line: 3, code: 'FORMULA', value: 'SECRET-CELL' }] } }));
  expect(problem.errors).toEqual([{ line: 3, code: 'FORMULA' }]);
});

it('locks writing again when the state reload after a write fails', async () => {
  await open();
  await pick('Điện');
  replies[`GET ${BASE}/1/imports`] = [{ status: 500 }];
  upload();
  await screen.findByRole('button', { name: 'Tải lại trạng thái import' });
  expect(within(group('Điện')).getByRole('button', { name: 'Tải CSV' })).toBeDisabled();
  expect(calls('PUT', '/imports/')).toHaveLength(1);
});

it('tells the accountant how to undo a mistaken "not collected"', async () => {
  imports = [imp('ELECTRICITY'), imp('WATER', 'NOT_COLLECTED'), imp('INTERNET')];
  const hint = 'Bấm nhầm? Tải lại tệp CSV để bỏ đánh dấu.';
  await open('Điện');
  await ready('Điện');
  expect(within(group('Điện')).queryByText(hint)).not.toBeInTheDocument();
  fireEvent.click(within(group('Điện')).getByRole('button', { name: 'Không thu kỳ này' }));
  expect(screen.getByText(/không khôi phục được\. Muốn thu lại thì tải lại tệp CSV\./)).toBeInTheDocument();
  cancelDialog();
  cleanup();
  await open('Nước');
  expect(await within(group('Nước')).findByText(hint)).toBeInTheDocument();
  await pick('Nước');
  upload();
  await flush();
  expect(calls('PUT', '/imports/WATER')).toHaveLength(1);
});
