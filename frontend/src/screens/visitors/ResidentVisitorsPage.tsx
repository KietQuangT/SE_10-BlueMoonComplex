import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { EMPTY_VISITOR_DRAFT, useAppState, visitorDraftOwner } from '../../state/AppStateContext';
import { RETENTION_NOTE, VisitorList, VisitorPager, useVisitorPage } from './visitorShared';
import './visitors.css';

/** Danh sách khách thăm của hộ: mọi cư dân cùng hộ thấy cùng một danh sách; thứ tự do máy chủ quyết định. */
export function ResidentVisitorsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, households, visitorDraft, setVisitorDraft } = useAppState();
  const { data, size, loading, error, load, setSize, reload } = useVisitorPage('RESIDENT');
  const [createdId, setCreatedId] = useState<number | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  // Đăng ký xong: đưa tiêu điểm tới thông báo để trình đọc màn hình đọc kết quả.
  useEffect(() => {
    if (createdId !== null) noticeRef.current?.focus();
  }, [createdId]);

  // Mã lượt khách vừa tạo đến từ phản hồi thật của máy chủ, truyền qua router state một lần.
  useEffect(() => {
    const created = (location.state as { createdId?: number } | null)?.createdId;
    if (typeof created === 'number') {
      setCreatedId(created);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  // Cư dân không có API riêng cho mã hộ: lấy từ danh sách hộ đã nạp hoặc từ chính các lượt máy chủ trả về.
  const householdCode = households.find((h) => h.id === user?.householdId)?.householdCode ?? data?.content[0]?.householdCode ?? null;
  const ownDraftUncertain = Boolean(user) && visitorDraft.uncertain && visitorDraft.owner === visitorDraftOwner(user!);
  const noHousehold = user?.householdId == null || error?.code === 'HOUSEHOLD_REQUIRED';
  const goNew = () => navigate('/resident/visitors/new');

  const actions = (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => void reload()} disabled={loading || noHousehold}>
        <Icon name="refresh" size={16} /> Tải lại
      </button>
      <button type="button" className="btn btn-primary" onClick={goNew} disabled={noHousehold}>
        <Icon name="plus" size={16} /> Đăng ký khách
      </button>
    </>
  );

  return (
    <div className="vis-page">
      <ScreenHeader
        screenCode="VIS-R"
        title="Khách thăm của hộ"
        description={householdCode ? `Danh sách đăng ký của hộ ${householdCode}.` : 'Danh sách đăng ký khách thăm của hộ bạn.'}
        contract="api-live"
        actions={actions}
      />

      {createdId !== null ? (
        <p ref={noticeRef} tabIndex={-1} className="vis-notice vis-notice-success" role="status">
          Đã đăng ký khách #{createdId}.
        </p>
      ) : null}

      {ownDraftUncertain ? (
        <div className="vis-notice vis-notice-warn" role="alert">
          <h2>Chưa xác định được kết quả đăng ký.</h2>
          <p>
            Hãy kiểm tra danh sách của hộ: nếu lượt khách đã xuất hiện thì bỏ bản nháp, chỉ đăng ký lại khi chắc chắn chưa có.
            Hệ thống không tự gửi lại.
          </p>
          <div className="vis-notice-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setVisitorDraft(EMPTY_VISITOR_DRAFT)}>
              Bỏ bản nháp
            </button>
            <button type="button" className="btn btn-secondary" onClick={goNew}>
              Quay lại bản nháp
            </button>
          </div>
        </div>
      ) : null}

      {user?.householdId == null ? (
        <EmptyStatePanel title="Chưa gắn hộ gia đình" description="Tài khoản chưa được gắn với hộ gia đình. Vui lòng liên hệ Ban quản trị." />
      ) : (
        <>
          {loading && !data ? <SkeletonRows rows={5} /> : null}

          {error && error.code === 'HOUSEHOLD_REQUIRED' ? (
            <EmptyStatePanel title="Chưa gắn hộ gia đình" description={error.message} />
          ) : error && !data ? (
            <ErrorRetryPanel message={error.message} requestId={error.requestId} onRetry={() => void reload()} />
          ) : null}

          {error && data && error.code !== 'HOUSEHOLD_REQUIRED' ? (
            <p className="vis-notice vis-notice-error" role="alert">{error.message}</p>
          ) : null}

          {data && data.content.length === 0 && data.totalPages === 0 && !error ? (
            <EmptyStatePanel
              title="Hộ của bạn chưa có lượt khách đăng ký."
              description="Các đăng ký còn trong thời hạn hiển thị sẽ xuất hiện tại đây."
              actionLabel="Đăng ký khách"
              onAction={goNew}
            />
          ) : null}

          {data && (data.content.length > 0 || data.totalPages > 0) ? (
            <section className="surface-box vis-panel" aria-label="Sổ đăng ký" aria-busy={loading}>
              <div className="vis-panel-head">
                <h2>Sổ đăng ký</h2>
                <small>Giờ đến muộn nhất trước</small>
              </div>
              <VisitorList items={data.content} showHousehold={false} />
              <VisitorPager data={data} size={size} loading={loading} onPage={(p) => void load(p)} onSize={setSize} />
            </section>
          ) : null}

          {data || error ? (
            <p className="vis-retention">
              <Icon name="info" size={16} />
              <span>{RETENTION_NOTE}</span>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
