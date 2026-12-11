import { useEffect, useRef, useState } from 'react';
import type { Period } from '../../api/billing';
import { getCharge, saveCharge, type ChargeHousehold } from '../../api/charges';
import { ApiHttpError } from '../../api/client';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { formatVndDecimal } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { formatResidentQuantity } from '../resident/ResidentBillingHistory';
import { feeTotal, lineOf, METHOD_LABEL, monthLabel, serviceOf, sumAmounts, unitText, type Bill, type Bills, type Fee } from './billingData';
import { FeeImportPanel } from './FeeImportPanel';
import { Pagination } from './Pagination';
import { useLeaveGuard } from './useLeaveGuard';

interface Row { householdId: number | null; householdCode: string; apartmentCode: string; selected: boolean; reasonText: string; amountText: string; saved: boolean }
type Filter = 'all' | 'on' | 'off' | 'missing';
const AMOUNT = /^\d{1,10}$/;
const fromServer = (h: ChargeHousehold): Row => ({ householdId: h.householdId, householdCode: h.householdCode, apartmentCode: h.apartmentCode, selected: h.selected, saved: h.selected, reasonText: h.reason ?? '', amountText: h.amount == null ? '' : String(h.amount).replace(/\.0+$/, '') });

interface Props {
  period: Period;
  fee: Fee;
  bills: Bills | null;
  editable: boolean;
  canImport: boolean;
  generation: number;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onBack: () => void;
  onSaved: (message: string) => void;
  onChanged: () => void;
  onAuthError: (error: unknown) => void;
}

