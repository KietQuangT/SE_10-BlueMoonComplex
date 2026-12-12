import React, { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  buildConfirmPaymentRequestCommand,
  buildRejectPaymentRequestCommand,
  clearPendingV223Command,
  fetchPendingPaymentRequests,
  isUnknownWriteOutcome,
  loadPendingV223Command,
  PaymentRequestActorChangedError,
  savePendingV223Command,
  sendPendingAccountantCommand,
  type DecisionReceipt,
  type PaymentRequestPage,
  type PendingPaymentRequest,
  type PendingV223Command,
} from '../../api/paymentRequests';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormDialog } from '../../components/FormDialog';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatInstantVn, formatPeriod, formatVnd } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { Pager } from '../s08/Pager';
import './paymentLedger.css';

interface ConfirmedResultSummary {
  requestId: number;
  householdCode: string;
  amount: string;
  receipts: Array<DecisionReceipt & { period: string | null }>;
}

const PAGE_SIZE = 20;

function scopeLabel(scope: 'ALL' | 'SINGLE'): string {
  return scope === 'ALL' ? 'Tổng nợ' : 'Một hóa đơn';
}

function safeLoadAccountantPending(actor: string): PendingV223Command | null {
  try {
    return loadPendingV223Command('accountant', actor);
  } catch {
    return null;
  }
}

