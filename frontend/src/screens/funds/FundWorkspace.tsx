import React, { useEffect, useRef, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  FundActorChangedError,
  FundUnknownOutcomeError,
  fetchFundEntries,
  fetchFundPublications,
  fetchFunds,
  type Fund,
  type FundActor,
  type FundEntryStatus,
} from '../../api/funds';
import { PaginationBar } from '../../components/PaginationBar';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatBusinessDate, formatPeriod, formatVnd } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { vnTodayDateString } from '../equipment/equipmentTime';
import { sanitizeDisplayText } from '../equipment/safeText';
import { useEquipmentCallFailure } from '../equipment/useEquipmentCallFailure';
import { FundDialog, type FundDialogState, type Send } from './FundDialogs';
import { FundPublications } from './FundPublications';
import { balanceText, Free, Grouped, Status, STATUS_LABELS, useLoad } from './fundShared';
import { isLocked, lockedThroughOf, monthsSince } from './fundValidation';
import './funds.css';

const UNKNOWN_MESSAGE =
  'Chưa xác định được kết quả. Khoản có thể đã được lưu. Hãy kiểm tra sổ quỹ trước khi thực hiện lại.';
/** Công bố và ẩn không phải "khoản", nên dùng câu chung. */
const UNKNOWN_PUBLICATION_MESSAGE =
  'Chưa xác định được kết quả thao tác. Yêu cầu có thể đã được lưu. Kiểm tra dữ liệu trước khi quyết định thực hiện lại; không gửi tự động.';
const ACTOR_CHANGED_MESSAGE =
  'Tài khoản đang đăng nhập đã thay đổi nên chưa gửi gì. Hãy tải lại trang rồi thử lại.';
const PAGE_SIZES = [10, 20, 50, 100] as const;
const ENTRY_STATUSES: FundEntryStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

export function FundWorkspace(): React.ReactElement | null {
  const { user } = useAppState();
  if (!user || (user.role !== 'ADMIN' && user.role !== 'ACCOUNTANT')) return null;
  // Đổi tài khoản thì dựng lại từ đầu: không giữ dữ liệu, hộp hay cờ của người trước.
  return <Ledger key={user.username} actor={{ username: user.username, role: user.role }} />;
}

