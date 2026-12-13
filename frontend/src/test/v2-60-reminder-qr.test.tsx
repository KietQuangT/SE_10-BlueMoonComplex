import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiHttpError } from '../api/client';
import * as notifApi from '../api/notifications';
import * as prApi from '../api/paymentRequests';
import * as billingApi from '../api/residentBilling';
import { messageForError } from '../api/errors';
import { ResidentNotificationsPage } from '../screens/notifications/ResidentNotificationsPage';
import { ResidentPaymentQrPage } from '../screens/paymentRequests/ResidentPaymentQrPage';

const appState = vi.hoisted(() => ({
  username: 'cudan01',
  householdId: 1,
  handleCallFailure: vi.fn((err: unknown) => messageForError(err)),
}));

vi.mock('../state/AppStateContext', () => ({
  useAppState: () => ({
    mode: 'api',
    user: {
      role: 'RESIDENT',
      username: appState.username,
      householdId: appState.householdId,
      fullName: 'Cư dân 01',
      mustChangePassword: false,
    },
    handleCallFailure: appState.handleCallFailure,
  }),
}));

const futureIso = new Date(Date.now() + 18 * 3600 * 1000).toISOString();
const pastIso = new Date(Date.now() - 2 * 3600 * 1000).toISOString();

const makePaymentRequest = (overrides: Partial<prApi.ResidentPaymentRequest> = {}): prApi.ResidentPaymentRequest => ({
  requestId: 3001,
  status: 'PENDING',
  amount: '950000',
  householdCode: 'HD-001',
  accountNumber: 'MOPHONG-000000',
  qrPayload: JSON.stringify({
    mode: 'MÔ PHỎNG',
    account: 'MOPHONG-000000',
    amount: '950000',
    householdCode: 'HD-001',
    requestId: 3001,
  }),
  notice: 'MÔ PHỎNG',
  stale: false,
  createdAt: '2026-12-12T01:00:00Z',
  expiresAt: futureIso,
  items: [
    { invoiceId: 11, period: '2026-11', amount: '450000' },
    { invoiceId: 12, period: '2026-12', amount: '500000' },
  ],
  ...overrides,
});

const activeDialog = () =>
  document.querySelector('dialog .dialog-body')!.closest('dialog') as HTMLElement;

