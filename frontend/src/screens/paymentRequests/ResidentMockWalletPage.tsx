import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  fetchCurrentPaymentRequest,
  isLocallyExpired,
  type ResidentPaymentRequest,
} from '../../api/paymentRequests';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatVnd } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import './paymentLedger.css';

/**
 * Read-only document-style mock wallet screen.
 * Resolves authoritative current payment request from the backend on entry;
 * contains zero financial write actions, transfer buttons, or real bank links.
 */
export function ResidentMockWalletPage(): React.ReactElement {
  const navigate = useNavigate();
  const { user, handleCallFailure } = useAppState();
  const userKey = `${user?.username ?? ''}:${user?.householdId ?? ''}`;
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;

  const [request, setRequest] = useState<ResidentPaymentRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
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

  const loadCurrent = useCallback(async () => {
    const gen = ++genRef.current;
    const keyAtStart = userKeyRef.current;
    setRequest(null);
    setAuthError(false);
    setForbiddenError(null);
    setLoading(true);
    setError(null);
    setUnavailable(false);

    try {
      const res = await fetchCurrentPaymentRequest();
      if (!isMountedRef.current || userKeyRef.current !== keyAtStart || genRef.current !== gen) {
        return;
      }
      if (res.stale || isLocallyExpired(res.expiresAt)) {
        setRequest(null);
        setUnavailable(true);
      } else {
        setRequest(res);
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
          setUnavailable(true);
          return;
        }
      }
      setRequest(null);
      setError(messageForError(err));
    } finally {
      if (isMountedRef.current && userKeyRef.current === keyAtStart && genRef.current === gen) {
        setLoading(false);
      }
    }
  }, [handleCallFailure, navigate]);

  useEffect(() => {
    void loadCurrent();
  }, [loadCurrent, userKey]);

  const backLink = (
    <Link to="/resident/payment-request" className="v223-back-link">
      <Icon name="arrow-left" size={16} />
      Quay lại yêu cầu thanh toán
    </Link>
  );

  if (authError) {
    return (
      <div className="state-panel" role="alert">
        <h2>Phiên đăng nhập đã hết hạn</h2>
        <p>Vui lòng đăng nhập lại để xem thông tin ví mô phỏng.</p>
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

  return (
    <div className="v223-page">
      {backLink}

      <ScreenHeader
        screenCode="V2-23"
        title="Ví mô phỏng"
        description="Thông tin tham khảo của yêu cầu thanh toán QR mô phỏng hiện tại."
        contract="api-live"
      />

      {loading ? (
        <section className="surface-box surface-box-pad" aria-busy="true">
          <SkeletonRows rows={3} />
        </section>
      ) : error ? (
        <ErrorRetryPanel message={error} onRetry={() => void loadCurrent()} />
      ) : unavailable || !request ? (
        <section className="surface-box v223-state-card">
          <Icon name="wallet" size={34} />
          <h2>Không có yêu cầu khả dụng</h2>
          <p>
            Yêu cầu thanh toán không còn hiệu lực, đã thay đổi công nợ hoặc chưa được tạo. Quay lại màn thanh toán để kiểm tra.
          </p>
          <div className="v223-state-actions">
            <Link to="/resident/payment-request" className="btn btn-primary">
              Quay lại yêu cầu thanh toán
            </Link>
            <Link to="/resident/invoices" className="btn btn-secondary">
              Về hóa đơn và lịch sử
            </Link>
          </div>
        </section>
      ) : (
        <div className="v223-wallet">
          <section className="surface-box v223-wallet-sheet" aria-label="Thông tin ví mô phỏng">
            <header className="v223-wallet-header">
              <div className="v223-wallet-brand">
                <span className="rail-brand-mark" aria-hidden="true">
                  <Icon name="moon" size={20} />
                </span>
                <div>
                  <h2>BlueMoon</h2>
                  <p>Thông tin giao dịch minh họa</p>
                </div>
              </div>
              <span className="v223-simulation-label">{request.notice || 'MÔ PHỎNG'}</span>
            </header>

            <div className="v223-wallet-content">
              <span className="v223-muted">Số tiền của yêu cầu</span>
              <div className="v223-money">{formatVnd(request.amount)}</div>

              <dl className="v223-facts">
                <div>
                  <dt>Mã yêu cầu</dt>
                  <dd>#{request.requestId}</dd>
                </div>
                <div>
                  <dt>Hộ gia đình</dt>
                  <dd>{request.householdCode}</dd>
                </div>
                <div>
                  <dt>Tài khoản mô phỏng</dt>
                  <dd>{request.accountNumber}</dd>
                </div>
                <div>
                  <dt>Loại giao dịch</dt>
                  <dd>QR mô phỏng</dd>
                </div>
              </dl>

              <div className="v223-wallet-disclaimer" role="note">
                <Icon name="info" size={18} />
                <div>
                  <strong>Không có giao dịch tài chính</strong>
                  <p>
                    Ví chỉ hiển thị thông tin, không lưu dữ liệu, không chuyển tiền và không liên kết ngân hàng.
                  </p>
                </div>
              </div>
            </div>

            <div className="v223-panel-actions">
              <Link to="/resident/payment-request" className="btn btn-primary">
                <Icon name="arrow-left" size={16} />
                Quay lại yêu cầu thanh toán
              </Link>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
