import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as billing from '../api/billing';
import { ApiHttpError } from '../api/client';
import { messageForError } from '../api/errors';
import * as payments from '../api/payments';
import { ApiBillingPage } from '../screens/s08/ApiBillingPage';
import { LiveCollectionTab } from '../screens/s08/LiveCollectionTab';

const state = vi.hoisted(() => ({ failure: vi.fn() }));
vi.mock('../state/AppStateContext', () => ({ useAppState: () => ({ user: { role: 'ADMIN', username: 'user' }, handleCallFailure: state.failure }) }));
vi.mock('../api/billing', () => ({ listBillingPeriods: vi.fn(), listIssuedPeriods: vi.fn(), periodPreview: vi.fn(), periodInvoices: vi.fn(), periodSubmission: vi.fn(), createPeriod: vi.fn(), missingRates: vi.fn(), updatePeriod: vi.fn(), periodAction: vi.fn() }));
vi.mock('../api/charges', () => ({ listCharges: vi.fn(async () => []), getCharge: vi.fn(), saveCharge: vi.fn(), getPeriodDetail: vi.fn() }));
vi.mock('../api/payments', async (original) => ({ ...(await original<typeof import('../api/payments')>()), listPaymentInvoices: vi.fn(), receiptHistory: vi.fn(), allocationHistory: vi.fn() }));

const page = <T,>(content: T[], totalPages = 1) => ({ content, page: 0, size: 100, totalElements: content.length, totalPages });
const period = (id: number, month: string): billing.Period => ({ id, period: month, dueDate: `${month}-20`, status: 'ISSUED', version: 1, latestRevision: 0, expired: false, editable: false, allowedActions: [], householdCount: 2, total: '2000', returnReason: null, cancelReason: null });
const NOV = period(1, '2026-11');
const OCT = period(2, '2026-10');
const row = (id: number, settled: number, total = 1000, month = '2026-11'): payments.PaymentInvoice => ({
  invoiceId: id, periodId: 1, householdId: id, householdCode: `HD-${String(id).padStart(3, '0')}`, apartmentCode: `A-${String(id).padStart(2, '0')}`, period: month, dueDate: `${month}-20`,
  total: String(total), settled: String(settled), remaining: String(total - settled), paymentStatus: settled === total ? 'PAID' : settled === 0 ? 'UNPAID' : 'PARTIALLY_PAID',
});
const httpError = (status: number) => new ApiHttpError({ status });

let data: payments.PaymentInvoice[];
const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const mount = async () => { const view = render(<LiveCollectionTab />); await tick(); return view; };
const cards = () => [...document.querySelectorAll('.bill-live-card h3')].map((h) => h.textContent);
const tile = (name: string) => within(document.querySelector('.bill-summary') as HTMLElement).getByText(name).nextElementSibling?.textContent;
const counts = () => [...document.querySelectorAll('.bill-live-strip strong')].map((s) => s.textContent);
const calls = () => vi.mocked(payments.listPaymentInvoices).mock.calls.length;
const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const move = (x: number) => act(() => { document.dispatchEvent(new MouseEvent('pointermove', { screenX: x, screenY: 1 })); });
const hide = (hidden: boolean) => act(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
});

beforeEach(() => {
  vi.useFakeTimers();
  state.failure.mockImplementation(messageForError);
  data = [row(1, 0), row(2, 400), row(3, 1000)];
  vi.mocked(billing.listIssuedPeriods).mockImplementation(async () => page([NOV, OCT]));
  vi.mocked(billing.periodInvoices).mockResolvedValue(page([{ id: 2, householdCode: 'HD-002', apartmentCode: 'A-02', dueDate: '2026-11-20', status: 'ISSUED', total: '1000', lines: [{ feeTypeCode: 'MANAGEMENT_FEE', feeTypeName: 'Phí quản lý', quantity: '70', unitPrice: '10', amount: '1000', calculationMethod: 'AREA', areaM2: '70.00' }] }]));
  vi.mocked(payments.listPaymentInvoices).mockImplementation(async () => page(data.map((r) => ({ ...r }))));
  vi.mocked(payments.receiptHistory).mockResolvedValue(page([]));
  vi.mocked(payments.allocationHistory).mockResolvedValue(page([]));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  Reflect.deleteProperty(document, 'hidden');
});

it('asks for every page with paymentStatus=ALL', async () => {
  vi.mocked(payments.listPaymentInvoices).mockImplementation(async (f) => page([row(f.page + 1, 0)], 2));
  await mount();
  expect(vi.mocked(payments.listPaymentInvoices).mock.calls.map((c) => c[0])).toEqual([0, 1].map((n) => ({ q: '', period: '2026-11', paymentStatus: 'ALL', page: n, size: 100 })));
  expect(cards()).toEqual(['A-01', 'A-02']);
});

