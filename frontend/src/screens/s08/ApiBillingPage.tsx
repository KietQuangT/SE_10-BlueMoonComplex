import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPeriod, listBillingPeriods, missingRates, periodAction, updatePeriod, type Page, type Period } from '../../api/billing';
import { getPeriodDetail, listCharges, type Charge } from '../../api/charges';
import { ApiHttpError } from '../../api/client';
import { StatusBadge } from '../../components/Badge';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormDialog } from '../../components/FormDialog';
import { Icon, type IconName } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatBusinessDate, formatVndDecimal } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { feeLines, feesFromBills, feeTotal, loadBills, METHOD_LABEL, monthLabel, serviceOf, STATUS_LABEL, unitText, type Bills, type Fee } from './billingData';
import { SERVICE_LABEL } from './FeeImportPanel';
import { FeeWorkspace } from './FeeWorkspace';
import { InvoicePreview } from './InvoicePreview';
import { LiveCollectionTab } from './LiveCollectionTab';
import { Pager } from './Pager';

const TABS = [['periods', 'Bản trình'], ['live', 'Thời gian thực']] as const;
const actions: Record<string, string> = { SUBMIT: 'Trình duyệt', WITHDRAW: 'Rút trình', RETURN: 'Trả lại', ISSUE: 'Phát hành', CANCEL: 'Hủy kỳ' };
const FOOTER: Record<string, string> = { DRAFT: 'Kiểm tra trước khi trình', PENDING_APPROVAL: 'Chờ ban quản trị phê duyệt', ISSUED: 'Đã phát hành', CANCELLED: 'Kỳ thu đã hủy' };
function thisMonth() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).format(new Date()); }
const tone = (status: string) => (status === 'ISSUED' ? 'paid' : status === 'PENDING_APPROVAL' ? 'pending' : 'neutral');
const feeIcon = (fee: Fee): IconName =>
  fee.code === 'ELECTRICITY_FEE' ? 'zap' : fee.code === 'WATER_FEE' ? 'drop' : fee.code === 'INTERNET_FEE' ? 'wifi'
    : fee.method === 'PER_VEHICLE' ? 'car' : fee.code.includes('MANAGEMENT') ? 'building' : /WASTE|GARBAGE/.test(fee.code) ? 'trash' : 'coins';

let savedDraft: { username: string; period: string; dueDate: string; selected: Period | null; reason: string; action: string; dialog: 'create' | 'due' | null } | null = null;

