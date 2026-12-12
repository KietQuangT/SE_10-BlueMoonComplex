import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  buildCancelPaymentRequestCommand,
  buildCreatePaymentRequestCommand,
  fetchCurrentPaymentRequest,
  isLocallyExpired,
  markResidentHadRequest,
  type ResidentPaymentRequest,
} from '../../api/paymentRequests';
import {
  fetchResidentBillingSummary,
  type ResidentBillingSummary,
} from '../../api/residentBilling';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatInstantVn, formatPeriod, formatVnd } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { CreatePaymentRequestDialog } from './CreatePaymentRequestDialog';
import { QrCodeSvg } from './QrCodeSvg';
import { useResidentPaymentCommand } from './useResidentPaymentCommand';
import './paymentLedger.css';

interface PaymentQrOriginState {
  from?: string;
  entry?: string;
}

export function ResidentPaymentQrPage(): React.ReactElement {
  const navigate = useNavigate();
  const location = useLocation();
  const originState = (location.state as PaymentQrOriginState | null) ?? null;
  const isReminderEntry = originState?.entry === 'debt-reminder';
  const fromNotifications = originState?.from === '/resident/notifications';
  const { user, handleCallFailure } = useAppState();
  const userKey = `${user?.username ?? ''}:${user?.householdId ?? ''}`;
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;

  const { pending: pendingCommand, storageError, busy: cmdBusy, execute } =
    useResidentPaymentCommand();

  const [request, setRequest] = useState<ResidentPaymentRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ResidentBillingSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState<boolean>(isReminderEntry);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelledNotice, setCancelledNotice] = useState<{ requestId: number; amount: string } | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<number>(() => Date.now());

  const isMountedRef = useRef(true);
  const genRef = useRef(0);
  const summaryGenRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      genRef.current += 1;
      summaryGenRef.current += 1;
    };
  }, []);

  const loadSummaryForReminder = useCallback(async () => {
    if (!isReminderEntry) return;
    const gen = ++summaryGenRef.current;
    const keyAtStart = userKeyRef.current;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetchResidentBillingSummary();
      if (
        !isMountedRef.current ||
        userKeyRef.current !== keyAtStart ||
        summaryGenRef.current !== gen
      ) {
        return;
      }
      setSummary(res);
      setSummaryError(null);
    } catch (err) {
      if (
        !isMountedRef.current ||
        userKeyRef.current !== keyAtStart ||
        summaryGenRef.current !== gen
      ) {
        return;
      }
      setSummary(null);
      if (err instanceof ApiHttpError) {
        if (err.problem.status === 401) {
          setAuthError(true);
          handleCallFailure(err);
          return;
        }
        if (err.problem.status === 403) {
          if (err.problem.code === 'PASSWORD_CHANGE_REQUIRED') {
            navigate('/profile?tab=password');
            return;
          }
          setForbiddenError(messageForError(err));
          return;
        }
      }
      setSummaryError(messageForError(err));
    } finally {
      if (
        isMountedRef.current &&
        userKeyRef.current === keyAtStart &&
        summaryGenRef.current === gen
      ) {
        setSummaryLoading(false);
      }
    }
  }, [handleCallFailure, isReminderEntry, navigate]);

  const loadCurrent = useCallback(
    async (announce = false) => {
      const gen = ++genRef.current;
      const keyAtStart = userKeyRef.current;
      setLoading(true);
      setError(null);
      setActionError(null);
      if (announce) setActionMessage(null);

      try {
        const res = await fetchCurrentPaymentRequest();
        if (!isMountedRef.current || userKeyRef.current !== keyAtStart || genRef.current !== gen) {
          return;
        }
        setRequest(res);
        setMissing(false);
        setCancelledNotice(null);
        setCheckedAt(Date.now());
        if (user?.username) {
          markResidentHadRequest(user.username, user.householdId);
        }
        if (announce) {
          setActionMessage(
            res.stale
              ? 'Đã kiểm tra yêu cầu: công nợ của hộ đã thay đổi.'
              : 'Đã cập nhật trạng thái yêu cầu thanh toán.',
          );
        }
      } catch (err) {
        if (!isMountedRef.current || userKeyRef.current !== keyAtStart || genRef.current !== gen) {
          return;
        }
        if (err instanceof ApiHttpError) {
          if (err.problem.status === 401) {
            setRequest(null);
            setAuthError(true);
            handleCallFailure(err);
            return;
          }
          if (err.problem.status === 403) {
            setRequest(null);
            if (err.problem.code === 'PASSWORD_CHANGE_REQUIRED') {
              navigate('/profile?tab=password');
              return;
            }
            setForbiddenError(messageForError(err));
            return;
          }
          if (
            err.problem.status === 404 &&
            err.problem.code === 'PAYMENT_REQUEST_NOT_FOUND'
          ) {
            setRequest(null);
            setMissing(true);
            if (announce) {
              setActionMessage('Đã kiểm tra: hiện không còn yêu cầu đang chờ.');
            }
            return;
          }
        }
        setRequest(null);
        setMissing(false);
        setError(messageForError(err));
      } finally {
        if (isMountedRef.current && userKeyRef.current === keyAtStart && genRef.current === gen) {
          setLoading(false);
        }
      }
    },
    [handleCallFailure, navigate, user?.householdId, user?.username],
  );

  const refreshAll = useCallback(
    (announce: boolean) => {
      void loadCurrent(announce);
      if (isReminderEntry) {
        void loadSummaryForReminder();
      }
    },
    [isReminderEntry, loadCurrent, loadSummaryForReminder],
  );

  useEffect(() => {
    refreshAll(false);
  }, [refreshAll]);

  const handleCreateAllDebtFromReminder = async () => {
    if (!isReminderEntry || !summary || cmdBusy || pendingCommand || storageError) return;
    const keyAtStart = userKeyRef.current;
    setCreateError(null);
    setActionError(null);
    setActionMessage(null);
    const command = buildCreatePaymentRequestCommand({
      invoiceId: null,
      label: 'Tạo yêu cầu thanh toán tổng nợ',
    });
    const result = await execute(command, true);
    if (!isMountedRef.current || userKeyRef.current !== keyAtStart) return;

    if (result.errorCode === 'PASSWORD_CHANGE_REQUIRED') {
      setCreateDialogOpen(false);
      navigate('/profile?tab=password');
      return;
    }

    if (result.ok) {
      genRef.current += 1;
      setCreateDialogOpen(false);
      setCancelledNotice(null);
      if (result.reconciledCurrent) {
        setRequest(result.reconciledCurrent);
        setMissing(false);
        setCheckedAt(Date.now());
        setActionMessage('Đã tạo yêu cầu thanh toán QR cho toàn bộ công nợ hiện tại.');
      } else {
        setRequest(null);
        setMissing(true);
        setActionMessage(
          'Yêu cầu thanh toán không còn hiệu lực trên máy chủ. Đã kiểm tra lại công nợ hiện tại.',
        );
      }
      void loadSummaryForReminder();
      return;
    }

    if (result.error) {
      if (
        result.errorCode === 'NOTHING_TO_PAY' ||
        result.errorCode === 'HOUSEHOLD_HAS_CREDIT' ||
        result.errorCode === 'IDEMPOTENCY_CONFLICT'
      ) {
        setCreateDialogOpen(false);
        setActionError(result.error);
        refreshAll(false);
      } else if (result.unknownOutcome || !result.errorCode) {
        setCreateDialogOpen(false);
        setActionError(result.error);
      } else {
        setCreateError(result.error);
      }
    }
  };

  const handleConfirmCancel = async () => {
    if (!request || cmdBusy || pendingCommand || storageError) return;
    const keyAtStart = userKeyRef.current;
    setActionError(null);
    setActionMessage(null);
    const command = buildCancelPaymentRequestCommand({
      requestId: request.requestId,
      amount: request.amount,
    });
    const result = await execute(command, true);
    setCancelDialogOpen(false);
    if (!isMountedRef.current || userKeyRef.current !== keyAtStart) return;

    if (result.errorCode === 'PASSWORD_CHANGE_REQUIRED') {
      navigate('/profile?tab=password');
      return;
    }

    if (result.ok) {
      genRef.current += 1;
      setCancelledNotice({
        requestId: result.response?.requestId ?? request.requestId,
        amount: result.response?.amount ?? request.amount,
      });
      if (result.reconciledCurrent) {
        setRequest(result.reconciledCurrent);
        setMissing(false);
        setCheckedAt(Date.now());
        setActionMessage(
          `Đã hủy yêu cầu #${request.requestId}. Hiện hộ có yêu cầu mới #${result.reconciledCurrent.requestId} đang chờ.`,
        );
      } else {
        setRequest(null);
        setMissing(true);
        setActionMessage(`Đã hủy yêu cầu #${request.requestId}.`);
      }
      if (isReminderEntry) void loadSummaryForReminder();
      return;
    }

    if (result.error) {
      setActionError(result.error);
    }
    if (
      result.errorCode === 'PAYMENT_REQUEST_NOT_PENDING' ||
      result.errorCode === 'PAYMENT_REQUEST_NOT_FOUND'
    ) {
      void loadCurrent(false);
    }
  };

  const handleRetryPending = async () => {
    if (!pendingCommand || cmdBusy || storageError) return;
    const keyAtStart = userKeyRef.current;
    setActionError(null);
    setActionMessage(null);
    const result = await execute(pendingCommand, false);
    if (!isMountedRef.current || userKeyRef.current !== keyAtStart) return;

    if (result.errorCode === 'PASSWORD_CHANGE_REQUIRED') {
      navigate('/profile?tab=password');
      return;
    }

    if (result.ok) {
      genRef.current += 1;
      if (pendingCommand.kind === 'cancel' && result.response) {
        setCancelledNotice({
          requestId: result.response.requestId,
          amount: result.response.amount,
        });
      }
      if (result.reconciledCurrent) {
        setRequest(result.reconciledCurrent);
        setMissing(false);
        setCheckedAt(Date.now());
        setActionMessage('Đã đối soát thao tác và cập nhật yêu cầu hiện tại.');
      } else {
        setRequest(null);
        setMissing(true);
        setActionMessage(
          pendingCommand.kind === 'cancel'
            ? 'Đã đối soát và hủy yêu cầu thanh toán.'
            : 'Đã đối soát: hiện không còn yêu cầu đang chờ.',
        );
      }
      if (isReminderEntry) void loadSummaryForReminder();
      return;
    }

    if (result.error) {
      setActionError(result.error);
    }
    if (
      result.errorCode === 'PAYMENT_REQUEST_NOT_PENDING' ||
      result.errorCode === 'PAYMENT_REQUEST_NOT_FOUND'
    ) {
      void loadCurrent(false);
    }
  };

  const backLink = fromNotifications ? (
    <Link to="/resident/notifications" className="v223-back-link">
      <Icon name="arrow-left" size={16} />
      Quay lại thông báo
    </Link>
  ) : (
    <Link to="/resident/invoices" className="v223-back-link">
      <Icon name="arrow-left" size={16} />
      Quay lại hóa đơn và lịch sử
    </Link>
  );

  if (authError) {
    return (
      <div className="state-panel" role="alert">
        <h2>Phiên đăng nhập đã hết hạn</h2>
        <p>Vui lòng đăng nhập lại để xem yêu cầu thanh toán của hộ.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/login')}>
          Đăng nhập lại
        </button>
      </div>
    );
  }

  if (forbiddenError) {
    return (
      <div className="v223-page">
        {backLink}
        <div className="state-panel" role="alert">
          <h2>Không có quyền truy cập</h2>
          <p>{forbiddenError}</p>
        </div>
      </div>
    );
  }

  const locallyExpired = request ? isLocallyExpired(request.expiresAt, checkedAt) : false;
  const blocked = cmdBusy || Boolean(pendingCommand) || Boolean(storageError);
  const summaryOutstanding = summary ? BigInt(summary.totalOutstanding || '0') : 0n;
  const summaryCredit = summary ? BigInt(summary.creditBalance || '0') : 0n;
  const canCreateAllDebtFromSummary =
    isReminderEntry && Boolean(summary) && summaryOutstanding > 0n && summaryCredit === 0n;
  const existingCoversTotalDebt =
    Boolean(request) &&
    Boolean(summary) &&
    BigInt(request!.amount || '0') === summaryOutstanding &&
    request!.items.length === summary!.outstandingInvoiceCount;

  const renderReminderReplacementPanel = (headingText: string, buttonLabel: string) => {
    if (!isReminderEntry || !summary) return null;
    return (
      <section
        className="surface-box v260-qr-entry-card"
        aria-label="Đối chiếu công nợ hiện tại"
      >
        <h2>{headingText}</h2>
        <p className="v223-muted" style={{ margin: '6px 0 12px' }}>
          Công nợ hiện tại trên máy chủ: <strong>{formatVnd(summary.totalOutstanding)}</strong> (
          {summary.outstandingInvoiceCount} hóa đơn). Số tiền trên thông báo nhắc nợ chỉ là thông tin tại thời điểm gửi.
        </p>
        {summaryCredit > 0n ? (
          <div className="v223-notice v223-notice-warn" role="note">
            <Icon name="alert" size={17} />
            <div>
              <strong>Hộ đang có số dư nộp thừa</strong>
              <p>
                Số dư hiện tại: {formatVnd(summary.creditBalance)}. Vui lòng liên hệ kế toán để bù trừ số dư; không thể tạo yêu cầu thanh toán QR mới.
              </p>
            </div>
          </div>
        ) : summaryOutstanding === 0n ? (
          <div className="v223-notice" role="note">
            <Icon name="info" size={17} />
            <div>
              <strong>Không còn công nợ</strong>
              <p>Hộ của bạn hiện không còn khoản nợ cần thanh toán.</p>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={blocked}
            onClick={() => {
              setCreateError(null);
              setCreateDialogOpen(true);
            }}
          >
            <Icon name="qr" size={17} />
            {buttonLabel}
          </button>
        )}
      </section>
    );
  };

  const isLoadingPage = loading || (isReminderEntry && summaryLoading);
  const pageError = error ?? (isReminderEntry ? summaryError : null);

  return (
    <div className="v223-page v223-qr-screen">
      {backLink}

      <ScreenHeader
        screenCode="V2-23"
        title="Thanh toán QR"
        description="Theo dõi yêu cầu thanh toán QR mô phỏng đang chờ kế toán xác nhận."
        contract="api-live"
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

      {actionMessage ? (
        <div className="notice-box notice-info" role="status" style={{ marginBottom: '16px' }}>
          {actionMessage}
        </div>
      ) : null}

      {pendingCommand ? (
        <section
          className="notice-box notice-warn v223-pending-banner"
          aria-label="Thao tác chưa rõ kết quả"
        >
          <h2>Thao tác chưa rõ kết quả</h2>
          <p>{pendingCommand.label}</p>
          <p className="v223-muted">
            Hệ thống giữ nguyên mã định danh giao dịch để tránh tạo yêu cầu trùng lặp. Thử gửi lại đúng thao tác này để đối soát.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={cmdBusy}
            onClick={() => void handleRetryPending()}
          >
            {cmdBusy ? 'Đang đối soát...' : 'Thử gửi lại'}
          </button>
        </section>
      ) : null}

      {isLoadingPage ? (
        <section className="surface-box surface-box-pad" aria-busy="true">
          <SkeletonRows rows={4} />
        </section>
      ) : pageError ? (
        <ErrorRetryPanel message={pageError} onRetry={() => refreshAll(false)} />
      ) : missing || !request ? (
        isReminderEntry && summary ? (
          <>
            <section className="resident-balance" aria-label="Công nợ hiện tại của hộ">
              <div className="v223-balance-grid">
                <div>
                  <span className="field-hint">Công nợ hiện tại</span>
                  <strong className="resident-money tabular">
                    {formatVnd(summary.totalOutstanding)}
                  </strong>
                  <p>{summary.outstandingInvoiceCount} hóa đơn còn nợ</p>
                  <dl className="v223-facts" style={{ marginTop: '14px' }}>
                    <div>
                      <dt>Số dư nộp thừa</dt>
                      <dd>{formatVnd(summary.creditBalance)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="v223-balance-cta">
                  {summaryCredit > 0n ? (
                    <div className="v223-notice v223-notice-warn" role="note">
                      <Icon name="alert" size={17} />
                      <div>
                        <strong>Hộ đang có số dư nộp thừa</strong>
                        <p>
                          Vui lòng liên hệ kế toán để bù trừ số dư. Không thể tạo yêu cầu thanh toán QR.
                        </p>
                      </div>
                    </div>
                  ) : summaryOutstanding === 0n ? (
                    <div className="v223-notice" role="note">
                      <Icon name="info" size={17} />
                      <div>
                        <strong>Không còn công nợ</strong>
                        <p>Hộ của bạn hiện không còn khoản nợ cần thanh toán.</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={blocked}
                        onClick={() => {
                          setCreateError(null);
                          setCreateDialogOpen(true);
                        }}
                      >
                        <Icon name="qr" size={17} />
                        Thanh toán tổng nợ
                      </button>
                      <small className="v223-muted">QR mô phỏng · Không chuyển tiền thật</small>
                    </>
                  )}
                  <Link to="/resident/invoices" className="btn btn-secondary">
                    Xem hóa đơn và lịch sử
                  </Link>
                </div>
              </div>
            </section>

            <div className="v223-notice" role="note" style={{ marginBottom: '18px' }}>
              <Icon name="info" size={17} />
              <div>
                <strong>Công nợ đã được kiểm tra lại</strong>
                <p>
                  Số tiền trên thông báo nhắc nợ có thể khác công nợ hiện tại. Yêu cầu chỉ được tạo khi bạn xác nhận; không có tiền thật được chuyển.
                </p>
              </div>
            </div>
          </>
        ) : (
          <section className="surface-box v223-state-card">
            <Icon name="receipt" size={34} />
            <h2>Không còn yêu cầu đang chờ.</h2>
            <p>
              Yêu cầu có thể đã được xử lý, bị hủy hoặc hết hạn. Hãy kiểm tra hóa đơn và lịch sử phiếu thu để biết kết quả thanh toán.
            </p>
            {cancelledNotice ? (
              <p className="v223-muted">
                Yêu cầu #{cancelledNotice.requestId} ({formatVnd(cancelledNotice.amount)}) đã được hủy theo thao tác của bạn.
              </p>
            ) : null}
            <div className="v223-state-actions">
              <Link to="/resident/invoices" className="btn btn-primary">
                Xem hóa đơn và lịch sử
              </Link>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => refreshAll(true)}
              >
                <Icon name="refresh" size={16} />
                Kiểm tra yêu cầu
              </button>
            </div>
          </section>
        )
      ) : request.stale ? (
        <>
          <section className="surface-box v223-state-card v223-state-card-warn">
            <Icon name="alert" size={34} />
            <h2>Số tiền phải đóng đã thay đổi</h2>
            <p>
              Công nợ hoặc số dư nộp thừa của hộ đã thay đổi nên mã QR cũ không còn sử dụng được. Kiểm tra lại bảng hóa đơn trước khi tạo yêu cầu mới.
            </p>
            <span className="v223-muted">Số tiền của yêu cầu cũ (#{request.requestId})</span>
            <div className="v223-money">
              <s>{formatVnd(request.amount)}</s>
            </div>
            <div className="v223-state-actions">
              <Link to="/resident/invoices" className="btn btn-primary">
                Kiểm tra hóa đơn
              </Link>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => refreshAll(true)}
              >
                <Icon name="refresh" size={16} />
                Kiểm tra yêu cầu
              </button>
              <button
                type="button"
                className="btn v223-danger-link"
                disabled={blocked}
                onClick={() => setCancelDialogOpen(true)}
              >
                Hủy yêu cầu
              </button>
            </div>
          </section>
          {renderReminderReplacementPanel('Tạo yêu cầu thanh toán mới', 'Tạo yêu cầu mới')}
        </>
      ) : locallyExpired || !request.qrPayload ? (
        <>
          <section className="surface-box v223-state-card v223-state-card-warn">
            <Icon name="alert" size={34} />
            <h2>{locallyExpired ? 'Yêu cầu có thể đã hết hạn' : 'Mã QR hiện chưa khả dụng'}</h2>
            <p>
              {locallyExpired
                ? `Thời điểm hết hạn hiển thị là ${formatInstantVn(request.expiresAt)}. Hãy kiểm tra lại trạng thái trên máy chủ trước khi thực hiện tiếp.`
                : 'Máy chủ không trả về dữ liệu mã QR cho yêu cầu này. Hãy kiểm tra lại yêu cầu.'}
            </p>
            <div className="v223-state-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => refreshAll(true)}
              >
                <Icon name="refresh" size={16} />
                Kiểm tra yêu cầu
              </button>
              <Link to="/resident/invoices" className="btn btn-secondary">
                Về hóa đơn và lịch sử
              </Link>
            </div>
          </section>
          {renderReminderReplacementPanel('Tạo yêu cầu thanh toán mới', 'Tạo yêu cầu mới')}
        </>
      ) : (
        <>
        <section className="surface-box v223-payment-sheet" aria-label="Chi tiết yêu cầu thanh toán QR">
          <div className="v223-payment-banner">
            <div>
              <span className="v223-status v223-status-warn">Chờ kế toán xác nhận</span>
              <p>Quét QR không ghi nhận thanh toán. Không chuyển tiền thật.</p>
            </div>
            <span className="v223-simulation-label">{request.notice || 'MÔ PHỎNG'}</span>
          </div>

          <div className="v223-qr-layout">
            <div className="v223-qr-side">
              <div className="v223-qr-amount">
                <span className="v223-muted">Số tiền yêu cầu</span>
                <div className="v223-money">{formatVnd(request.amount)}</div>
                <p className="v223-muted">
                  Hộ {request.householdCode} · {request.items.length} hóa đơn
                </p>
              </div>

              <QrCodeSvg payload={request.qrPayload} notice={request.notice || 'MÔ PHỎNG'} />

              <div className="v223-qr-expiry">
                <span className="v223-muted">Có hiệu lực đến</span>
                <strong>
                  <time dateTime={request.expiresAt}>{formatInstantVn(request.expiresAt)}</time>
                </strong>
              </div>

              <div className="v223-qr-controls">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => refreshAll(true)}
                >
                  <Icon name="refresh" size={16} />
                  Kiểm tra yêu cầu
                </button>
                <Link to="/resident/payment-wallet" className="btn btn-secondary">
                  <Icon name="wallet" size={16} />
                  Xem ví mô phỏng
                </Link>
              </div>
            </div>

            <div className="v223-qr-details">
              <div className="v223-detail-heading">
                <h2>Hóa đơn liên quan</h2>
                <span className="v223-muted">{request.items.length} hóa đơn</span>
              </div>

              <div className="v223-items">
                {request.items.map((item) => (
                  <div className="v223-item" key={item.invoiceId}>
                    <span>Kỳ {formatPeriod(item.period)}</span>
                    <strong>{formatVnd(item.amount)}</strong>
                  </div>
                ))}
                <div className="v223-item v223-item-total">
                  <span>Tổng yêu cầu</span>
                  <strong>{formatVnd(request.amount)}</strong>
                </div>
              </div>

              <details className="v223-request-details" open>
                <summary>Thông tin yêu cầu</summary>
                <dl className="v223-facts">
                  <div>
                    <dt>Mã yêu cầu</dt>
                    <dd>#{request.requestId}</dd>
                  </div>
                  <div>
                    <dt>Tài khoản mô phỏng</dt>
                    <dd>{request.accountNumber}</dd>
                  </div>
                  <div>
                    <dt>Tạo lúc</dt>
                    <dd>
                      <time dateTime={request.createdAt}>{formatInstantVn(request.createdAt)}</time>
                    </dd>
                  </div>
                </dl>
              </details>

              <div className="v223-qr-help">
                <strong>
                  <Icon name="info" size={16} />
                  Chỉ kế toán mới xác nhận
                </strong>
                <p className="v223-muted">
                  Chỉ khi kế toán xác nhận yêu cầu, hệ thống mới ghi nhận thanh toán mô phỏng và tạo phiếu thu. Sau đó hãy kiểm tra hóa đơn và lịch sử phiếu thu để biết kết quả.
                </p>
              </div>

              <div className="v223-cancel-area">
                <button
                  type="button"
                  className="btn v223-danger-link"
                  disabled={blocked}
                  onClick={() => setCancelDialogOpen(true)}
                >
                  Hủy yêu cầu
                </button>
              </div>
            </div>
          </div>
        </section>
        {isReminderEntry && summary && !existingCoversTotalDebt
          ? renderReminderReplacementPanel(
              'Yêu cầu hiện tại chưa bao gồm toàn bộ công nợ',
              'Thanh toán toàn bộ công nợ',
            )
          : null}
        </>
      )}

      {canCreateAllDebtFromSummary && summary ? (
        <CreatePaymentRequestDialog
          open={createDialogOpen}
          scope="ALL"
          amount={summary.totalOutstanding}
          invoiceCount={summary.outstandingInvoiceCount}
          existingPending={request}
          busy={cmdBusy}
          error={createError}
          onConfirm={() => void handleCreateAllDebtFromReminder()}
          onCancel={() => {
            setCreateDialogOpen(false);
            setCreateError(null);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={cancelDialogOpen && Boolean(request)}
        title={request ? `Hủy yêu cầu thanh toán #${request.requestId}?` : 'Hủy yêu cầu thanh toán?'}
        consequence={
          request
            ? `Yêu cầu #${request.requestId} với số tiền ${formatVnd(request.amount)} sẽ bị hủy. Bạn có thể tạo yêu cầu mới nếu hộ vẫn còn công nợ.`
            : ''
        }
        confirmLabel="Hủy yêu cầu"
        confirmTone="danger"
        busy={cmdBusy}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => setCancelDialogOpen(false)}
      />
    </div>
  );
}
