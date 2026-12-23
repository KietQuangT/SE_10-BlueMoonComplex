import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiBillingPage } from '../screens/s08/ApiBillingPage';
import { ApiVoluntaryPage } from '../screens/s08/ApiVoluntaryPage';
import { messageForError } from '../api/errors';
import { ApiHttpError } from '../api/client';
import * as billing from '../api/billing';
import * as voluntary from '../api/voluntary';
const state = vi.hoisted(() => ({ role: 'ADMIN', username: 'user' }));
vi.mock('../state/AppStateContext', () => ({ useAppState: () => ({ user: { role: state.role, username: state.username }, handleCallFailure: messageForError }) }));
vi.mock('../api/billing', () => ({ listBillingPeriods: vi.fn(), periodPreview: vi.fn(), periodInvoices: vi.fn(), periodSubmission: vi.fn(), createPeriod: vi.fn(), missingRates: vi.fn(), updatePeriod: vi.fn(), periodAction: vi.fn() }));
vi.mock('../api/feeImports', () => ({ listFeeImports: vi.fn(async () => []), uploadFeeImport: vi.fn(), markNotCollected: vi.fn() }));
vi.mock('../api/charges', () => ({ listCharges: vi.fn(async () => []), getCharge: vi.fn(), saveCharge: vi.fn(), getPeriodDetail: vi.fn() }));
vi.mock('../api/voluntary', () => ({ listCampaigns: vi.fn(), listContributions: vi.fn(), listDonors: vi.fn(), recordContribution: vi.fn(), saveCampaign: vi.fn(), campaignAction: vi.fn(), voidContribution: vi.fn() }));
const page = <T,>(content: T[]) => ({ content, page: 0, size: 10, totalElements: content.length, totalPages: 1 });
const mo = async () => fireEvent.click(await screen.findByRole('button', { name: 'Mở kỳ thu 11/2026' }));
const banTrinh = () => fireEvent.click(screen.getByRole('button', { name: 'Xem bản trình' }));
const chonBanTrinh = (value: string) => fireEvent.change(screen.getByLabelText('Bản trình'), { target: { value } });
const campaignOpensOn = '2000-01-01';
const campaignClosesOn = '2099-12-31';
beforeEach(() => {
  state.role = 'ADMIN'; state.username = 'user';
  vi.mocked(billing.listBillingPeriods).mockResolvedValue(page([{ id: 1, period: '2026-11', dueDate: '2026-11-30', status: 'PENDING_APPROVAL', version: 2, latestRevision: 1, expired: false, editable: false, allowedActions: ['ISSUE', 'RETURN'], householdCount: 1, total: '999999999999999999', returnReason: null, cancelReason: null }]));
  vi.mocked(billing.missingRates).mockResolvedValue([]);
  vi.mocked(billing.periodPreview).mockResolvedValue({ revision: 1, householdCount: 1, total: '999999999999999999', version: 2, households: page([]) });
  vi.mocked(voluntary.listCampaigns).mockResolvedValue(page([{ id: 3, name: 'Quỹ học tập', description: '', opensOn: campaignOpensOn, closesOn: campaignClosesOn, status: 'PUBLISHED', version: 1, totalCollected: '999999999999999999', postedCount: 1 }]));
  vi.mocked(voluntary.listContributions).mockResolvedValue(page([]));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });
