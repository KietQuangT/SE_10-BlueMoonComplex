import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory } from '../api/client';
import { messageForError } from '../api/errors';
import {
  buildCancelPaymentRequestCommand,
  buildConfirmPaymentRequestCommand,
  buildCreatePaymentRequestCommand,
  buildRejectPaymentRequestCommand,
  clearPendingV223Command,
  fetchAccountantPrintableReceipt,
  fetchCurrentPaymentRequest,
  fetchPendingPaymentRequests,
  fetchResidentPrintableReceipt,
  isValidUuid,
  loadPendingV223Command,
  MalformedPaymentResponseError,
  PaymentRequestActorChangedError,
  savePendingV223Command,
  sendPendingAccountantCommand,
  sendPendingResidentCommand,
} from '../api/paymentRequests';
import { loadPending as loadS09Pending, savePending as saveS09Pending } from '../api/payments';
import { buildQrSvgData } from '../lib/qrSvg';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('V2-23 API client, command safety, and QR encoding', () => {
  beforeEach(() => {
    sessionStorage.clear();
    clearCsrfMemory();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds create commands without any client-calculated amount and with distinct UUIDs', () => {
    const allCmd = buildCreatePaymentRequestCommand({
      invoiceId: null,
      label: 'Tổng nợ',
    });
    const singleCmd = buildCreatePaymentRequestCommand({
      invoiceId: 123,
      label: 'Hóa đơn 123',
    });

    expect(allCmd.url).toBe('/api/v1/resident/payment-requests');
    expect(Object.keys(allCmd.body)).toEqual(['idempotencyKey']);
    expect(isValidUuid(allCmd.body.idempotencyKey)).toBe(true);
    expect('amount' in allCmd.body).toBe(false);

    expect(singleCmd.body).toMatchObject({ invoiceId: 123 });
    expect('amount' in singleCmd.body).toBe(false);
    expect(singleCmd.body.idempotencyKey).not.toBe(allCmd.body.idempotencyKey);
  });

  it('fetches current request with zero query params and parses optional qrPayload', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        requestId: 1024,
        status: 'PENDING',
        amount: '456789',
        householdCode: 'HD-001',
        accountNumber: 'MOPHONG-000000',
        notice: 'MÔ PHỎNG',
        stale: true,
        createdAt: '2026-12-10T01:00:00Z',
        expiresAt: '2026-12-11T01:00:00Z',
        items: [{ invoiceId: 12, period: '2026-11', amount: '456789' }],
      }),
    );

    const result = await fetchCurrentPaymentRequest();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/resident/payment-requests/current',
      expect.objectContaining({ method: 'GET', credentials: 'include' }),
    );
    expect(result.stale).toBe(true);
    expect(result.qrPayload).toBeUndefined();
    expect(result.amount).toBe('456789');
  });

  it('fetches paginated pending requests and role-specific printable receipts', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          content: [
            {
              requestId: 20,
              householdId: 5,
              householdCode: 'HD-005',
              scope: 'ALL',
              amount: '785000',
              status: 'PENDING',
              createdAt: '2026-12-10T02:00:00Z',
              expiresAt: '2026-12-11T02:00:00Z',
              items: [{ invoiceId: 55, period: '2026-12', amount: '785000' }],
            },
          ],
          page: 1,
          size: 20,
          totalElements: 21,
          totalPages: 2,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          receiptId: 501,
          householdCode: 'HD-001',
          apartmentCode: 'A101',
          period: '2026-12',
          paidOn: '2026-12-10',
          method: 'QR_SIM',
          amount: '500000',
          appliedAmount: '500000',
          creditAmount: '0',
          disclaimer: 'Không phải hóa đơn thuế, không chữ ký số.',
          notice: 'MÔ PHỎNG',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          receiptId: 502,
          householdCode: 'HD-002',
          apartmentCode: 'A102',
          period: '2026-12',
          paidOn: '2026-12-10',
          method: 'CASH',
          amount: '600000',
          appliedAmount: '500000',
          creditAmount: '100000',
          disclaimer: 'Không phải hóa đơn thuế, không chữ ký số.',
          notice: null,
        }),
      );

    const page = await fetchPendingPaymentRequests(1, 20);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/payment-requests?page=1&size=20',
      expect.any(Object),
    );
    expect(page.content[0].requestId).toBe(20);

    const resReceipt = await fetchResidentPrintableReceipt(501);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/resident/receipts/501',
      expect.any(Object),
    );
    expect(resReceipt.notice).toBe('MÔ PHỎNG');

    const accReceipt = await fetchAccountantPrintableReceipt(502);
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/v1/receipts/502', expect.any(Object));
    expect(accReceipt.notice).toBeNull();
  });

  it('revalidates actor before initial write and before automatic CSRF retry', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ headerName: 'X-CSRF-TOKEN', token: 'csrf-1' }))
      .mockResolvedValueOnce(
        jsonResponse({
          username: 'accountant1',
          fullName: 'Kế toán 1',
          role: 'ACCOUNTANT',
          householdId: null,
          mustChangePassword: false,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ status: 403, title: 'CSRF mismatch' }, 403))
      .mockResolvedValueOnce(
        jsonResponse({
          username: 'accountant2',
          fullName: 'Kế toán 2',
          role: 'ACCOUNTANT',
          householdId: null,
          mustChangePassword: false,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ headerName: 'X-CSRF-TOKEN', token: 'csrf-2' }))
      .mockResolvedValueOnce(
        jsonResponse({
          username: 'accountant2',
          fullName: 'Kế toán 2',
          role: 'ACCOUNTANT',
          householdId: null,
          mustChangePassword: false,
        }),
      );

    const cmd = buildConfirmPaymentRequestCommand({
      request: {
        requestId: 1024,
        householdId: 1,
        householdCode: 'HD-001',
        scope: 'ALL',
        amount: '500000',
        status: 'PENDING',
        createdAt: '2026-12-10T01:00:00Z',
        expiresAt: '2026-12-11T01:00:00Z',
        items: [{ invoiceId: 123, period: '2026-11', amount: '500000' }],
      },
    });

    await expect(sendPendingAccountantCommand(cmd, 'accountant1')).rejects.toThrow(
      PaymentRequestActorChangedError,
    );

    const postCalls = fetchMock.mock.calls.filter(
      ([url, init]) => url === '/api/v1/payment-requests/1024/confirm' && init?.method === 'POST',
    );
    expect(postCalls).toHaveLength(1);
  });

  it('parses Decision objects with receipt arrays and trims reject reasons', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ headerName: 'X-CSRF-TOKEN', token: 'tok' }))
      .mockResolvedValueOnce(
        jsonResponse({
          username: 'acc1',
          fullName: 'Kế toán',
          role: 'ACCOUNTANT',
          householdId: null,
          mustChangePassword: false,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          requestId: 1024,
          status: 'CONFIRMED',
          amount: '1285000',
          receipts: [
            { receiptId: 501, invoiceId: 123, amount: '500000' },
            { receiptId: 502, invoiceId: 124, amount: '785000' },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          username: 'acc1',
          fullName: 'Kế toán',
          role: 'ACCOUNTANT',
          householdId: null,
          mustChangePassword: false,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          requestId: 1025,
          status: 'REJECTED',
          amount: '500000',
          receipts: [],
        }),
      );

    const req = {
      requestId: 1024,
      householdId: 1,
      householdCode: 'HD-001',
      scope: 'ALL' as const,
      amount: '1285000',
      status: 'PENDING' as const,
      createdAt: '2026-12-10T01:00:00Z',
      expiresAt: '2026-12-11T01:00:00Z',
      items: [
        { invoiceId: 123, period: '2026-11', amount: '500000' },
        { invoiceId: 124, period: '2026-12', amount: '785000' },
      ],
    };

    const confirmed = await sendPendingAccountantCommand(
      buildConfirmPaymentRequestCommand({ request: req }),
      'acc1',
    );
    expect(confirmed.status).toBe('CONFIRMED');
    expect(confirmed.receipts).toHaveLength(2);
    expect(confirmed.receipts[0].receiptId).toBe(501);

    const rejectCmd = buildRejectPaymentRequestCommand({
      request: { ...req, requestId: 1025 },
      reason: '  Sai kỳ thu  ',
    });
    expect(rejectCmd.body.reason).toBe('Sai kỳ thu');
    const rejected = await sendPendingAccountantCommand(rejectCmd, 'acc1');
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.receipts).toEqual([]);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('keeps V2-23 pending command storage strictly isolated from S09 and scoped by householdId', () => {
    saveS09Pending('acc1', {
      kind: 'receipt',
      url: '/api/v1/invoices/1/receipts',
      body: { amount: '100000', paidOn: '2026-12-10', lateReason: '', idempotencyKey: 's09-key' },
      label: 'S09 cash',
    });
    const cancelCmd = buildCancelPaymentRequestCommand({ requestId: 99, amount: '500000' });
    savePendingV223Command('resident', 'res1', cancelCmd, 10);

    expect(loadS09Pending('acc1')?.label).toBe('S09 cash');
    expect(loadPendingV223Command('resident', 'res1', 10)).toEqual(cancelCmd);
    expect(loadPendingV223Command('resident', 'res1', 20)).toBeNull();
    expect(loadPendingV223Command('resident', 'res2', 10)).toBeNull();
    expect(loadPendingV223Command('accountant', 'acc1')).toBeNull();

    // Cross-validates kind against exact URL
    sessionStorage.setItem(
      'bluemoon.v223.pending.resident.res1:30',
      JSON.stringify({ ...cancelCmd, kind: 'create' }),
    );
    expect(() => loadPendingV223Command('resident', 'res1', 30)).toThrow();

    clearPendingV223Command('resident', 'res1', 10);
    expect(loadPendingV223Command('resident', 'res1', 10)).toBeNull();
    expect(loadS09Pending('acc1')?.label).toBe('S09 cash');
  });

  it('blocks resident writes when actor household changes', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ headerName: 'X-CSRF-TOKEN', token: 'tok' }))
      .mockResolvedValueOnce(
        jsonResponse({
          username: 'res1',
          fullName: 'Cư dân 1',
          role: 'RESIDENT',
          householdId: 999,
          mustChangePassword: false,
        }),
      );

    const cmd = buildCreatePaymentRequestCommand({ invoiceId: null, label: 'Tạo yêu cầu' });
    await expect(sendPendingResidentCommand(cmd, 'res1', 10)).rejects.toThrow(
      PaymentRequestActorChangedError,
    );
  });

  it('rejects malformed server responses cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ unexpected: true }));
    await expect(fetchCurrentPaymentRequest()).rejects.toThrow(MalformedPaymentResponseError);
  });

  it('encodes exact Vietnamese UTF-8 qrPayload with a 4-module quiet zone', () => {
    const payload = JSON.stringify({
      mode: 'MÔ PHỎNG',
      account: 'MOPHONG-000000',
      amount: '456789',
      householdCode: 'HD-001',
      requestId: 1024,
    });
    const svg = buildQrSvgData(payload);
    expect(svg.moduleCount).toBeGreaterThanOrEqual(21);
    expect(svg.quietZone).toBe(4);
    expect(svg.viewBoxSize).toBe(svg.moduleCount + 8);
    expect(svg.path.length).toBeGreaterThan(100);
  });

  it('maps verified V2-20/21/22 backend error codes to Vietnamese messages', () => {
    const codes = [
      'NOTHING_TO_PAY',
      'INVOICE_NOT_PAYABLE',
      'INVOICE_NOT_FOUND',
      'HOUSEHOLD_HAS_CREDIT',
      'PAYMENT_REQUEST_NOT_FOUND',
      'PAYMENT_REQUEST_NOT_PENDING',
      'STALE',
      'REASON_REQUIRED',
      'INVALID_IDEMPOTENCY_KEY',
      'RECEIPT_NOT_FOUND',
      'RECEIPT_VOIDED',
    ];
    for (const code of codes) {
      const msg = messageForError(new ApiHttpError({ status: 409, code }));
      expect(msg).not.toBe('Thông tin bị trùng hoặc xung đột với dữ liệu hiện có.');
      expect(msg.length).toBeGreaterThan(10);
    }
  });
});
