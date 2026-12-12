import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ApiHttpError } from '../api/client';
import * as prApi from '../api/paymentRequests';
import { PaymentRequestsWorkspacePage } from '../screens/paymentRequests/PaymentRequestsWorkspacePage';

const appState = vi.hoisted(() => ({
  role: 'ACCOUNTANT' as 'ACCOUNTANT' | 'ADMIN',
  username: 'accountant1',
  handleCallFailure: vi.fn((err: unknown) =>
    err instanceof Error ? err.message : 'Lỗi máy chủ',
  ),
}));

vi.mock('../state/AppStateContext', () => ({
  useAppState: () => ({
    mode: 'api',
    user: {
      role: appState.role,
      username: appState.username,
      householdId: null,
      fullName: appState.role === 'ADMIN' ? 'Ban quản trị' : 'Kế toán',
      mustChangePassword: false,
    },
    handleCallFailure: appState.handleCallFailure,
  }),
}));

const req1: prApi.PendingPaymentRequest = {
  requestId: 1021,
  householdId: 4,
  householdCode: 'HD-004',
  scope: 'ALL',
  amount: '1285000',
  status: 'PENDING',
  createdAt: '2026-12-10T01:00:00Z',
  expiresAt: '2026-12-11T01:00:00Z',
  items: [
    { invoiceId: 123, period: '2026-11', amount: '500000' },
    { invoiceId: 124, period: '2026-12', amount: '785000' },
  ],
};

const req2: prApi.PendingPaymentRequest = {
  requestId: 1022,
  householdId: 9,
  householdCode: 'HD-009',
  scope: 'SINGLE',
  amount: '950000',
  status: 'PENDING',
  createdAt: '2026-12-10T02:00:00Z',
  expiresAt: '2026-12-11T02:00:00Z',
  items: [{ invoiceId: 125, period: '2026-12', amount: '950000' }],
};

