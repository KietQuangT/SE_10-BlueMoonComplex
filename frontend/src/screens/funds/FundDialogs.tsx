import React, { useRef, useState, type FormEvent } from 'react';
import {
  approveFundEntry,
  cancelFundEntry,
  createFund,
  createFundEntry,
  deleteFundEntry,
  fundAction,
  hideFundMonth,
  publishFundMonth,
  rejectFundEntry,
  updateFundEntry,
  type Fund,
  type FundActor,
  type FundEntry,
  type FundEntryType,
  type FundPublication,
  type FundReport,
} from '../../api/funds';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { formatBusinessDate, formatInstantVn, formatPeriod, formatVnd } from '../../lib/format';
import { vnTodayDateString } from '../equipment/equipmentTime';
import { entryActions, Free, Grouped, Status } from './fundShared';
import {
  checkEntryForm,
  checkFundForm,
  checkReason,
  isLocked,
  isMoney,
  lockedThroughOf,
  publishCandidates,
  vnDateOf,
  type EntryForm,
  type Errors,
  type FundForm,
} from './fundValidation';

export type ConfirmKind =
  | 'approveFund'
  | 'rejectFund'
  | 'stopFund'
  | 'reopenFund'
  | 'approveEntry'
  | 'rejectEntry'
  | 'cancelEntry'
  | 'deleteEntry';

/** `entry` là bản chụp lúc mở hộp: phiên bản gửi đi đúng bản người duyệt đã xem. */
export type FundDialogState =
  | { kind: 'fundInfo'; fund: Fund }
  | { kind: 'newFund' }
  | { kind: 'entryForm'; fund: Fund; entry?: FundEntry }
  | { kind: 'entry'; fund: Fund; entry: FundEntry }
  | { kind: 'confirm'; action: ConfirmKind; fund: Fund; entry?: FundEntry }
  /** `month` có giá trị khi công bố lại một tháng đã ẩn. */
  | { kind: 'publish'; fund: Fund; publications: FundPublication[]; month?: string }
  | { kind: 'hide'; fund: Fund; month: string }
  | { kind: 'publishResult'; fund: Fund; report: FundReport };

const LOCK_SENTENCE = 'Công bố tháng này sẽ khóa tháng được chọn và mọi tháng trước đó. Không thể mở khóa sau khi công bố.';

export type Send = <T>(run: () => Promise<T>, success: string, done?: (result: T) => void) => void;

const CONFIRM: Record<ConfirmKind, { title: string; consequence: string; label: string; reason?: true; danger?: true; success: string }> = {
  approveFund: { title: 'Duyệt quỹ?', consequence: 'Số dư đầu được ghi nhận và không thể sửa. Kế toán có thể ghi khoản.', label: 'Xác nhận duyệt', success: 'Đã duyệt quỹ.' },
  rejectFund: { title: 'Từ chối quỹ?', consequence: 'Quỹ bị từ chối là trạng thái cuối, không thể mở lại.', label: 'Xác nhận từ chối', reason: true, danger: true, success: 'Đã từ chối quỹ.' },
  stopFund: { title: 'Ngừng quỹ?', consequence: 'Không tạo, sửa, duyệt hay hủy khoản. Có thể mở lại quỹ.', label: 'Xác nhận ngừng', danger: true, success: 'Đã ngừng quỹ.' },
  reopenFund: { title: 'Mở lại quỹ?', consequence: 'Quỹ hoạt động trở lại; các tháng đã khóa vẫn khóa.', label: 'Xác nhận mở lại', success: 'Đã mở lại quỹ.' },
  approveEntry: { title: 'Duyệt khoản?', consequence: 'Khoản này sẽ được tính vào số dư. Kiểm tra nội dung và chứng từ trước khi duyệt.', label: 'Xác nhận duyệt', success: 'Đã duyệt khoản.' },
  rejectEntry: { title: 'Từ chối khoản?', consequence: 'Khoản không tính vào số dư; không thể sửa hoặc duyệt lại.', label: 'Xác nhận từ chối', reason: true, danger: true, success: 'Đã từ chối khoản.' },
  cancelEntry: { title: 'Hủy khoản đã duyệt?', consequence: 'Khoản không còn tính vào số dư. Không thể hoàn tác.', label: 'Xác nhận hủy', reason: true, danger: true, success: 'Đã hủy khoản.' },
  deleteEntry: { title: 'Xóa khoản chờ?', consequence: 'Khoản sẽ bị xóa hẳn, không thể hoàn tác.', label: 'Xác nhận xóa', danger: true, success: 'Đã xóa khoản chờ.' },
};

