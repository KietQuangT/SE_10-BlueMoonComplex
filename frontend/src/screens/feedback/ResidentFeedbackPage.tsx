import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { EMPTY_FEEDBACK_DRAFT, useAppState } from '../../state/AppStateContext';
import { Pager } from '../s08/Pager';
import { FeedbackDetail } from './FeedbackDetail';
import { FeedbackRow } from './FeedbackRow';
import { FeedbackRange, useFeedbackPage } from './feedbackShared';
import './feedback.css';

/** Danh sách "Phản ánh của tôi": chỉ các phản ánh do chính tài khoản này gửi (không lọc theo mã hộ hiện tại). */
export function ResidentFeedbackPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { feedbackDraft, setFeedbackDraft } = useAppState();
  const { data, page, loading, error, load, reload } = useFeedbackPage('RESIDENT');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createdId, setCreatedId] = useState<number | null>(null);

  // Mã phản ánh vừa tạo đến từ phản hồi thật của máy chủ, truyền qua router state một lần.
  useEffect(() => {
    const created = (location.state as { createdId?: number } | null)?.createdId;
    if (typeof created === 'number') {
      setCreatedId(created);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  const selected = selectedId === null ? null : data?.content.find((f) => f.id === selectedId) ?? null;
  const backRef = useRef<HTMLButtonElement>(null);
  const lastSelectedRef = useRef<number | null>(null);
  // Trả tiêu điểm: vào chi tiết thì tới nút quay lại, quay về danh sách thì tới đúng hàng vừa mở.
  useEffect(() => {
    if (selectedId !== null) {
      lastSelectedRef.current = selectedId;
      backRef.current?.focus();
    } else if (lastSelectedRef.current !== null) {
      document.querySelector<HTMLElement>(`[data-feedback-id="${lastSelectedRef.current}"]`)?.focus();
      lastSelectedRef.current = null;
    }
  }, [selectedId]);
  const newButton = (
    <>
      <button type="button" className="btn btn-primary" onClick={() => navigate('/resident/feedback/new')}>
        <Icon name="plus" size={16} /> Gửi phản ánh
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => void reload()} disabled={loading}>
        <Icon name="refresh" size={16} /> Tải lại
      </button>
    </>
  );

  if (selected) {
    return (
      <div className="fb-page fb-resident">
        <button type="button" ref={backRef} className="fb-back" onClick={() => setSelectedId(null)}>
          <Icon name="arrow-left" size={16} /> Phản ánh của tôi
        </button>
        <section className="surface-box fb-panel">
          <FeedbackDetail item={selected} role="RESIDENT" />
        </section>
      </div>
    );
  }

  return (
    <div className="fb-page fb-resident">
      <ScreenHeader
        screenCode="FBK-R"
        title="Phản ánh của tôi"
        description="Gửi vấn đề cần hỗ trợ và theo dõi tiến độ xử lý."
        contract="api-live"
        actions={newButton}
      />

      {createdId !== null ? (
        <p className="fb-notice fb-notice-success" role="status">
          Đã gửi phản ánh #{createdId}. Bạn có thể theo dõi tiến độ tại đây.
        </p>
      ) : null}

      {feedbackDraft.uncertain ? (
        <div className="fb-notice fb-notice-warn" role="alert">
          <p>
            Chưa xác định được kết quả gửi. Hãy kiểm tra danh sách bên dưới: nếu phản ánh đã xuất hiện thì bỏ bản nháp,
            chỉ gửi lại khi chắc chắn chưa có. Hệ thống không tự gửi lại.
          </p>
          <div className="fb-notice-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setFeedbackDraft(EMPTY_FEEDBACK_DRAFT)}>
              Bỏ bản nháp
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/resident/feedback/new')}>
              Quay lại bản nháp
            </button>
          </div>
        </div>
      ) : null}

      {loading && !data ? <SkeletonRows rows={5} /> : null}

      {error && error.code === 'HOUSEHOLD_REQUIRED' ? (
        <EmptyStatePanel title="Chưa gắn hộ gia đình" description={error.message} />
      ) : error && !data ? (
        <ErrorRetryPanel message={error.message} requestId={error.requestId} onRetry={() => void reload()} />
      ) : null}

      {error && data && error.code !== 'HOUSEHOLD_REQUIRED' ? (
        <p className="fb-notice fb-notice-error" role="alert">{error.message}</p>
      ) : null}

      {data && data.content.length === 0 && !error ? (
        <EmptyStatePanel
          title="Bạn chưa có phản ánh"
          description="Các phản ánh bạn gửi sẽ xuất hiện tại đây."
          actionLabel="Gửi phản ánh"
          onAction={() => navigate('/resident/feedback/new')}
        />
      ) : null}

      {data && data.content.length > 0 ? (
        <section className="surface-box fb-panel" aria-label="Danh sách phản ánh" aria-busy={loading}>
          <div className="fb-panel-head">
            <h2>Danh sách phản ánh</h2>
            <small>Mới nhất trước</small>
          </div>
          <ul className="fb-list">
            {data.content.map((item) => (
              <FeedbackRow key={item.id} item={item} onSelect={setSelectedId} />
            ))}
          </ul>
          <FeedbackRange data={data} />
          <Pager page={page} totalPages={data.totalPages} onPageChange={(p) => void load(p)} disabled={loading} label="Phân trang phản ánh" />
        </section>
      ) : null}
    </div>
  );
}
