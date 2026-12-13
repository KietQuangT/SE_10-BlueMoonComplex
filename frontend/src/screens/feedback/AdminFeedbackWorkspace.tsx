import { useEffect, useRef, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import {
  completeFeedback,
  feedbackErrorMessage,
  isUncertainWriteOutcome,
  purgeFeedback,
  startFeedback,
  type FeedbackDto,
} from '../../api/feedback';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { useAppState } from '../../state/AppStateContext';
import { Pager } from '../s08/Pager';
import { FeedbackDetail } from './FeedbackDetail';
import { FeedbackRow } from './FeedbackRow';
import { StartFeedbackDialog, type StartTarget } from './StartFeedbackDialog';
import { FeedbackRange, useFeedbackActor, useFeedbackPage } from './feedbackShared';
import './feedback.css';

type Notice = { tone: 'success' | 'warn' | 'error'; text: string };

/** Bàn xử lý phản ánh của Ban quản trị: danh sách bên trái, chi tiết và thao tác bên phải. */
export function AdminFeedbackWorkspace() {
  const { handleCallFailure } = useAppState();
  const { data, page, loading, error, load, reload, applyUpdated } = useFeedbackPage('ADMIN');
  const actor = useFeedbackActor('ADMIN');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);

  // Khi đổi giữa danh sách và chi tiết (điện thoại), đưa tiêu điểm bàn phím sang vùng đang hiện.
  useEffect(() => {
    if (mobileDetail) backRef.current?.focus();
    else if (wasDetailRef.current && backPressedRef.current) document.querySelector<HTMLElement>('.fb-list .fb-row.active')?.focus();
    backPressedRef.current = false; // chỉ trả focus về hàng khi người dùng bấm "Danh sách", không phải khi đổi trang
    wasDetailRef.current = mobileDetail;
  }, [mobileDetail]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [starting, setStarting] = useState<StartTarget | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [completing, setCompleting] = useState<FeedbackDto | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const backRef = useRef<HTMLButtonElement>(null);
  const wasDetailRef = useRef(false);
  const backPressedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Giữ lựa chọn theo id nếu bản ghi vẫn còn trong trang; nếu không, chọn bản ghi đầu của trang hiện có.
  useEffect(() => {
    if (!data) return;
    if (selectedId !== null && data.content.some((f) => f.id === selectedId)) return;
    setSelectedId(data.content[0]?.id ?? null);
    setMobileDetail(false);
  }, [data, selectedId]);

  const selected = data?.content.find((f) => f.id === selectedId) ?? null;

  /** Chạy một thao tác ghi: khóa chống bấm đôi, không tự thử lại, đối soát bằng cách tải lại danh sách. */
  const run = async (
    work: () => Promise<void>,
    onKnownFailure: (err: unknown) => void,
    uncertainText: string,
  ) => {
    if (busyRef.current || !actor) return;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await work();
    } catch (err) {
      if (err instanceof ApiHttpError && err.problem.status === 401) {
        handleCallFailure(err);
      } else if (isUncertainWriteOutcome(err)) {
        if (mountedRef.current) {
          setStarting(null);
          setCompleting(null);
          setPurgeOpen(false);
          setNotice({ tone: 'warn', text: uncertainText });
          void reload();
        }
      } else if (mountedRef.current) {
        onKnownFailure(err);
        if (err instanceof ApiHttpError && err.problem.code === 'FEEDBACK_INVALID_TRANSITION') void reload();
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const uncertainTransition =
    'Chưa xác định được kết quả. Đã tải lại danh sách để đối chiếu trạng thái thực tế; hệ thống không tự thực hiện lại.';

  const doStart = (id: number, assignee: string) =>
    run(
      async () => {
        setStartError(null);
        const updated = await startFeedback(id, assignee, actor!);
        applyUpdated(updated);
        setSelectedId(updated.id);
        setStarting(null);
        setNotice({ tone: 'success', text: 'Đã cập nhật tiến độ phản ánh.' });
        await reload();
      },
      (err) => {
        const conflict = err instanceof ApiHttpError && err.problem.code === 'FEEDBACK_INVALID_TRANSITION';
        if (conflict) {
          setStarting(null);
          setNotice({ tone: 'error', text: feedbackErrorMessage(err) });
        } else setStartError(feedbackErrorMessage(err));
      },
      uncertainTransition,
    );

  const doComplete = (id: number) =>
    run(
      async () => {
        const updated = await completeFeedback(id, actor!);
        applyUpdated(updated);
        setSelectedId(updated.id);
        setCompleting(null);
        setNotice({ tone: 'success', text: 'Đã cập nhật tiến độ phản ánh.' });
        await reload();
      },
      (err) => {
        setCompleting(null);
        setNotice({ tone: 'error', text: feedbackErrorMessage(err) });
      },
      uncertainTransition,
    );

  const doPurge = () =>
    run(
      async () => {
        const result = await purgeFeedback(actor!);
        setPurgeOpen(false);
        setNotice({
          tone: 'success',
          text: `Đã xóa ${result.imagesDeleted} ảnh và dọn ${result.descriptionsCleared} mô tả.`,
        });
        await reload();
      },
      (err) => {
        setPurgeOpen(false);
        setNotice({ tone: 'error', text: feedbackErrorMessage(err) });
      },
      'Chưa xác định được kết quả dọn dữ liệu. Đã tải lại danh sách; hệ thống không tự thực hiện lại và không có số liệu để hiển thị.',
    );

  const actionsFor = (item: FeedbackDto) => {
    if (item.status === 'COMPLETED') {
      return <p className="fb-hint">Phản ánh đã hoàn thành. Không thể mở lại.</p>;
    }
    if (item.status === 'NEW') {
      return (
        <>
          <span className="fb-hint">Cần phân công người xử lý</span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => {
              setStartError(null);
              setStarting({ id: item.id, householdCode: item.householdCode });
            }}
          >
            Bắt đầu xử lý
          </button>
        </>
      );
    }
    return (
      <>
        <span className="fb-hint">Cập nhật khi đã xử lý xong</span>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setCompleting(item)}>
          Đánh dấu đã hoàn thành
        </button>
      </>
    );
  };

  return (
    <div className="fb-page fb-admin">
      <ScreenHeader
        screenCode="FBK-A"
        title="Phản ánh"
        description="Tiếp nhận và theo dõi phản ánh của cư dân."
        contract="api-live"
        actions={
          <button type="button" className="btn btn-secondary" onClick={() => void reload()} disabled={loading || busy}>
            <Icon name="refresh" size={16} /> Tải lại
          </button>
        }
      />

      {notice ? (
        <p className={`fb-notice fb-notice-${notice.tone}`} role={notice.tone === 'success' ? 'status' : 'alert'}>
          {notice.text}
        </p>
      ) : null}

      {loading && !data ? <SkeletonRows rows={6} /> : null}
      {error && !data ? (
        <ErrorRetryPanel message={error.message} requestId={error.requestId} onRetry={() => void reload()} />
      ) : null}
      {error && data ? <p className="fb-notice fb-notice-error" role="alert">{error.message}</p> : null}

      {data && data.content.length === 0 && !error ? (
        <EmptyStatePanel title="Chưa có phản ánh" description="Phản ánh của cư dân sẽ xuất hiện tại đây." />
      ) : null}

      {data && data.content.length > 0 ? (
        <div className={`fb-split${mobileDetail ? ' mobile-detail' : ''}`}>
          <section className="surface-box fb-panel fb-queue" aria-label="Danh sách phản ánh" aria-busy={loading}>
            <div className="fb-panel-head">
              <h2>Danh sách phản ánh</h2>
              <small>Mới nhất trước</small>
            </div>
            <ul className="fb-list">
              {data.content.map((item) => (
                <FeedbackRow
                  key={item.id}
                  item={item}
                  showHousehold
                  selected={item.id === selectedId}
                  onSelect={(id) => {
                    setSelectedId(id);
                    setMobileDetail(true);
                  }}
                />
              ))}
            </ul>
            <FeedbackRange data={data} />
            <Pager
              page={page}
              totalPages={data.totalPages}
              onPageChange={(p) => {
                setMobileDetail(false);
                void load(p);
              }}
              disabled={loading || busy}
              label="Phân trang phản ánh"
            />
          </section>

          <section className="surface-box fb-panel fb-inspector" aria-label="Chi tiết phản ánh">
            <button type="button" ref={backRef} className="fb-back fb-mobile-only" onClick={() => {
                backPressedRef.current = true;
                setMobileDetail(false);
              }}>
              <Icon name="arrow-left" size={16} /> Danh sách
            </button>
            {selected ? (
              <>
                <div className="fb-panel-head">
                  <h2>Chi tiết phản ánh</h2>
                </div>
                <FeedbackDetail item={selected} role="ADMIN" actions={actionsFor(selected)} />
              </>
            ) : (
              <div className="fb-empty-inspector">
                <h3>Chọn một phản ánh</h3>
                <p>Thông tin và thao tác xử lý sẽ hiển thị tại đây.</p>
              </div>
            )}
          </section>
        </div>
      ) : null}

      <section className="surface-box fb-utility" aria-label="Quản lý lưu trữ">
        <p>Quản lý thời hạn lưu trữ dữ liệu phản ánh.</p>
        <button type="button" className="btn btn-secondary fb-danger" disabled={busy} onClick={() => setPurgeOpen(true)}>
          Dọn dữ liệu cũ
        </button>
      </section>

      <StartFeedbackDialog
        target={starting}
        busy={busy}
        error={startError}
        onSubmit={(id, assignee) => void doStart(id, assignee)}
        onCancel={() => {
          if (!busy) setStarting(null);
        }}
      />
      <ConfirmDialog
        open={completing !== null}
        title="Đánh dấu đã hoàn thành?"
        consequence="Sau khi xác nhận, phản ánh không thể mở lại. Cư dân sẽ nhận thông báo đã hoàn thành."
        confirmLabel="Xác nhận hoàn thành"
        busy={busy}
        onCancel={() => setCompleting(null)}
        onConfirm={() => completing && void doComplete(completing.id)}
      >
        {completing ? (
          <p className="fb-muted">
            Phản ánh #{completing.id} · {completing.householdCode} · Người phụ trách:{' '}
            <span className="fb-wrap">{completing.assignee ?? 'Chưa phân công'}</span>
          </p>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={purgeOpen}
        title="Dọn dữ liệu phản ánh cũ?"
        consequence="Không thể hoàn tác sau khi thực hiện. Thao tác áp dụng cho toàn bộ hệ thống, không chỉ phản ánh đang chọn."
        confirmLabel="Xác nhận dọn dữ liệu"
        confirmTone="danger"
        busy={busy}
        onCancel={() => setPurgeOpen(false)}
        onConfirm={() => void doPurge()}
      >
        <ul className="fb-dialog-list">
          <li>Ảnh của phản ánh đã hoàn thành từ 90 ngày trở lên sẽ bị xóa.</li>
          <li>Mô tả của phản ánh đã hoàn thành từ 12 tháng trở lên sẽ được dọn.</li>
          <li>Thông tin tiến độ và các phản ánh chưa hoàn thành vẫn được giữ nguyên.</li>
        </ul>
      </ConfirmDialog>
    </div>
  );
}