it('filters cards and totals but never the status counts, and search leaves totals alone', async () => {
  await mount();
  expect(counts()).toEqual(['1', '1', '1']);
  const expected: [string, string[], string[]][] = [
    // Số hộ, Phải thu, Đã nộp, Còn lại
    ['ALL', ['A-01', 'A-02', 'A-03'], ['3', '3.000 đ', '1.400 đ', '1.600 đ']],
    ['UNPAID', ['A-01'], ['1', '1.000 đ', '0 đ', '1.000 đ']],
    ['PARTIALLY_PAID', ['A-02'], ['1', '1.000 đ', '400 đ', '600 đ']],
    ['PAID', ['A-03'], ['1', '1.000 đ', '1.000 đ', '0 đ']],
  ];
  for (const [value, apartments, tiles] of expected) {
    choose('Lọc theo tình trạng nộp', value);
    expect(cards()).toEqual(apartments);
    expect(['Số hộ', 'Phải thu', 'Đã nộp', 'Còn lại'].map(tile)).toEqual(tiles);
    expect(counts()).toEqual(['1', '1', '1']);
  }
  choose('Lọc theo tình trạng nộp', 'ALL');
  choose('Tìm mã hộ hoặc mã căn', 'a-02');
  expect(cards()).toEqual(['A-02']);
  expect(tile('Số hộ')).toBe('3');
  choose('Tìm mã hộ hoặc mã căn', 'zzz');
  expect(screen.getByText('Không có hộ phù hợp')).toBeInTheDocument();
});

it('refreshes every 10 seconds, keeps page and search, and announces a new payment', async () => {
  data = Array.from({ length: 12 }, (_, i) => row(i + 1, 0));
  await mount();
  choose('Tìm mã hộ hoặc mã căn', 'hd-0');
  fireEvent.click(screen.getByRole('button', { name: 'Trang 2' }));
  expect(cards()).toEqual(['A-11', 'A-12']);
  data[10] = row(11, 525);
  await tick(9_999);
  expect(calls()).toBe(1);
  await tick(1);
  expect(calls()).toBe(2);
  expect(cards()).toEqual(['A-11', 'A-12']);
  expect(screen.getByLabelText('Tìm mã hộ hoặc mã căn')).toHaveValue('hd-0');
  expect(screen.getByRole('progressbar', { name: 'Đã nộp A-11' })).toHaveAttribute('aria-valuenow', '52');
  expect(screen.getByText('A-11 vừa nộp 525 đ · Đã nộp 1 phần')).toBeInTheDocument();
  await tick(4_000);
  expect(screen.queryByText(/vừa nộp/)).not.toBeInTheDocument();
  expect(billing.periodInvoices).toHaveBeenCalledTimes(1);
});

it('does not poll while hidden or after unmount', async () => {
  const view = await mount();
  await hide(true);
  await tick(60_000);
  expect(calls()).toBe(1);
  await hide(false);
  await tick();
  expect(calls()).toBe(2);
  view.unmount();
  await tick(60_000);
  await move(5);
  expect(calls()).toBe(2);
});

it('never overlaps requests and drops a late answer from the previous period', async () => {
  let finish: (value: ReturnType<typeof page<payments.PaymentInvoice>>) => void = () => {};
  await mount();
  vi.mocked(payments.listPaymentInvoices).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await tick(10_000);
  fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
  await tick(30_000);
  expect(calls()).toBe(2);
  data = [row(7, 0, 1000, '2026-10')];
  choose('Kỳ thu', '2026-10');
  await tick();
  expect(cards()).toEqual(['A-07']);
  await act(async () => { finish(page([row(9, 1000)])); });
  expect(cards()).toEqual(['A-07']);
  expect(screen.queryByText(/vừa nộp/)).not.toBeInTheDocument();
});

it('pauses after 10 idle minutes and resumes with exactly one request', async () => {
  await mount();
  await move(1);
  await tick(600_000);
  const before = calls();
  await tick(60_000);
  expect(calls()).toBe(before);
  expect(screen.getByText(/^Đã tạm dừng cập nhật · số liệu lúc/)).toBeInTheDocument();
  await move(1); // cùng tọa độ: không tính là thao tác
  await tick();
  expect(calls()).toBe(before);
  fireEvent.pointerDown(document.body);
  fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
  await tick();
  expect(calls()).toBe(before + 1);
  expect(screen.queryByText(/Đã tạm dừng/)).not.toBeInTheDocument();
  await tick(10_000);
  expect(calls()).toBe(before + 2);
});

it('keeps old figures while offline, recovers, and stops on 401', async () => {
  await mount();
  vi.mocked(payments.listPaymentInvoices).mockRejectedValueOnce(new TypeError('offline'));
  await tick(10_000);
  expect(cards()).toHaveLength(3);
  expect(screen.getByText(/^Mất kết nối · số liệu lúc/)).toBeInTheDocument();
  expect(screen.getByText(/thử lại sau 10 giây/)).toBeInTheDocument();
  await tick(10_000);
  expect(screen.queryByText(/Mất kết nối/)).not.toBeInTheDocument();
  vi.mocked(payments.listPaymentInvoices).mockRejectedValueOnce(httpError(401));
  await tick(10_000);
  const after = calls();
  await tick(60_000);
  await move(3);
  expect(calls()).toBe(after);
  expect(state.failure).toHaveBeenLastCalledWith(expect.objectContaining({ problem: { status: 401 } }));
});

