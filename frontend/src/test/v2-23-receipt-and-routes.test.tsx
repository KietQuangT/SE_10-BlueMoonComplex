import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../api/client';
import * as prApi from '../api/paymentRequests';
import * as paymentsApi from '../api/payments';
import { App } from '../App';
import { PrintableReceiptPage } from '../screens/paymentRequests/PrintableReceiptPage';
import { ApiCollectionsPage } from '../screens/s09/ApiCollectionsPage';

const appState = vi.hoisted(() => ({
  mode: 'api' as 'api' | 'demo',
  role: 'RESIDENT' as 'RESIDENT' | 'ACCOUNTANT' | 'ADMIN',
  username: 'resident1',
  householdId: 10 as number | null,
  handleCallFailure: vi.fn((err: unknown) =>
    err instanceof Error ? err.message : 'Lỗi máy chủ',
  ),
}));

vi.mock('../state/AppStateContext', () => ({
  useAppState: () => ({
    mode: appState.mode,
    user: {
      role: appState.role,
      username: appState.username,
      householdId: appState.householdId,
      fullName: 'Người kiểm thử',
      mustChangePassword: false,
    },
    authLoading: false,
    households: [],
    invoices: [],
    residencyChanges: [],
    absenceCount: 0,
    forcedUiState: 'normal',
    logout: vi.fn(),
    setQaDrawerOpen: vi.fn(),
    handleCallFailure: appState.handleCallFailure,
  }),
}));

