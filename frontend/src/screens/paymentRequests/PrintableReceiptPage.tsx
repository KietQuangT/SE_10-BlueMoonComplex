import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  fetchAccountantPrintableReceipt,
  fetchResidentPrintableReceipt,
  type PrintableReceipt,
} from '../../api/paymentRequests';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatBusinessDate, formatPeriod, formatVnd } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import './paymentLedger.css';

interface PrintableReceiptPageProps {
  roleScope: 'RESIDENT' | 'ACCOUNTANT';
}

function resolveBackPath(roleScope: 'RESIDENT' | 'ACCOUNTANT', state: unknown): string {
  const fallback = roleScope === 'RESIDENT' ? '/resident/invoices' : '/accountant/collections';
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const candidate = (state as { from?: unknown }).from;
    if (typeof candidate === 'string' && candidate.startsWith('/')) {
      if (roleScope === 'RESIDENT' && candidate.startsWith('/resident/')) return candidate;
      if (roleScope === 'ACCOUNTANT' && candidate.startsWith('/accountant/')) return candidate;
    }
  }
  return fallback;
}

export function PrintableReceiptPage({
  roleScope,
}: PrintableReceiptPageProps): React.ReactElement {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, handleCallFailure } = useAppState();
  const userKey = `${user?.username ?? ''}:${user?.role ?? ''}:${user?.householdId ?? ''}`;
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;

  const backTo = resolveBackPath(roleScope, location.state);

  const [receipt, setReceipt] = useState<PrintableReceipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalidId, setInvalidId] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [voided, setVoided] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const genRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      genRef.current += 1;
    };
  }, []);

  const loadReceipt = useCallback(async () => {
    const gen = ++genRef.current;
    const keyAtStart = userKeyRef.current;

    if (!id || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
      setInvalidId(true);
      setReceipt(null);
      setNotFound(false);
      setVoided(false);
      setError(null);
      setAuthError(false);
      setForbiddenError(null);
      setLoading(false);
      return;
    }

    const numericId = Number(id);

    setInvalidId(false);
    setReceipt(null);
    setNotFound(false);
    setVoided(false);
    setError(null);
    setAuthError(false);
    setForbiddenError(null);
    setLoading(true);

    try {
      const data =
        roleScope === 'RESIDENT'
          ? await fetchResidentPrintableReceipt(numericId)
          : await fetchAccountantPrintableReceipt(numericId);

      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || genRef.current !== gen) {
        return;
      }
      setReceipt(data);
    } catch (err) {
      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || genRef.current !== gen) {
        return;
      }
      setReceipt(null);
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
        if (err.problem.status === 404 || err.problem.code === 'RECEIPT_NOT_FOUND') {
          setNotFound(true);
          return;
        }
        if (err.problem.status === 409 && err.problem.code === 'RECEIPT_VOIDED') {
          setVoided(true);
          return;
        }
      }
      setError(messageForError(err));
    } finally {
      if (isMountedRef.current && userKeyRef.current === keyAtStart && genRef.current === gen) {
        setLoading(false);
      }
    }
  }, [handleCallFailure, id, navigate, roleScope]);

  useEffect(() => {
    void loadReceipt();
  }, [loadReceipt, userKey]);

  const numericId = id && /^[1-9]\d*$/.test(id) ? Number(id) : null;
  const canPrint =
    !loading &&
    !error &&
    !notFound &&
    !voided &&
    !invalidId &&
    !authError &&
    !forbiddenError &&
    receipt !== null &&
    numericId !== null &&
    receipt.receiptId === numericId;

  const backLink = (
    <Link to={backTo} className="v223-back-link v223-print-hide">
      <Icon name="arrow-left" size={16} />
      Quay lại
    </Link>
  );

  if (authError) {
    return (
      <div className="state-panel v223-print-hide" role="alert">
        <h2>Phiên đăng nhập đã hết hạn</h2>
        <p>Vui lòng đăng nhập lại để xem biên lai.</p>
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

  if (invalidId) {
    return (
      <div className="v223-page">
        {backLink}
        <section className="surface-box v223-state-card" role="alert">
          <Icon name="receipt" size={34} />
          <h2>Mã phiếu thu không hợp lệ</h2>
          <p>Đường dẫn biên lai không đúng định dạng.</p>
          <Link to={backTo} className="btn btn-primary">
            Quay lại
          </Link>
        </section>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="v223-page">
        {backLink}
        <section className="surface-box surface-box-pad" aria-busy="true">
          <SkeletonRows rows={5} />
        </section>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="v223-page">
        {backLink}
        <section className="surface-box v223-state-card" role="alert">
          <Icon name="receipt" size={34} />
          <h2>Không tìm thấy phiếu thu</h2>
          <p>Phiếu thu không tồn tại hoặc bạn không có quyền xem.</p>
          <Link to={backTo} className="btn btn-primary">
            Quay lại
          </Link>
        </section>
      </div>
    );
  }

  if (voided) {
    return (
      <div className="v223-page">
        {backLink}
        <section className="surface-box v223-state-card v223-state-card-warn" role="alert">
          <Icon name="alert" size={34} />
          <h2>Phiếu thu đã bị hủy</h2>
          <p>Không thể in biên lai của phiếu thu đã bị hủy.</p>
          <Link to={backTo} className="btn btn-primary">
            Quay lại
          </Link>
        </section>
      </div>
    );
  }

  if (error || !receipt || !canPrint) {
    return (
      <div className="v223-page">
        {backLink}
        <ErrorRetryPanel
          message={error || 'Không tải được dữ liệu biên lai.'}
          onRetry={() => void loadReceipt()}
        />
      </div>
    );
  }

  const isQrSim = receipt.method === 'QR_SIM';

  return (
    <div className="v223-page">
      {backLink}

      <div className="v223-print-hide">
        <ScreenHeader
          screenCode="V2-22"
          title={`Biên lai #${receipt.receiptId}`}
          description="Bản xem trước · Khổ A4 dọc"
          contract="api-live"
          actions={
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (canPrint) window.print();
              }}
            >
              <Icon name="print" size={16} />
              In / Lưu PDF
            </button>
          }
        />
      </div>

      <div className="v223-receipt-stage">
        <article className="v223-receipt-paper" aria-label={`Phiếu thu số ${receipt.receiptId}`}>
          <div className="v223-paper-brand">
            <span className="v223-paper-mark" aria-hidden="true">
              <Icon name="moon" size={22} />
            </span>
            <div>
              <b>BlueMoon Complex</b>
              <small>Hệ thống quản lý chung cư</small>
            </div>
          </div>

          <div className="v223-paper-title">
            <div>
              <h2>PHIẾU THU</h2>
              <p className="tabular">Mã phiếu thu: #{receipt.receiptId}</p>
            </div>
            {receipt.notice || isQrSim ? (
              <strong className="v223-paper-sim-tag">{receipt.notice || 'MÔ PHỎNG'}</strong>
            ) : null}
          </div>

          <dl className="v223-facts">
            <div>
              <dt>Mã hộ</dt>
              <dd>{receipt.householdCode}</dd>
            </div>
            <div>
              <dt>Mã căn hộ</dt>
              <dd>{receipt.apartmentCode}</dd>
            </div>
            <div>
              <dt>Kỳ thu</dt>
              <dd>{formatPeriod(receipt.period)}</dd>
            </div>
            <div>
              <dt>Ngày thực thu</dt>
              <dd>{formatBusinessDate(receipt.paidOn)}</dd>
            </div>
            <div>
              <dt>Phương thức</dt>
              <dd>{isQrSim ? 'QR mô phỏng' : 'Tiền mặt'}</dd>
            </div>
          </dl>

          <div className="v223-paper-sum">
            <small>Số tiền ghi nhận</small>
            <div className="v223-money">{formatVnd(receipt.amount)}</div>
          </div>

          <dl className="v223-facts">
            <div>
              <dt>Áp dụng vào hóa đơn</dt>
              <dd>{formatVnd(receipt.appliedAmount)}</dd>
            </div>
            <div>
              <dt>Số dư nộp thừa</dt>
              <dd>{formatVnd(receipt.creditAmount)}</dd>
            </div>
          </dl>

          <div className="v223-paper-disclaimer">
            <strong>Lưu ý</strong>
            {isQrSim || receipt.notice ? (
              <p>
                Phiếu thu mô phỏng ({receipt.notice || 'MÔ PHỎNG'}), không phát sinh giao dịch tiền thật.
              </p>
            ) : null}
            <p>{receipt.disclaimer}</p>
          </div>

          <div className="v223-paper-footer tabular">BlueMoon Complex · #{receipt.receiptId}</div>
        </article>
      </div>
    </div>
  );
}