it('shows the submitted amount exactly and asks for approval of the displayed revision', async () => {
  render(<ApiBillingPage />);
  await mo();
  const detail = screen.getByRole('region', { name: 'Kỳ 11/2026' });
  expect(await within(detail).findByText(/999\.999\.999\.999\.999\.999 đ/)).toBeInTheDocument();
  banTrinh();
  fireEvent.click(await screen.findByRole('button', { name: 'Phát hành' }));
  expect(document.querySelector('dialog .dialog-consequence')).toHaveTextContent('tổng 999.999.999.999.999.999 đ, bản trình số 1.');
  expect(screen.getByText('Kỳ thu tháng 11/2026 · Bản trình số 1')).toBeInTheDocument();
});
it('does not expose staff totals or donor ledger to residents', async () => {
  state.role = 'RESIDENT'; render(<ApiVoluntaryPage />);
  await screen.findByText('Quỹ học tập');
  expect(screen.queryByText(/999\.999/)).not.toBeInTheDocument();
  expect(screen.queryByText('Sổ đóng góp')).not.toBeInTheDocument();
  expect(voluntary.listContributions).not.toHaveBeenCalled();
});
it('does not offer contribution writes to administrators', async () => {
  render(<ApiVoluntaryPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Xem chi tiết' }));
  await screen.findByText('Sổ đóng góp');
  expect(screen.queryByRole('button', { name: 'Ghi đóng góp' })).not.toBeInTheDocument();
  expect(screen.getByText(/999\.999\.999\.999\.999\.999 đ/)).toBeInTheDocument();
});
it('keeps the same contribution key and amount after a lost response and retry', async () => {
  state.role = 'ACCOUNTANT';
  vi.mocked(voluntary.listDonors).mockResolvedValue(page([{ id: 8, fullName: 'Người thử', householdCode: 'H1', apartmentCode: 'A1' }]));
  vi.mocked(voluntary.recordContribution).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ id: 1, donorNameSnapshot: 'Người thử', householdCodeSnapshot: 'H1', amount: '999999999999999999', paidOn: '2026-11-08', status: 'POSTED', version: 0, voidReason: null });
  render(<ApiVoluntaryPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Xem chi tiết' }));
  fireEvent.change(screen.getByLabelText('Tìm người đóng'), { target: { value: 'Người' } });
  fireEvent.click(screen.getByRole('button', { name: 'Tìm' }));
  await screen.findByRole('option', { name: /Người thử/ });
  fireEvent.change(screen.getByLabelText('Người đóng'), { target: { value: '8' } });
  fireEvent.change(screen.getByLabelText('Số tiền (đồng)'), { target: { value: '999999999999999999' } });
  fireEvent.change(screen.getByLabelText('Ngày nhận tiền'), { target: { value: '2026-11-08' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ghi đóng góp' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Thử ghi lại' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Thử ghi lại' })).not.toBeInTheDocument());
  expect(voluntary.recordContribution).toHaveBeenCalledTimes(2);
  expect(vi.mocked(voluntary.recordContribution).mock.calls[1]).toEqual(vi.mocked(voluntary.recordContribution).mock.calls[0]);
});

it('reports changed billing inputs and does not issue a new revision automatically', async () => {
  vi.mocked(billing.periodAction).mockRejectedValueOnce(new ApiHttpError({ status: 409, code: 'BILLING_INPUT_CHANGED' }));
  render(<ApiBillingPage />);
  await mo();
  banTrinh();
  fireEvent.click(await screen.findByRole('button', { name: 'Phát hành' }));
  fireEvent.click(document.querySelector('dialog button.btn-primary')!);
  expect(await screen.findByRole('alert')).toHaveTextContent('Kế toán cần rút và trình lại');
  expect(billing.periodAction).toHaveBeenCalledTimes(1);
});
it('preserves an interrupted accountant period draft after session expiry', async () => {
  state.role = 'ACCOUNTANT';
  vi.setSystemTime(new Date('2026-11-15T03:00:00Z'));
  vi.mocked(billing.createPeriod).mockRejectedValueOnce(new ApiHttpError({ status: 401 }));
  const view = render(<ApiBillingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  fireEvent.change(screen.getByLabelText('Hạn nộp'), { target: { value: '2026-11-30' } });
  await waitFor(() => expect(document.querySelector('dialog .dialog-footer button:last-child')).toBeEnabled());
  fireEvent.click(document.querySelector('dialog .dialog-footer button:last-child')!);
  await waitFor(() => expect(document.querySelector('dialog [role="alert"]')).not.toBeNull());
  view.unmount();
  render(<ApiBillingPage />);
  expect(screen.getByLabelText('Hạn nộp')).toHaveValue('2026-11-30');
  await screen.findByRole('button', { name: 'Mở kỳ thu 11/2026' });
  fireEvent.click(document.querySelector('dialog .dialog-footer button')!);
});
it('opens the period that was just created', async () => {
  state.role = 'ACCOUNTANT';
  vi.setSystemTime(new Date('2026-12-15T03:00:00Z'));
  vi.mocked(billing.createPeriod).mockResolvedValue({ id: 2, period: '2026-12', dueDate: '2026-12-31', status: 'DRAFT', version: 0, latestRevision: 0, expired: false, editable: true, allowedActions: ['PREVIEW', 'UPDATE', 'SUBMIT'], householdCount: null, total: null, returnReason: null, cancelReason: null });
  render(<ApiBillingPage />);
  await screen.findByRole('button', { name: 'Mở kỳ thu 11/2026' });
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  fireEvent.change(screen.getByLabelText('Hạn nộp'), { target: { value: '2026-12-31' } });
  await waitFor(() => expect(document.querySelector('dialog .dialog-footer button:last-child')).toBeEnabled());
  fireEvent.click(document.querySelector('dialog .dialog-footer button:last-child')!);
  expect(await screen.findByRole('heading', { name: 'Kỳ thu tháng 12/2026' })).toBeInTheDocument();
});

it('qa07 pins the current month above a full page of future periods', async () => {
  vi.setSystemTime(new Date('2026-12-14T03:00:00Z'));
  const current = { ...(await billing.listBillingPeriods(0)).content[0], period: '2026-12', dueDate: '2026-12-31' };
  const future = Array.from({ length: 10 }, (_, index) => ({
    ...current, id: index + 2, status: 'DRAFT', period: `2027-${String(12 - index).padStart(2, '0')}`,
  }));
  vi.mocked(billing.listBillingPeriods).mockImplementation(async (_page, month) => month === '2026-12'
    ? page([current]) : { ...page(future), totalElements: 11, totalPages: 2 });
  render(<ApiBillingPage />);
  const shortcut = await screen.findByRole('button', { name: 'Mở kỳ tháng này' });
  const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
  expect(rows).toHaveLength(10);
  expect(rows[0]).toHaveTextContent('Tháng 12/2027');
  expect(rows[9]).toHaveTextContent('Tháng 03/2027');
  expect(billing.listBillingPeriods).toHaveBeenCalledWith(0, '2026-12');
  fireEvent.click(shortcut);
  expect(await screen.findByRole('heading', { name: 'Kỳ thu tháng 12/2026' })).toBeInTheDocument();
});

it('blocks period creation and lists missing fee rates', async () => {
  state.role = 'ACCOUNTANT';
  vi.mocked(billing.missingRates).mockResolvedValue([{ code: 'WASTE_FEE', name: 'Phí vệ sinh' }]);
  render(<MemoryRouter><ApiBillingPage /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  await waitFor(() => expect(document.querySelector('dialog [role="alert"]')).toHaveTextContent('Phí vệ sinh'));
  expect(document.querySelector('dialog a')).toHaveAttribute('href', '/accountant/fee-rates');
  expect(document.querySelector('dialog .dialog-footer button:last-child')).toBeDisabled();
});

it('unlocks period creation when all fee rates are available', async () => {
  state.role = 'ACCOUNTANT';
  render(<ApiBillingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  await waitFor(() => expect(document.querySelector('dialog .dialog-footer button:last-child')).toBeEnabled());
  expect(screen.queryByText(/Thiếu đơn giá áp dụng/)).not.toBeInTheDocument();
});

it('checks each changed month and ignores a response for the previous month', async () => {
  state.role = 'ACCOUNTANT';
  let resolveOld!: (rates: { code: string; name: string }[]) => void;
  const oldMonth = new Promise<{ code: string; name: string }[]>((resolve) => { resolveOld = resolve; });
  vi.mocked(billing.missingRates).mockImplementation((month) => month === '2026-10' ? oldMonth : Promise.resolve([]));
  render(<ApiBillingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  const month = screen.getByLabelText('Tháng thu');
  fireEvent.change(month, { target: { value: '2026-10' } });
  fireEvent.change(month, { target: { value: '2026-11' } });
  await waitFor(() => expect(billing.missingRates).toHaveBeenCalledWith('2026-11'));
  await waitFor(() => expect(document.querySelector('dialog .dialog-footer button:last-child')).toBeEnabled());
  act(() => resolveOld([{ code: 'WASTE_FEE', name: 'Phí vệ sinh' }]));
  expect(screen.queryByText('Phí vệ sinh')).not.toBeInTheDocument();
  expect(vi.mocked(billing.missingRates).mock.calls.map(([month]) => month)).toContain('2026-10');
});

it('leaves creation available when the rate check fails', async () => {
  state.role = 'ACCOUNTANT';
  vi.mocked(billing.missingRates).mockRejectedValue(new Error('network'));
  render(<ApiBillingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  await waitFor(() => expect(document.querySelector('dialog [role="alert"]')).toHaveTextContent('Kỳ thu vẫn có thể gửi'));
  expect(document.querySelector('dialog .dialog-footer button:last-child')).toBeEnabled();
});

it('does not call the missing-rates endpoint for administrators', async () => {
  state.role = 'ADMIN';
  render(<ApiBillingPage />);
  expect(billing.missingRates).not.toHaveBeenCalled();
});
it('reads every preview page before showing the invoices', async () => {
  vi.mocked(billing.periodPreview).mockImplementation(async (_id, n) => ({ revision: 1, householdCount: 2, total: '300', version: 2, households: { content: [{ householdId: n + 1, householdCode: `H${n + 1}`, apartmentCode: `A${n + 1}`, areaM2: '50', total: '150', lines: [] }], page: n, size: 100, totalElements: 2, totalPages: 2 } }));
  render(<ApiBillingPage />);
  await mo();
  banTrinh();
  expect(await screen.findByRole('heading', { name: 'A2' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'A1' })).toBeInTheDocument();
  expect(vi.mocked(billing.periodPreview).mock.calls).toEqual([[1, 0, 100], [1, 1, 100]]);
});
it('reports forbidden access without displaying demo data', async () => {
  vi.mocked(voluntary.listCampaigns).mockRejectedValueOnce(new ApiHttpError({ status: 403 }));
  render(<ApiVoluntaryPage />);
  expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này.')).toBeInTheDocument();
  expect(screen.queryByText('Quỹ học tập')).not.toBeInTheDocument();
});
it('clears the previous ledger while a different campaign loads', async () => {
  const first = { id: 3, name: 'Quỹ thứ nhất', description: '', opensOn: campaignOpensOn, closesOn: campaignClosesOn, status: 'PUBLISHED', version: 1, totalCollected: '100', postedCount: 1 };
  vi.mocked(voluntary.listCampaigns).mockResolvedValueOnce(page([first, { ...first, id: 4, name: 'Quỹ thứ hai' }]));
  vi.mocked(voluntary.listContributions).mockResolvedValueOnce(page([{ id: 7, donorNameSnapshot: 'Người cũ', householdCodeSnapshot: 'H1', amount: '100', paidOn: '2026-11-08', status: 'POSTED', version: 0, voidReason: null }])).mockReturnValueOnce(new Promise(() => {}));
  render(<ApiVoluntaryPage />);
  fireEvent.click((await screen.findAllByRole('button', { name: 'Xem chi tiết' }))[0]);
  await screen.findByText(/Người cũ/);
  fireEvent.click(screen.getAllByRole('button', { name: 'Xem chi tiết' })[1]);
  expect(screen.queryByText(/Người cũ/)).not.toBeInTheDocument();
});

it.each([new Error('network'), new ApiHttpError({ status: 503 })])('retains a pending contribution across navigation and another account after %s', async (failure) => {
  state.role = 'ACCOUNTANT';
  vi.mocked(voluntary.listDonors).mockResolvedValue(page([{ id: 8, fullName: 'Người thử', householdCode: 'H1', apartmentCode: 'A1' }]));
  vi.mocked(voluntary.recordContribution).mockRejectedValueOnce(failure).mockResolvedValueOnce({ id: 1, donorNameSnapshot: '', householdCodeSnapshot: '', amount: '100', paidOn: '2026-11-08', status: 'POSTED', version: 0, voidReason: null });
  const view = render(<ApiVoluntaryPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Xem chi tiết' }));
  fireEvent.change(screen.getByLabelText('Tìm người đóng'), { target: { value: 'Người' } });
  fireEvent.click(screen.getByRole('button', { name: 'Tìm' }));
  await screen.findByRole('option', { name: /Người thử/ });
  fireEvent.change(screen.getByLabelText('Người đóng'), { target: { value: '8' } });
  fireEvent.change(screen.getByLabelText('Số tiền (đồng)'), { target: { value: '100' } });
  fireEvent.change(screen.getByLabelText('Ngày nhận tiền'), { target: { value: '2026-11-08' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ghi đóng góp' }));
  await screen.findByRole('button', { name: 'Thử ghi lại' });
  view.unmount();
  state.username = 'other'; const other = render(<ApiVoluntaryPage />);
  await screen.findByText('Quỹ học tập'); expect(screen.queryByRole('button', { name: 'Thử ghi lại' })).not.toBeInTheDocument();
  other.unmount(); state.username = 'user'; render(<ApiVoluntaryPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Thử ghi lại' }));
  await waitFor(() => expect(voluntary.recordContribution).toHaveBeenCalledTimes(2));
  expect(vi.mocked(voluntary.recordContribution).mock.calls[1]).toEqual(vi.mocked(voluntary.recordContribution).mock.calls[0]);
});

it.each(['INVALID_PAID_DATE', 'CAMPAIGN_NOT_RECEIVABLE'])('unlocks input after %s', async (code) => {
  state.role = 'ACCOUNTANT';
  vi.mocked(voluntary.listDonors).mockResolvedValue(page([{ id: 8, fullName: 'Người thử', householdCode: 'H1', apartmentCode: 'A1' }]));
  vi.mocked(voluntary.recordContribution).mockRejectedValueOnce(new ApiHttpError({ status: 409, code }));
  render(<ApiVoluntaryPage />); fireEvent.click(await screen.findByRole('button', { name: 'Xem chi tiết' }));
  fireEvent.change(screen.getByLabelText('Tìm người đóng'), { target: { value: 'Người' } }); fireEvent.click(screen.getByRole('button', { name: 'Tìm' }));
  await screen.findByRole('option', { name: /Người thử/ }); fireEvent.change(screen.getByLabelText('Người đóng'), { target: { value: '8' } });
  fireEvent.change(screen.getByLabelText('Số tiền (đồng)'), { target: { value: '100' } }); fireEvent.change(screen.getByLabelText('Ngày nhận tiền'), { target: { value: '2026-11-08' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ghi đóng góp' }));
  await screen.findByRole('alert'); expect(screen.getByLabelText('Ngày nhận tiền')).toBeEnabled(); expect(screen.getByRole('button', { name: 'Xem chi tiết' })).toBeEnabled();
});

it.each(['DRAFT', 'PENDING_APPROVAL', 'ISSUED', 'CANCELLED'])('opens any submitted revision while period is %s', async (periodStatus) => {
  const p = (await billing.listBillingPeriods(0)).content[0]; vi.mocked(billing.listBillingPeriods).mockResolvedValue(page([{ ...p, status: periodStatus, latestRevision: 2 }]));
  vi.mocked(billing.periodSubmission).mockResolvedValue({ revision: 1, householdCount: 0, total: '0', version: 2, households: page([]) });
  vi.mocked(billing.periodInvoices).mockResolvedValue(page([]));
  render(<ApiBillingPage />); await mo();
  banTrinh(); chonBanTrinh('1');
  await waitFor(() => expect(billing.periodSubmission).toHaveBeenCalledWith(1, 1, 0, 100));
});

it('requires reselection after a stale version reload', async () => {
  vi.mocked(billing.periodAction).mockRejectedValueOnce(new ApiHttpError({ status: 409, code: 'STALE_VERSION' }));
  render(<ApiBillingPage />); await mo(); banTrinh(); fireEvent.click(await screen.findByRole('button', { name: 'Phát hành' }));
  fireEvent.click(document.querySelector('dialog button.btn-primary')!); await screen.findByRole('alert'); fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
  await screen.findByRole('button', { name: 'Mở kỳ thu 11/2026' });
  expect(screen.queryByRole('button', { name: 'Phát hành' })).not.toBeInTheDocument();
  await mo(); banTrinh();
  expect(await screen.findByRole('button', { name: 'Phát hành' })).toBeInTheDocument();
});

it('confirms cancellation against the issued period total while inspecting an older submission', async () => {
  const p = (await billing.listBillingPeriods(0)).content[0];
  vi.mocked(billing.listBillingPeriods).mockResolvedValue(page([{ ...p, status: 'ISSUED', latestRevision: 2, total: '530000', allowedActions: ['CANCEL'] }]));
  vi.mocked(billing.periodInvoices).mockResolvedValue(page([]));
  vi.mocked(billing.periodSubmission).mockResolvedValue({ revision: 1, householdCount: 1, total: '500000', version: 2, households: page([]) });
  render(<ApiBillingPage />);
  await mo();
  banTrinh();
  chonBanTrinh('1');
  await screen.findAllByText(/500\.000 đ/);
  fireEvent.click(screen.getByRole('button', { name: 'Hủy kỳ' }));
  expect(document.querySelector('dialog .dialog-consequence')).toHaveTextContent('tổng 530.000 đ');
  expect(billing.periodAction).not.toHaveBeenCalled();
});

it('qa07 sends the version and reason when the administrator cancels an issued period', async () => {
  const p = (await billing.listBillingPeriods(0)).content[0];
  vi.mocked(billing.listBillingPeriods).mockResolvedValue(page([{ ...p, status: 'ISSUED', allowedActions: ['CANCEL'] }]));
  vi.mocked(billing.periodInvoices).mockResolvedValue(page([]));
  vi.mocked(billing.periodSubmission).mockResolvedValue({ revision: 1, householdCount: 1, total: '500000', version: 2, households: page([]) });
  render(<ApiBillingPage />);
  await mo();
  banTrinh();
  fireEvent.click(await screen.findByRole('button', { name: 'Hủy kỳ' }));
  fireEvent.change(screen.getByLabelText('Lý do'), { target: { value: ' Nhập sai ' } });
  fireEvent.click(document.querySelector('dialog .dialog-footer button:last-child')!);
  await waitFor(() => expect(billing.periodAction).toHaveBeenCalledWith(1, 'cancel', { version: 2, reason: 'Nhập sai' }));
});

it('keeps the create form when the rate check finds the session expired', async () => {
  state.role = 'ACCOUNTANT';
  vi.setSystemTime(new Date('2026-11-15T03:00:00Z'));
  vi.mocked(billing.missingRates).mockResolvedValueOnce([]).mockRejectedValueOnce(new ApiHttpError({ status: 401 }));
  const view = render(<ApiBillingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  fireEvent.change(screen.getByLabelText('Hạn nộp'), { target: { value: '2026-12-20' } });
  fireEvent.change(screen.getByLabelText('Tháng thu'), { target: { value: '2026-12' } });
  await waitFor(() => expect(document.querySelector('dialog [role="alert"]')).not.toBeNull());
  view.unmount();
  render(<ApiBillingPage />);
  expect(screen.getByLabelText('Tháng thu')).toHaveValue('2026-12');
  expect(screen.getByLabelText('Hạn nộp')).toHaveValue('2026-12-20');
  await screen.findByRole('button', { name: 'Mở kỳ thu 11/2026' });
  fireEvent.click(document.querySelector('dialog .dialog-footer button')!);
});

it('limits the due date to the chosen billing month', async () => {
  state.role = 'ACCOUNTANT';
  vi.setSystemTime(new Date('2026-12-15T03:00:00Z'));
  render(<ApiBillingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Tạo kỳ thu' }));
  const due = screen.getByLabelText<HTMLInputElement>('Hạn nộp');
  expect(due).toHaveAttribute('min', '2026-12-01');
  expect(due).toHaveAttribute('max', '2026-12-31');
  fireEvent.change(screen.getByLabelText('Tháng thu'), { target: { value: '2027-02' } });
  expect(due).toHaveAttribute('min', '2027-02-01');
  expect(due).toHaveAttribute('max', '2027-02-28');
  fireEvent.change(due, { target: { value: '2027-03-01' } });
  expect(due.validity.rangeOverflow).toBe(true);
  await screen.findByRole('button', { name: 'Mở kỳ thu 11/2026' });
});

it('requires the current preview before submitting a draft instead of an old revision', async () => {
  state.role = 'ACCOUNTANT';
  const p = (await billing.listBillingPeriods(0)).content[0];
  vi.mocked(billing.listBillingPeriods).mockResolvedValue(page([{ ...p, status: 'DRAFT', allowedActions: ['SUBMIT'] }]));
  vi.mocked(billing.periodPreview).mockResolvedValue({ revision: null, householdCount: 1, total: '530000', version: 2, households: page([]) });
  vi.mocked(billing.periodSubmission).mockResolvedValue({ revision: 1, householdCount: 1, total: '500000', version: 2, households: page([]) });
  render(<ApiBillingPage />);
  await mo();
  banTrinh();
  await screen.findByRole('button', { name: 'Trình duyệt' });
  chonBanTrinh('1');
  await screen.findAllByText(/500\.000 đ/);
  expect(screen.queryByRole('button', { name: 'Trình duyệt' })).not.toBeInTheDocument();
  chonBanTrinh('');
  expect(await screen.findByRole('button', { name: 'Trình duyệt' })).toBeInTheDocument();
});

it.each([
  ['DRAFT', 'ACCOUNTANT', 'SUBMIT', 'Trình duyệt', 0, { revision: null, version: 3 }],
  ['PENDING_APPROVAL', 'ADMIN', 'ISSUE', 'Phát hành', 2, { revision: 1, version: 2 }],
  ['PENDING_APPROVAL', 'ADMIN', 'ISSUE', 'Phát hành', 1, { revision: 1, version: 3 }],
] as const)('hides the %s action of %s when the preview is not what the period holds (%#)', async (status, role, action, label, latestRevision, preview) => {
  state.role = role;
  const p = (await billing.listBillingPeriods(0)).content[0];
  vi.mocked(billing.listBillingPeriods).mockResolvedValue(page([{ ...p, status, latestRevision, allowedActions: [action] }]));
  vi.mocked(billing.periodPreview).mockResolvedValue({ ...preview, householdCount: 1, total: '530000', households: page([]) });
  render(<ApiBillingPage />);
  await mo();
  banTrinh();
  await screen.findByRole('heading', { name: 'Hóa đơn dự kiến' });
  expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
});
