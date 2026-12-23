import { useEffect, useRef, useState } from 'react';
import type { Line } from '../../api/billing';
import { Icon } from '../../components/Icon';
import { formatAreaM2, formatVndDecimal } from '../../lib/format';
import { formatResidentQuantity } from '../resident/ResidentBillingHistory';
import type { Bill, Bills } from './billingData';
import { Pagination } from './Pagination';

export const quantity = (line: Line, bill: Pick<Bill, 'areaM2'>) => (line.calculationMethod === 'IMPORTED' ? '—' : formatResidentQuantity({ ...line, areaM2: bill.areaM2 }));

function InvoiceDialog({ bill, title, onClose }: { bill: Bill | null; title: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (bill) {
      if (!wasOpenRef.current) {
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        wasOpenRef.current = true;
      }
      if (!dialog.open) dialog.showModal?.();
    } else {
      if (dialog.open) dialog.close();
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        openerRef.current?.focus();
        openerRef.current = null;
      }
    }
  }, [bill]);
  return <dialog ref={ref} className="confirm-dialog" aria-label="Chi tiết hóa đơn" onCancel={(e) => { e.preventDefault(); onClose(); }}>
    {bill && <>
      <div className="dialog-body">
        <h2 className="dialog-title">Hóa đơn · {bill.apartmentCode}</h2>
        <p className="dialog-consequence">{bill.householdCode} · {title}</p>
        <table className="ledger-table compact">
          <thead><tr><th scope="col">Khoản phí</th><th scope="col">Cơ sở</th><th scope="col" className="align-right">Thành tiền</th></tr></thead>
          <tbody>
            {bill.lines.map((l) => <tr key={l.feeTypeCode}><td>{l.feeTypeName}</td><td>{quantity(l, bill)}</td><td className="align-right tabular">{formatVndDecimal(l.amount)}</td></tr>)}
            <tr><td colSpan={2}><strong>Tổng</strong></td><td className="align-right tabular"><strong>{formatVndDecimal(bill.total)}</strong></td></tr>
          </tbody>
        </table>
      </div>
      <div className="dialog-footer"><button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button></div>
    </>}
  </dialog>;
}

export function InvoicePreview({ bills, issued, subtitle, showExclusions }: { bills: Bills; issued: boolean; subtitle: string; showExclusions: boolean }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [mode, setMode] = useState<'cards' | 'table'>('cards');
  const [open, setOpen] = useState<Bill | null>(null);
  const needle = query.trim().toLowerCase();
  const hits = bills.households.filter((h) => !needle || h.householdCode.toLowerCase().includes(needle) || h.apartmentCode.toLowerCase().includes(needle));
  const current = Math.min(page, Math.max(1, Math.ceil(hits.length / size)));
  const shown = hits.slice((current - 1) * size, current * size);
  const detail = (h: Bill) => <button type="button" className="btn btn-ghost btn-sm" aria-label={`Chi tiết ${h.householdCode}`} onClick={() => setOpen(h)}><Icon name="chevron" size={14} /> Chi tiết</button>;

  return <>
    <section className="bill-panel" aria-labelledby="invoice-list-title">
      <div className="bill-panelhead">
        <div><h2 id="invoice-list-title">{issued ? 'Hóa đơn' : 'Hóa đơn dự kiến'}</h2><small>Đối chiếu từng hộ{issued ? '' : ' trước khi phát hành'}.</small></div>
        <div className="bill-switch" role="group" aria-label="Kiểu hiển thị">
          <button type="button" aria-pressed={mode === 'cards'} onClick={() => setMode('cards')}><Icon name="grid" size={15} /> Thẻ</button>
          <button type="button" aria-pressed={mode === 'table'} onClick={() => setMode('table')}><Icon name="list" size={15} /> Bảng</button>
        </div>
      </div>
      <div className="bill-toolbar">
        <label className="bill-search"><Icon name="search" size={16} /><input type="search" aria-label="Tìm hóa đơn" placeholder="Tìm mã hộ hoặc mã căn…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} /></label>
        <label className="bill-size">Mỗi trang<select className="select" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>{[10, 15, 20].map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      {shown.length === 0 ? <p className="bill-empty">Không tìm thấy hộ.</p>
        : mode === 'cards' ? <div className="bill-grid">{shown.map((h) => <article key={h.householdCode} className="bill-invoice">
          <h3>{h.apartmentCode}</h3>
          <small>{h.householdCode}{h.areaM2 ? ` · ${formatAreaM2(h.areaM2)}` : ''}</small>
          {h.status && <span className={`bill-status ${h.status === 'CANCELLED' ? '' : 'good'}`}>{h.status === 'CANCELLED' ? 'Đã hủy' : 'Đã phát hành'}</span>}
          <dl>{h.lines.map((l) => <div key={l.feeTypeCode}><dt>{l.feeTypeName}</dt><dd>{formatVndDecimal(l.amount)}</dd></div>)}<div className="sum"><dt>Tổng</dt><dd>{formatVndDecimal(h.total)}</dd></div></dl>
          {detail(h)}
        </article>)}</div>
        : <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="invoice-list-title"><table className="ledger-table">
          <thead><tr><th scope="col">Mã hộ</th><th scope="col">Mã căn</th><th scope="col" className="align-right">Số dòng phí</th><th scope="col" className="align-right">Tổng tiền</th><th scope="col"><span className="sr-only">Chi tiết</span></th></tr></thead>
          <tbody>{shown.map((h) => <tr key={h.householdCode}><td data-label="Mã hộ">{h.householdCode}</td><td data-label="Mã căn">{h.apartmentCode}</td><td data-label="Số dòng phí" className="align-right">{h.lines.length}</td><td data-label="Tổng tiền" className="align-right tabular">{formatVndDecimal(h.total)}</td><td>{detail(h)}</td></tr>)}</tbody>
        </table></div>}
      <Pagination page={current} size={size} total={hits.length} onPage={setPage} label="Phân trang hộ trong bản trình" />
    </section>
    {showExclusions && <section className="bill-panel" aria-labelledby="exclusion-title">
      <div className="bill-panelhead"><div><h2 id="exclusion-title">Hộ được loại trừ ({bills.exclusions.length})</h2><small>Chỉ kế toán và ban quản trị xem được lý do miễn.</small></div></div>
      {bills.exclusions.length === 0 ? <p className="bill-empty">Không có hộ được miễn.</p>
        : <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="exclusion-title"><table className="ledger-table">
          <thead><tr><th scope="col">Khoản phí</th><th scope="col">Mã hộ</th><th scope="col">Mã căn</th><th scope="col">Lý do</th></tr></thead>
          <tbody>{bills.exclusions.map((x) => <tr key={`${x.feeTypeCode}-${x.householdCode}`}><td data-label="Khoản phí">{x.feeTypeName}</td><td data-label="Mã hộ">{x.householdCode}</td><td data-label="Mã căn">{x.apartmentCode}</td><td data-label="Lý do" className="bill-wrap">{x.reason}</td></tr>)}</tbody>
        </table></div>}
    </section>}
    <InvoiceDialog bill={open} title={subtitle} onClose={() => setOpen(null)} />
  </>;
}