export function ApiBillingPage() {
  const { user, handleCallFailure } = useAppState();
  const saved = savedDraft && savedDraft.username === user?.username ? savedDraft : null;
  const [data, setData] = useState<Page<Period> | null>(null);
  const [currentPeriod, setCurrentPeriod] = useState<Period | null>(null);
  const [page, setPage] = useState(0);
  const [generation, setGeneration] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('periods');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Period | null>(() => saved?.selected ?? null);
  const [view, setView] = useState<'period' | 'fee' | 'preview'>('period');
  const [feeCode, setFeeCode] = useState('');
  const [revision, setRevision] = useState<number | null>(null);
  const [charges, setCharges] = useState<Charge[] | null>(null);
  const [bills, setBills] = useState<Bills | null>(null);
  const [period, setPeriod] = useState(() => saved?.period ?? thisMonth());
  const [rateCheck, setRateCheck] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [missingRateNames, setMissingRateNames] = useState<string[]>([]);
  const [rateCheckError, setRateCheckError] = useState('');
  const [dueDate, setDueDate] = useState(() => saved?.dueDate ?? '');
  const [dialog, setDialog] = useState<'create' | 'due' | null>(() => saved?.dialog ?? null);
  const [action, setAction] = useState(() => saved?.action ?? '');
  const [reason, setReason] = useState(() => saved?.reason ?? '');
  const currentMonth = thisMonth();
  const maxMonth = `${Number(currentMonth.slice(0, 4)) + 1}${currentMonth.slice(4)}`;
  // Hạn nộp phải nằm trong tháng của kỳ. Ngày 0 của tháng sau là ngày cuối tháng này.
  const dueRange = /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
    ? { min: `${period}-01`, max: `${period}-${new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5)), 0)).getUTCDate()}` }
    : {};
  const top = useRef<HTMLDivElement>(null);
  const failureRef = useRef<(error: unknown) => void>(() => {});
  failureRef.current = failure;

  useEffect(() => {
    let live = true;
    setLoading(true); setError('');
    listBillingPeriods(page).then(async (result) => {
      if (!live) return;
      setData(result);
      setCurrentPeriod(null);
      // Trang đầu có thể chỉ chứa các kỳ tương lai. Bộ lọc tháng lấy kỳ mới nhất của tháng hiện tại.
      if (page > 0 || (result.totalPages > 1 && result.content.every((p) => p.period > currentMonth))) {
        const current = await listBillingPeriods(0, currentMonth);
        if (live) setCurrentPeriod(current.content[0] ?? null);
      } else {
        setCurrentPeriod(result.content.find((p) => p.period === currentMonth) ?? null);
      }
    }).catch((e: unknown) => { if (live) failureRef.current(e); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [page, generation, currentMonth]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    loadBills(selected, revision).then((v) => { if (live) setBills(v); }).catch((e: unknown) => { if (live) { setBills(null); failureRef.current(e); } });
    return () => { live = false; };
  }, [selected, revision, generation]);

  // /charges chỉ mở cho kỳ nháp và chờ duyệt (409 ở trạng thái khác).
  useEffect(() => {
    if (!selected || !['DRAFT', 'PENDING_APPROVAL'].includes(selected.status)) return;
    let live = true;
    listCharges(selected.id).then((v) => { if (live) setCharges(v); }).catch((e: unknown) => { if (live) failureRef.current(e); });
    return () => { live = false; };
  }, [selected?.id, selected?.status, generation]);

  useEffect(() => { top.current?.scrollIntoView?.({ block: 'start' }); }, [view, selected?.id]);

  useEffect(() => {
    if (dialog !== 'create' || user?.role !== 'ACCOUNTANT' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return;
    let live = true;
    setRateCheck('loading'); setMissingRateNames([]); setRateCheckError('');
    missingRates(period).then((rates) => {
      if (live) { setMissingRateNames(rates.map((rate) => rate.name)); setRateCheck('ready'); }
    }).catch((e: unknown) => {
      if (!live) return;
      // 401 đi qua failure() để giữ lại form đang nhập.
      if (e instanceof ApiHttpError && e.problem.status === 401) { failureRef.current(e); return; }
      setRateCheckError(handleCallFailure(e)); setRateCheck('error');
    });
    return () => { live = false; };
  }, [dialog, period, user?.role]);

  function failure(e: unknown) {
    if (e instanceof ApiHttpError && e.problem.code === 'STALE_VERSION') setSelected(null);
    if (e instanceof ApiHttpError && e.problem.status === 401 && user) savedDraft = { username: user.username, period, dueDate, selected, reason, dialog, action: ['RETURN', 'CANCEL'].includes(action) ? action : '' };
    if (e instanceof ApiHttpError && e.problem.code === 'BILLING_INPUT_CHANGED') {
      handleCallFailure(e);
      setSelected(null);
      setError('Dữ liệu tính phí đã thay đổi. Kế toán cần rút và trình lại kỳ thu.');
    } else setError(handleCallFailure(e));
  }

  function open(p: Period) {
    setSelected(p); setView('period'); setFeeCode(''); setRevision(null); setCharges(null); setBills(null);
    setDueDate(p.dueDate); setPeriod(p.period); setError(''); setNotice('');
  }
  const close = () => { savedDraft = null; setSelected(null); setError(''); };

  // Ghi danh sách hộ hoặc import làm tăng version kỳ: đọc lại kỳ để nút Trình dùng version mới.
  function reload(id: number) {
    getPeriodDetail(id).then((v) => { setSelected(v); setGeneration((n) => n + 1); }).catch((e: unknown) => { failureRef.current(e); setGeneration((n) => n + 1); });
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!dueDate || !e.currentTarget.checkValidity()) { setError('Ngày hạn nộp chưa hợp lệ. Kiểm tra rồi thử lại.'); return; }
    setBusy(true); setError('');
    try {
      const result = dialog === 'due' && selected ? await updatePeriod(selected.id, dueDate, selected.version) : await createPeriod(period, dueDate);
      savedDraft = null;
      setDialog(null);
      if (dialog === 'due') setSelected(result); else open(result);
      setGeneration((n) => n + 1);
    } catch (err) { failure(err); } finally { setBusy(false); }
  }

  async function execute() {
    if (!selected || busy) return;
    if (['RETURN', 'CANCEL'].includes(action) && !reason.trim()) { setError('Nhập lý do trước khi xác nhận.'); return; }
    setBusy(true); setError('');
    try {
      const body = action === 'ISSUE' ? { version: selected.version, revision: selected.latestRevision } : ['RETURN', 'CANCEL'].includes(action) ? { version: selected.version, reason: reason.trim() } : { version: selected.version };
      await periodAction(selected.id, action.toLowerCase(), body);
      savedDraft = null;
      setNotice(`Đã ${actionLabel.toLowerCase()} kỳ ${monthLabel(selected.period)}.`);
      setAction(''); setReason(''); setSelected(null); setGeneration((n) => n + 1);
    } catch (e) { failure(e); setAction(''); } finally { setBusy(false); }
  }

  const accountant = user?.role === 'ACCOUNTANT';
  const editableDraft = accountant && selected?.status === 'DRAFT' && selected.editable && selected.allowedActions.includes('UPDATE');
  const futureDraft = accountant && selected?.status === 'DRAFT' && selected.period > currentMonth;
  const draftHint = futureDraft ? `Trình được từ 01/${monthLabel(selected.period)}` : null;
  const canCancelDraft = accountant && selected?.status === 'DRAFT' && selected.allowedActions.includes('CANCEL');
  const cancellingDraft = action === 'CANCEL' && canCancelDraft;
  const actionLabel = cancellingDraft ? 'Hủy nháp' : actions[action] ?? '';
  const snapshot = selected && selected.status !== 'DRAFT';
  const live: Fee[] | null = charges && selected && ['DRAFT', 'PENDING_APPROVAL'].includes(selected.status)
    ? charges.map((c) => ({ ...c, method: c.calculationMethod })) : null;
  const billed = bills ? feesFromBills(bills) : [];
  // Kỳ chờ duyệt phải khớp bản trình: bỏ khoản không có trong đó, giữ khoản import để kế toán còn nhập lại.
  const fees: Fee[] = !live ? billed : !snapshot || !bills ? live : [
    ...live.filter((f) => serviceOf(f.code) || billed.some((b) => b.code === f.code) || bills.exclusions.some((x) => x.feeTypeCode === f.code)),
    ...billed.filter((b) => !live.some((f) => f.code === b.code)),
  ];
  const fee = fees.find((f) => f.code === feeCode);
  const missing = bills?.missing ?? [];
  const missingText = missing.map((m) => SERVICE_LABEL[m.service as keyof typeof SERVICE_LABEL] ?? m.service).join(', ');

  const cards = fees.map((f) => {
    const service = serviceOf(f.code);
    const lacking = service ? missing.find((m) => m.service === service)?.householdCodes.length ?? 0 : 0;
    const status = service && f.importMode === 'NOT_COLLECTED' ? { text: 'Không thu kỳ này', tone: '' }
      : lacking ? { text: `${lacking} hộ chưa nhập`, tone: 'warn' }
      : service && !snapshot && f.importMode !== 'IMPORTED' ? { text: 'Chưa nhập', tone: 'warn' }
      : { text: 'Đã chuẩn bị', tone: 'good' };
    const excluded = bills ? bills.exclusions.filter((x) => x.feeTypeCode === f.code).length : f.excludedCount;
    return { fee: f, status, excluded, lines: bills ? feeLines(bills, f.code) : [] };
  });
  const ready = cards.filter((c) => c.status.tone !== 'warn').length;

  const offered = selected ? Object.entries(actions).filter(([key]) => selected.allowedActions.includes(key)
    && (key !== 'CANCEL' || (user?.role === 'ADMIN' && selected.status === 'ISSUED'))
    && (key !== 'SUBMIT' || (revision === null && bills?.revision === null && bills.version === selected.version))
    && (key !== 'ISSUE' || (!!bills && bills.revision === selected.latestRevision && bills.version === selected.version))) : [];

  function askAction(key: string) {
    setReason(''); setError(''); setAction(key);
  }

  const cancelDraftButton = canCancelDraft && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => askAction('CANCEL')}>Hủy nháp</button>;

  const banners = <>
    {notice && <p className="banner banner-success" role="status">{notice}</p>}
    {error && !action && !dialog && (data || selected) && <div role="alert" className="notice-box notice-warning">{error}{view !== 'fee' && <> <button type="button" className="btn btn-secondary" onClick={() => setGeneration((n) => n + 1)}>Tải lại</button></>}</div>}
  </>;
  const reasons = selected && <>
    {selected.returnReason && <p className="notice-box notice-warning">Lý do trả lại: {selected.returnReason}</p>}
    {selected.cancelReason && <p className="notice-box notice-warning">Lý do hủy: {selected.cancelReason}</p>}
    {missing.length > 0 && editableDraft && <p className="notice-box notice-warning">Còn thiếu dữ liệu import: {missingText}.</p>}
  </>;

  return <div ref={top} className="wayfinding-page finance-page bill-page">
    {!selected && <>
      <ScreenHeader screenCode="M-24" contract="api-live" title="Kỳ thu bắt buộc" description="Theo dõi, trình duyệt và phát hành kỳ thu theo tháng."
        actions={accountant && tab === 'periods' ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => { setError(''); setPeriod(currentMonth); setDueDate(''); setRateCheck('loading'); setDialog('create'); }}><Icon name="plus" size={16} /> Tạo kỳ thu</button> : undefined} />
      <div className="tab-strip page-tabs" role="tablist" aria-label="Kiểu xem kỳ thu">
        {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tab-btn${tab === key ? ' active' : ''}`} onClick={() => { if (key === 'periods' && tab !== key) setGeneration((n) => n + 1); setTab(key); }}>{label}</button>)}
      </div>
      {tab === 'live' ? <LiveCollectionTab /> : <>
      {banners}
      {loading ? <SkeletonRows /> : !data ? <ErrorRetryPanel message={error} onRetry={() => setGeneration((n) => n + 1)} /> : data.content.length === 0
        ? <EmptyStatePanel title="Chưa có kỳ thu" description="Kỳ thu được lập sẽ hiển thị tại đây." />
        : <section className="bill-panel" aria-labelledby="period-list-title">
          <div className="bill-panelhead"><div><h2 id="period-list-title">Danh sách kỳ thu</h2><small>Chọn một kỳ để chuẩn bị các khoản phí.</small></div><span className="bill-status">{data.totalElements} kỳ</span></div>
          {currentPeriod && currentPeriod.id !== data.content[0]?.id && <div className="bill-panelhead">
            <div><strong>Kỳ tháng này · {monthLabel(currentMonth)}</strong><div><StatusBadge label={STATUS_LABEL[currentPeriod.status] ?? currentPeriod.status} tone={tone(currentPeriod.status)} /></div></div>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => open(currentPeriod)}>Mở kỳ tháng này</button>
          </div>}
          <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="period-list-title">
            <table className="ledger-table">
              <thead><tr><th scope="col">Kỳ thu</th><th scope="col">Hạn nộp</th><th scope="col" className="align-right">Số hộ</th><th scope="col" className="align-right">Tổng tiền</th><th scope="col">Trạng thái</th><th scope="col"><span className="sr-only">Mở</span></th></tr></thead>
              <tbody>{data.content.map((p) => <tr key={p.id}>
                <td data-label="Kỳ thu"><strong>Tháng {monthLabel(p.period)}</strong></td>
                <td data-label="Hạn nộp" className="tabular">{formatBusinessDate(p.dueDate)}</td>
                <td data-label="Số hộ" className="align-right tabular">{p.householdCount ?? '—'}</td>
                <td data-label="Tổng tiền" className="align-right tabular">{p.total == null ? '—' : formatVndDecimal(p.total)}</td>
                <td data-label="Trạng thái"><div className="badge-stack"><StatusBadge label={STATUS_LABEL[p.status] ?? p.status} tone={tone(p.status)} />{p.expired && <span className="field-hint">Đã hết tháng · Chỉ xem</span>}</div></td>
                <td><button type="button" className="btn btn-secondary btn-sm" disabled={busy} aria-label={`Mở kỳ thu ${monthLabel(p.period)}`} onClick={() => open(p)}>Mở kỳ thu <Icon name="chevron" size={14} /></button></td>
              </tr>)}</tbody>
            </table>
          </div>
          <Pager page={page} totalPages={data.totalPages} onPageChange={setPage} label="Phân trang kỳ thu" disabled={busy} />
        </section>}
      </>}
    </>}

    {selected && view === 'fee' && fee && <>
      {banners}
      <FeeWorkspace key={`${selected.id}-${fee.code}`} period={selected} fee={fee} bills={bills} generation={generation} busy={busy} onBusy={setBusy}
        editable={editableDraft}
        canImport={editableDraft || (accountant && selected.allowedActions.includes('WITHDRAW'))}
        onBack={() => setView('period')} onSaved={(message) => { setNotice(message); setView('period'); reload(selected.id); }}
        onChanged={() => reload(selected.id)} onAuthError={failure} />
    </>}

    {selected && (view === 'period' || (view === 'fee' && !fee)) && <section className="bill-view" aria-label={`Kỳ ${monthLabel(selected.period)}`}>
      <header className="bill-heading">
        <div>
          <button type="button" className="bill-back" disabled={busy} onClick={close}><Icon name="arrow-left" size={15} /> Danh sách kỳ thu</button>
          <h1>Kỳ thu tháng {monthLabel(selected.period)}</h1>
          <p>Hạn nộp {formatBusinessDate(selected.dueDate)}{bills ? ` · ${bills.householdCount} hộ gia đình` : ''} · <StatusBadge label={STATUS_LABEL[selected.status] ?? selected.status} tone={tone(selected.status)} />{selected.expired ? ' · Kỳ cũ chỉ tra cứu, không thể thay đổi.' : ''}</p>
        </div>
        {(editableDraft || canCancelDraft) && <div className="s08-actions">
          {editableDraft && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setError(''); setDueDate(selected.dueDate); setDialog('due'); }}>Sửa hạn nộp</button>}
          {cancelDraftButton}
        </div>}
      </header>
      {banners}
      {reasons}
      <div className="bill-summary">
        <div><small>{selected.status === 'ISSUED' || selected.status === 'CANCELLED' ? 'Tổng tiền' : 'Tổng tiền dự kiến'}</small><strong>{bills ? formatVndDecimal(bills.total) : '—'}</strong></div>
        <div><small>Khoản phí đã chuẩn bị</small><strong>{cards.length ? `${ready} / ${cards.length}` : '—'}</strong></div>
        <div><small>Hộ trong kỳ</small><strong>{bills ? bills.householdCount : '—'}</strong></div>
        <div><small>Lượt miễn phí</small><strong>{bills ? bills.exclusions.length : '—'}</strong><span>Theo từng khoản phí</span></div>
      </div>
      <div className="bill-sectionhead">
        <div><h2>Các khoản phí của kỳ</h2><p>Chọn một khoản phí để xem{editableDraft ? ' và chỉnh sửa' : ''} danh sách hộ.</p></div>
        <span className="bill-status">{cards.length} khoản</span>
      </div>
      {cards.length === 0 ? <p className="bill-empty" role="status">{error ? 'Chưa tải được các khoản phí.' : bills ? 'Chưa có khoản phí.' : 'Đang tải các khoản phí…'}</p>
        : <div className="bill-feegrid">{cards.map(({ fee: f, status, excluded, lines }) => <button key={f.code} type="button" className="bill-fee" disabled={busy} aria-label={`${f.name}: ${status.text}${bills ? `, ${formatVndDecimal(feeTotal(bills, f.code))}, ${lines.length} hộ` : ''}${excluded ? `, miễn ${excluded}` : ''}`} onClick={() => { setNotice(''); setFeeCode(f.code); setView('fee'); }}>
          <span className="bill-feetop">
            <span className="bill-feeicon"><Icon name={feeIcon(f)} size={17} /></span>
            <span><span className="bill-feename">{f.name}</span><small>{f.code.startsWith('CUSTOM_') ? 'Tự tạo' : f.excludable ? 'Tùy hộ' : 'Bắt buộc'} · {METHOD_LABEL[f.method] ?? f.method}</small></span>
            <Icon name="chevron" size={16} />
          </span>
          <strong className="bill-total">{bills ? formatVndDecimal(feeTotal(bills, f.code)) : '—'}</strong>
          <small>{unitText(f.method, lines[0]?.unitPrice)}</small>
          <span className="bill-feefooter"><span className={`bill-status ${status.tone}`}>{status.text}</span><small>{bills ? `${lines.length} hộ` : ''}{excluded ? ` · miễn ${excluded}` : ''}</small></span>
        </button>)}</div>}
      <div className="bill-footer">
        <div role="status"><strong>{missing.length ? 'Còn khoản phí chưa hoàn tất' : 'Đã chuẩn bị đủ dữ liệu'}</strong><small>{draftHint ?? FOOTER[selected.status]}</small></div>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => { setNotice(''); setView('preview'); }}>Xem bản trình <Icon name="chevron" size={15} /></button>
      </div>
    </section>}

    {selected && view === 'preview' && <section className="bill-view" aria-label={`Bản trình kỳ ${monthLabel(selected.period)}`}>
      <header className="bill-heading">
        <div>
          <button type="button" className="bill-back" disabled={busy} onClick={() => { if (revision !== null) { setRevision(null); setBills(null); } setView('period'); }}><Icon name="arrow-left" size={15} /> Các khoản phí của kỳ</button>
          <h1>Bản trình kỳ thu</h1>
          <p><span>Kỳ thu tháng {monthLabel(selected.period)}{bills ? bills.revision ? ` · Bản trình số ${bills.revision}` : selected.status === 'DRAFT' ? ' · Xem trước theo dữ liệu hiện tại' : '' : ''}</span> · <StatusBadge label={STATUS_LABEL[selected.status] ?? selected.status} tone={tone(selected.status)} /></p>
        </div>
        {selected.latestRevision > 0 && <label className="form-field s08-revision-field">Bản trình<select className="select" disabled={busy} value={revision ?? ''} onChange={(e) => { setError(''); setBills(null); setRevision(e.target.value ? Number(e.target.value) : null); }}>
            <option value="">{selected.status === 'ISSUED' || selected.status === 'CANCELLED' ? 'Hóa đơn' : 'Hiện tại'}</option>
            {Array.from({ length: selected.latestRevision }, (_, i) => <option key={i + 1} value={i + 1}>Bản trình số {i + 1}</option>)}
          </select></label>}
      </header>
      {banners}
      {reasons}
      {!bills ? <p className="bill-empty" role="status">{error ? 'Chưa tải được bản trình.' : 'Đang tải chi tiết kỳ thu…'}</p> : <>
        <div className="bill-summary">
          <div><small>Tổng tiền</small><strong>{formatVndDecimal(bills.total)}</strong></div>
          <div><small>Hộ gia đình</small><strong>{bills.householdCount}</strong></div>
          <div><small>Lượt miễn phí</small><strong>{bills.exclusions.length}</strong></div>
          <div><small>Khoản phí</small><strong>{billed.length}</strong></div>
        </div>
        <InvoicePreview key={`${selected.id}-${revision}`} bills={bills} subtitle={`Kỳ ${monthLabel(selected.period)}`} showExclusions={user?.role !== 'RESIDENT'}
          issued={revision === null && (selected.status === 'ISSUED' || selected.status === 'CANCELLED')} />
      </>}
      <div className="bill-footer">
        <div role="status"><strong>{draftHint ?? FOOTER[selected.status]}</strong><small>{bills ? `${bills.householdCount} hộ · ${formatVndDecimal(bills.total)}` : ''}</small></div>
        <div className="s08-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { if (revision !== null) { setRevision(null); setBills(null); } setView('period'); }}>Quay lại</button>
          {cancelDraftButton}
          {offered.map(([key, label]) => <button className={key === 'ISSUE' || key === 'SUBMIT' ? 'btn btn-primary' : 'btn btn-secondary'} type="button" key={key} disabled={busy || (key === 'SUBMIT' && missing.length > 0)} onClick={() => askAction(key)}>{(key === 'SUBMIT' || key === 'ISSUE') && <Icon name="check" size={16} />} {label}</button>)}
        </div>
      </div>
    </section>}

    <FormDialog open={!!dialog} title={dialog === 'due' ? 'Sửa hạn nộp' : 'Tạo kỳ thu mới'} submitLabel={dialog === 'due' ? 'Lưu hạn nộp' : 'Xác nhận tạo'} busy={busy}
      confirmDisabled={dialog === 'create' && rateCheck === 'loading' || dialog === 'create' && rateCheck === 'ready' && missingRateNames.length > 0}
      description="Kỳ thu gồm toàn bộ hộ đang hoạt động. Kế toán trình, Ban quản trị duyệt phát hành."
      onCancel={() => { savedDraft = null; setDialog(null); setError(''); }} onSubmit={(e) => void save(e)}>
      <label className="form-field">Tháng thu<input className="input" type="month" min={currentMonth} max={maxMonth} value={period} disabled={dialog === 'due'} onChange={(e) => { setPeriod(e.target.value); setRateCheck('loading'); setMissingRateNames([]); setRateCheckError(''); }} required /></label>
      <label className="form-field">Hạn nộp<input className="input" type="date" {...dueRange} value={dueDate} onChange={(e) => setDueDate(e.target.value)} required /></label>
      {dialog === 'create' && rateCheck === 'loading' && <p className="field-hint" role="status">Đang kiểm tra đơn giá áp dụng…</p>}
      {dialog === 'create' && rateCheck === 'ready' && missingRateNames.length > 0 && <div className="notice-box notice-warning" role="alert">
        <strong>Chưa thể tạo kỳ thu. Thiếu đơn giá áp dụng cho:</strong>
        <ul>{missingRateNames.map((name) => <li key={name}>{name}</li>)}</ul>
        {' '}<Link to="/accountant/fee-rates">Mở màn Đơn giá phí</Link>
      </div>}
      {dialog === 'create' && rateCheck === 'error' && <p className="field-error" role="alert">{rateCheckError} Kỳ thu vẫn có thể gửi; máy chủ sẽ kiểm tra lại đơn giá.</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </FormDialog>
    <ConfirmDialog open={!!action} title={`${actionLabel} kỳ ${selected ? monthLabel(selected.period) : ''}`}
      consequence={cancellingDraft ? 'Dữ liệu CSV, lựa chọn “Không thu” và danh sách loại trừ hộ đã nhập cho tháng này vẫn được giữ khi tạo lại kỳ.' : `${(action === 'SUBMIT' ? bills?.householdCount : selected?.householdCount) ?? 0} hộ, tổng ${formatVndDecimal((action === 'SUBMIT' ? bills?.total : selected?.total) ?? '0')}, bản trình số ${selected?.latestRevision ?? 0}.`}
      confirmLabel={actionLabel || 'Xác nhận'} cancelLabel={cancellingDraft ? 'Quay lại' : undefined} confirmTone={cancellingDraft ? 'danger' : 'primary'}
      confirmDisabled={cancellingDraft && !reason.trim()} busy={busy} onConfirm={() => void execute()} onCancel={() => { savedDraft = null; setAction(''); }}>
      {error && <p role="alert">{error}</p>}
      {['RETURN', 'CANCEL'].includes(action) && <label className="form-field">Lý do <textarea className="input" maxLength={255} required value={reason} onChange={(e) => setReason(e.target.value)} /></label>}
    </ConfirmDialog>
  </div>;
}