describe('V2-31 Debt Reminders & V2-23 Payment Integration', () => {
  beforeEach(() => {
    sessionStorage.clear();
    appState.username = 'cudan01';
    appState.householdId = 1;
    appState.handleCallFailure.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('keeps reminder details visible under a heading and offers QR only for eligible current reminders', async () => {
    const fetchSpy = vi
      .spyOn(notifApi, 'fetchResidentNotifications')
      .mockImplementation(async ({ archived }) => {
        if (!archived) {
          return {
            content: [
              {
                id: 101,
                title: 'Nhắc nợ phí',
                body: 'Thông báo thủ công trùng tiêu đề nhưng reminder=null.',
                urgent: false,
                createdAt: '2026-12-12T09:00:00Z',
                archived: false,
                reminder: null,
              },
              {
                id: 102,
                title: 'Nhắc nợ phí',
                body: 'Còn nợ 1.285.000 VND, trong đó quá hạn 500.000 VND. Hạn nộp sớm nhất: 25/11/2026.',
                urgent: true,
                createdAt: '2026-12-12T08:00:00Z',
                archived: false,
                reminder: {
                  debtAmount: '1285000',
                  creditAmount: '0',
                  dueDate: '2026-11-25',
                  qrAvailable: true,
                },
              },
              {
                id: 103,
                title: 'Nhắc nợ phí',
                body: 'Còn nợ 724.000 VND. Số dư nộp thừa: 150.000 VND. Liên hệ kế toán để bù trừ.',
                urgent: true,
                createdAt: '2026-12-11T08:00:00Z',
                archived: false,
                reminder: {
                  debtAmount: '724000',
                  creditAmount: '150000',
                  dueDate: '2026-11-20',
                  qrAvailable: false,
                },
              },
            ],
            page: 0,
            size: 20,
            totalElements: 3,
            totalPages: 1,
          };
        }
        return {
          content: [
            {
              id: 90,
              title: 'Nhắc nợ phí',
              body: 'Còn nợ 650.000 VND. Hạn nộp sớm nhất: 05/11/2026.',
              urgent: true,
              createdAt: '2026-11-10T01:00:00Z',
              archived: true,
              reminder: {
                debtAmount: '650000',
                creditAmount: '0',
                dueDate: '2026-11-05',
                qrAvailable: true, // historical snapshot flag remains true, must still hide QR CTA!
              },
            },
          ],
          page: 0,
          size: 20,
          totalElements: 1,
          totalPages: 1,
        };
      });

    render(
      <MemoryRouter initialEntries={['/resident/notifications']}>
        <ResidentNotificationsPage />
      </MemoryRouter>,
    );

    const activeReminder = within((await screen.findByText('1.285.000 đ')).closest('article')!);
    expect(activeReminder.getByRole('heading', { name: 'Nhắc nợ phí' })).toBeInTheDocument();
    expect(activeReminder.queryByRole('button', { name: 'Nhắc nợ phí' })).not.toBeInTheDocument();
    expect(activeReminder.getByText(/Còn nợ 1\.285\.000 VND/)).toBeVisible();
    expect(activeReminder.getByRole('button', { name: 'Thanh toán bằng QR' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Nhắc nợ phí' })).toHaveAttribute('aria-expanded', 'false');
    expect(fetchSpy).toHaveBeenCalledWith({ page: 0, size: 20, archived: false });

    // Only id=102 has qrAvailable=true; id=101 has reminder=null; id=103 has qrAvailable=false
    expect(screen.getAllByRole('button', { name: 'Thanh toán bằng QR' })).toHaveLength(1);
    expect(screen.getAllByText('Công nợ tại thời điểm nhắc')).toHaveLength(2);
    expect(screen.getByText('25/11/2026')).toBeInTheDocument();
    expect(screen.getByText('Liên hệ kế toán để bù trừ')).toBeInTheDocument();

    // Switch to Archived tab -> queries archived=true and hides QR CTA even though qrAvailable=true
    fireEvent.click(screen.getByRole('button', { name: 'Đã lưu trữ' }));
    expect(await screen.findByText('650.000 đ')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith({ page: 0, size: 20, archived: true });
    expect(
      screen.getAllByText('Thông tin tại thời điểm nhắc nợ, không phản ánh công nợ hiện tại.')
        .length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Thanh toán bằng QR' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Xem hóa đơn và lịch sử/i })).toHaveAttribute(
      'href',
      '/resident/invoices',
    );
  });

  it('navigates from reminder to V2-23 route, uses authoritative current debt differing from snapshot, and never auto-creates on mount', async () => {
    vi.spyOn(notifApi, 'fetchResidentNotifications').mockResolvedValue({
      content: [
        {
          id: 102,
          title: 'Nhắc nợ phí',
          body: 'Còn nợ 1.285.000 VND, trong đó quá hạn 500.000 VND. Hạn nộp sớm nhất: 25/11/2026.',
          urgent: true,
          createdAt: '2026-12-12T08:00:00Z',
          archived: false,
          reminder: {
            debtAmount: '1285000',
            creditAmount: '0',
            dueDate: '2026-11-25',
            qrAvailable: true,
          },
        },
      ],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });

    // Current server debt is 950.000 đ (differs from 1.285.000 đ reminder snapshot)
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockResolvedValue({
      totalOutstanding: '950000',
      outstandingInvoiceCount: 2,
      nearestDueDate: '2026-11-25',
      nearestDuePeriod: '2026-11',
      creditBalance: '0',
    });

    const createdReq = makePaymentRequest({ amount: '950000' });
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest')
      .mockRejectedValueOnce(new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }))
      .mockResolvedValue(createdReq);
    const sendSpy = vi
      .spyOn(prApi, 'sendPendingResidentCommand')
      .mockResolvedValueOnce(createdReq);

    render(
      <MemoryRouter initialEntries={['/resident/notifications']}>
        <Routes>
          <Route path="/resident/notifications" element={<ResidentNotificationsPage />} />
          <Route path="/resident/payment-request" element={<ResidentPaymentQrPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Thanh toán bằng QR' }));

    // Verifies current debt 950.000 đ (never 1.285.000 đ snapshot), provides return link to notifications, and does NOT auto-create!
    expect(await screen.findByText('950.000 đ')).toBeInTheDocument();
    expect(screen.queryByText('1.285.000 đ')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Quay lại thông báo/i })).toHaveAttribute(
      'href',
      '/resident/notifications',
    );
    expect(sendSpy).not.toHaveBeenCalled();

    // Explicit creation via existing V2-23 CreatePaymentRequestDialog
    fireEvent.click(screen.getByRole('button', { name: /Thanh toán tổng nợ/i }));
    const dialog = activeDialog();
    expect(within(dialog).getByText('Tạo yêu cầu thanh toán')).toBeInTheDocument();
    expect(within(dialog).getByText('950.000 đ')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo yêu cầu', hidden: true }));

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledTimes(1);
    });
    expect('amount' in sendSpy.mock.calls[0][0].body).toBe(false);
    expect('invoiceId' in sendSpy.mock.calls[0][0].body).toBe(false);
    expect(await screen.findByRole('img', { name: /Mã QR mô phỏng/i })).toBeInTheDocument();
  });

  it('displays valid existing request without replacement warning when 1-invoice request covers 100% of current debt, and offers replacement when single-invoice request is partial', async () => {
    // Case A: Household has 1 unpaid invoice of 500.000 đ, existing request has 1 item of 500.000 đ -> covers total debt!
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockResolvedValueOnce({
      totalOutstanding: '500000',
      outstandingInvoiceCount: 1,
      nearestDueDate: '2026-11-25',
      nearestDuePeriod: '2026-11',
      creditBalance: '0',
    });
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockResolvedValueOnce(
      makePaymentRequest({
        requestId: 3010,
        amount: '500000',
        items: [{ invoiceId: 11, period: '2026-11', amount: '500000' }],
      }),
    );

    const fullView = render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/resident/payment-request',
            state: { from: '/resident/notifications', entry: 'debt-reminder' },
          },
        ]}
      >
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('img', { name: /Mã QR mô phỏng/i })).toBeInTheDocument();
    expect(
      screen.queryByText('Yêu cầu hiện tại chưa bao gồm toàn bộ công nợ'),
    ).not.toBeInTheDocument();
    fullView.unmount();

    // Case B: Household has 2 unpaid invoices totaling 950.000 đ, existing valid request is SINGLE for 500.000 đ -> offers explicit replacement
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockResolvedValue({
      totalOutstanding: '950000',
      outstandingInvoiceCount: 2,
      nearestDueDate: '2026-11-25',
      nearestDuePeriod: '2026-11',
      creditBalance: '0',
    });
    const partialRequest = makePaymentRequest({
      requestId: 3011,
      amount: '500000',
      items: [{ invoiceId: 12, period: '2026-12', amount: '500000' }],
    });
    const fullReplacement = makePaymentRequest({ requestId: 3012, amount: '950000' });
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest')
      .mockResolvedValueOnce(partialRequest)
      .mockResolvedValue(fullReplacement);
    const sendSpy = vi
      .spyOn(prApi, 'sendPendingResidentCommand')
      .mockResolvedValueOnce(fullReplacement);

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/resident/payment-request',
            state: { from: '/resident/notifications', entry: 'debt-reminder' },
          },
        ]}
      >
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Yêu cầu hiện tại chưa bao gồm toàn bộ công nợ'),
    ).toBeInTheDocument();
    expect(sendSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Thanh toán toàn bộ công nợ' }));
    const dialog = activeDialog();
    expect(within(dialog).getByText('Yêu cầu đang chờ sẽ bị hủy')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo yêu cầu', hidden: true }));

    await waitFor(() => expect(sendSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('#3012')).toBeInTheDocument();
  });

  it('handles stale/expired requests, positive credit, zero debt, unresolved pending commands, and unverified API errors safely', async () => {
    const reminderEntry = [
      {
        pathname: '/resident/payment-request',
        state: { from: '/resident/notifications', entry: 'debt-reminder' },
      },
    ];

    // 1. Stale request + eligible current debt -> hides QR, offers explicit replacement
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockResolvedValueOnce(
      makePaymentRequest({ stale: true, qrPayload: undefined }),
    );
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockResolvedValueOnce({
      totalOutstanding: '800000',
      outstandingInvoiceCount: 1,
      nearestDueDate: '2026-11-25',
      nearestDuePeriod: '2026-11',
      creditBalance: '0',
    });
    const staleView = render(
      <MemoryRouter initialEntries={reminderEntry}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Số tiền phải đóng đã thay đổi')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Mã QR mô phỏng/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo yêu cầu mới' })).toBeInTheDocument();
    staleView.unmount();

    // 2. Locally expired request -> hides QR, offers explicit replacement
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockResolvedValueOnce(
      makePaymentRequest({ expiresAt: pastIso }),
    );
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockResolvedValueOnce({
      totalOutstanding: '800000',
      outstandingInvoiceCount: 1,
      nearestDueDate: '2026-11-25',
      nearestDuePeriod: '2026-11',
      creditBalance: '0',
    });
    const expView = render(
      <MemoryRouter initialEntries={reminderEntry}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Yêu cầu có thể đã hết hạn')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Mã QR mô phỏng/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo yêu cầu mới' })).toBeInTheDocument();
    expView.unmount();

    // 3. Current positive credit -> blocks creation
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockRejectedValueOnce(
      new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }),
    );
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockResolvedValueOnce({
      totalOutstanding: '800000',
      outstandingInvoiceCount: 1,
      nearestDueDate: '2026-11-25',
      nearestDuePeriod: '2026-11',
      creditBalance: '50000',
    });
    const creditView = render(
      <MemoryRouter initialEntries={reminderEntry}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Hộ đang có số dư nộp thừa')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Thanh toán tổng nợ|Tạo yêu cầu/i }),
    ).not.toBeInTheDocument();
    creditView.unmount();

    // 4. Current zero debt -> blocks creation
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockRejectedValueOnce(
      new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }),
    );
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockResolvedValueOnce({
      totalOutstanding: '0',
      outstandingInvoiceCount: 0,
      nearestDueDate: null,
      nearestDuePeriod: null,
      creditBalance: '0',
    });
    const zeroView = render(
      <MemoryRouter initialEntries={reminderEntry}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Không còn công nợ')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Thanh toán tổng nợ|Tạo yêu cầu/i }),
    ).not.toBeInTheDocument();
    zeroView.unmount();

    // 5. Unresolved pending V2-23 command -> disables conflicting new creation
    const pendingCmd = prApi.buildCreatePaymentRequestCommand({
      invoiceId: null,
      label: 'Tạo yêu cầu thanh toán tổng nợ',
    });
    prApi.savePendingV223Command('resident', 'cudan01', pendingCmd, 1);
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockRejectedValueOnce(
      new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }),
    );
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockResolvedValueOnce({
      totalOutstanding: '800000',
      outstandingInvoiceCount: 1,
      nearestDueDate: '2026-11-25',
      nearestDuePeriod: '2026-11',
      creditBalance: '0',
    });
    const pendingView = render(
      <MemoryRouter initialEntries={reminderEntry}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Thao tác chưa rõ kết quả')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thanh toán tổng nợ/i })).toBeDisabled();
    pendingView.unmount();
    sessionStorage.clear();

    // 6. Billing summary API error -> does not enable payment from unverified data
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockRejectedValueOnce(
      new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }),
    );
    vi.spyOn(billingApi, 'fetchResidentBillingSummary').mockRejectedValueOnce(
      new Error('summary down'),
    );
    render(
      <MemoryRouter initialEntries={reminderEntry}>
        <ResidentPaymentQrPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Không thể tải dữ liệu')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Thanh toán tổng nợ|Tạo yêu cầu/i }),
    ).not.toBeInTheDocument();
  });
});