function Ledger({ actor }: { actor: FundActor }): React.ReactElement {
  const onFailure = useEquipmentCallFailure();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [status, setStatus] = useState<FundEntryStatus | ''>('');
  const [month, setMonth] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [dialog, setDialog] = useState<FundDialogState | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; code?: string } | null>(null);
  const [banner, setBanner] = useState<{ danger: boolean; text: string; pending?: boolean } | null>(null);
  /** Thao tác nào chưa rõ kết quả; khác null thì khóa mọi nút ghi. */
  const [unknown, setUnknown] = useState<'entry' | 'publication' | null>(null);
  const [tab, setTab] = useState<'ledger' | 'publications'>('ledger');
  const inFlight = useRef(false);

  const funds = useLoad('funds', fetchFunds);
  const fund = funds.data?.find((item) => item.id === selectedId) ?? funds.data?.[0];
  const entries = useLoad(fund ? `${fund.id}|${status}|${month}|${page}|${size}` : null, () =>
    fetchFundEntries(fund!.id, { page: page - 1, size, status, month }),
  );
  const publications = useLoad(fund ? `publications|${fund.id}` : null, () => fetchFundPublications(fund!.id));
  const lockedThrough = publications.data ? lockedThroughOf(publications.data) : undefined;

  // Trang cuối bị rỗng sau khi xóa: máy chủ không kẹp số trang.
  const list = entries.data;
  useEffect(() => {
    if (list && list.content.length === 0 && page > 1 && list.totalElements > 0) {
      setPage(Math.ceil(list.totalElements / size));
    }
  }, [list, page, size]);

  const accountant = actor.role === 'ACCOUNTANT';

  async function refresh(): Promise<boolean> {
    const results = await Promise.all([funds.reload(), entries.reload(), publications.reload()]);
    return results.every(Boolean);
  }

  function openDialog(next: FundDialogState | null) {
    setFailure(null);
    setDialog(next);
  }

  const send: Send = async (run, success, done) => {
    // Chặn bấm đúp: ref đặt đồng bộ trước mọi await.
    if (inFlight.current || unknown) return;
    const publishing = dialog?.kind === 'publish' || dialog?.kind === 'hide';
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    setBanner(null);
    try {
      const result = await run();
      openDialog(null);
      done?.(result);
      setBanner({ danger: false, text: success });
      await refresh();
    } catch (err) {
      if (err instanceof FundUnknownOutcomeError) {
        openDialog(null);
        setUnknown(publishing ? 'publication' : 'entry');
      } else if (err instanceof FundActorChangedError) {
        setFailure({ message: ACTOR_CHANGED_MESSAGE });
      } else {
        onFailure(err);
        const problem = err instanceof ApiHttpError ? err.problem : undefined;
        const message =
          publishing && problem?.code === 'INVALID_FILTER'
            ? 'Tháng báo cáo không hợp lệ. Hãy tải lại.'
            : messageForError(err);
        const inForm = dialog?.kind === 'entryForm' || dialog?.kind === 'newFund';
        const stale =
          problem !== undefined &&
          (problem.status === 404 || problem.status === 409 || (publishing && problem.code === 'INVALID_FILTER')) &&
          problem.code !== 'FUND_NAME_EXISTS' &&
          problem.code !== 'FUND_ENTRY_BEFORE_START' &&
          !(inForm && problem.code === 'FUND_MONTH_LOCKED');
        if (stale) {
          // Trạng thái đã đổi: bỏ bản chụp cũ, không tự gửi lại.
          openDialog(null);
          setBanner({ danger: true, text: message, pending: problem.code === 'FUND_HAS_PENDING_ENTRIES' });
          await refresh();
        } else {
          setFailure({ message, code: problem?.code });
          if (problem?.code === 'FUND_MONTH_LOCKED') await publications.reload();
        }
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  function selectFund(id: number) {
    setSelectedId(id);
    setStatus('');
    setMonth('');
    setPage(1);
    setBanner(null);
  }

  function showPendingEntries() {
    setTab('ledger');
    setStatus('PENDING');
    setMonth('');
    setPage(1);
    setBanner(null);
  }

  const createButton = accountant ? (
    <button type="button" className="btn btn-primary" disabled={unknown !== null} onClick={() => openDialog({ kind: 'newFund' })}>
      Tạo quỹ
    </button>
  ) : null;

  return (
    <div className="wayfinding-page fund-page">
      <ScreenHeader
        screenCode={tab === 'ledger' ? 'V2-52' : 'V2-51'}
        contract="api-live"
        title="Sổ thu chi quỹ"
        description={accountant ? 'Ghi nhận các khoản thu, chi và theo dõi duyệt.' : 'Duyệt quỹ và các khoản thu chi.'}
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => void refresh()}>
              Tải lại
            </button>
            {createButton}
          </>
        }
      />

      {unknown ? (
        <div className="fund-notice is-danger" role="alert">
          <p>{unknown === 'publication' ? UNKNOWN_PUBLICATION_MESSAGE : UNKNOWN_MESSAGE}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void refresh().then((ok) => ok && setUnknown(null))}
          >
            {unknown === 'publication' ? 'Kiểm tra dữ liệu' : 'Kiểm tra sổ quỹ'}
          </button>
        </div>
      ) : null}
      {banner ? (
        <div className={`fund-notice${banner.danger ? ' is-danger' : ' is-success'}`} role={banner.danger ? 'alert' : 'status'}>
          <p>{banner.text}</p>
          {banner.pending ? (
            <button type="button" className="btn btn-secondary" onClick={showPendingEntries}>
              Xem khoản chờ
            </button>
          ) : null}
        </div>
      ) : null}

      {funds.error ? (
        <ErrorRetryPanel message={funds.error} onRetry={() => void funds.reload()} />
      ) : !funds.data ? (
        <SkeletonRows rows={5} />
      ) : !fund ? (
        <EmptyStatePanel
          title="Chưa có quỹ"
          description={accountant ? 'Tạo quỹ để bắt đầu.' : 'Quỹ do kế toán tạo sẽ xuất hiện tại đây.'}
        />
      ) : (
        <div className="fund-workspace">
          <aside className="surface-box fund-index" aria-label="Danh sách quỹ">
            <div className="box-toolbar">
              <h2 className="box-title">Danh sách quỹ</h2>
              <span className="topbar-meta">{funds.data.length} quỹ</span>
            </div>
            <div className="fund-select">
              <label className="field-label" htmlFor="fund-select">Chọn quỹ</label>
              <select id="fund-select" className="select" value={fund.id} onChange={(event) => selectFund(Number(event.target.value))}>
                {funds.data.map((item) => (
                  <option key={item.id} value={item.id}>
                    {sanitizeDisplayText(item.name)} · {STATUS_LABELS[item.status]}
                  </option>
                ))}
              </select>
            </div>
            <ul className="fund-list">
              {funds.data.map((item) => (
                <li key={item.id}>
                  <button type="button" className="fund-item" aria-pressed={item.id === fund.id} onClick={() => selectFund(item.id)}>
                    <strong><Free text={item.name} /></strong>
                    <Status status={item.status} />
                    <span className={`fund-item-amount tabular${item.negative ? ' danger-text' : ''}`}>
                      <Grouped text={balanceText(item, 'Chưa ghi nhận')} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          <section className="fund-detail">
            <FundOverview fund={fund} role={actor.role} disabled={unknown !== null} onOpen={openDialog} />
            <div className="surface-box fund-lock">
              {publications.error ? (
                <div className="fund-lock-error" role="alert">
                  <span>Không tải được kỳ đã khóa nên tạm tắt ghi, sửa, duyệt và hủy. {publications.error}</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void publications.reload()}>
                    Thử lại
                  </button>
                </div>
              ) : lockedThrough === undefined ? (
                <span>Đang kiểm tra kỳ đã khóa…</span>
              ) : lockedThrough === null ? (
                <span>Chưa có kỳ công bố ghi nhận.</span>
              ) : (
                <span>Đã khóa sổ đến hết {formatPeriod(lockedThrough)} · kể cả tháng đã ẩn hoặc chưa công bố</span>
              )}
            </div>

            <div className="tab-strip page-tabs" role="group" aria-label="Phần của sổ quỹ">
              {([['ledger', 'Sổ khoản'], ['publications', 'Công bố theo tháng']] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`tab-btn${tab === value ? ' active' : ''}`}
                  aria-pressed={tab === value}
                  onClick={() => setTab(value)}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'publications' ? (
              <FundPublications
                fund={fund}
                role={actor.role}
                publications={publications.data}
                error={publications.error}
                disabled={unknown !== null}
                onRetry={() => void publications.reload()}
                onOpen={openDialog}
              />
            ) : (
              <>
            <div className="surface-box">
              <div className="box-toolbar">
                <h2 className="box-title">Sổ giao dịch</h2>
                <span className="topbar-meta tabular">{list ? `${list.totalElements} khoản trong phạm vi lọc` : ''}</span>
              </div>
              <div className="fund-filters">
                <label>
                  <span className="field-label">Trạng thái</span>
                  <select
                    className="select"
                    value={status}
                    onChange={(event) => {
                      setStatus(event.target.value as FundEntryStatus | '');
                      setPage(1);
                    }}
                  >
                    <option value="">Tất cả</option>
                    {ENTRY_STATUSES.map((value) => (
                      <option key={value} value={value}>{STATUS_LABELS[value]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="field-label">Kỳ ghi khoản</span>
                  <select
                    className="select"
                    value={month}
                    onChange={(event) => {
                      setMonth(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Tất cả tháng</option>
                    {monthsSince(fund.startDate, vnTodayDateString()).map((value) => (
                      <option key={value} value={value}>{formatPeriod(value)}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={!status && !month}
                  onClick={() => {
                    setStatus('');
                    setMonth('');
                    setPage(1);
                  }}
                >
                  Xóa lọc
                </button>
                {accountant ? (
                  <button
                    type="button"
                    className="btn btn-primary fund-create-entry"
                    disabled={fund.status !== 'APPROVED' || lockedThrough === undefined || unknown !== null}
                    onClick={() => openDialog({ kind: 'entryForm', fund })}
                  >
                    Ghi khoản
                  </button>
                ) : null}
              </div>

              {entries.error ? (
                <ErrorRetryPanel message={entries.error} onRetry={() => void entries.reload()} />
              ) : !list ? (
                <SkeletonRows rows={4} />
              ) : list.content.length === 0 ? (
                <EmptyStatePanel title="Không có khoản phù hợp" description="Chưa có khoản trong phạm vi đang lọc." />
              ) : (
                <div className="table-scroll">
                  <table className="fund-table">
                    <thead>
                      <tr>
                        <th scope="col">Ngày khoản / chứng từ</th>
                        <th scope="col">Nội dung</th>
                        <th scope="col" className="fund-money">Thu</th>
                        <th scope="col" className="fund-money">Chi</th>
                        <th scope="col">Trạng thái</th>
                        <th scope="col">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.content.map((entry) => {
                        const review = actor.role === 'ADMIN' && entry.status === 'PENDING';
                        return (
                          <tr key={entry.id}>
                            <td data-label="Ngày khoản">
                              <span className="fund-main tabular">{formatBusinessDate(entry.entryDate)}</span>
                              <span className="fund-sub"><Free text={entry.voucherNo} /> · #{entry.id}</span>
                            </td>
                            <td data-label="Nội dung">
                              <span className="fund-main"><Free text={entry.description} /></span>
                              <span className="fund-sub">
                                {entry.type === 'INCOME' ? 'Khoản thu' : <Free text={entry.category} />}
                                {entry.lateReason ? ' · Ghi muộn' : ''}
                                {lockedThrough !== undefined && isLocked(entry.entryDate, lockedThrough) ? ' · Đã khóa' : ''}
                              </span>
                            </td>
                            <td data-label="Thu" className={`fund-money${entry.type === 'INCOME' ? '' : ' is-empty'}`}>
                              {entry.type === 'INCOME' ? <Grouped text={formatVnd(entry.amount)} /> : '—'}
                            </td>
                            <td data-label="Chi" className={`fund-money${entry.type === 'EXPENSE' ? '' : ' is-empty'}`}>
                              {entry.type === 'EXPENSE' ? <Grouped text={formatVnd(entry.amount)} /> : '—'}
                            </td>
                            <td data-label="Trạng thái"><Status status={entry.status} /></td>
                            <td data-label="Thao tác">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-label={`${review ? 'Kiểm tra' : 'Xem'} khoản #${entry.id}`}
                                onClick={() => openDialog({ kind: 'entry', fund, entry })}
                              >
                                {review ? 'Kiểm tra' : 'Xem'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {list ? (
                <PaginationBar
                  label="Phân trang sổ giao dịch"
                  page={page}
                  pageSize={size}
                  totalItems={list.totalElements}
                  pageSizeOptions={PAGE_SIZES}
                  onPageChange={setPage}
                  onPageSizeChange={setSize}
                />
              ) : null}
            </div>
            <p className="fund-footnote">
              Chỉ khoản đã duyệt tính vào số dư. Số chứng từ có thể trùng; kiểm tra trước khi ghi để tránh tính hai lần.
            </p>
              </>
            )}
          </section>
        </div>
      )}

      <FundDialog
        dialog={dialog}
        actor={actor}
        busy={busy}
        error={failure?.message ?? ''}
        errorCode={failure?.code}
        lockedThrough={lockedThrough}
        writesBlocked={unknown !== null}
        onOpen={openDialog}
        onClose={() => openDialog(null)}
        onCreatedFund={(created: Fund) => selectFund(created.id)}
        send={send}
      />
    </div>
  );
}

function FundOverview({ fund, role, disabled, onOpen }: {
  fund: Fund;
  role: FundActor['role'];
  disabled: boolean;
  onOpen: (dialog: FundDialogState) => void;
}) {
  const actions =
    role !== 'ADMIN'
      ? []
      : fund.status === 'PENDING'
        ? [
            { action: 'approveFund', label: 'Duyệt quỹ', tone: 'btn-primary' },
            { action: 'rejectFund', label: 'Từ chối', tone: 'btn-danger' },
          ] as const
        : fund.status === 'APPROVED'
          ? [{ action: 'stopFund', label: 'Ngừng quỹ', tone: 'btn-secondary' }] as const
          : fund.status === 'STOPPED'
            ? [{ action: 'reopenFund', label: 'Mở lại quỹ', tone: 'btn-primary' }] as const
            : [];

  return (
    <>
      <div className="surface-box fund-overview">
        <div className="fund-title">
          <div>
            <h2><Free text={fund.name} /></h2>
            <Status status={fund.status} />
          </div>
          <div className="fund-title-actions">
            <button type="button" className="btn btn-secondary" onClick={() => onOpen({ kind: 'fundInfo', fund })}>
              Thông tin quỹ
            </button>
            {actions.map(({ action, label, tone }) => (
              <button key={action} type="button" className={`btn ${tone}`} disabled={disabled} onClick={() => onOpen({ kind: 'confirm', action, fund })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <dl className="fund-balance">
          <div>
            <dt>Số dư hiện tại</dt>
            <dd className={`is-big tabular${fund.negative ? ' danger-text' : ''}`}><Grouped text={balanceText(fund, '—')} /></dd>
          </div>
          <div>
            <dt>Số dư đầu của quỹ</dt>
            <dd className="tabular">{formatVnd(fund.openingBalance)}</dd>
          </div>
          <div>
            <dt>Ngày bắt đầu</dt>
            <dd className="tabular">{formatBusinessDate(fund.startDate)}</dd>
          </div>
        </dl>
      </div>
      {fund.negative ? (
        <div className="fund-notice is-danger" role="status">
          <p><strong>Số dư quỹ đang âm.</strong> Số dư âm được phép; hãy kiểm tra các khoản đã duyệt.</p>
        </div>
      ) : null}
      {fund.status === 'STOPPED' ? (
        <div className="fund-notice">
          <p><strong>Quỹ đã ngừng.</strong> Không tạo, sửa, duyệt hay hủy khoản. Khoản chờ vẫn có thể được xóa hoặc từ chối.</p>
        </div>
      ) : null}
      {fund.status === 'PENDING' ? (
        <div className="fund-notice">
          <p>Quỹ đang chờ Ban quản trị duyệt. Chưa được ghi khoản.</p>
        </div>
      ) : null}
      {fund.status === 'REJECTED' ? (
        <div className="fund-notice is-danger">
          <p><strong>Quỹ đã bị từ chối.</strong> <Free text={fund.reason} /> · Không thể mở lại.</p>
        </div>
      ) : null}
    </>
  );
}