export function PaymentRequestsWorkspacePage(): React.ReactElement {
  const navigate = useNavigate();
  const { user, handleCallFailure } = useAppState();
  const actor = user?.username ?? '';
  const isAccountant = user?.role === 'ACCOUNTANT';

  const actorRef = useRef(actor);
  actorRef.current = actor;
  const previousActorRef = useRef(actor);
  const failureRef = useRef(handleCallFailure);
  failureRef.current = handleCallFailure;

  const [page, setPage] = useState(0);
  const [data, setData] = useState<PaymentRequestPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileInspect, setMobileInspect] = useState(false);
  const [knownStaleIds, setKnownStaleIds] = useState<Set<number>>(() => new Set());

  const [pendingCommand, setPendingCommand] = useState<PendingV223Command | null>(() => {
    try {
      return isAccountant && actor ? loadPendingV223Command('accountant', actor) : null;
    } catch {
      return null;
    }
  });
  const [storageError, setStorageError] = useState(() => {
    try {
      if (isAccountant && actor) loadPendingV223Command('accountant', actor);
      return '';
    } catch (err) {
      return err instanceof Error
        ? err.message
        : 'Không đọc được thao tác đang chờ đối soát.';
    }
  });

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const cmdTokenRef = useRef<symbol | null>(null);
  const listGenRef = useRef(0);
  const isMountedRef = useRef(true);

  const [actionError, setActionError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<ConfirmedResultSummary | null>(null);

  const [confirmTarget, setConfirmTarget] = useState<PendingPaymentRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PendingPaymentRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectFormError, setRejectFormError] = useState<string | null>(null);
  const rejectTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      listGenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (previousActorRef.current === actor) return;
    previousActorRef.current = actor;
    cmdTokenRef.current = null;
    busyRef.current = false;
    setBusy(false);
    setPage(0);
    setData(null);
    setListError(null);
    setAuthError(false);
    setForbiddenError(null);
    setSelectedId(null);
    setMobileInspect(false);
    setKnownStaleIds(new Set());
    setActionError(null);
    setStatusNotice(null);
    setDecisionResult(null);
    setConfirmTarget(null);
    setRejectTarget(null);
    setRejectReason('');
    setRejectFormError(null);
    try {
      setPendingCommand(isAccountant && actor ? loadPendingV223Command('accountant', actor) : null);
      setStorageError('');
    } catch (err) {
      setPendingCommand(null);
      setStorageError(
        err instanceof Error ? err.message : 'Không đọc được thao tác đang chờ đối soát.',
      );
    }
  }, [actor, isAccountant]);

  const loadQueue = useCallback(async () => {
    const gen = ++listGenRef.current;
    const actorAtStart = actorRef.current;
    setLoading(true);
    setListError(null);

    try {
      const res = await fetchPendingPaymentRequests(page, PAGE_SIZE);
      if (!isMountedRef.current || actorRef.current !== actorAtStart || listGenRef.current !== gen) {
        return;
      }

      if (res.content.length === 0 && page > 0 && res.totalElements > 0) {
        const targetPage = Math.max(0, Math.min(page - 1, Math.max(0, res.totalPages - 1)));
        setPage(targetPage);
        return;
      }

      setData(res);
      setSelectedId((prev) => {
        if (prev != null && res.content.some((item) => item.requestId === prev)) {
          return prev;
        }
        return res.content[0]?.requestId ?? null;
      });
      if (selectedId != null && !res.content.some((item) => item.requestId === selectedId)) {
        setMobileInspect(false);
      }
    } catch (err) {
      if (!isMountedRef.current || actorRef.current !== actorAtStart || listGenRef.current !== gen) {
        return;
      }
      if (err instanceof ApiHttpError) {
        if (err.problem.status === 401) {
          setData(null);
          setAuthError(true);
          failureRef.current(err);
          return;
        }
        if (err.problem.status === 403) {
          setData(null);
          if (err.problem.code === 'PASSWORD_CHANGE_REQUIRED') {
            navigate('/profile?tab=password');
            return;
          }
          setForbiddenError(messageForError(err));
          return;
        }
      }
      setData(null);
      setListError(messageForError(err));
    } finally {
      if (isMountedRef.current && actorRef.current === actorAtStart && listGenRef.current === gen) {
        setLoading(false);
      }
    }
  }, [navigate, page]);

  useEffect(() => {
    if (!authError && !forbiddenError) {
      void loadQueue();
    }
  }, [authError, forbiddenError, loadQueue, reloadTick]);

  const executeDecisionCommand = useCallback(
    async (command: PendingV223Command, fresh: boolean) => {
      const currentActor = actorRef.current;
      if (!isAccountant || !currentActor || busyRef.current || storageError) return;

      const token = Symbol('v223-accountant-cmd');
      cmdTokenRef.current = token;
      busyRef.current = true;
      setBusy(true);
      setActionError(null);
      setStatusNotice(null);
      setRejectFormError(null);

      try {
        if (fresh) {
          savePendingV223Command('accountant', currentActor, command);
          setPendingCommand(command);
        }

        const decision = await sendPendingAccountantCommand(command, currentActor);
        try {
          clearPendingV223Command('accountant', currentActor);
        } catch {
          if (actorRef.current === currentActor) {
            setStorageError('Không xóa được thao tác đã đối soát khỏi bộ nhớ phiên.');
          }
        }
        if (!isMountedRef.current || actorRef.current !== currentActor) return;
        setPendingCommand(null);

        if (command.kind === 'confirm') {
          setConfirmTarget(null);
          const periodByInvoice = new Map<number, string>();
          for (const item of command.meta?.items ?? []) {
            periodByInvoice.set(item.invoiceId, item.period);
          }
          setDecisionResult({
            requestId: decision.requestId,
            householdCode: command.meta?.householdCode ?? '',
            amount: decision.amount,
            receipts: decision.receipts.map((receipt) => ({
              ...receipt,
              period: periodByInvoice.get(receipt.invoiceId) ?? null,
            })),
          });
          setKnownStaleIds((prev) => {
            if (!prev.has(decision.requestId)) return prev;
            const next = new Set(prev);
            next.delete(decision.requestId);
            return next;
          });
        } else {
          setRejectTarget(null);
          setRejectReason('');
          setKnownStaleIds((prev) => {
            if (!prev.has(decision.requestId)) return prev;
            const next = new Set(prev);
            next.delete(decision.requestId);
            return next;
          });
          setStatusNotice(`Đã từ chối yêu cầu #${decision.requestId}.`);
        }

        setMobileInspect(false);
        setReloadTick((n) => n + 1);
      } catch (err) {
        if (actorRef.current !== currentActor) {
          if (!isUnknownWriteOutcome(err)) {
            try {
              clearPendingV223Command('accountant', currentActor);
            } catch {
              // Keep pending command for safe retry
            }
          }
          return;
        }
        if (!isMountedRef.current) return;

        if (fresh && !safeLoadAccountantPending(currentActor)) {
          setConfirmTarget(null);
          setRejectTarget(null);
          setStorageError(
            'Không lưu được thao tác chờ trên trình duyệt. Kiểm tra bộ nhớ phiên trước khi tiếp tục.',
          );
          return;
        }

        if (err instanceof PaymentRequestActorChangedError) {
          if (fresh) {
            try {
              clearPendingV223Command('accountant', currentActor);
            } catch {
              // Ignore cleanup error for aborted fresh command
            }
            setPendingCommand(null);
          }
          setConfirmTarget(null);
          setRejectTarget(null);
          setActionError(
            'Tài khoản đang đăng nhập đã thay đổi. Không thực hiện lại thao tác cho phiên khác.',
          );
          return;
        }

        if (isUnknownWriteOutcome(err)) {
          setConfirmTarget(null);
          setRejectTarget(null);
          setPendingCommand(command);
          setActionError(
            'Chưa xác định được kết quả xử lý. Hãy thử gửi lại đúng thao tác này để đối soát trước khi xử lý yêu cầu khác.',
          );
          if (err instanceof ApiHttpError && err.problem.status === 401) {
            setAuthError(true);
            failureRef.current(err);
          }
          return;
        }

        try {
          clearPendingV223Command('accountant', currentActor);
          setPendingCommand(null);
        } catch {
          setStorageError('Không xóa được thao tác đã đối soát khỏi bộ nhớ phiên.');
        }

        const code = err instanceof ApiHttpError ? err.problem.code : undefined;

        if (command.kind === 'reject' && (code === 'REASON_REQUIRED' || code === 'VALIDATION')) {
          const msg =
            code === 'REASON_REQUIRED'
              ? 'Vui lòng nhập lý do từ chối.'
              : 'Lý do từ chối không hợp lệ hoặc vượt quá 255 ký tự.';
          if (fresh) {
            setRejectFormError(msg);
            setTimeout(() => rejectTextareaRef.current?.focus(), 0);
          } else {
            setActionError(msg);
          }
          return;
        }

        setConfirmTarget(null);
        setRejectTarget(null);

        if (command.kind === 'confirm' && code === 'STALE') {
          const reqId = command.meta?.requestId;
          if (reqId != null) {
            setKnownStaleIds((prev) => new Set(prev).add(reqId));
          }
          setActionError(
            'Không thể xác nhận: công nợ hoặc số dư nộp thừa của hộ đã thay đổi (STALE). Bạn vẫn có thể từ chối yêu cầu nếu cần.',
          );
          setReloadTick((n) => n + 1);
          return;
        }

        if (code === 'IDEMPOTENCY_CONFLICT') {
          setActionError(
            'Thao tác trùng mã định danh nhưng khác nội dung. Hãy tải lại hàng đợi và kiểm tra lịch sử biên lai trước khi thao tác tiếp.',
          );
          setReloadTick((n) => n + 1);
          return;
        }

        setActionError(failureRef.current(err));
        setReloadTick((n) => n + 1);
      } finally {
        if (cmdTokenRef.current === token) {
          cmdTokenRef.current = null;
          busyRef.current = false;
          setBusy(false);
        }
      }
    },
    [isAccountant, storageError],
  );

  const handleManualReload = () => {
    setKnownStaleIds(new Set());
    setReloadTick((n) => n + 1);
  };

  const handleConfirmSubmit = () => {
    if (!confirmTarget || !isAccountant || busy || pendingCommand || storageError) return;
    if (knownStaleIds.has(confirmTarget.requestId)) return;
    const command = buildConfirmPaymentRequestCommand({ request: confirmTarget });
    void executeDecisionCommand(command, true);
  };

  const handleRejectSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rejectTarget || !isAccountant || busy || pendingCommand || storageError) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectFormError('Vui lòng nhập lý do từ chối.');
      rejectTextareaRef.current?.focus();
      return;
    }
    if (trimmed.length > 255) {
      setRejectFormError('Lý do từ chối tối đa 255 ký tự.');
      rejectTextareaRef.current?.focus();
      return;
    }
    const command = buildRejectPaymentRequestCommand({
      request: rejectTarget,
      reason: trimmed,
    });
    void executeDecisionCommand(command, true);
  };

  if (previousActorRef.current !== actor) {
    return <SkeletonRows rows={3} />;
  }

  if (authError) {
    return (
      <div className="state-panel" role="alert">
        <h2>Phiên đăng nhập đã hết hạn</h2>
        <p>Vui lòng đăng nhập lại để tiếp tục xem danh sách yêu cầu thanh toán.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/login')}>
          Đăng nhập lại
        </button>
      </div>
    );
  }

  if (forbiddenError) {
    return (
      <div className="state-panel" role="alert">
        <h2>Không có quyền truy cập</h2>
        <p>{forbiddenError}</p>
      </div>
    );
  }

  const rows = data?.content ?? [];
  const selected = rows.find((item) => item.requestId === selectedId) ?? null;
  const selectedIsStale = selected != null && knownStaleIds.has(selected.requestId);
  const blocked = busy || Boolean(pendingCommand) || Boolean(storageError);
  const trimmedReason = rejectReason.trim();
  const rejectValid = trimmedReason.length > 0 && trimmedReason.length <= 255;
  const rangeStart = data && rows.length > 0 ? data.page * data.size + 1 : 0;
  const rangeEnd = data && rows.length > 0 ? data.page * data.size + rows.length : 0;

  return (
    <div className="v223-page finance-page">
      <ScreenHeader
        screenCode="V2-23"
        title="Yêu cầu thanh toán"
        description={
          isAccountant
            ? 'Danh sách yêu cầu QR mô phỏng đang chờ kế toán xác nhận hoặc từ chối.'
            : 'Ban quản trị chỉ xem danh sách yêu cầu QR mô phỏng đang chờ xử lý.'
        }
        contract="api-live"
        actions={
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleManualReload}
            disabled={loading}
          >
            <Icon name="refresh" size={16} />
            Tải lại
          </button>
        }
      />

      {storageError ? (
        <div className="notice-box notice-danger" role="alert" style={{ marginBottom: '16px' }}>
          {storageError}
        </div>
      ) : null}

      {actionError ? (
        <div className="notice-box notice-danger" role="alert" style={{ marginBottom: '16px' }}>
          {actionError}
        </div>
      ) : null}

      {statusNotice ? (
        <div className="notice-box notice-info" role="status" style={{ marginBottom: '16px' }}>
          {statusNotice}
        </div>
      ) : null}

      {pendingCommand && isAccountant ? (
        <section
          className="notice-box notice-warn v223-pending-banner"
          aria-label="Thao tác chưa rõ kết quả"
        >
          <h2>Thao tác chưa rõ kết quả</h2>
          <p>{pendingCommand.label}</p>
          <p className="v223-muted">
            Hệ thống giữ nguyên mã định danh giao dịch để tránh ghi nhận hai lần. Thử gửi lại đúng thao tác này để đối soát.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void executeDecisionCommand(pendingCommand, false)}
          >
            {busy ? 'Đang đối soát...' : 'Thử gửi lại'}
          </button>
        </section>
      ) : null}

      {decisionResult && isAccountant ? (
        <section
          className="surface-box v223-result-panel"
          aria-label="Kết quả xác nhận yêu cầu thanh toán"
        >
          <div className="v223-queue-head">
            <div>
              <span className="v223-status v223-status-good">Đã ghi nhận thanh toán mô phỏng</span>
              <h2 style={{ marginTop: '4px' }}>
                Yêu cầu #{decisionResult.requestId}
                {decisionResult.householdCode ? ` · ${decisionResult.householdCode}` : ''} ·{' '}
                {decisionResult.receipts.length} phiếu thu được tạo
              </h2>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setDecisionResult(null)}
            >
              <Icon name="close" size={16} />
              Đóng kết quả
            </button>
          </div>
          <div>
            {decisionResult.receipts.map((receipt) => (
              <div className="v223-result-row" key={receipt.receiptId}>
                <div>
                  <strong>Phiếu thu #{receipt.receiptId}</strong>
                  <p className="v223-muted">
                    {decisionResult.householdCode ? `${decisionResult.householdCode} · ` : ''}
                    {receipt.period
                      ? `Kỳ ${formatPeriod(receipt.period)}`
                      : `Hóa đơn #${receipt.invoiceId}`}
                  </p>
                </div>
                <div className="v223-row">
                  <strong className="tabular">{formatVnd(receipt.amount)}</strong>
                  <Link
                    to={`/accountant/receipts/${receipt.receiptId}`}
                    state={{ from: '/accountant/payment-requests' }}
                    className="btn btn-secondary btn-sm"
                  >
                    <Icon name="print" size={16} />
                    In biên lai
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {loading && !data ? (
        <section className="surface-box surface-box-pad" aria-busy="true">
          <SkeletonRows rows={5} />
        </section>
      ) : listError ? (
        <ErrorRetryPanel message={listError} onRetry={handleManualReload} />
      ) : !data || rows.length === 0 ? (
        <section className="surface-box v223-state-card">
          <Icon name="check" size={34} />
          <h2>Không có yêu cầu đang chờ</h2>
          <p>Danh sách hiện không có yêu cầu thanh toán QR mô phỏng còn hiệu lực.</p>
          <div className="v223-state-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleManualReload}
            >
              <Icon name="refresh" size={16} />
              Tải lại
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="v223-queue-meta">
            <strong className="tabular">{data.totalElements} yêu cầu đang chờ</strong>
            <span className="v223-muted">
              {isAccountant ? 'Cũ nhất trước' : 'Chỉ xem · Cũ nhất trước'}
            </span>
          </div>

          <div className={`v223-queue-layout${mobileInspect ? ' inspecting' : ''}`}>
            <section className="surface-box v223-queue-panel" aria-label="Hàng đợi yêu cầu thanh toán">
              <div className="v223-queue-head">
                <h2>Hàng đợi</h2>
                <span className="v223-muted tabular">
                  {rangeStart}–{rangeEnd} / {data.totalElements}
                </span>
              </div>

              <div className="v223-queue-list">
                {rows.map((item) => {
                  const isSelected = selected?.requestId === item.requestId;
                  const itemStale = knownStaleIds.has(item.requestId);
                  return (
                    <button
                      type="button"
                      key={item.requestId}
                      className={`v223-q-row${isSelected ? ' selected' : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedId(item.requestId);
                        setMobileInspect(true);
                      }}
                    >
                      <div>
                        <strong>{item.householdCode}</strong>
                        <div className="v223-q-sub">
                          #{item.requestId} · {scopeLabel(item.scope)} · {item.items.length} hóa đơn
                        </div>
                        {itemStale ? (
                          <div className="v223-status v223-status-warn" style={{ marginTop: '4px' }}>
                            Số nợ đã thay đổi
                          </div>
                        ) : null}
                      </div>
                      <div>
                        <div className="v223-q-amount">{formatVnd(item.amount)}</div>
                        <div className="v223-q-time">{formatInstantVn(item.createdAt)}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <Pager
                page={data.page}
                totalPages={data.totalPages}
                onPageChange={(nextPage) => {
                  setPage(nextPage);
                  setMobileInspect(false);
                }}
                label="Phân trang hàng đợi yêu cầu thanh toán"
              />
            </section>

            {selected ? (
              <section className="surface-box v223-inspector" aria-label="Chi tiết yêu cầu đang chọn">
                <div className="v223-inspect-head">
                  <div className="v223-mobile-back">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setMobileInspect(false)}
                    >
                      <Icon name="arrow-left" size={16} />
                      Về hàng đợi
                    </button>
                  </div>
                  <div className="v223-row v223-between">
                    <span className="v223-muted">Yêu cầu #{selected.requestId}</span>
                    <span className="v223-status v223-status-warn">
                      {selectedIsStale ? 'Đã biết lỗi thời' : 'Chờ xác nhận'}
                    </span>
                  </div>
                  <h2>{selected.householdCode}</h2>
                </div>

                <div className="v223-inspect-body">
                  <span className="v223-muted">Số tiền yêu cầu</span>
                  <div className="v223-money">{formatVnd(selected.amount)}</div>
                  <span className="v223-muted">
                    {scopeLabel(selected.scope)} · QR mô phỏng
                  </span>

                  <div className="v223-rule" />

                  <div className="v223-detail-heading">
                    <h3>Hóa đơn liên quan</h3>
                    <span className="v223-muted">{selected.items.length} hóa đơn</span>
                  </div>

                  <div className="v223-items">
                    {selected.items.map((item) => (
                      <div className="v223-item" key={item.invoiceId}>
                        <span>Kỳ {formatPeriod(item.period)}</span>
                        <strong>{formatVnd(item.amount)}</strong>
                      </div>
                    ))}
                  </div>

                  <dl className="v223-facts" style={{ marginTop: '8px' }}>
                    <div>
                      <dt>Tạo lúc</dt>
                      <dd>
                        <time dateTime={selected.createdAt}>
                          {formatInstantVn(selected.createdAt)}
                        </time>
                      </dd>
                    </div>
                    <div>
                      <dt>Có hiệu lực đến</dt>
                      <dd>
                        <time dateTime={selected.expiresAt}>
                          {formatInstantVn(selected.expiresAt)}
                        </time>
                      </dd>
                    </div>
                  </dl>

                  {selectedIsStale ? (
                    <div className="v223-notice v223-notice-warn" role="alert" style={{ marginTop: '14px' }}>
                      <Icon name="alert" size={17} />
                      <div>
                        <strong>Không thể xác nhận</strong>
                        <p>
                          Công nợ hoặc số dư nộp thừa của hộ đã thay đổi so với lúc tạo yêu cầu. Yêu cầu này không thể được ghi nhận.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="v223-decision-note">
                      <Icon name="info" size={16} />
                      <span>
                        {isAccountant
                          ? 'Xác nhận tạo phiếu thu mô phỏng, không phát sinh giao dịch ngân hàng thật.'
                          : 'Yêu cầu thanh toán QR mô phỏng đang chờ kế toán xác nhận, không phát sinh giao dịch ngân hàng thật.'}
                      </span>
                    </p>
                  )}
                </div>

                <div className="v223-panel-actions">
                  {isAccountant ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-danger-outline"
                        disabled={blocked}
                        onClick={() => {
                          setRejectReason('');
                          setRejectFormError(null);
                          setRejectTarget(selected);
                        }}
                      >
                        Từ chối
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={blocked || selectedIsStale}
                        onClick={() => setConfirmTarget(selected)}
                      >
                        <Icon name="check" size={16} />
                        Xác nhận yêu cầu
                      </button>
                    </>
                  ) : (
                    <span className="v223-muted v223-row" style={{ gap: '6px' }}>
                      <Icon name="eye" size={16} />
                      Chỉ xem · Không có quyền xử lý hoặc in
                    </span>
                  )}
                </div>
              </section>
            ) : null}
          </div>
        </>
      )}

      {isAccountant ? (
        <>
          <ConfirmDialog
            open={Boolean(confirmTarget)}
            title="Xác nhận yêu cầu thanh toán?"
            consequence={
              confirmTarget
                ? `Yêu cầu #${confirmTarget.requestId} · Hộ ${confirmTarget.householdCode} · ${scopeLabel(confirmTarget.scope)}.`
                : ''
            }
            confirmLabel="Xác nhận và ghi nhận"
            busy={busy}
            confirmDisabled={Boolean(confirmTarget && knownStaleIds.has(confirmTarget.requestId))}
            onConfirm={handleConfirmSubmit}
            onCancel={() => setConfirmTarget(null)}
          >
            {confirmTarget ? (
              <>
                <div className="v223-money" style={{ marginBottom: '10px' }}>
                  {formatVnd(confirmTarget.amount)}
                </div>
                <div className="v223-items" style={{ marginBottom: '12px' }}>
                  {confirmTarget.items.map((item) => (
                    <div className="v223-item" key={item.invoiceId}>
                      <span>Kỳ {formatPeriod(item.period)}</span>
                      <strong>{formatVnd(item.amount)}</strong>
                    </div>
                  ))}
                </div>
                <div className="v223-notice" role="note">
                  <Icon name="info" size={17} />
                  <div>
                    <strong>Kiểm tra trước khi ghi nhận</strong>
                    <p>
                      Hệ thống sẽ tạo {confirmTarget.items.length} phiếu thu mô phỏng. Không có giao dịch ngân hàng thật.
                    </p>
                  </div>
                </div>
              </>
            ) : null}
          </ConfirmDialog>

          <FormDialog
            open={Boolean(rejectTarget)}
            title="Từ chối yêu cầu"
            description={
              rejectTarget
                ? `Yêu cầu #${rejectTarget.requestId} · Hộ ${rejectTarget.householdCode} · ${formatVnd(rejectTarget.amount)}`
                : ''
            }
            submitLabel="Từ chối yêu cầu"
            confirmTone="danger"
            confirmDisabled={!rejectValid}
            busy={busy}
            onSubmit={handleRejectSubmit}
            onCancel={() => {
              setRejectTarget(null);
              setRejectFormError(null);
            }}
          >
            {rejectFormError ? (
              <div className="notice-box notice-danger" role="alert">
                {rejectFormError}
              </div>
            ) : null}
            <label className="form-field">
              <span className="field-label">Lý do từ chối *</span>
              <textarea
                ref={rejectTextareaRef}
                className="textarea"
                rows={4}
                maxLength={255}
                required
                placeholder="Nhập lý do từ chối..."
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (rejectFormError) setRejectFormError(null);
                }}
              />
              <span className="v223-field-meta">
                <span>Bắt buộc nhập lý do (không chỉ khoảng trắng)</span>
                <span className="tabular">{rejectReason.length}/255</span>
              </span>
            </label>
            <div className="v223-notice v223-notice-warn" role="note">
              <Icon name="alert" size={17} />
              <div>
                <strong>Lưu ý</strong>
                <p>Cư dân chưa thể xem lý do từ chối ở phiên bản hiện tại.</p>
              </div>
            </div>
          </FormDialog>
        </>
      ) : null}
    </div>
  );
}