export function FeeWorkspace({ period, fee, bills, editable, canImport, generation, busy, onBusy, onBack, onSaved, onChanged, onAuthError }: Props) {
  const { handleCallFailure } = useAppState();
  const [loaded, setLoaded] = useState<Row[] | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [allReason, setAllReason] = useState('');
  const [allAmount, setAllAmount] = useState('');
  const [error, setError] = useState('');
  const [flagMissing, setFlagMissing] = useState(false);
  const focusCode = useRef<string | null>(null);
  const service = serviceOf(fee.code);
  const canEdit = editable && fee.excludable && fee.feeTypeId !== null;
  const billByCode = new Map<string, Bill>((bills?.households ?? []).map((h) => [h.householdCode, h]));

  const fail = (e: unknown) => {
    if (e instanceof ApiHttpError && e.problem.status === 401) { onAuthError(e); return; }
    if (e instanceof ApiHttpError && e.problem.code === 'INVALID_AMOUNT') { setError('Số tiền phải là số nguyên từ 0 đến 9999999999.'); return; }
    setError(handleCallFailure(e));
  };

  // Kỳ đang sửa đọc danh sách sống; tải lại sau mỗi lượt ghi để không lưu đè bằng dữ liệu cũ.
  useEffect(() => {
    if (!canEdit) return;
    let live = true;
    setLoaded(null); setRows(null);
    getCharge(period.id, fee.feeTypeId!).then((v) => { if (live) { const next = v.households.map(fromServer); setLoaded(next); setRows(next); setVersion(v.version); } }).catch((e: unknown) => { if (live) fail(e); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period.id, fee.feeTypeId, canEdit, generation]);

  // Kỳ đã khóa hoặc khoản bắt buộc: chỉ hiện dữ liệu đã tính hoặc đã trình, không đọc danh sách sống.
  const reasons = new Map((bills?.exclusions ?? []).filter((x) => x.feeTypeCode === fee.code).map((x) => [x.householdCode, x.reason]));
  const readOnlyRows: Row[] = (bills?.households ?? []).map((h) => ({ householdId: null, householdCode: h.householdCode, apartmentCode: h.apartmentCode, selected: !reasons.has(h.householdCode), saved: !reasons.has(h.householdCode), reasonText: reasons.get(h.householdCode) ?? '', amountText: '' }));
  const all = canEdit ? rows ?? [] : readOnlyRows;
  const waiting = canEdit ? !rows : !bills;
  const dirty = canEdit && !!rows && !!loaded && JSON.stringify(rows) !== JSON.stringify(loaded);
  const { asking, guard, stay, discard } = useLeaveGuard(dirty);

  const missingAmount = (r: Row) => !!service && canEdit && r.selected && r.amountText.trim() === '';
  const needle = query.trim().toLowerCase();
  const hits = all.filter((r) => (!needle || r.householdCode.toLowerCase().includes(needle) || r.apartmentCode.toLowerCase().includes(needle))
    && (filter === 'all' || (filter === 'on' && r.selected) || (filter === 'off' && !r.selected) || (filter === 'missing' && missingAmount(r))));
  const current = Math.min(page, Math.max(1, Math.ceil(hits.length / size)));
  const shown = hits.slice((current - 1) * size, current * size);
  const hitCodes = new Set(hits.map((r) => r.householdCode));
  const update = (match: (r: Row) => boolean, patch: Partial<Row>) => setRows((list) => list && list.map((r) => (match(r) ? { ...r, ...patch } : r)));
  const toggle = (match: (r: Row) => boolean, selected: boolean) => update(match, { selected });

  useEffect(() => {
    if (!focusCode.current) return;
    const field = document.querySelector<HTMLElement>(`[data-household="${focusCode.current}"] textarea`);
    if (field) { field.focus(); focusCode.current = null; }
  });

  const save = async () => {
    if (!canEdit || !rows || busy) return;
    setError('');
    const excluded = rows.filter((r) => !r.selected);
    const missingReason = excluded.findIndex((r) => !r.reasonText.trim());
    if (missingReason >= 0) {
      const target = excluded[missingReason];
      setFlagMissing(true); setQuery(''); setFilter('all'); setPage(Math.floor(rows.indexOf(target) / size) + 1);
      focusCode.current = target.householdCode;
      setError('Nhập lý do cho mọi hộ bị bỏ tick.');
      return;
    }
    const picked = service ? rows.filter((r) => r.selected) : [];
    if (picked.some((r) => !AMOUNT.test(r.amountText.trim()))) { setError('Mọi hộ đang tick cần số tiền là số nguyên từ 0 đến 9999999999.'); return; }
    onBusy(true);
    try {
      await saveCharge(period.id, fee.feeTypeId!, {
        version,
        excluded: excluded.map((r) => ({ householdId: r.householdId!, reason: r.reasonText.trim() })),
        amounts: picked.map((r) => ({ householdId: r.householdId!, amount: r.amountText.trim() })),
      });
      onSaved(`Đã lưu ${fee.name}.`);
    } catch (e) {
      fail(e);
      if (e instanceof ApiHttpError && e.problem.code === 'STALE_VERSION') onChanged();
    } finally {
      onBusy(false);
    }
  };

  const amountOf = (r: Row): string | null => (service && canEdit ? (AMOUNT.test(r.amountText.trim()) ? r.amountText.trim() : null) : lineOf(billByCode.get(r.householdCode), fee.code)?.amount ?? null);
  const draftTotal = canEdit ? sumAmounts((rows ?? []).filter((r) => r.selected).map((r) => amountOf(r) ?? '0')) : bills ? feeTotal(bills, fee.code) : '0';
  // Số tiền tính sẵn lấy từ bản xem trước: chưa tải được thì để "—", không hiện 0 đ.
  const unknown = !service && !bills;
  // Hộ đã lưu là chịu phí nhưng không có dòng (ví dụ 0 thành viên) thì không tính.
  const charged = all.filter((r) => r.selected && ((canEdit && (!!service || !r.saved || !bills)) || !!lineOf(billByCode.get(r.householdCode), fee.code))).length;
  const off = all.filter((r) => !r.selected).length;
  const unfinished = service ? all.filter(missingAmount).length : all.filter((r) => !r.selected && !r.reasonText.trim()).length;
  const price = bills?.households.flatMap((h) => h.lines).find((l) => l.feeTypeCode === fee.code)?.unitPrice;
  const kind = !fee.excludable ? 'Khoản bắt buộc, không thể miễn' : fee.code.startsWith('CUSTOM_') ? 'Loại phí tự tạo' : 'Có thể chọn hộ chịu phí';

  return <div className="bill-view">
    <header className="bill-heading">
      <div>
        <button type="button" className="bill-back" disabled={busy} onClick={() => guard(onBack)}><Icon name="arrow-left" size={15} /> Các khoản phí của kỳ</button>
        <h1>{fee.name}</h1>
        <p>{price == null && fee.method !== 'IMPORTED' ? METHOD_LABEL[fee.method] ?? fee.method : unitText(fee.method, price)} · {kind} · Kỳ {monthLabel(period.period)}</p>
      </div>
      <span className={`bill-status ${canEdit ? 'good' : ''}`}>{canEdit ? 'Có thể chỉnh sửa' : 'Chỉ đọc'}</span>
    </header>
    <div className="bill-summary">
      <div><small>Tổng tiền khoản phí</small><strong>{waiting || unknown ? '—' : formatVndDecimal(draftTotal)}</strong></div>
      <div><small>Hộ chịu phí</small><strong>{waiting ? '—' : `${charged} / ${all.length}`}</strong></div>
      <div><small>Hộ được miễn</small><strong>{waiting ? '—' : off}</strong></div>
      <div><small>{service ? 'Chưa nhập tiền' : 'Thiếu lý do'}</small><strong>{waiting ? '—' : unfinished}</strong></div>
    </div>
    {!fee.excludable && <p className="bill-note">Khoản phí bắt buộc. Thành tiền được tính tự động từ dữ liệu hộ; không thể bỏ chọn.</p>}
    {fee.excludable && !canEdit && <p className="bill-note">Danh sách đã khóa hoặc bạn không có quyền chỉnh sửa.</p>}
    {error && <p className="banner banner-error" role="alert">{error}</p>}
    <section className="bill-panel" aria-labelledby="house-list-title">
      <div className="bill-panelhead">
        <div><h2 id="house-list-title">Danh sách hộ gia đình</h2><small>{hits.length} kết quả / {all.length} hộ</small></div>
        <label className="bill-size">Mỗi trang<select className="select" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>{[10, 15, 20].map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      {service && (period.status === 'DRAFT' || period.status === 'PENDING_APPROVAL') && <FeeImportPanel periodId={period.id} periodCode={period.period} service={service} canWrite={canImport} pending={period.status === 'PENDING_APPROVAL'} dirty={dirty}
        missing={bills?.missing.find((m) => m.service === service)?.householdCodes ?? []} generation={generation} busy={busy} onBusy={onBusy} onChanged={onChanged} onAuthError={onAuthError} />}
      <div className="bill-toolbar">
        <label className="bill-search"><Icon name="search" size={16} /><input type="search" aria-label="Tìm mã hộ hoặc mã căn" placeholder="Tìm mã hộ hoặc mã căn…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} /></label>
        <select className="select" aria-label="Lọc hộ" value={filter} onChange={(e) => { setFilter(e.target.value as Filter); setPage(1); }}>
          <option value="all">Tất cả hộ</option>
          {fee.excludable && <><option value="on">Chịu phí</option><option value="off">Được miễn</option></>}
          {service && canEdit && <option value="missing">Chưa nhập tiền</option>}
        </select>
        {canEdit && <small>Thao tác hàng loạt áp dụng cho toàn bộ kết quả lọc</small>}
      </div>
      {canEdit && rows && <details className="bill-bulk">
        <summary>Thao tác hàng loạt</summary>
        <div className="s08-actions">
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => toggle((r) => hitCodes.has(r.householdCode), true)}>Chọn tất cả</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => toggle((r) => hitCodes.has(r.householdCode), false)}>Bỏ chọn tất cả</button>
        </div>
        <div className="bill-bulkgrid">
          <div>
            <label className="form-field">Lý do chung<input className="input" maxLength={255} placeholder="Ví dụ: căn để trống" value={allReason} onChange={(e) => setAllReason(e.target.value)} /></label>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !allReason.trim()} onClick={() => update((r) => hitCodes.has(r.householdCode) && !r.selected, { reasonText: allReason })}>Điền lý do cho hộ bỏ tick</button>
          </div>
          {service && <div>
            <label className="form-field">Số tiền chung<input className="input" inputMode="numeric" placeholder="0" value={allAmount} onChange={(e) => setAllAmount(e.target.value)} /></label>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !AMOUNT.test(allAmount.trim())} onClick={() => update((r) => hitCodes.has(r.householdCode) && r.selected, { amountText: allAmount.trim() })}>Điền số tiền cho hộ đang tick</button>
          </div>}
        </div>
        <p className="field-hint">Lý do chỉ áp dụng cho hộ bỏ chọn; số tiền chỉ áp dụng cho hộ đang chọn. Không tự động lưu.</p>
      </details>}
      {waiting ? <p className="bill-empty" role="status">{error ? 'Chưa tải được danh sách hộ.' : 'Đang tải…'}</p>
        : shown.length === 0 ? <div className="bill-empty"><h3>Không tìm thấy hộ</h3><p>Thử từ khóa hoặc bộ lọc khác.</p></div>
        : <ul className="bill-grid">{shown.map((r) => {
          const bill = billByCode.get(r.householdCode);
          const line = lineOf(bill, fee.code);
          const excluded = !r.selected;
          return <li key={r.householdCode} data-household={r.householdCode} className={excluded ? 'bill-house excluded' : 'bill-house'}>
            <div className="bill-househead">
              <div><h3>{r.apartmentCode}</h3><span>{r.householdCode}</span></div>
              {!fee.excludable ? <Icon name="lock" size={16} title="Bắt buộc" />
                : <input type="checkbox" aria-label={`Hộ ${r.householdCode} chịu phí`} checked={r.selected} disabled={!canEdit || busy} onChange={(e) => toggle((x) => x.householdCode === r.householdCode, e.target.checked)} />}
            </div>
            {excluded ? <>
              <span className="bill-status warn">Được miễn</span>
              <label className="bill-field">Lý do miễn<textarea maxLength={255} aria-label={`Lý do ${r.householdCode}`} placeholder="Bắt buộc nhập lý do" readOnly={!canEdit} disabled={busy} value={r.reasonText} onChange={(e) => update((x) => x.householdCode === r.householdCode, { reasonText: e.target.value })} /></label>
              {flagMissing && !r.reasonText.trim() && <span className="field-error">Chưa có lý do</span>}
            </> : service && canEdit ? <>
              <label className="bill-field bill-bottom">Số tiền (đ)<input className="input" inputMode="numeric" aria-label={`Số tiền ${r.householdCode}`} placeholder="Chưa nhập" disabled={busy} value={r.amountText} onChange={(e) => update((x) => x.householdCode === r.householdCode, { amountText: e.target.value })} /></label>
              <span className={`bill-status ${r.amountText.trim() === '' ? 'warn' : 'good'}`}>{r.amountText.trim() === '' ? 'Chưa nhập' : 'Đã nhập'}</span>
            </> : <>
              <span className="bill-calc">{line ? (fee.method === 'IMPORTED' ? 'Số tiền dịch vụ' : fee.method === 'PER_HOUSEHOLD' ? unitText(fee.method, line.unitPrice) : `${formatResidentQuantity({ ...line, areaM2: bill?.areaM2 })} × ${formatVndDecimal(line.unitPrice)}`) : !bills ? 'Chưa tính được' : r.saved ? 'Không phát sinh' : 'Tính sau khi lưu'}</span>
              <strong className="bill-amount">{line ? formatVndDecimal(line.amount) : r.saved && bills ? formatVndDecimal('0') : '—'}</strong>
            </>}
          </li>;
        })}</ul>}
      <Pagination page={current} size={size} total={hits.length} onPage={setPage} label="Phân trang hộ" />
    </section>
    <div className="bill-footer">
      <div role="status"><strong>{dirty ? 'Có thay đổi chưa lưu' : 'Danh sách hiện tại'}</strong><small>{dirty ? 'Lưu để cập nhật kỳ thu.' : 'Các thay đổi chỉ có hiệu lực sau khi lưu.'}</small></div>
      <div className="s08-actions">
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => guard(onBack)}>{canEdit ? 'Đóng' : 'Quay lại'}</button>
        {canEdit && <button type="button" className="btn btn-primary" disabled={busy || !rows} onClick={() => void save()}><Icon name="check" size={16} /> Lưu danh sách</button>}
      </div>
    </div>
    <ConfirmDialog open={asking} title="Bỏ thay đổi chưa lưu?" consequence="Các chỉnh sửa trong khoản phí này chưa được lưu. Bạn có thể ở lại để lưu danh sách." confirmLabel="Bỏ thay đổi" confirmTone="danger" onCancel={stay} onConfirm={discard} />
  </div>;
}
