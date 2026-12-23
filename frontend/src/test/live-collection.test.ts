import { expect, it, vi } from 'vitest';
import * as client from '../api/client';
import { listPaymentInvoices, type PaymentInvoice } from '../api/payments';
import { changeMessage, countByStatus, diffSettled, filterByStatus, joinHouseholds, percentPaid, searchHouseholds, totalsOf } from '../screens/s08/liveCollection';

const row = (id: number, settled: string, paymentStatus: PaymentInvoice['paymentStatus'], total = '1000'): PaymentInvoice => ({
  invoiceId: id, periodId: 1, householdId: id, householdCode: `HD-00${id}`, apartmentCode: `A-0${id}`, period: '2026-11', dueDate: '2026-11-20',
  total, settled, remaining: String(BigInt(total.replace(/\.0+$/, '')) - BigInt(settled.replace(/\.0+$/, ''))), paymentStatus,
});
const rows = [row(1, '0', 'UNPAID'), row(2, '400', 'PARTIALLY_PAID'), row(3, '1000', 'PAID')];

it('sends size=100 when asked and keeps 20 as the default', () => {
  const get = vi.spyOn(client, 'getAuthenticated').mockResolvedValue({});
  void listPaymentInvoices({ q: '', period: '2026-11', paymentStatus: 'ALL', page: 1, size: 100 });
  void listPaymentInvoices({ q: '', period: '2026-11', paymentStatus: 'ALL', page: 0 });
  expect(get.mock.calls.map((c) => c[0])).toEqual([
    '/api/v1/payment-invoices?period=2026-11&paymentStatus=ALL&page=1&size=100',
    '/api/v1/payment-invoices?period=2026-11&paymentStatus=ALL&page=0&size=20',
  ]);
  get.mockRestore();
});

it('counts, filters, searches and keeps households without fee lines', () => {
  expect(countByStatus(rows)).toEqual({ UNPAID: 1, PARTIALLY_PAID: 1, PAID: 1 });
  expect(filterByStatus(rows, 'ALL')).toHaveLength(3);
  expect(filterByStatus(rows, 'PARTIALLY_PAID').map((r) => r.invoiceId)).toEqual([2]);
  expect(searchHouseholds(rows, ' a-03 ').map((r) => r.invoiceId)).toEqual([3]);
  expect(searchHouseholds(rows, 'hd-001').map((r) => r.invoiceId)).toEqual([1]);
  const joined = joinHouseholds(rows, [{ householdCode: 'HD-002', apartmentCode: 'A-02', areaM2: '70.00', lines: [], total: '1000' }]);
  expect(joined.map((h) => h.areaM2)).toEqual([null, '70.00', null]);
  expect(joined[0].lines).toEqual([]);
});

it('adds very large amounts exactly and tolerates a decimal suffix', () => {
  const big = [row(1, '0', 'UNPAID', '999999999999999999'), row(2, '999999999999999999', 'PAID', '999999999999999999.00')];
  expect(totalsOf(big)).toEqual({ households: 2, total: '1999999999999999998', settled: '999999999999999999', remaining: '999999999999999999' });
});

it('rounds the paid percentage down and treats a zero invoice as fully paid', () => {
  expect(percentPaid('1000.00', '999.00')).toBe(99);
  expect(percentPaid('999999999999999999', '999999999999999998')).toBe(99);
  expect(percentPaid('1000', '1000')).toBe(100);
  expect(percentPaid('0', '0')).toBe(100);
});

it('describes payments and reversals between two snapshots', () => {
  const next = [row(1, '525', 'PARTIALLY_PAID'), rows[1], rows[2], row(4, '1000', 'PAID')];
  expect(changeMessage(diffSettled(rows, next))).toBe('A-01 vừa nộp 525 đ · Đã nộp 1 phần');
  expect(changeMessage(diffSettled(rows, [row(1, '1', 'PARTIALLY_PAID'), row(2, '500', 'PARTIALLY_PAID'), rows[2]]))).toBe('2 hộ vừa nộp tiền');
  expect(changeMessage(diffSettled(rows, [rows[0], rows[1], row(3, '0', 'UNPAID')]))).toBe('Số đã nộp của A-03 được điều chỉnh');
  expect(changeMessage(diffSettled(rows, rows))).toBe('');
});
