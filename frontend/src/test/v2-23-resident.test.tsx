import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiHttpError } from '../api/client';
import * as residentApi from '../api/residentBilling';
import * as prApi from '../api/paymentRequests';
import { ApiInvoicesPage } from '../screens/resident/ApiInvoicesPage';
import { ApiInvoiceDetailPage } from '../screens/resident/ApiInvoiceDetailPage';
import { ResidentPaymentQrPage } from '../screens/paymentRequests/ResidentPaymentQrPage';
import { ResidentMockWalletPage } from '../screens/paymentRequests/ResidentMockWalletPage';

const appState = vi.hoisted(() => ({
  username: 'resident10',
  householdId: 10,
  handleCallFailure: vi.fn((err: unknown) =>
    err instanceof Error ? err.message : 'Lỗi máy chủ',
  ),
}));

vi.mock('../state/AppStateContext', () => ({
  useAppState: () => ({
    mode: 'api',
    user: {
      role: 'RESIDENT',
      username: appState.username,
      householdId: appState.householdId,
      fullName: 'Cư dân 10',
      mustChangePassword: false,
    },
    handleCallFailure: appState.handleCallFailure,
  }),
}));

const futureIso = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
const pastIso = new Date(Date.now() - 3600 * 1000).toISOString();

const activeRequest: prApi.ResidentPaymentRequest = {
  requestId: 1024,
  status: 'PENDING',
  amount: '456789',
  householdCode: 'HD-010',
  accountNumber: 'MOPHONG-000000',
  qrPayload: JSON.stringify({
    mode: 'MÔ PHỎNG',
    account: 'MOPHONG-000000',
    amount: '456789',
    householdCode: 'HD-010',
    requestId: 1024,
  }),
  notice: 'MÔ PHỎNG',
  stale: false,
  createdAt: '2026-12-10T01:00:00Z',
  expiresAt: futureIso,
  items: [
    { invoiceId: 101, period: '2026-11', amount: '400000' },
    { invoiceId: 102, period: '2026-12', amount: '56789' },
  ],
};

const emptyPage = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 };

