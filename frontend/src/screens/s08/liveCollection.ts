import type { Line } from '../../api/billing';
import type { PaymentInvoice } from '../../api/payments';
import { formatVndDecimal } from '../../lib/format';
import { sumAmounts, type Bill } from './billingData';

export type PaymentStatus = PaymentInvoice['paymentStatus'];
export type PaymentFilter = 'ALL' | PaymentStatus;

// Nhãn, màu và thứ tự dùng chung cho dropdown, dải trạng thái, thẻ và hộp chi tiết.
export const PAYMENT_STATUSES: PaymentStatus[] = ['UNPAID', 'PARTIALLY_PAID', 'PAID'];
export const PAYMENT_META: Record<PaymentStatus, { label: string; tone: string }> = {
  UNPAID: { label: 'Chưa nộp', tone: 'bill-pay-unpaid' },
  PARTIALLY_PAID: { label: 'Đã nộp 1 phần', tone: 'bill-pay-partial' },
  PAID: { label: 'Đã nộp hết', tone: 'bill-pay-full' },
};
export const FILTER_OPTIONS: { value: PaymentFilter; label: string }[] = [
  { value: 'ALL', label: 'Tổng (tất cả hộ)' },
  { value: 'UNPAID', label: 'Hộ chưa nộp' },
  { value: 'PARTIALLY_PAID', label: 'Hộ đã nộp 1 phần' },
  { value: 'PAID', label: 'Hộ đã nộp hết' },
];

export interface LiveHousehold extends PaymentInvoice { areaM2: string | null; lines: Line[] }

/** Ghép công nợ (được poll) với dòng phí đã phát hành (bất biến); thiếu dòng phí vẫn giữ hộ. */
export function joinHouseholds(rows: PaymentInvoice[], bills: Bill[]): LiveHousehold[] {
  const byCode = new Map(bills.map((b) => [b.householdCode, b]));
  return rows.map((row) => {
    const bill = byCode.get(row.householdCode);
    return { ...row, areaM2: bill?.areaM2 ?? null, lines: bill?.lines ?? [] };
  });
}

export function countByStatus(rows: PaymentInvoice[]): Record<PaymentStatus, number> {
  const counts = { UNPAID: 0, PARTIALLY_PAID: 0, PAID: 0 };
  rows.forEach((row) => { counts[row.paymentStatus] += 1; });
  return counts;
}

export const filterByStatus = <T extends PaymentInvoice>(rows: T[], filter: PaymentFilter): T[] =>
  filter === 'ALL' ? rows : rows.filter((row) => row.paymentStatus === filter);

export function searchHouseholds<T extends PaymentInvoice>(rows: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  return needle ? rows.filter((r) => r.householdCode.toLowerCase().includes(needle) || r.apartmentCode.toLowerCase().includes(needle)) : rows;
}

export const totalsOf = (rows: PaymentInvoice[]) => ({
  households: rows.length,
  total: sumAmounts(rows.map((r) => r.total)),
  settled: sumAmounts(rows.map((r) => r.settled)),
  remaining: sumAmounts(rows.map((r) => r.remaining)),
});

export const toBigInt = (amount: string) => BigInt(sumAmounts([amount]));

/** Làm tròn xuống: chưa trả đủ thì không bao giờ hiện 100%. Hóa đơn 0 đồng được server coi là đã nộp. */
export function percentPaid(total: string, settled: string): number {
  const due = toBigInt(total);
  return due === 0n ? 100 : Number((toBigInt(settled) * 100n) / due);
}

export interface SettledDiff { increased: { row: PaymentInvoice; delta: string }[]; decreased: PaymentInvoice[] }

export function diffSettled(previous: PaymentInvoice[], next: PaymentInvoice[]): SettledDiff {
  const before = new Map(previous.map((r) => [r.invoiceId, toBigInt(r.settled)]));
  const diff: SettledDiff = { increased: [], decreased: [] };
  next.forEach((row) => {
    const old = before.get(row.invoiceId);
    if (old === undefined) return;
    const delta = toBigInt(row.settled) - old;
    if (delta > 0n) diff.increased.push({ row, delta: delta.toString() });
    else if (delta < 0n) diff.decreased.push(row);
  });
  return diff;
}

export function changeMessage({ increased, decreased }: SettledDiff): string {
  const messages: string[] = [];
  if (increased.length === 1) {
    const [{ row, delta }] = increased;
    messages.push(`${row.apartmentCode} vừa nộp ${formatVndDecimal(delta)} · ${PAYMENT_META[row.paymentStatus].label}`);
  } else if (increased.length > 1) messages.push(`${increased.length} hộ vừa nộp tiền`);
  if (decreased.length === 1) messages.push(`Số đã nộp của ${decreased[0].apartmentCode} được điều chỉnh`);
  else if (decreased.length > 1) messages.push(`Số đã nộp của ${decreased.length} hộ được điều chỉnh`);
  return messages.join('. ');
}