describe('V2-23 Accountant & Admin payment requests workspace', () => {
  beforeEach(() => {
    sessionStorage.clear();
    appState.role = 'ACCOUNTANT';
    appState.username = 'accountant1';
    appState.handleCallFailure.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('keeps stable selection across refresh, confirms a request, and renders real receipt links with joined periods', async () => {
    const fetchSpy = vi
      .spyOn(prApi, 'fetchPendingPaymentRequests')
      .mockResolvedValueOnce({
        content: [req1, req2],
        page: 0,
        size: 20,
        totalElements: 2,
        totalPages: 1,
      })
      .mockResolvedValueOnce({
        content: [req1, req2],
        page: 0,
        size: 20,
        totalElements: 2,
        totalPages: 1,
      })
      .mockResolvedValueOnce({
        content: [req2],
        page: 0,
        size: 20,
        totalElements: 1,
        totalPages: 1,
      });
    const sendSpy = vi.spyOn(prApi, 'sendPendingAccountantCommand').mockResolvedValueOnce({
      requestId: 1021,
      status: 'CONFIRMED',
      amount: '1285000',
      receipts: [
        { receiptId: 501, invoiceId: 123, amount: '500000' },
        { receiptId: 502, invoiceId: 124, amount: '785000' },
      ],
    });

    render(
      <MemoryRouter>
        <PaymentRequestsWorkspacePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('2 yêu cầu đang chờ')).toBeInTheDocument();
    // Select second row and refresh -> selection remains on #1022
    fireEvent.click(screen.getByRole('button', { name: /HD-009/ }));
    expect(screen.getByText('Yêu cầu #1022')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Yêu cầu #1022')).toBeInTheDocument();

    // Switch back to #1021 and confirm
    fireEvent.click(screen.getByRole('button', { name: /HD-004/ }));
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận yêu cầu/ }));

    expect(await screen.findByText(/Hệ thống sẽ tạo 2 phiếu thu mô phỏng/)).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', {
      name: 'Xác nhận và ghi nhận',
      hidden: true,
    });
    expect(confirmBtn).not.toHaveFocus();
    fireEvent.click(confirmBtn);

    expect(await screen.findByText('Đã ghi nhận thanh toán mô phỏng')).toBeInTheDocument();
    expect(screen.getByText('Phiếu thu #501')).toBeInTheDocument();
    expect(screen.getByText('Phiếu thu #502')).toBeInTheDocument();
    expect(screen.getByText('HD-004 · Kỳ 11/2026')).toBeInTheDocument();
    expect(screen.getByText('HD-004 · Kỳ 12/2026')).toBeInTheDocument();
    const printLinks = screen.getAllByRole('link', { name: /In biên lai/i });
    expect(printLinks[0]).toHaveAttribute('href', '/accountant/receipts/501');
    expect(printLinks[1]).toHaveAttribute('href', '/accountant/receipts/502');
    expect(sendSpy).toHaveBeenCalledTimes(1);
  });

  it('marks request known-stale on 409 STALE, disables confirm, keeps reject available, and validates reject reason', async () => {
    vi.spyOn(prApi, 'fetchPendingPaymentRequests').mockResolvedValue({
      content: [req1],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });
    vi.spyOn(prApi, 'sendPendingAccountantCommand')
      .mockRejectedValueOnce(new ApiHttpError({ status: 409, code: 'STALE' }))
      .mockResolvedValueOnce({
        requestId: 1021,
        status: 'REJECTED',
        amount: '1285000',
        receipts: [],
      });

    render(
      <MemoryRouter>
        <PaymentRequestsWorkspacePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Xác nhận yêu cầu/ }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Xác nhận và ghi nhận', hidden: true }),
    );

    expect(await screen.findByText(/Không thể xác nhận: công nợ hoặc số dư/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Xác nhận yêu cầu/ })).toBeDisabled();

    // Reject remains enabled
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }));
    expect(
      await screen.findByText('Cư dân chưa thể xem lý do từ chối ở phiên bản hiện tại.'),
    ).toBeInTheDocument();
    const rejectSubmit = screen.getByRole('button', {
      name: 'Từ chối yêu cầu',
      hidden: true,
    });
    expect(rejectSubmit).toBeDisabled();

    const textarea = screen.getByPlaceholderText('Nhập lý do từ chối...');
    fireEvent.change(textarea, { target: { value: '   ' } });
    expect(rejectSubmit).toBeDisabled();

    fireEvent.change(textarea, { target: { value: 'Công nợ đã thay đổi' } });
    expect(screen.getByText('19/255')).toBeInTheDocument();
    expect(rejectSubmit).not.toBeDisabled();

    fireEvent.click(rejectSubmit);
    expect(await screen.findByText('Đã từ chối yêu cầu #1021.')).toBeInTheDocument();
  });

  it('keeps STALE after automatic refresh and uses a new key after manual reload', async () => {
    const fetchSpy = vi.spyOn(prApi, 'fetchPendingPaymentRequests').mockResolvedValue({
      content: [req1], page: 0, size: 20, totalElements: 1, totalPages: 1,
    });
    const sendSpy = vi.spyOn(prApi, 'sendPendingAccountantCommand')
      .mockRejectedValue(new ApiHttpError({ status: 409, code: 'STALE' }));
    render(<MemoryRouter><PaymentRequestsWorkspacePage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Xác nhận yêu cầu/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và ghi nhận', hidden: true }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: /Xác nhận yêu cầu/ })).toBeDisabled();
    expect(screen.getAllByText(/STALE/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole('button', { name: /Xác nhận yêu cầu/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận yêu cầu/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và ghi nhận', hidden: true }));
    await waitFor(() => expect(sendSpy).toHaveBeenCalledTimes(2));
    expect(sendSpy.mock.calls[1][0].body.idempotencyKey).not.toBe(sendSpy.mock.calls[0][0].body.idempotencyKey);
    await waitFor(() => expect(screen.getByRole('button', { name: /Xác nhận yêu cầu/ })).toBeDisabled());
  });

  it('recovers from uncertain confirmation with the exact same UUID and recovers empty page to previous page', async () => {
    const fetchSpy = vi
      .spyOn(prApi, 'fetchPendingPaymentRequests')
      .mockResolvedValueOnce({
        content: [req1],
        page: 0,
        size: 20,
        totalElements: 21,
        totalPages: 2,
      })
      .mockResolvedValueOnce({
        content: [req2],
        page: 1,
        size: 20,
        totalElements: 21,
        totalPages: 2,
      })
      .mockResolvedValueOnce({
        content: [],
        page: 1,
        size: 20,
        totalElements: 20,
        totalPages: 1,
      })
      .mockResolvedValueOnce({
        content: [req1],
        page: 0,
        size: 20,
        totalElements: 20,
        totalPages: 1,
      });

    const sendSpy = vi
      .spyOn(prApi, 'sendPendingAccountantCommand')
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({
        requestId: 1022,
        status: 'CONFIRMED',
        amount: '950000',
        receipts: [{ receiptId: 601, invoiceId: 125, amount: '950000' }],
      });

    render(
      <MemoryRouter>
        <PaymentRequestsWorkspacePage />
      </MemoryRouter>,
    );

    await screen.findByText('21 yêu cầu đang chờ');
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await screen.findByText('Yêu cầu #1022');

    fireEvent.click(screen.getByRole('button', { name: /Xác nhận yêu cầu/ }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Xác nhận và ghi nhận', hidden: true }),
    );

    const retryBtn = await screen.findByRole('button', { name: 'Thử gửi lại' });
    expect(screen.getByRole('button', { name: /Xác nhận yêu cầu/ })).toBeDisabled();

    fireEvent.click(retryBtn);

    expect(await screen.findByText('Đã ghi nhận thanh toán mô phỏng')).toBeInTheDocument();
    expect(sendSpy).toHaveBeenCalledTimes(2);
    expect(sendSpy.mock.calls[1][0]).toEqual(sendSpy.mock.calls[0][0]);

    // Empty page 1 recovered automatically to page 0
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenLastCalledWith(0, 20);
    });
    expect(await screen.findByText('Yêu cầu #1021')).toBeInTheDocument();
  });

  it('renders admin workspace strictly read-only without confirm, reject, or receipt links', async () => {
    appState.role = 'ADMIN';
    appState.username = 'admin1';
    vi.spyOn(prApi, 'fetchPendingPaymentRequests').mockResolvedValueOnce({
      content: [req1],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });

    render(
      <MemoryRouter>
        <PaymentRequestsWorkspacePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Yêu cầu #1021')).toBeInTheDocument();
    expect(screen.getByText(/Chỉ xem · Không có quyền xử lý hoặc in/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xác nhận yêu cầu/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /In biên lai/i })).not.toBeInTheDocument();
  });
});