describe('V2-23 Printable Receipt & Role Route Guards', () => {
  beforeEach(() => {
    appState.mode = 'api';
    appState.role = 'RESIDENT';
    appState.username = 'resident1';
    appState.householdId = 10;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders QR_SIM and CASH printable receipts from role-specific endpoints and triggers window.print()', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const residentSpy = vi.spyOn(prApi, 'fetchResidentPrintableReceipt').mockResolvedValueOnce({
      receiptId: 501,
      householdCode: 'HD-001',
      apartmentCode: 'A-01-01',
      period: '2026-12',
      paidOn: '2026-12-10',
      method: 'QR_SIM',
      amount: '785000',
      appliedAmount: '785000',
      creditAmount: '0',
      disclaimer: 'Không phải hóa đơn thuế, không chữ ký số.',
      notice: 'MÔ PHỎNG',
    });

    const view = render(
      <MemoryRouter initialEntries={['/resident/receipts/501']}>
        <Routes>
          <Route
            path="/resident/receipts/:id"
            element={<PrintableReceiptPage roleScope="RESIDENT" />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('PHIẾU THU')).toBeInTheDocument();
    expect(residentSpy).toHaveBeenCalledWith(501);
    expect(screen.getByText('MÔ PHỎNG')).toBeInTheDocument();
    expect(screen.getByText('QR mô phỏng')).toBeInTheDocument();
    expect(screen.getByText('Không phải hóa đơn thuế, không chữ ký số.')).toBeInTheDocument();
    expect(screen.queryByText(/Mẫu dữ liệu minh họa/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /In \/ Lưu PDF/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    view.unmount();

    appState.role = 'ACCOUNTANT';
    appState.username = 'accountant1';
    appState.householdId = null;
    const accSpy = vi.spyOn(prApi, 'fetchAccountantPrintableReceipt').mockResolvedValueOnce({
      receiptId: 502,
      householdCode: 'HD-002',
      apartmentCode: 'A-02-01',
      period: '2026-11',
      paidOn: '2026-11-24',
      method: 'CASH',
      amount: '900000',
      appliedAmount: '785000',
      creditAmount: '115000',
      disclaimer: 'Không phải hóa đơn thuế, không chữ ký số.',
      notice: null,
    });

    render(
      <MemoryRouter initialEntries={['/accountant/receipts/502']}>
        <Routes>
          <Route
            path="/accountant/receipts/:id"
            element={<PrintableReceiptPage roleScope="ACCOUNTANT" />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Tiền mặt')).toBeInTheDocument();
    expect(accSpy).toHaveBeenCalledWith(502);
    expect(screen.queryByText('MÔ PHỎNG')).not.toBeInTheDocument();
    expect(screen.getByText('115.000 đ')).toBeInTheDocument();
  });

  it('prohibits printing and clears receipt data on RECEIPT_VOIDED and RECEIPT_NOT_FOUND', async () => {
    vi.spyOn(prApi, 'fetchResidentPrintableReceipt')
      .mockRejectedValueOnce(new ApiHttpError({ status: 409, code: 'RECEIPT_VOIDED' }))
      .mockRejectedValueOnce(new ApiHttpError({ status: 404, code: 'RECEIPT_NOT_FOUND' }));

    const voidView = render(
      <MemoryRouter initialEntries={['/resident/receipts/501']}>
        <Routes>
          <Route
            path="/resident/receipts/:id"
            element={<PrintableReceiptPage roleScope="RESIDENT" />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Phiếu thu đã bị hủy')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /In \/ Lưu PDF/i })).not.toBeInTheDocument();
    voidView.unmount();

    render(
      <MemoryRouter initialEntries={['/resident/receipts/999']}>
        <Routes>
          <Route
            path="/resident/receipts/:id"
            element={<PrintableReceiptPage roleScope="RESIDENT" />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Không tìm thấy phiếu thu')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /In \/ Lưu PDF/i })).not.toBeInTheDocument();
  });

  it('enforces role guards on direct URL navigation (ADMIN blocked from printable receipts, RESIDENT blocked from staff queue)', async () => {
    // ADMIN -> /accountant/receipts/501 => 403
    appState.role = 'ADMIN';
    appState.username = 'admin1';
    appState.householdId = null;
    window.history.pushState({}, '', '/accountant/receipts/501');
    const adminReceipt = render(<App />);
    expect(screen.getByText(/không có quyền/i)).toBeInTheDocument();
    adminReceipt.unmount();

    // ADMIN -> /resident/receipts/501 => 403
    window.history.pushState({}, '', '/resident/receipts/501');
    const adminResReceipt = render(<App />);
    expect(screen.getByText(/không có quyền/i)).toBeInTheDocument();
    adminResReceipt.unmount();

    // RESIDENT -> /accountant/payment-requests => 403
    appState.role = 'RESIDENT';
    appState.username = 'resident1';
    appState.householdId = 10;
    window.history.pushState({}, '', '/accountant/payment-requests');
    const resQueue = render(<App />);
    expect(screen.getByText(/không có quyền/i)).toBeInTheDocument();
    resQueue.unmount();

    // RESIDENT -> /resident/payment-request sets focused shell class while preserving 4 tabs on invoices
    vi.spyOn(prApi, 'fetchCurrentPaymentRequest').mockRejectedValue(
      new ApiHttpError({ status: 404, code: 'PAYMENT_REQUEST_NOT_FOUND' }),
    );
    window.history.pushState({}, '', '/resident/payment-request');
    const resQr = render(<App />);
    expect(document.querySelector('.app-shell.v223-focused-shell')).not.toBeNull();
    resQr.unmount();
  });

  it('clears previous receipt immediately when route id changes before next fetch resolves', async () => {
    let resolveSecond!: (value: prApi.PrintableReceipt) => void;
    const secondPromise = new Promise<prApi.PrintableReceipt>((resolve) => {
      resolveSecond = resolve;
    });
    vi.spyOn(prApi, 'fetchResidentPrintableReceipt')
      .mockResolvedValueOnce({
        receiptId: 501,
        householdCode: 'HD-001',
        apartmentCode: 'A-01-01',
        period: '2026-12',
        paidOn: '2026-12-10',
        method: 'CASH',
        amount: '500000',
        appliedAmount: '500000',
        creditAmount: '0',
        disclaimer: 'Không phải hóa đơn thuế, không chữ ký số.',
        notice: null,
      })
      .mockReturnValueOnce(secondPromise);

    function SwitchReceipt() {
      const nav = useNavigate();
      return (
        <button type="button" onClick={() => nav('/resident/receipts/502')}>
          Đổi biên lai
        </button>
      );
    }

    render(
      <MemoryRouter initialEntries={['/resident/receipts/501']}>
        <SwitchReceipt />
        <Routes>
          <Route
            path="/resident/receipts/:id"
            element={<PrintableReceiptPage roleScope="RESIDENT" />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('HD-001')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /In \/ Lưu PDF/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đổi biên lai' }));
    expect(screen.queryByText('HD-001')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /In \/ Lưu PDF/i })).not.toBeInTheDocument();

    await act(async () => {
      resolveSecond({
        receiptId: 502,
        householdCode: 'HD-001',
        apartmentCode: 'A-01-01',
        period: '2026-11',
        paidOn: '2026-11-10',
        method: 'QR_SIM',
        amount: '700000',
        appliedAmount: '700000',
        creditAmount: '0',
        disclaimer: 'Không phải hóa đơn thuế, không chữ ký số.',
        notice: 'MÔ PHỎNG',
      });
    });

    expect((await screen.findAllByText('700.000 đ')).length).toBeGreaterThan(0);
  });

  it('shows In biên lai link in S09 ApiCollectionsPage for ACCOUNTANT only and never for ADMIN', async () => {
    const page = <T,>(content: T[]) => ({
      content,
      page: 0,
      size: 20,
      totalElements: content.length,
      totalPages: 1,
    });
    vi.spyOn(paymentsApi, 'listPaymentInvoices').mockResolvedValue(
      page([
        {
          invoiceId: 1,
          periodId: 2,
          householdId: 3,
          householdCode: 'H01',
          apartmentCode: 'A01',
          period: '2026-11',
          dueDate: '2026-11-30',
          total: '530000',
          settled: '530000',
          remaining: '0',
          paymentStatus: 'PAID',
        },
      ]),
    );
    vi.spyOn(paymentsApi, 'invoiceDetail').mockResolvedValue({
      id: 1,
      issuedAt: '2026-11-01T00:00:00Z',
      lines: [],
    });
    vi.spyOn(paymentsApi, 'invoiceSummary').mockResolvedValue({
      invoiceId: 1,
      total: '530000',
      settled: '530000',
      remaining: '0',
      status: 'PAID',
    });
    vi.spyOn(paymentsApi, 'creditBalance').mockResolvedValue({ householdId: 3, balance: '0' });
    vi.spyOn(paymentsApi, 'receiptHistory').mockResolvedValue(
      page([
        {
          receiptId: 88,
          invoiceId: 1,
          paidOn: '2026-11-10',
          amount: '530000',
          appliedAmount: '530000',
          creditAmount: '0',
          debtAfter: '0',
          status: 'POSTED',
          recordedAt: '2026-11-10T01:00:00Z',
          recordedBy: 2,
          method: 'QR_SIM',
          hasLateReason: false,
          voidedBy: null,
          voidedAt: null,
          hasVoidReason: false,
          activeAllocationCount: 0,
          canVoid: true,
        },
      ]),
    );
    vi.spyOn(paymentsApi, 'allocationHistory').mockResolvedValue(page([]));

    appState.role = 'ACCOUNTANT';
    appState.username = 'acc1';
    appState.householdId = null;
    const accView = render(
      <MemoryRouter>
        <ApiCollectionsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Xem A01/ }));
    const link = await screen.findByRole('link', { name: 'In biên lai' });
    expect(link).toHaveAttribute('href', '/accountant/receipts/88');
    expect(screen.getByText(/QR mô phỏng/)).toBeInTheDocument();
    accView.unmount();

    appState.role = 'ADMIN';
    appState.username = 'admin1';
    render(
      <MemoryRouter>
        <ApiCollectionsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Xem A01/ }));
    await waitFor(() => expect(screen.getByText(/#88/)).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'In biên lai' })).not.toBeInTheDocument();
  });
});


describe('receipt print CSS isolation', () => {
  it('scopes print selectors to receipts and uses a named A4 page', () => {
    const printCss = readFileSync('src/screens/paymentRequests/paymentLedger.css', 'utf8');
    const print = printCss.split('@media print {')[1];
    expect(print).toBeDefined();
    const selectors = [...print.matchAll(/([^{}]+)\{/g)].map((match) => match[1].trim());
    expect(selectors.length).toBeGreaterThan(0);
    for (const group of selectors) {
      for (const selector of group.split(',')) {
        expect(selector.trim()).toMatch(/^(html|body):has\(\.v223-receipt-paper\)/);
      }
    }
    expect(printCss).toMatch(/@page v223-receipt\s*\{\s*size:\s*A4 portrait/);
    expect(printCss).not.toMatch(/@page\s*\{/);
    expect(print).toContain('page: v223-receipt;');
  });
});