it('retries from the error panel when the first load fails', async () => {
  vi.mocked(billing.listIssuedPeriods).mockRejectedValueOnce(new TypeError('offline'));
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  await tick();
  expect(cards()).toHaveLength(3);
});

it('switches to the latest period when the viewed one is cancelled, not when a newer one appears', async () => {
  await mount();
  choose('Kỳ thu', '2026-10');
  await tick();
  vi.mocked(billing.listIssuedPeriods).mockImplementation(async () => page([period(3, '2026-12'), NOV, OCT]));
  await tick(10_000);
  expect(screen.getByLabelText('Kỳ thu')).toHaveValue('2026-10');
  vi.mocked(billing.listIssuedPeriods).mockImplementation(async () => page([NOV]));
  await tick(10_000);
  expect(screen.getByLabelText('Kỳ thu')).toHaveValue('2026-11');
});

it('shows empty states for no issued period and for a period without invoices', async () => {
  data = [];
  const view = await mount();
  expect(screen.getByText('Kỳ này chưa có hóa đơn')).toBeInTheDocument();
  view.unmount();
  vi.mocked(billing.listIssuedPeriods).mockImplementation(async () => page<billing.Period>([]));
  await mount();
  expect(screen.getByText('Chưa có kỳ thu nào được phát hành')).toBeInTheDocument();
});

it('lists receipts and credit allocations, marking the cancelled ones', async () => {
  const receipt = (receiptId: number, status: 'POSTED' | 'VOIDED'): payments.PaymentReceipt => ({ receiptId, invoiceId: 2, paidOn: '2026-11-05', amount: '300', appliedAmount: '200', creditAmount: '100', debtAfter: '600', status, recordedAt: '2026-11-05T03:00:00Z', recordedBy: 1, method: 'CASH', hasLateReason: false, voidedBy: null, voidedAt: null, hasVoidReason: false, activeAllocationCount: 0, canVoid: false });
  vi.mocked(payments.receiptHistory).mockResolvedValue(page([receipt(11, 'POSTED'), receipt(10, 'VOIDED')]));
  vi.mocked(payments.allocationHistory).mockResolvedValue(page([{ allocationId: 5, invoiceId: 2, householdId: 2, amount: '200', debtAfter: '400', status: 'REVERSED', recordedBy: 1, recordedAt: '2026-11-06T03:00:00Z', reversedBy: 1, reversedAt: '2026-11-07T03:00:00Z', hasReverseReason: true, sources: [] }]));
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Chi tiết HD-002' }));
  await tick();
  const dialog = document.querySelector('dialog') as HTMLElement;
  const line = (code: string) => within(dialog).getByText(code).closest('tr') as HTMLElement;
  expect(line('#11')).toHaveTextContent('Tiền mặt');
  expect(line('#11').querySelector('s')).toBeNull();
  expect(line('#10').querySelector('s')).toHaveTextContent('200 đ');
  expect(line('#10')).toHaveTextContent('Đã hủy');
  expect(line('#5')).toHaveTextContent('Phân bổ số dư');
  expect(line('#5')).toHaveTextContent('Đã đảo');
  expect(payments.allocationHistory).toHaveBeenCalledWith(2, { invoiceId: 2, page: 0 });
  data[1] = row(2, 600);
  await tick(10_000);
  expect(payments.receiptHistory).toHaveBeenCalledTimes(2);
  expect(dialog).toHaveTextContent('600 đ');
});

it('keeps Bản trình as the default tab and hides the tabs inside a period', async () => {
  vi.mocked(billing.listBillingPeriods).mockResolvedValue(page([NOV]));
  vi.mocked(billing.periodInvoices).mockResolvedValue(page([]));
  render(<ApiBillingPage />);
  await tick();
  expect(screen.getByRole('tab', { name: 'Bản trình' })).toHaveAttribute('aria-selected', 'true');
  expect(billing.listIssuedPeriods).not.toHaveBeenCalled();
  expect(payments.listPaymentInvoices).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('tab', { name: 'Thời gian thực' }));
  await tick();
  expect(screen.getByText('Tình trạng thu theo hộ')).toBeInTheDocument();
  expect(screen.queryByText('Danh sách kỳ thu')).not.toBeInTheDocument();
  const loads = vi.mocked(billing.listBillingPeriods).mock.calls.length;
  fireEvent.click(screen.getByRole('tab', { name: 'Bản trình' }));
  await tick();
  expect(billing.listBillingPeriods).toHaveBeenCalledTimes(loads + 1); // trạng thái kỳ có thể đã đổi trong lúc xem tab kia
  fireEvent.click(screen.getByRole('button', { name: 'Mở kỳ thu 11/2026' }));
  await tick();
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
});
