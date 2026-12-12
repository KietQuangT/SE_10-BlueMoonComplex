import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  fetchResidentBillingSummary,
  fetchResidentInvoices,
  type InvoiceFilterStatus,
  type PageResponse,
  type ResidentBillingSummary,
  type ResidentInvoiceSummary,
} from '../../api/residentBilling';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  buildCreatePaymentRequestCommand,
  fetchCurrentPaymentRequest,
  getResidentHadRequest,
  isLocallyExpired,
  markResidentHadRequest,
  type ResidentPaymentRequest,
} from '../../api/paymentRequests';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import {
  formatBusinessDate,
  formatInstantVn,
  formatPeriod,
  formatVnd,
} from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { Pager } from '../s08/Pager';
import { CreatePaymentRequestDialog } from '../paymentRequests/CreatePaymentRequestDialog';
import { useResidentPaymentCommand } from '../paymentRequests/useResidentPaymentCommand';
import {
  AllocationHistoryBlock,
  ReceiptHistoryBlock,
  ResidentInvoiceStatusBadge,
} from './ResidentBillingHistory';
import './s10.css';
import '../paymentRequests/paymentLedger.css';

export function ApiInvoicesPage(): React.ReactElement {
  const navigate = useNavigate();
  const { handleCallFailure, user } = useAppState();
  const userKey = `${user?.username ?? ''}:${user?.householdId ?? ''}`;
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;

  const [reloadTrigger, setReloadTrigger] = useState(0);
  const [authError, setAuthError] = useState(false);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);

  // Billing summary state
  const [summary, setSummary] = useState<ResidentBillingSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Invoice list state
  const [invoicesData, setInvoicesData] = useState<PageResponse<ResidentInvoiceSummary> | null>(null);
  const [invoicesLoading, setInvoicesLoading] = useState(true);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);

  // V2-23 payment request state
  const { pending: pendingCommand, storageError, busy: cmdBusy, execute } =
    useResidentPaymentCommand();
  const [currentRequest, setCurrentRequest] = useState<ResidentPaymentRequest | null>(null);
  const [currentLoading, setCurrentLoading] = useState(true);
  const [currentMissing, setCurrentMissing] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [paymentBanner, setPaymentBanner] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Filter state
  const [periodInput, setPeriodInput] = useState('');
  const [statusInput, setStatusInput] = useState<InvoiceFilterStatus>('ALL');
  const [appliedPeriod, setAppliedPeriod] = useState('');
  const [appliedStatus, setAppliedStatus] = useState<InvoiceFilterStatus>('ALL');
  const [invoicePage, setInvoicePage] = useState(0);

  const isMountedRef = useRef(true);
  const summaryGenRef = useRef(0);
  const invoiceGenRef = useRef(0);
  const currentGenRef = useRef(0);
  const isBlockedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      summaryGenRef.current++;
      invoiceGenRef.current++;
      currentGenRef.current++;
    };
  }, []);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (!isMountedRef.current) return;
      isBlockedRef.current = true;
      setAuthError(true);
      setSummary(null);
      setInvoicesData(null);
      setCurrentRequest(null);
      if (err instanceof ApiHttpError && err.problem.code === 'PASSWORD_CHANGE_REQUIRED') {
        navigate('/profile?tab=password');
        return;
      }
      handleCallFailure(err);
    },
    [handleCallFailure, navigate],
  );

  const handleForbiddenError = useCallback(
    (err: unknown) => {
      if (!isMountedRef.current) return;
      isBlockedRef.current = true;
      setSummary(null);
      setInvoicesData(null);
      setCurrentRequest(null);
      if (err instanceof ApiHttpError && err.problem.code === 'PASSWORD_CHANGE_REQUIRED') {
        navigate('/profile?tab=password');
        return;
      }
      setForbiddenError(messageForError(err));
    },
    [navigate],
  );

  const loadSummary = useCallback(async () => {
    const gen = ++summaryGenRef.current;
    const keyAtStart = userKeyRef.current;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetchResidentBillingSummary();
      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || summaryGenRef.current !== gen || isBlockedRef.current) return;
      setSummary(res);
      setSummaryError(null);
    } catch (err: unknown) {
      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || summaryGenRef.current !== gen) return;
      if (err instanceof ApiHttpError) {
        if (err.problem.status === 401) {
          handleAuthError(err);
          return;
        }
        if (err.problem.status === 403) {
          handleForbiddenError(err);
          return;
        }
      }
      setSummaryError(messageForError(err));
    } finally {
      if (isMountedRef.current && userKeyRef.current === keyAtStart && summaryGenRef.current === gen) {
        setSummaryLoading(false);
      }
    }
  }, [handleAuthError, handleForbiddenError]);

  const loadInvoices = useCallback(async () => {
    const gen = ++invoiceGenRef.current;
    const keyAtStart = userKeyRef.current;
    setInvoicesLoading(true);
    setInvoicesError(null);
    try {
      const res = await fetchResidentInvoices({
        period: appliedPeriod || undefined,
        paymentStatus: appliedStatus,
        page: invoicePage,
        size: 20,
      });
      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || invoiceGenRef.current !== gen || isBlockedRef.current) return;
      setInvoicesData(res);
      setInvoicesError(null);
    } catch (err: unknown) {
      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || invoiceGenRef.current !== gen) return;
      if (err instanceof ApiHttpError) {
        if (err.problem.status === 401) {
          handleAuthError(err);
          return;
        }
        if (err.problem.status === 403) {
          handleForbiddenError(err);
          return;
        }
      }
      setInvoicesError(messageForError(err));
    } finally {
      if (isMountedRef.current && userKeyRef.current === keyAtStart && invoiceGenRef.current === gen) {
        setInvoicesLoading(false);
      }
    }
  }, [appliedPeriod, appliedStatus, invoicePage, handleAuthError, handleForbiddenError]);

  const loadCurrentRequest = useCallback(async () => {
    const gen = ++currentGenRef.current;
    const keyAtStart = userKeyRef.current;
    setCurrentLoading(true);
    try {
      const res = await fetchCurrentPaymentRequest();
      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || currentGenRef.current !== gen || isBlockedRef.current) return;
      if (isLocallyExpired(res.expiresAt)) {
        setCurrentRequest(null);
        setCurrentMissing(true);
      } else {
        setCurrentRequest(res);
        setCurrentMissing(false);
        if (user?.username) {
          markResidentHadRequest(user.username, user.householdId);
        }
      }
    } catch (err: unknown) {
      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || currentGenRef.current !== gen) return;
      if (err instanceof ApiHttpError) {
        if (err.problem.status === 401) {
          handleAuthError(err);
          return;
        }
        if (err.problem.status === 403) {
          handleForbiddenError(err);
          return;
        }
        if (err.problem.status === 404 && err.problem.code === 'PAYMENT_REQUEST_NOT_FOUND') {
          setCurrentRequest(null);
          setCurrentMissing(true);
          return;
        }
      }
      setCurrentRequest(null);
      setCurrentMissing(false);
    } finally {
      if (isMountedRef.current && userKeyRef.current === keyAtStart && currentGenRef.current === gen) {
        setCurrentLoading(false);
      }
    }
  }, [handleAuthError, handleForbiddenError, user?.householdId, user?.username]);

  useEffect(() => {
    if (!authError && !forbiddenError) {
      void loadSummary();
      void loadCurrentRequest();
    }
  }, [loadSummary, loadCurrentRequest, reloadTrigger, authError, forbiddenError]);

  useEffect(() => {
    if (!authError && !forbiddenError) {
      void loadInvoices();
    }
  }, [loadInvoices, reloadTrigger, authError, forbiddenError]);

  const handleApplyFilter = () => {
    setAppliedPeriod(periodInput);
    setAppliedStatus(statusInput);
    setInvoicePage(0);
  };

  const handleClearFilter = () => {
    setPeriodInput('');
    setStatusInput('ALL');
    setAppliedPeriod('');
    setAppliedStatus('ALL');
    setInvoicePage(0);
  };

  const handleReloadAll = () => {
    isBlockedRef.current = false;
    setForbiddenError(null);
    setAuthError(false);
    setPaymentError(null);
    setReloadTrigger((prev) => prev + 1);
  };

  const handleCreateAllDebt = async () => {
    if (!summary || cmdBusy || pendingCommand || storageError) return;
    const keyAtStart = userKeyRef.current;
    setCreateError(null);
    setPaymentError(null);
    setPaymentBanner(null);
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
      currentGenRef.current += 1;
      setCreateDialogOpen(false);
      if (result.reconciledCurrent) {
        setCurrentRequest(result.reconciledCurrent);
        setCurrentMissing(false);
        navigate('/resident/payment-request');
        return;
      }
      setCurrentRequest(null);
      setCurrentMissing(true);
      setPaymentBanner(
        'Yêu cầu thanh toán không còn hiệu lực trên máy chủ. Công nợ và lịch sử đã được tải lại.',
      );
      setReloadTrigger((prev) => prev + 1);
      return;
    }

    if (result.error) {
      if (
        result.errorCode === 'NOTHING_TO_PAY' ||
        result.errorCode === 'HOUSEHOLD_HAS_CREDIT' ||
        result.errorCode === 'IDEMPOTENCY_CONFLICT'
      ) {
        setCreateDialogOpen(false);
        setPaymentError(result.error);
        setReloadTrigger((prev) => prev + 1);
      } else if (result.unknownOutcome || !result.errorCode) {
        setCreateDialogOpen(false);
        setPaymentError(result.error);
      } else {
        setCreateError(result.error);
      }
    }
  };

  const handleRetryPending = async () => {
    if (!pendingCommand || cmdBusy || storageError) return;
    const keyAtStart = userKeyRef.current;
    setPaymentError(null);
    setPaymentBanner(null);
    const result = await execute(pendingCommand, false);
    if (!isMountedRef.current || userKeyRef.current !== keyAtStart) return;

    if (result.errorCode === 'PASSWORD_CHANGE_REQUIRED') {
      navigate('/profile?tab=password');
      return;
    }

    if (result.ok) {
      currentGenRef.current += 1;
      if (result.reconciledCurrent) {
        setCurrentRequest(result.reconciledCurrent);
        setCurrentMissing(false);
        navigate('/resident/payment-request');
        return;
      }
      setCurrentRequest(null);
      setCurrentMissing(true);
      setPaymentBanner('Đã đối soát thao tác: hiện không còn yêu cầu đang chờ.');
      setReloadTrigger((prev) => prev + 1);
      return;
    }

    if (result.error) {
      setPaymentError(result.error);
    }
    setReloadTrigger((prev) => prev + 1);
  };

  const isFiltered = Boolean(appliedPeriod || appliedStatus !== 'ALL');
  const hadRequest = user?.username ? getResidentHadRequest(user.username, user.householdId) : false;
  const cmdBlocked = cmdBusy || Boolean(pendingCommand) || Boolean(storageError);
  const summaryOutstanding = summary ? BigInt(summary.totalOutstanding || '0') : 0n;
  const summaryCredit = summary ? BigInt(summary.creditBalance || '0') : 0n;
  const canCreateAllDebt = Boolean(summary) && summaryOutstanding > 0n && summaryCredit === 0n;

  if (authError) {
    return (
      <div className="state-panel" role="alert">
        <h2>Phiên đăng nhập đã hết hạn</h2>
        <p>Vui lòng đăng nhập lại để tiếp tục xem thông tin hóa đơn.</p>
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

  return (
    <>
      <ScreenHeader
        screenCode="M-32"
        title="Hóa đơn và lịch sử đóng phí"
        description="Chỉ hiển thị hóa đơn của hộ bạn. Nộp tiền mặt trực tiếp cho Ban quản lý hoặc Kế toán."
        contract="api-live"
        tierLabel="Mức A"
        actions={
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleReloadAll}
            aria-label="Tải lại toàn bộ dữ liệu"
          >
            Tải lại
          </button>
        }
      />

      {storageError ? (
        <div className="notice-box notice-danger" role="alert" style={{ marginBottom: '16px' }}>
          {storageError}
        </div>
      ) : null}

      {paymentError ? (
        <div className="notice-box notice-danger" role="alert" style={{ marginBottom: '16px' }}>
          {paymentError}
        </div>
      ) : null}

      {paymentBanner ? (
        <div className="notice-box notice-info" role="status" style={{ marginBottom: '16px' }}>
          {paymentBanner}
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

      {/* Summary strip */}
      {summaryLoading ? (
        <SkeletonRows rows={1} />
      ) : summaryError ? (
        <ErrorRetryPanel message={summaryError} onRetry={() => void loadSummary()} />
      ) : summary ? (
        <section className="resident-balance" aria-label="Tóm tắt nghĩa vụ của hộ">
          <div className="v223-balance-grid">
            <div>
              <span className="field-hint">Còn nợ bắt buộc</span>
              <strong className="resident-money tabular">{formatVnd(summary.totalOutstanding)}</strong>
              <p>{summary.outstandingInvoiceCount} hóa đơn còn nợ</p>
              <dl className="resident-facts detail-dl">
                <div>
                  <dt>Hạn nộp gần nhất</dt>
                  <dd className="tabular">
                    {summary.nearestDueDate ? formatBusinessDate(summary.nearestDueDate) : '—'}
                  </dd>
                  <dd className="field-hint">
                    {summary.nearestDueDate
                      ? summary.nearestDuePeriod
                        ? `Kỳ ${formatPeriod(summary.nearestDuePeriod)}`
                        : 'Hạn nộp gần nhất'
                      : 'Không có hóa đơn còn nợ'}
                  </dd>
                </div>
                <div>
                  <dt>Số dư để bù trừ</dt>
                  <dd className="tabular">{formatVnd(summary.creditBalance)}</dd>
                  <dd className="field-hint">Số dư dùng bù trừ hóa đơn, không tự trừ nợ</dd>
                </div>
              </dl>
            </div>

            <div className="v223-balance-cta">
              {summaryCredit > 0n ? (
                <div className="v223-notice v223-notice-warn" role="note">
                  <Icon name="alert" size={17} />
                  <div>
                    <strong>Hộ đang có số dư nộp thừa</strong>
                    <p>Vui lòng liên hệ kế toán để bù trừ số dư. Không thể tạo yêu cầu thanh toán QR.</p>
                  </div>
                </div>
              ) : summaryOutstanding === 0n ? (
                <div className="v223-notice" role="note">
                  <Icon name="info" size={17} />
                  <div>
                    <strong>Không còn công nợ</strong>
                    <p>Hộ của bạn hiện không còn hóa đơn nào cần thanh toán.</p>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={cmdBlocked}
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
              {currentRequest ? (
                <Link to="/resident/payment-request" className="btn btn-secondary">
                  Xem yêu cầu đang chờ
                </Link>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {currentRequest ? (
        <section
          className="surface-box v223-request-banner"
          aria-label="Yêu cầu thanh toán đang chờ"
        >
          <div className="v223-row v223-between">
            <div>
              <span className="v223-status v223-status-warn">
                {currentRequest.stale ? 'Số nợ đã thay đổi' : 'Chờ kế toán xác nhận'}
              </span>
              <strong className="tabular">
                Yêu cầu #{currentRequest.requestId} · {formatVnd(currentRequest.amount)}
              </strong>
            </div>
            <Link to="/resident/payment-request" className="btn btn-secondary btn-sm">
              Xem yêu cầu
            </Link>
          </div>
        </section>
      ) : !currentLoading && currentMissing && hadRequest ? (
        <section
          className="surface-box v223-request-banner v223-request-banner-muted"
          aria-label="Trạng thái yêu cầu thanh toán"
        >
          <strong>Không còn yêu cầu đang chờ.</strong>
          <p>
            Yêu cầu có thể đã được xử lý, bị hủy hoặc hết hạn. Hãy kiểm tra hóa đơn và lịch sử phiếu thu để biết kết quả thanh toán.
          </p>
        </section>
      ) : null}

      {/* Invoice list section */}
      <section className="surface-box" aria-labelledby="invoice-list-title">
        <div className="box-toolbar">
          <h2 id="invoice-list-title" className="box-title">
            Các kỳ hóa đơn
          </h2>
        </div>

        <div className="s10-filter-bar">
          <div className="s10-filter-group">
            <label htmlFor="inv-period">Kỳ thu (tháng)</label>
            <input
              id="inv-period"
              type="month"
              className="input"
              value={periodInput}
              onChange={(e) => setPeriodInput(e.target.value)}
              aria-label="Lọc theo kỳ thu"
            />
          </div>

          <div className="s10-filter-group">
            <label htmlFor="inv-status">Trạng thái thanh toán</label>
            <select
              id="inv-status"
              className="select"
              value={statusInput}
              onChange={(e) => setStatusInput(e.target.value as InvoiceFilterStatus)}
              aria-label="Lọc theo trạng thái thanh toán"
            >
              <option value="ALL">Tất cả</option>
              <option value="OUTSTANDING">Còn nợ</option>
              <option value="UNPAID">Chưa thanh toán</option>
              <option value="PARTIALLY_PAID">Đã thanh toán một phần</option>
              <option value="PAID">Đã thanh toán</option>
              <option value="CANCELLED">Đã hủy</option>
            </select>
          </div>

          <div className="s10-filter-actions">
            <button type="button" className="btn btn-primary" onClick={handleApplyFilter}>
              Áp dụng
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleClearFilter}>
              Xóa lọc
            </button>
          </div>
        </div>

        {invoicesLoading ? (
          <SkeletonRows rows={4} />
        ) : invoicesError ? (
          <ErrorRetryPanel message={invoicesError} onRetry={() => void loadInvoices()} />
        ) : !invoicesData || invoicesData.content.length === 0 ? (
          <div className="state-panel">
            <h3>{isFiltered ? 'Không có hóa đơn phù hợp' : 'Chưa có hóa đơn'}</h3>
            <p>
              {isFiltered
                ? 'Không tìm thấy hóa đơn khớp với bộ lọc đã chọn.'
                : 'BQT chưa phát hành hóa đơn cho hộ của bạn. Hóa đơn tháng sẽ xuất hiện tại đây.'}
            </p>
            {isFiltered && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleClearFilter}
                style={{ marginTop: '8px' }}
              >
                Xóa lọc
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Kỳ thu</th>
                    <th scope="col">Ngày phát hành</th>
                    <th scope="col">Hạn nộp</th>
                    <th scope="col" className="align-right">Tổng cộng</th>
                    <th scope="col" className="align-right">Còn nợ</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">
                      <span className="sr-only">Thao tác</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invoicesData.content.map((inv) => (
                    <tr
                      key={inv.invoiceId}
                      className="clickable-row"
                      onClick={() => navigate(`/resident/invoices/${inv.invoiceId}`)}
                    >
                      <td>
                        <strong className="tabular">{formatPeriod(inv.period)}</strong>
                      </td>
                      <td className="tabular">
                        {inv.issuedAt ? formatInstantVn(inv.issuedAt).slice(0, 10) : '—'}
                      </td>
                      <td className="tabular">{formatBusinessDate(inv.dueDate)}</td>
                      <td className="align-right tabular">{formatVnd(inv.total)}</td>
                      <td className="align-right tabular">
                        <strong>{formatVnd(inv.remaining)}</strong>
                      </td>
                      <td>
                        <ResidentInvoiceStatusBadge
                          invoiceStatus={inv.invoiceStatus}
                          paymentStatus={inv.paymentStatus}
                        />
                      </td>
                      <td className="align-right">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/resident/invoices/${inv.invoiceId}`);
                          }}
                        >
                          Xem chi tiết
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>


            <Pager
              page={invoicePage}
              totalPages={invoicesData.totalPages}
              onPageChange={setInvoicePage}
              label="Phân trang hóa đơn"
            />
          </>
        )}
      </section>

      {/* Two history sections */}
      <ReceiptHistoryBlock
        reloadTrigger={reloadTrigger}
        onAuthError={handleAuthError}
        onForbiddenError={handleForbiddenError}
        showInvoiceLink={true}
      />

      <AllocationHistoryBlock
        reloadTrigger={reloadTrigger}
        onAuthError={handleAuthError}
        onForbiddenError={handleForbiddenError}
        showInvoiceLink={true}
      />

      {canCreateAllDebt && summary ? (
        <CreatePaymentRequestDialog
          open={createDialogOpen}
          scope="ALL"
          amount={summary.totalOutstanding}
          invoiceCount={summary.outstandingInvoiceCount}
          existingPending={currentRequest}
          busy={cmdBusy}
          error={createError}
          onConfirm={() => void handleCreateAllDebt()}
          onCancel={() => {
            setCreateDialogOpen(false);
            setCreateError(null);
          }}
        />
      ) : null}
    </>
  );
}
