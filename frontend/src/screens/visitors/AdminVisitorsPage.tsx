import { useEffect, useRef, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import { isUncertainVisitorWrite, purgeVisitors, visitorErrorMessage } from '../../api/visitors';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { useAppState } from '../../state/AppStateContext';
import { RETENTION_NOTE, VisitorList, VisitorPager, useVisitorActor, useVisitorPage } from './visitorShared';
import './visitors.css';

type PurgeNotice =
  | { kind: 'success'; text: string }
  | { kind: 'error'; text: string }
  | { kind: 'uncertain' };

/** Sổ đăng ký khách thăm của toàn chung cư (chỉ đọc) và thao tác dọn dữ liệu cũ toàn hệ thống. */
export function AdminVisitorsPage() {
  const { handleCallFailure } = useAppState();
  const actor = useVisitorActor('ADMIN');
  const { data, size, loading, error, load, setSize, invalidate, reload } = useVisitorPage('ADMIN');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [purging, setPurging] = useState(false);
  const [notice, setNotice] = useState<PurgeNotice | null>(null);
  const purgingRef = useRef(false);
  const mountedRef = useRef(true);
  const actorKey = actor ? `${actor.username}|${actor.role}` : '';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Đổi tài khoản: bỏ kết quả dọn dữ liệu của người trước.
  useEffect(() => {
    setNotice(null);
    setConfirmOpen(false);
  }, [actorKey]);

  const doPurge = async () => {
    // Khóa đồng bộ: hai lần bấm xác nhận trước khi React kịp vẽ lại vẫn chỉ gửi một yêu cầu.
    if (purgingRef.current || !actor) return;
    purgingRef.current = true;
    setPurging(true);
    setNotice(null);
    try {
      const result = await purgeVisitors(actor);
      if (!mountedRef.current) return;
      setConfirmOpen(false);
      // Số lượng lấy từ phản hồi; danh sách vốn đã ẩn lượt quá hạn nên có thể không đổi sau khi dọn.
      setNotice({
        kind: 'success',
        text: result.deleted === 0 ? 'Không có lượt khách cũ cần dọn.' : `Đã xóa ${result.deleted} lượt khách cũ.`,
      });
      invalidate();
      void reload();
    } catch (err) {
      if (!mountedRef.current) return;
      setConfirmOpen(false);
      if (err instanceof ApiHttpError && err.problem.status === 401) {
        handleCallFailure(err);
      } else if (isUncertainVisitorWrite(err)) {
        // Không biết lần dọn trước đã chạy hay chưa, và đã xóa bao nhiêu: không tự gửi lại, không nêu số.
        setNotice({ kind: 'uncertain' });
        invalidate();
        void reload();
      } else {
        setNotice({ kind: 'error', text: visitorErrorMessage(err) });
      }
    } finally {
      purgingRef.current = false;
      if (mountedRef.current) setPurging(false);
    }
  };

  return (
    <div className="vis-page">
      <ScreenHeader
        screenCode="VIS-A"
        title="Khách thăm"
        description="Danh sách đăng ký khách thăm của các hộ trong chung cư."
        contract="api-live"
        actions={
          <button type="button" className="btn btn-secondary" onClick={() => void reload()} disabled={loading || purging}>
            <Icon name="refresh" size={16} /> Tải lại
          </button>
        }
      />

      {notice?.kind === 'success' ? <p className="vis-notice vis-notice-success" role="status">{notice.text}</p> : null}
      {notice?.kind === 'error' ? <p className="vis-notice vis-notice-error" role="alert">{notice.text}</p> : null}
      {notice?.kind === 'uncertain' ? (
        <div className="vis-notice vis-notice-warn" role="alert">
          <h2>Chưa xác định được kết quả dọn dữ liệu.</h2>
          <p>
            Không xác định được lần dọn vừa rồi đã chạy hay chưa, nên chưa biết đã xóa bao nhiêu lượt. Hệ thống không tự dọn lại;
            chỉ dọn lại khi bạn quyết định.
          </p>
        </div>
      ) : null}

      {loading && !data ? <SkeletonRows rows={6} /> : null}
      {error && !data ? <ErrorRetryPanel message={error.message} requestId={error.requestId} onRetry={() => void reload()} /> : null}
      {error && data ? <p className="vis-notice vis-notice-error" role="alert">{error.message}</p> : null}

      {data && data.content.length === 0 && data.totalPages === 0 && !error ? (
        <EmptyStatePanel
          title="Chưa có đăng ký khách thăm"
          description="Các lượt khách trong thời hạn hiển thị sẽ xuất hiện tại đây."
        />
      ) : null}

      {data && (data.content.length > 0 || data.totalPages > 0) ? (
        <section className="surface-box vis-panel" aria-label="Sổ đăng ký" aria-busy={loading}>
          <div className="vis-panel-head">
            <h2>Sổ đăng ký</h2>
            <small>Giờ đến muộn nhất trước</small>
          </div>
          <VisitorList items={data.content} showHousehold />
          <VisitorPager data={data} size={size} loading={loading} onPage={(p) => void load(p)} onSize={setSize} />
        </section>
      ) : null}

      {data || error ? (
        <p className="vis-retention">
          <Icon name="info" size={16} />
          <span>{RETENTION_NOTE}</span>
        </p>
      ) : null}

      <section className="vis-maintenance" aria-labelledby="vis-maintenance-title">
        <div>
          <h2 id="vis-maintenance-title">Dọn dữ liệu cũ</h2>
          <p>Xóa các lượt đã qua giờ đến từ đủ 30 ngày trên toàn hệ thống. Không thể hoàn tác.</p>
        </div>
        <button type="button" className="btn btn-secondary vis-danger" disabled={purging || !actor} onClick={() => setConfirmOpen(true)}>
          <Icon name="archive" size={16} /> Dọn dữ liệu cũ
        </button>
      </section>

      <ConfirmDialog
        open={confirmOpen}
        title="Dọn dữ liệu khách thăm cũ?"
        consequence="Thao tác áp dụng cho toàn bộ chung cư, không chỉ danh sách đang xem."
        confirmLabel="Xác nhận dọn dữ liệu"
        cancelLabel="Quay lại"
        confirmTone="danger"
        busy={purging}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void doPurge()}
      >
        <p className="vis-dialog-text">Hệ thống sẽ xóa hẳn những lượt đã qua giờ đến từ đủ 30 ngày. Không thể hoàn tác.</p>
        <p className="vis-dialog-text vis-dialog-muted">Số lượng đã xóa chỉ được biết sau khi thực hiện.</p>
      </ConfirmDialog>
    </div>
  );
}
