import { useCallback, useEffect, useRef, useState } from 'react';
import type { PaymentInvoice } from '../../api/payments';
import { StatusBadge } from '../../components/Badge';
import { Icon } from '../../components/Icon';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatBusinessDate, formatVndDecimal } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { loadBills, monthLabel, type Bills } from './billingData';
import { HouseholdPaymentCard } from './HouseholdPaymentCard';
import { changeMessage, countByStatus, diffSettled, filterByStatus, joinHouseholds, PAYMENT_META, PAYMENT_STATUSES, searchHouseholds, totalsOf, type PaymentFilter } from './liveCollection';
import { Pagination } from './Pagination';
import { PaymentDetailDialog } from './PaymentDetailDialog';
import { PaymentStatusFilter } from './PaymentStatusFilter';
import { useLiveCollection } from './useLiveCollection';

const clock = (at: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(at);

/** Tách riêng để đếm ngược mỗi giây không render lại lưới thẻ. */
function Countdown({ nextAt, verb }: { nextAt: number; verb: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [nextAt]);
  return <span>{` · ${verb} sau ${Math.max(0, Math.ceil((nextAt - now) / 1000))} giây`}</span>;
}

export function LiveCollectionTab() {
  const { handleCallFailure } = useAppState();
  const failureRef = useRef(handleCallFailure);
  failureRef.current = handleCallFailure;
  const live = useLiveCollection();
  const { periods, month, rows, updatedAt, failed, paused, halted } = live;
  const period = periods?.find((p) => p.period === month);

  const [filter, setFilter] = useState<PaymentFilter>('ALL');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [mode, setMode] = useState<'cards' | 'table'>('cards');
  const [openId, setOpenId] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  // Dòng phí và loại trừ của hóa đơn đã phát hành là snapshot: tải một lần cho mỗi kỳ, không poll.
  const [loaded, setLoaded] = useState<{ id: number; bills: Bills } | null>(null);
  const [billsFailed, setBillsFailed] = useState(false);
  const [billsAttempt, setBillsAttempt] = useState(0);
  useEffect(() => {
    if (!period) return;
    let current = true;
    setBillsFailed(false);
    loadBills(period, null)
      .then((bills) => { if (current) setLoaded({ id: period.id, bills }); })
      .catch((e: unknown) => { if (current) { setBillsFailed(true); failureRef.current(e); } });
    return () => { current = false; };
  }, [period?.id, billsAttempt]);
  const bills = loaded && loaded.id === period?.id ? loaded.bills : null;

  const previous = useRef<PaymentInvoice[] | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = rows; // rows = null khi đổi kỳ nên lần tải đầu của kỳ mới không thông báo
    if (!before || !rows) return;
    const message = changeMessage(diffSettled(before, rows));
    if (message) setToast(message);
  }, [rows]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const households = rows ? joinHouseholds(rows, bills?.households ?? []) : [];
  const picked = filterByStatus(households, filter);
  const hits = searchHouseholds(picked, query);
  const lastPage = Math.max(1, Math.ceil(hits.length / size));
  const current = Math.min(page, lastPage);
  const shown = hits.slice((current - 1) * size, current * size);
  const totals = totalsOf(picked);
  const counts = countByStatus(households);
  const pickedCodes = new Set(picked.map((h) => h.householdCode));
  const exclusions = bills ? bills.exclusions.filter((x) => filter === 'ALL' || pickedCodes.has(x.householdCode)) : null;
  const opened = households.find((h) => h.invoiceId === openId);

  useEffect(() => { setPage(1); setOpenId(null); }, [month]);
  useEffect(() => { if (rows && page > lastPage) setPage(lastPage); }, [rows, page, lastPage]);

  const choose = (next: PaymentFilter) => { setFilter(next); setPage(1); };
  const openDetail = useCallback((invoiceId: number) => setOpenId(invoiceId), []);
  const refresh = () => { if (billsFailed) setBillsAttempt((n) => n + 1); live.refresh(); };
  const detail = (code: string, invoiceId: number) => <button type="button" className="btn btn-ghost btn-sm" aria-label={`Chi tiết ${code}`} onClick={() => openDetail(invoiceId)}><Icon name="chevron" size={14} /> Chi tiết</button>;

  if (!periods) return failed ? <ErrorRetryPanel message={live.error} onRetry={refresh} /> : <SkeletonRows />;
  if (periods.length === 0) return <EmptyStatePanel title="Chưa có kỳ thu nào được phát hành" description="Tình trạng nộp tiền xuất hiện sau khi Ban quản trị phát hành kỳ thu." />;

  const warning = paused ? 'Đã tạm dừng cập nhật' : failed ? (halted ? 'Đã dừng cập nhật' : 'Mất kết nối') : '';
  const stamp = updatedAt ? clock(updatedAt) : null;
  const amount = (value: string) => (rows ? formatVndDecimal(value) : '—');

  return <>
    <div className="bill-live-bar">
      <div>
        <p>Kỳ {monthLabel(month)}{period ? ` · Hạn nộp ${formatBusinessDate(period.dueDate)}` : ''} · <StatusBadge label="Đã phát hành" tone="paid" /></p>
        <p>
          <span className={`bill-status ${warning ? 'warn' : 'good'}`}>{warning ? `${warning}${stamp ? ` · số liệu lúc ${stamp}` : ''}` : `Cập nhật lúc ${stamp ?? '…'}`}</span>
          {paused ? <span> · di chuyển chuột, chạm hoặc nhấn phím để tiếp tục</span>
            : live.nextAt !== null && <Countdown nextAt={live.nextAt} verb={failed ? 'thử lại' : 'tự tải lại'} />}
        </p>
        <p className="sr-only" role="status">{warning}</p>
      </div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={refresh}><Icon name="refresh" size={14} /> Làm mới</button>
    </div>
    {halted && <div className="notice-box notice-warning" role="alert">{live.error}</div>}
    {billsFailed && <div className="notice-box notice-warning" role="alert">Chưa tải được dòng phí của kỳ. <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBillsAttempt((n) => n + 1)}>Tải lại dòng phí</button></div>}
    <div className="bill-summary">
      <div><small>Số hộ</small><strong>{rows ? totals.households : '—'}</strong></div>
      <div><small>Phải thu</small><strong>{amount(totals.total)}</strong></div>
      <div><small>Đã nộp</small><strong>{amount(totals.settled)}</strong></div>
      <div><small>Còn lại</small><strong>{amount(totals.remaining)}</strong></div>
    </div>
    <div className="bill-live-strip" role="group" aria-label="Số hộ theo tình trạng nộp">
      {PAYMENT_STATUSES.map((status) => <button key={status} type="button" className={`btn btn-secondary ${PAYMENT_META[status].tone}`} aria-pressed={filter === status} onClick={() => choose(filter === status ? 'ALL' : status)}>
        <span className="bill-pay-tag">{PAYMENT_META[status].label}</span><strong>{rows ? counts[status] : '—'}</strong>
      </button>)}
    </div>
    <section className="bill-panel" aria-labelledby="live-list-title">
      <div className="bill-panelhead">
        <div><h2 id="live-list-title">Tình trạng thu theo hộ</h2><small>{rows ? `${hits.length} kết quả / ${households.length} hộ · ` : ''}Chỉ xem, ghi nhận tiền ở màn Thu tiền mặt</small></div>
        <div className="bill-switch" role="group" aria-label="Kiểu hiển thị">
          <button type="button" aria-pressed={mode === 'cards'} onClick={() => setMode('cards')}><Icon name="grid" size={15} /> Thẻ</button>
          <button type="button" aria-pressed={mode === 'table'} onClick={() => setMode('table')}><Icon name="list" size={15} /> Bảng</button>
        </div>
      </div>
      <div className="bill-toolbar">
        <label className="bill-search"><Icon name="search" size={16} /><input type="search" aria-label="Tìm mã hộ hoặc mã căn" placeholder="Tìm mã hộ hoặc mã căn…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} /></label>
        <select className="select" aria-label="Kỳ thu" value={month} onChange={(e) => { setPage(1); live.select(e.target.value); }}>
          {periods.map((p) => <option key={p.id} value={p.period}>Kỳ {monthLabel(p.period)}</option>)}
        </select>
        <PaymentStatusFilter value={filter} onChange={choose} />
        <label className="bill-size">Mỗi trang<select className="select" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>{[10, 15, 20].map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      {!rows ? (failed ? <ErrorRetryPanel message={live.error} onRetry={refresh} /> : <SkeletonRows />)
        : rows.length === 0 ? <div className="bill-empty"><h3>Kỳ này chưa có hóa đơn</h3></div>
        : shown.length === 0 ? <div className="bill-empty"><h3>Không có hộ phù hợp</h3><p>Thử trạng thái hoặc từ khóa khác.</p></div>
        : mode === 'cards' ? <div className="bill-grid bill-live-grid">{shown.map((h) => <HouseholdPaymentCard key={h.invoiceId} household={h} onDetail={openDetail} />)}</div>
        : <div className="table-scroll bill-live-table" tabIndex={0} role="region" aria-labelledby="live-list-title"><table className="ledger-table">
          <thead><tr><th scope="col">Mã hộ</th><th scope="col">Mã căn</th><th scope="col">Trạng thái</th><th scope="col" className="align-right">Phải thu</th><th scope="col" className="align-right">Đã nộp</th><th scope="col" className="align-right">Còn lại</th><th scope="col"><span className="sr-only">Chi tiết</span></th></tr></thead>
          <tbody>{shown.map((h) => <tr key={h.invoiceId}>
            <td data-label="Mã hộ">{h.householdCode}</td>
            <td data-label="Mã căn">{h.apartmentCode}</td>
            <td data-label="Trạng thái"><span className={`bill-pay-tag ${PAYMENT_META[h.paymentStatus].tone}`}>{PAYMENT_META[h.paymentStatus].label}</span></td>
            <td data-label="Phải thu" className="align-right tabular">{formatVndDecimal(h.total)}</td>
            <td data-label="Đã nộp" className="align-right tabular">{formatVndDecimal(h.settled)}</td>
            <td data-label="Còn lại" className="align-right tabular">{formatVndDecimal(h.remaining)}</td>
            <td>{detail(h.householdCode, h.invoiceId)}</td>
          </tr>)}</tbody>
        </table></div>}
      <Pagination page={current} size={size} total={hits.length} onPage={setPage} label="Phân trang hộ theo tình trạng nộp" />
    </section>
    <section className="bill-panel" aria-labelledby="live-exclusion-title">
      <div className="bill-panelhead"><div><h2 id="live-exclusion-title">Hộ được loại trừ{exclusions ? ` (${exclusions.length})` : ''}</h2><small>Theo bộ lọc trạng thái. Chỉ kế toán và ban quản trị xem được lý do miễn.</small></div></div>
      {!exclusions ? <p className="bill-empty" role="status">{billsFailed ? 'Chưa tải được danh sách miễn.' : 'Đang tải danh sách miễn…'}</p>
        : exclusions.length === 0 ? <p className="bill-empty">Không có hộ được miễn.</p>
        : <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="live-exclusion-title"><table className="ledger-table">
          <thead><tr><th scope="col">Khoản phí</th><th scope="col">Mã hộ</th><th scope="col">Mã căn</th><th scope="col">Lý do</th></tr></thead>
          <tbody>{exclusions.map((x) => <tr key={`${x.feeTypeCode}-${x.householdCode}`}><td data-label="Khoản phí">{x.feeTypeName}</td><td data-label="Mã hộ">{x.householdCode}</td><td data-label="Mã căn">{x.apartmentCode}</td><td data-label="Lý do" className="bill-wrap">{x.reason}</td></tr>)}</tbody>
        </table></div>}
    </section>
    {opened && <PaymentDetailDialog household={opened} onClose={() => setOpenId(null)} />}
    {toast && <div className="toast" role="status">{toast}</div>}
  </>;
}
