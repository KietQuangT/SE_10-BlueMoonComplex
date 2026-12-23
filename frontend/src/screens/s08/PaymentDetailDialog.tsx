import { useEffect, useRef, useState } from 'react';
import type { Page } from '../../api/billing';
import { allocationHistory, businessDate, receiptHistory, type CreditAllocation, type PaymentReceipt } from '../../api/payments';
import { formatBusinessDate, formatInstantVn, formatVndDecimal } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { monthLabel } from './billingData';
import { quantity } from './InvoicePreview';
import { PAYMENT_META, toBigInt, type LiveHousehold } from './liveCollection';
import { Pager } from './Pager';

const METHOD: Record<string, string> = { CASH: 'Tiền mặt', QR_SIM: 'QR mô phỏng' };
interface Entry { key: string; code: string; day: string; when: string; method: string; amount: string; note: string; cancelled: string }

const receiptEntry = (r: PaymentReceipt): Entry => ({
  key: `r${r.receiptId}`, code: `#${r.receiptId}`, day: r.paidOn, when: formatBusinessDate(r.paidOn), method: METHOD[r.method ?? ''] ?? '—', amount: r.appliedAmount,
  note: toBigInt(r.creditAmount) > 0n ? `Chuyển vào số dư ${formatVndDecimal(r.creditAmount)}` : '', cancelled: r.status === 'VOIDED' ? 'Đã hủy' : '',
});
const allocationEntry = (a: CreditAllocation): Entry => ({
  key: `a${a.allocationId}`, code: `#${a.allocationId}`, day: businessDate(a.recordedAt), when: formatInstantVn(a.recordedAt), method: 'Phân bổ số dư', amount: a.amount,
  note: '', cancelled: a.status === 'REVERSED' ? 'Đã đảo' : '',
});

/** Phiếu thu và phân bổ số dư của hóa đơn; tải lại khi số đã nộp đổi. */
function PaymentHistory({ household }: { household: LiveHousehold }) {
  const { handleCallFailure } = useAppState();
  const failureRef = useRef(handleCallFailure);
  failureRef.current = handleCallFailure;
  const [receiptPage, setReceiptPage] = useState(0);
  const [allocationPage, setAllocationPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<{ receipts: Page<PaymentReceipt>; allocations: Page<CreditAllocation> } | null>(null);
  const [error, setError] = useState('');
  const { invoiceId, householdId, settled } = household;

  useEffect(() => {
    let live = true;
    setError('');
    Promise.all([receiptHistory(invoiceId, receiptPage), allocationHistory(householdId, { invoiceId, page: allocationPage })])
      .then(([receipts, allocations]) => { if (live) setData({ receipts, allocations }); })
      .catch((e: unknown) => { if (live) setError(failureRef.current(e)); });
    return () => { live = false; };
  }, [invoiceId, householdId, settled, receiptPage, allocationPage, attempt]);

  const entries = data ? [...data.receipts.content.map(receiptEntry), ...data.allocations.content.map(allocationEntry)].sort((a, b) => b.day.localeCompare(a.day)) : [];

  return <section aria-labelledby="payment-history-title">
    <h3 id="payment-history-title">Lịch sử thu</h3>
    {error && <div className="notice-box notice-warning" role="alert">{error} <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAttempt((n) => n + 1)}>Thử lại</button></div>}
    {!data ? !error && <p className="bill-empty" role="status">Đang tải lịch sử thu…</p>
      : entries.length === 0 ? <p className="bill-empty">Chưa có phiếu thu.</p>
      : <table className="ledger-table compact">
        <thead><tr><th scope="col">Số phiếu</th><th scope="col">Ngày thu</th><th scope="col">Hình thức</th><th scope="col" className="align-right">Số tiền</th></tr></thead>
        <tbody>{entries.map((e) => <tr key={e.key}>
          <td data-label="Số phiếu">{e.code}</td>
          <td data-label="Ngày thu" className="tabular">{e.when}</td>
          <td data-label="Hình thức">{e.method}{e.note && <><br /><small>{e.note}</small></>}</td>
          <td data-label="Số tiền" className="align-right tabular">{e.cancelled ? <><s>{formatVndDecimal(e.amount)}</s><br /><small>{e.cancelled}</small></> : formatVndDecimal(e.amount)}</td>
        </tr>)}</tbody>
      </table>}
    {data && <>
      <Pager page={data.receipts.page} totalPages={data.receipts.totalPages} label="Trang phiếu thu" onPageChange={setReceiptPage} />
      <Pager page={data.allocations.page} totalPages={data.allocations.totalPages} label="Trang phân bổ" onPageChange={setAllocationPage} />
    </>}
  </section>;
}

/** Chỉ mount khi đang mở: mở thì giữ lại nút đã bấm, đóng thì trả focus về đó. */
export function PaymentDetailDialog({ household, onClose }: { household: LiveHousehold; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal?.();
    return () => { if (dialog?.open) dialog.close(); opener?.focus(); };
  }, []);
  const meta = PAYMENT_META[household.paymentStatus];
  return <dialog ref={ref} className="confirm-dialog bill-pay-dialog" aria-label="Chi tiết hóa đơn" onCancel={(e) => { e.preventDefault(); onClose(); }}>
    <div className={`dialog-body ${meta.tone}`}>
      <h2 className="dialog-title">Hóa đơn · {household.apartmentCode}</h2>
      <p className="dialog-consequence">{household.householdCode} · Kỳ {monthLabel(household.period)}</p>
      <span className="bill-pay-tag">{meta.label}</span>
      {household.lines.length > 0 && <table className="ledger-table compact">
        <thead><tr><th scope="col">Khoản phí</th><th scope="col">Cơ sở</th><th scope="col" className="align-right">Thành tiền</th></tr></thead>
        <tbody>{household.lines.map((l) => <tr key={l.feeTypeCode}><td data-label="Khoản phí">{l.feeTypeName}</td><td data-label="Cơ sở">{quantity(l, household)}</td><td data-label="Thành tiền" className="align-right tabular">{formatVndDecimal(l.amount)}</td></tr>)}</tbody>
      </table>}
      <dl className="bill-pay-summary">
        <div><dt>Phải thu</dt><dd>{formatVndDecimal(household.total)}</dd></div>
        <div><dt>Đã nộp</dt><dd>{formatVndDecimal(household.settled)}</dd></div>
        <div className="bill-pay-due"><dt>Còn lại</dt><dd>{formatVndDecimal(household.remaining)}</dd></div>
      </dl>
      <PaymentHistory household={household} />
    </div>
    <div className="dialog-footer"><button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button></div>
  </dialog>;
}