describe('V2-23 Resident payment flow, QR, and Mock Wallet', () => {
  beforeEach(() => {
    sessionStorage.clear();
    appState.username = 'resident10';
    appState.householdId = 10;
    appState.handleCallFailure.mockClear();

    vi.spyOn(residentApi, 'fetchResidentInvoices').mockResolvedValue(emptyPage);
    vi.spyOn(residentApi, 'fetchResidentReceipts').mockResolvedValue(emptyPage);
    vi.spyOn(residentApi, 'fetchResidentCreditAllocations').mockResolvedValue(emptyPage);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('creates an all-debt payment request in 2 taps, reconciles with GET /current, and opens QR page', async () => {
    vi.spyOn(residentApi, 'fetchResidentBillingSummary').mockResolvedValue({
      totalOutstanding: '456789',
      outstandingInvoiceCount: 2,
      nearestDueDate: '2026-12-25',
      nearestDuePeriod: '2026-12',
      creditBalance: '0',
    });
    const fetchCurrentSpy = vi
      .spyOn(prApi, 'fetchCurrentPaymentRequest')
      .mockRejectedValueOnce(new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }))
      .mockResolvedValue(activeRequest);
    const sendSpy = vi
      .spyOn(prApi, 'sendPendingResidentCommand')
      .mockResolvedValueOnce(activeRequest);

    render(
      <MemoryRouter initialEntries={['/resident/invoices']}>
        <Routes>
          <Route path="/resident/invoices" element={<ApiInvoicesPage />} />
          <Route path="/resident/payment-request" element={<ResidentPaymentQrPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const payBtn = await screen.findByRole('button', { name: /Thanh toán tổng nợ/i });
    fireEvent.click(payBtn);

    expect(await screen.findByText('Tạo yêu cầu thanh toán')).toBeInTheDocument();
    const confirmBtn = document.querySelector('dialog button.btn-primary') as HTMLButtonElement;
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledTimes(1);
    });
    const sentCommand = sendSpy.mock.calls[0][0];
    expect(sentCommand.url).toBe('/api/v1/resident/payment-requests');
    expect('amount' in sentCommand.body).toBe(false);
    expect('invoiceId' in sentCommand.body).toBe(false);

    expect(
      await screen.findByText('Quét QR không ghi nhận thanh toán. Không chuyển tiền thật.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Chờ kế toán xác nhận')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Mã QR mô phỏng/i })).toBeInTheDocument();
    expect(fetchCurrentSpy).toHaveBeenCalledTimes(3);
  });

  it('blocks QR creation when household has credit balance or zero debt', async () => {
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockRejectedValue(
      new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }),
    );
    vi.spyOn(residentApi, 'fetchResidentBillingSummary').mockResolvedValueOnce({
      totalOutstanding: '300000',
      outstandingInvoiceCount: 1,
      nearestDueDate: '2026-12-25',
      nearestDuePeriod: '2026-12',
      creditBalance: '50000',
    });

    const view = render(
      <MemoryRouter initialEntries={['/resident/invoices']}>
        <ApiInvoicesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Hộ đang có số dư nộp thừa')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thanh toán tổng nợ/i })).not.toBeInTheDocument();

    view.unmount();
    vi.spyOn(residentApi, 'fetchResidentBillingSummary').mockResolvedValueOnce({
      totalOutstanding: '0',
      outstandingInvoiceCount: 0,
      nearestDueDate: null,
      nearestDuePeriod: null,
      creditBalance: '0',
    });

    render(
      <MemoryRouter initialEntries={['/resident/invoices']}>
        <ApiInvoicesPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Không còn công nợ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thanh toán tổng nợ/i })).not.toBeInTheDocument();
  });

  it('shows replacement warning inside create dialog and does not resurrect stale replay when GET /current returns 404', async () => {
    vi.spyOn(residentApi, 'fetchResidentBillingSummary').mockResolvedValue({
      totalOutstanding: '456789',
      outstandingInvoiceCount: 2,
      nearestDueDate: '2026-12-25',
      nearestDuePeriod: '2026-12',
      creditBalance: '0',
    });
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest')
      .mockResolvedValueOnce(activeRequest)
      .mockRejectedValue(new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }));
    vi.spyOn(prApi, 'sendPendingResidentCommand').mockResolvedValueOnce(activeRequest);

    render(
      <MemoryRouter initialEntries={['/resident/invoices']}>
        <Routes>
          <Route path="/resident/invoices" element={<ApiInvoicesPage />} />
          <Route path="/resident/payment-request" element={<div>QR PAGE</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('link', { name: 'Xem yêu cầu đang chờ' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thanh toán tổng nợ/i }));
    expect(await screen.findByText('Yêu cầu đang chờ sẽ bị hủy')).toBeInTheDocument();

    fireEvent.click(document.querySelector('dialog button.btn-primary') as HTMLButtonElement);

    expect(
      await screen.findByText(/Yêu cầu thanh toán không còn hiệu lực trên máy chủ/i),
    ).toBeInTheDocument();
    expect(screen.queryByText('QR PAGE')).not.toBeInTheDocument();
  });

  it('supports single-invoice payment from ApiInvoiceDetailPage and retries uncertain command with same UUID', async () => {
    vi.spyOn(residentApi, 'fetchResidentInvoiceDetail').mockResolvedValue({
      invoiceId: 42,
      period: '2026-12',
      householdCode: 'HD-010',
      apartmentCode: 'A1001',
      dueDate: '2026-12-25',
      issuedAt: '2026-12-01T08:00:00Z',
      cancelledAt: null,
      invoiceStatus: 'ISSUED',
      paymentStatus: 'UNPAID',
      total: '500000',
      settled: '0',
      remaining: '500000',
      lines: [],
    });
    vi.spyOn(residentApi, 'fetchResidentBillingSummary').mockResolvedValue({
      totalOutstanding: '500000',
      outstandingInvoiceCount: 1,
      nearestDueDate: '2026-12-25',
      nearestDuePeriod: '2026-12',
      creditBalance: '0',
    });
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest')
      .mockRejectedValueOnce(new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }))
      .mockResolvedValue(activeRequest);
    const sendSpy = vi
      .spyOn(prApi, 'sendPendingResidentCommand')
      .mockRejectedValueOnce(new Error('network timeout'))
      .mockResolvedValueOnce(activeRequest);

    render(
      <MemoryRouter initialEntries={['/resident/invoices/42']}>
        <Routes>
          <Route path="/resident/invoices/:id" element={<ApiInvoiceDetailPage />} />
          <Route path="/resident/payment-request" element={<div>OPENED QR</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const btn = await screen.findByRole('button', { name: /Thanh toán hóa đơn này/i });
    fireEvent.click(btn);
    fireEvent.click(document.querySelector('dialog button.btn-primary') as HTMLButtonElement);

    const retryBtn = await screen.findByRole('button', { name: 'Thử gửi lại' });
    fireEvent.click(retryBtn);

    expect(await screen.findByText('OPENED QR')).toBeInTheDocument();
    expect(sendSpy).toHaveBeenCalledTimes(2);
    expect(sendSpy.mock.calls[1][0]).toEqual(sendSpy.mock.calls[0][0]);
    expect(sendSpy.mock.calls[0][0].body.invoiceId).toBe(42);
  });

  it('removes QR and disables wallet when request is stale, and handles D44 missing state & cancellation', async () => {
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockResolvedValueOnce({
      ...activeRequest,
      stale: true,
      qrPayload: undefined,
    });

    const view = render(
      <MemoryRouter initialEntries={['/resident/payment-request']}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Số tiền phải đóng đã thay đổi')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Mã QR mô phỏng/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Xem ví mô phỏng/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hủy yêu cầu' })).toBeInTheDocument();
    view.unmount();

    // Locally expired hides QR
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockResolvedValueOnce({
      ...activeRequest,
      expiresAt: pastIso,
    });
    const expiredView = render(
      <MemoryRouter initialEntries={['/resident/payment-request']}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Yêu cầu có thể đã hết hạn')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Mã QR mô phỏng/i })).not.toBeInTheDocument();
    expiredView.unmount();

    // Missing (D44)
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockRejectedValueOnce(
      new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }),
    );
    const missingView = render(
      <MemoryRouter initialEntries={['/resident/payment-request']}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Không còn yêu cầu đang chờ.')).toBeInTheDocument();
    expect(
      screen.getByText(/Yêu cầu có thể đã được xử lý, bị hủy hoặc hết hạn/i),
    ).toBeInTheDocument();
    missingView.unmount();

    // Cancel and reconcile (shows replacement if another household member created one)
    const replacement = { ...activeRequest, requestId: 2050, amount: '300000' };
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest')
      .mockResolvedValueOnce(activeRequest)
      .mockResolvedValueOnce(replacement);
    vi.spyOn(prApi, 'sendPendingResidentCommand').mockResolvedValueOnce({
      ...activeRequest,
      status: 'CANCELLED',
      qrPayload: undefined,
    });

    render(
      <MemoryRouter initialEntries={['/resident/payment-request']}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy yêu cầu' }));
    fireEvent.click(document.querySelector('dialog button.btn-danger') as HTMLButtonElement);

    expect(await screen.findByText(/yêu cầu mới #2050/i)).toBeInTheDocument();
    expect(screen.getAllByText('300.000 đ').length).toBeGreaterThan(0);
  });

  it('renders read-only mock wallet from live API with zero mutation controls and hides stale/missing requests', async () => {
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockResolvedValueOnce(activeRequest);
    const view = render(
      <MemoryRouter initialEntries={['/resident/payment-wallet']}>
        <ResidentMockWalletPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('MOPHONG-000000')).toBeInTheDocument();
    expect(screen.getByText('456.789 đ')).toBeInTheDocument();
    expect(screen.getByText('Không có giao dịch tài chính')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Chuyển tiền|Thanh toán|Nạp tiền/i })).not.toBeInTheDocument();
    view.unmount();

    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockResolvedValueOnce({
      ...activeRequest,
      stale: true,
      qrPayload: undefined,
    });
    render(
      <MemoryRouter initialEntries={['/resident/payment-wallet']}>
        <ResidentMockWalletPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Không có yêu cầu khả dụng')).toBeInTheDocument();
  });
});