interface FundDialogProps {
  dialog: FundDialogState | null;
  actor: FundActor;
  busy: boolean;
  error: string;
  errorCode?: string;
  /** undefined: chưa tải được danh sách công bố. */
  lockedThrough: string | null | undefined;
  writesBlocked: boolean;
  onOpen: (next: FundDialogState) => void;
  onClose: () => void;
  onCreatedFund: (fund: Fund) => void;
  send: Send;
}

/** Một <dialog> duy nhất cho mọi hộp của sổ quỹ, để đóng hộp là focus về đúng nút đã mở. */
export function FundDialog(props: FundDialogProps): React.ReactElement {
  const { dialog, busy, error, onClose } = props;
  const formRef = useRef<HTMLFormElement>(null);
  const head = dialog ? heading(dialog) : { title: '', consequence: '', label: '' };

  return (
    <ConfirmDialog
      open={dialog !== null}
      title={head.title}
      consequence={head.consequence}
      confirmLabel={head.label}
      confirmTone={head.danger ? 'danger' : 'primary'}
      cancelLabel="Quay lại"
      busy={busy}
      // Form khoản không kiểm được tháng khóa khi chưa tải được danh sách công bố.
      confirmDisabled={
        props.writesBlocked ||
        (dialog?.kind === 'entryForm' && props.lockedThrough === undefined) ||
        (dialog?.kind === 'publish' && publishOptions(dialog).length === 0)
      }
      onCancel={onClose}
      onConfirm={() => formRef.current?.requestSubmit()}
    >
      {dialog ? <Body key={bodyKey(dialog)} {...props} dialog={dialog} formRef={formRef} /> : null}
      {error ? (
        <p className="field-error fund-dialog-error" role="alert">
          {error}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}

function heading(dialog: FundDialogState): { title: string; consequence: string; label: string; danger?: boolean } {
  switch (dialog.kind) {
    case 'fundInfo':
      return { title: 'Thông tin quỹ', consequence: 'Dữ liệu đã tải từ sổ quỹ.', label: '' };
    case 'newFund':
      return { title: 'Tạo quỹ', consequence: 'Quỹ mới cần Ban quản trị duyệt.', label: 'Tạo quỹ' };
    case 'entryForm':
      return {
        title: dialog.entry ? `Sửa khoản #${dialog.entry.id}` : 'Ghi khoản thu chi',
        consequence: 'Chưa tính vào số dư cho tới khi được duyệt.',
        label: dialog.entry ? 'Lưu thay đổi' : 'Ghi khoản',
      };
    case 'entry':
      return { title: `Khoản #${dialog.entry.id}`, consequence: 'Nội dung chứng từ và trạng thái của khoản.', label: '' };
    case 'confirm':
      return CONFIRM[dialog.action];
    case 'publish':
      return {
        title: dialog.month ? `Công bố lại tháng ${formatPeriod(dialog.month)}?` : 'Công bố báo cáo tháng',
        consequence: LOCK_SENTENCE,
        label: dialog.month ? 'Xác nhận công bố lại' : 'Xác nhận công bố',
      };
    case 'hide':
      return {
        title: `Ẩn báo cáo tháng ${formatPeriod(dialog.month)}?`,
        consequence: 'Cư dân không còn xem được báo cáo này. Tháng vẫn khóa; có thể công bố lại khi đủ điều kiện.',
        label: 'Xác nhận ẩn',
        danger: true,
      };
    case 'publishResult':
      return {
        title: `Đã công bố tháng ${formatPeriod(dialog.report.month)}`,
        consequence: 'Công bố thành công. Đây là kết quả sau công bố, không phải bản xem trước.',
        label: '',
      };
  }
}

function publishOptions(dialog: Extract<FundDialogState, { kind: 'publish' }>): { month: string; tag: string }[] {
  if (dialog.month) return [{ month: dialog.month, tag: 'Đã ẩn' }];
  return publishCandidates(dialog.fund.startDate, vnTodayDateString(), dialog.publications);
}

function bodyKey(dialog: FundDialogState): string {
  if (dialog.kind === 'confirm') return `${dialog.action}:${dialog.entry?.id ?? dialog.fund.id}`;
  return dialog.kind;
}

type BodyProps = FundDialogProps & {
  dialog: FundDialogState;
  formRef: React.RefObject<HTMLFormElement | null>;
};

function Body(props: BodyProps): React.ReactElement {
  const { dialog } = props;
  switch (dialog.kind) {
    case 'fundInfo':
      return <FundInfo fund={dialog.fund} />;
    case 'newFund':
      return <NewFundForm {...props} />;
    case 'entryForm':
      return <EntryFormBody {...props} fund={dialog.fund} entry={dialog.entry} />;
    case 'entry':
      return <EntryReview {...props} fund={dialog.fund} entry={dialog.entry} />;
    case 'confirm':
      return <ConfirmBody {...props} action={dialog.action} fund={dialog.fund} entry={dialog.entry} />;
    case 'publish':
      return <PublishForm {...props} publish={dialog} />;
    case 'hide':
      return <HideForm {...props} fund={dialog.fund} month={dialog.month} />;
    case 'publishResult':
      return <PublishResult fund={dialog.fund} report={dialog.report} />;
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="fund-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function FundInfo({ fund }: { fund: Fund }) {
  return (
    <dl className="fund-rows">
      <Row label="Tên quỹ"><Free text={fund.name} /></Row>
      <Row label="Mã quỹ">#{fund.id}</Row>
      <Row label="Trạng thái"><Status status={fund.status} /></Row>
      <Row label="Số dư đầu">{formatVnd(fund.openingBalance)}</Row>
      <Row label="Ngày bắt đầu">{formatBusinessDate(fund.startDate)}</Row>
      <Row label="Tạo lúc">{formatInstantVn(fund.createdAt)}</Row>
      <Row label="Quyết định lúc">{formatInstantVn(fund.decidedAt)}</Row>
      {fund.reason ? <Row label="Lý do"><Free text={fund.reason} /></Row> : null}
    </dl>
  );
}

function Field({ id, label, hint, error, children }: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="form-field">
      <label className="field-label" htmlFor={id}>{label}</label>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
      {error ? <span className="field-error" role="alert">{error}</span> : null}
    </div>
  );
}

function NewFundForm({ formRef, busy, writesBlocked, actor, send, onCreatedFund }: BodyProps) {
  const today = vnTodayDateString();
  const [form, setForm] = useState<FundForm>({ name: '', openingBalance: '0', startDate: today });
  const [errors, setErrors] = useState<Errors<FundForm>>({});
  const set = (key: keyof FundForm) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (writesBlocked) return;
    const checked = checkFundForm(form, vnTodayDateString());
    setErrors(checked.errors ?? {});
    if (checked.errors) return;
    const body = checked.body;
    send(() => createFund(body, actor), 'Đã tạo quỹ; đang chờ duyệt.', onCreatedFund);
  }

  return (
    <form ref={formRef} className="stack-form" onSubmit={submit} noValidate>
      <fieldset className="dialog-fields" disabled={busy}>
        <p className="fund-privacy">Tên quỹ có thể được công khai cho tất cả cư dân. Không nhập thông tin cá nhân.</p>
        <Field id="fund-name" label="Tên quỹ" hint="Tối đa 100 ký tự. Không đổi được sau khi tạo." error={errors.name}>
          <input id="fund-name" className="input" autoComplete="off" value={form.name} onChange={set('name')} />
        </Field>
        <Field
          id="fund-opening"
          label="Số dư đầu (đ)"
          error={errors.openingBalance}
          hint={<>Số nguyên không âm, tối đa 18 chữ số. {isMoney(form.openingBalance, true) ? <strong>{formatVnd(form.openingBalance)}</strong> : null}</>}
        >
          <input id="fund-opening" className="input tabular" inputMode="numeric" autoComplete="off" value={form.openingBalance} onChange={set('openingBalance')} />
        </Field>
        <Field id="fund-start" label="Ngày bắt đầu" hint={formatBusinessDate(form.startDate)} error={errors.startDate}>
          <input id="fund-start" type="date" className="input" max={today} value={form.startDate} onChange={set('startDate')} />
        </Field>
      </fieldset>
    </form>
  );
}

function EntryFormBody({ formRef, busy, writesBlocked, actor, send, lockedThrough, errorCode, fund, entry }: BodyProps & {
  fund: Fund;
  entry?: FundEntry;
}) {
  const today = vnTodayDateString();
  // So với ngày ghi gốc (giờ VN), không phải ngày đang sửa.
  const createdDate = entry ? vnDateOf(entry.createdAt) : today;
  const [form, setForm] = useState<EntryForm>({
    type: entry?.type ?? 'EXPENSE',
    amount: entry?.amount ?? '',
    entryDate: entry?.entryDate ?? today,
    category: entry?.category ?? '',
    voucherNo: entry?.voucherNo ?? '',
    description: entry?.description ?? '',
    lateReason: entry?.lateReason ?? '',
  });
  const [errors, setErrors] = useState<Errors<EntryForm>>({});
  const lateRequired = errorCode === 'LATE_REASON_REQUIRED' || (form.entryDate !== '' && form.entryDate < createdDate);
  const set = (key: keyof EntryForm) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (writesBlocked || lockedThrough === undefined) return;
    const checked = checkEntryForm(form, {
      startDate: fund.startDate,
      createdDate,
      today: vnTodayDateString(),
      lockedThrough,
      originalDate: entry?.entryDate,
    });
    setErrors(checked.errors ?? {});
    if (checked.errors) return;
    const body = checked.body;
    send(
      () => (entry ? updateFundEntry(entry.id, body, actor) : createFundEntry(fund.id, body, actor)),
      entry ? 'Đã lưu khoản; vẫn chờ duyệt.' : 'Đã ghi khoản; đang chờ duyệt.',
    );
  }

  return (
    <form ref={formRef} className="stack-form" onSubmit={submit} noValidate>
      <fieldset className="dialog-fields" disabled={busy}>
        <p className="fund-context"><Free text={fund.name} /></p>
        <p className="fund-privacy">
          Tên quỹ, loại chi phí và mô tả có thể công khai cho mọi cư dân. Không nhập thông tin cá nhân.
        </p>
        <fieldset className="fund-type">
          <legend className="field-label">Loại khoản</legend>
          {(['INCOME', 'EXPENSE'] as FundEntryType[]).map((type) => (
            <label key={type}>
              <input type="radio" name="type" checked={form.type === type} onChange={() => setForm((current) => ({ ...current, type }))} />
              {type === 'INCOME' ? 'Khoản thu' : 'Khoản chi'}
            </label>
          ))}
        </fieldset>
        <div className="fund-pair">
          <Field
            id="entry-amount"
            label="Số tiền (đ)"
            error={errors.amount}
            hint={<>Số nguyên dương, tối đa 18 chữ số. {isMoney(form.amount, false) ? <strong>{formatVnd(form.amount)}</strong> : null}</>}
          >
            <input id="entry-amount" className="input tabular" inputMode="numeric" autoComplete="off" value={form.amount} onChange={set('amount')} />
          </Field>
          <Field id="entry-date" label="Ngày khoản" hint={formatBusinessDate(form.entryDate || null)} error={errors.entryDate}>
            <input id="entry-date" type="date" className="input" min={fund.startDate} max={today} value={form.entryDate} onChange={set('entryDate')} />
          </Field>
        </div>
        {form.type === 'EXPENSE' ? (
          <Field id="entry-category" label="Loại chi phí" hint="Tối đa 100 ký tự." error={errors.category}>
            <input id="entry-category" className="input" autoComplete="off" value={form.category} onChange={set('category')} />
          </Field>
        ) : null}
        <Field id="entry-voucher" label="Số chứng từ" hint="Tối đa 50 ký tự; số chứng từ có thể trùng." error={errors.voucherNo}>
          <input id="entry-voucher" className="input" autoComplete="off" value={form.voucherNo} onChange={set('voucherNo')} />
        </Field>
        <Field id="entry-description" label="Mô tả" hint="Tối đa 500 ký tự." error={errors.description}>
          <textarea id="entry-description" className="textarea" rows={3} value={form.description} onChange={set('description')} />
        </Field>
        {lateRequired || form.lateReason ? (
          <Field id="entry-late" label="Lý do ghi muộn" hint="Tối đa 255 ký tự; ngày khoản trước ngày ghi ban đầu." error={errors.lateReason}>
            <textarea id="entry-late" className="textarea" rows={2} required={lateRequired} value={form.lateReason} onChange={set('lateReason')} />
          </Field>
        ) : null}
      </fieldset>
    </form>
  );
}

function EntryReview({ actor, fund, entry, lockedThrough, writesBlocked, onOpen }: BodyProps & { fund: Fund; entry: FundEntry }) {
  const allowed = entryActions(actor.role, fund, entry, lockedThrough);
  const confirm = (action: ConfirmKind) => onOpen({ kind: 'confirm', action, fund, entry });
  const buttons: { show: boolean; label: string; tone: string; run: () => void }[] = [
    { show: allowed.edit, label: 'Sửa', tone: 'btn-primary', run: () => onOpen({ kind: 'entryForm', fund, entry }) },
    { show: allowed.remove, label: 'Xóa khoản', tone: 'btn-danger', run: () => confirm('deleteEntry') },
    { show: allowed.reject, label: 'Từ chối', tone: 'btn-danger', run: () => confirm('rejectEntry') },
    { show: allowed.approve, label: 'Duyệt khoản', tone: 'btn-primary', run: () => confirm('approveEntry') },
    { show: allowed.cancel, label: 'Hủy khoản', tone: 'btn-danger', run: () => confirm('cancelEntry') },
  ];
  const shown = buttons.filter((button) => button.show);

  return (
    <>
      <div className="fund-hero">
        <div>
          <span className="text-secondary">
            {entry.type === 'INCOME' ? 'Khoản thu' : 'Khoản chi'} · {formatBusinessDate(entry.entryDate)}
          </span>
          <strong className="fund-hero-amount tabular"><Grouped text={formatVnd(entry.amount)} /></strong>
        </div>
        <Status status={entry.status} />
      </div>
      <p className="fund-description"><Free text={entry.description} /></p>
      <dl className="fund-rows">
        <Row label="Quỹ"><Free text={fund.name} /></Row>
        {entry.category ? <Row label="Loại chi phí"><Free text={entry.category} /></Row> : null}
        <Row label="Số chứng từ"><Free text={entry.voucherNo} /></Row>
        {entry.lateReason ? <Row label="Lý do ghi muộn"><Free text={entry.lateReason} /></Row> : null}
        <Row label="Tạo lúc">{formatInstantVn(entry.createdAt)}</Row>
        <Row label="Phiên bản">{entry.version}</Row>
        {entry.decidedAt ? <Row label="Quyết định lúc">{formatInstantVn(entry.decidedAt)}</Row> : null}
        {entry.cancelledAt ? <Row label="Hủy lúc">{formatInstantVn(entry.cancelledAt)}</Row> : null}
        {entry.reason ? <Row label="Lý do"><Free text={entry.reason} /></Row> : null}
      </dl>
      {lockedThrough !== undefined && isLocked(entry.entryDate, lockedThrough) ? (
        <p className="fund-privacy">Tháng khoản này đã khóa.</p>
      ) : null}
      {shown.length ? (
        <div className="fund-review-actions">
          {shown.map((button) => (
            <button key={button.label} type="button" className={`btn ${button.tone}`} disabled={writesBlocked} onClick={button.run}>
              {button.label}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

function ConfirmBody({ formRef, busy, writesBlocked, actor, send, action, fund, entry }: BodyProps & {
  action: ConfirmKind;
  fund: Fund;
  entry?: FundEntry;
}) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const config = CONFIRM[action];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (writesBlocked) return;
    const checked = checkReason(reason);
    if (config.reason) {
      setReasonError(checked.error ?? '');
      if (checked.error) return;
    }
    const text = checked.reason;
    send<unknown>(() => {
      switch (action) {
        case 'approveFund': return fundAction(fund.id, 'approve', actor);
        case 'rejectFund': return fundAction(fund.id, 'reject', actor, text);
        case 'stopFund': return fundAction(fund.id, 'stop', actor);
        case 'reopenFund': return fundAction(fund.id, 'reopen', actor);
        case 'approveEntry': return approveFundEntry(entry!.id, entry!.version, actor);
        case 'rejectEntry': return rejectFundEntry(entry!.id, entry!.version, text, actor);
        case 'cancelEntry': return cancelFundEntry(entry!.id, text, actor);
        case 'deleteEntry': return deleteFundEntry(entry!.id, actor);
      }
    }, config.success);
  }

  return (
    <form ref={formRef} className="stack-form" onSubmit={submit} noValidate>
      <fieldset className="dialog-fields" disabled={busy}>
        <dl className="fund-rows">
          <Row label="Quỹ"><Free text={fund.name} /></Row>
          {entry ? (
            <>
              <Row label="Khoản">#{entry.id}</Row>
              <Row label="Chứng từ"><Free text={entry.voucherNo} /></Row>
              <Row label="Ngày khoản">{formatBusinessDate(entry.entryDate)}</Row>
              <Row label="Số tiền">{formatVnd(entry.amount)}</Row>
              <Row label="Nội dung"><Free text={entry.description} /></Row>
            </>
          ) : (
            <>
              <Row label="Số dư đầu">{formatVnd(fund.openingBalance)}</Row>
              <Row label="Ngày bắt đầu">{formatBusinessDate(fund.startDate)}</Row>
            </>
          )}
        </dl>
        {config.reason ? (
          <Field id="fund-reason" label="Lý do" hint="Tối đa 255 ký tự. Không ghi thông tin cá nhân." error={reasonError}>
            <textarea id="fund-reason" className="textarea" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
        ) : null}
      </fieldset>
    </form>
  );
}

function PublishForm({ formRef, busy, writesBlocked, actor, send, onOpen, publish }: BodyProps & {
  publish: Extract<FundDialogState, { kind: 'publish' }>;
}) {
  const { fund, publications } = publish;
  const options = publishOptions(publish);
  const [month, setMonth] = useState(options[0]?.month ?? '');
  const lock = lockedThroughOf(publications);
  const after = lock !== null && lock > month ? lock : month;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (writesBlocked || !month) return;
    send(
      () => publishFundMonth(fund.id, month, actor),
      `Đã công bố tháng ${formatPeriod(month)}.`,
      (report) => onOpen({ kind: 'publishResult', fund, report }),
    );
  }

  return (
    <form ref={formRef} className="stack-form" onSubmit={submit} noValidate>
      <fieldset className="dialog-fields" disabled={busy}>
        <dl className="fund-rows">
          <Row label="Quỹ"><Free text={fund.name} /></Row>
        </dl>
        <Field id="publish-month" label="Tháng công bố">
          <select id="publish-month" className="select" value={month} onChange={(event) => setMonth(event.target.value)}>
            {options.length ? (
              options.map((option) => (
                <option key={option.month} value={option.month}>
                  {formatPeriod(option.month)} · {option.tag}
                </option>
              ))
            ) : (
              <option value="">Không có tháng đủ điều kiện về thời gian</option>
            )}
          </select>
        </Field>
        <dl className="fund-lock-compare">
          <div>
            <dt>Hiện tại</dt>
            <dd>{lock ? formatPeriod(lock) : 'Chưa có mốc'}</dd>
          </div>
          <div>
            <dt>Sau công bố</dt>
            <dd>{after ? formatPeriod(after) : '—'}</dd>
          </div>
        </dl>
        <p className="fund-privacy">
          Hệ thống sẽ kiểm tra không còn khoản chờ duyệt đến hết tháng được chọn. Không có xem trước báo cáo.
        </p>
      </fieldset>
    </form>
  );
}

function HideForm({ formRef, busy, writesBlocked, actor, send, fund, month }: BodyProps & { fund: Fund; month: string }) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (writesBlocked) return;
    const checked = checkReason(reason);
    setReasonError(checked.error ?? '');
    if (checked.error) return;
    send(() => hideFundMonth(fund.id, month, checked.reason, actor), `Đã ẩn báo cáo tháng ${formatPeriod(month)}.`);
  }

  return (
    <form ref={formRef} className="stack-form" onSubmit={submit} noValidate>
      <fieldset className="dialog-fields" disabled={busy}>
        <dl className="fund-rows">
          <Row label="Quỹ"><Free text={fund.name} /></Row>
        </dl>
        <Field id="fund-reason" label="Lý do" hint="Tối đa 255 ký tự. Không ghi thông tin cá nhân." error={reasonError}>
          <textarea id="fund-reason" className="textarea" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </fieldset>
    </form>
  );
}

function PublishResult({ fund, report }: { fund: Fund; report: FundReport }) {
  return (
    <dl className="fund-rows">
      <Row label="Quỹ"><Free text={fund.name} /></Row>
      <Row label="Số dư đầu tháng">{formatVnd(report.openingBalance)}</Row>
      <Row label="Tổng thu">{formatVnd(report.totalIncome)}</Row>
      <Row label="Tổng chi">{formatVnd(report.totalExpense)}</Row>
      <Row label="Số dư cuối tháng">{formatVnd(report.closingBalance)}</Row>
    </dl>
  );
}
