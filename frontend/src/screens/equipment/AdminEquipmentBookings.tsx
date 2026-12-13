import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import {
  equipmentErrorMessage,
  fetchAdminEquipmentBookings,
  isUncertainEquipmentOutcome,
  returnEquipmentBookingApi,
  type EquipmentActor,
  type EquipmentBookingDto,
} from '../../api/equipment';
import type { PageResponse } from '../../api/residentBilling';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { PaginationBar } from '../../components/PaginationBar';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatInstantVn } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { EquipmentBookingList } from './EquipmentBookingList';
import { canReturnBooking, nextHourBoundaryDelayMs } from './equipmentTime';
import { sanitizeDisplayText } from './safeText';
import { useEquipmentCallFailure } from './useEquipmentCallFailure';
import './equipment.css';

export function AdminEquipmentBookings(): React.ReactElement {
  const { user } = useAppState();
  const handleEquipmentFailure = useEquipmentCallFailure();

  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [data, setData] = useState<PageResponse<EquipmentBookingDto> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [returnTarget, setReturnTarget] = useState<EquipmentBookingDto | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const returnGuardRef = useRef(false);
  const fetchGenRef = useRef(0);
  const mountedRef = useRef(true);
  const noticeRef = useRef<HTMLDivElement>(null);

  const actor: EquipmentActor = useMemo(
    () => ({
      username: user?.username ?? '',
      role: 'ADMIN',
      householdId: null,
    }),
    [user?.username],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      fetchGenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    noticeRef.current?.focus();
  }, [notice]);

  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, []);

  useEffect(() => {
    const delay = nextHourBoundaryDelayMs(nowMs);
    const timer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, delay);
    return () => window.clearTimeout(timer);
  }, [nowMs]);

  const loadBookings = useCallback(
    async (targetPage: number, targetSize: number) => {
      const gen = ++fetchGenRef.current;
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchAdminEquipmentBookings(targetPage - 1, targetSize);
        if (!mountedRef.current || gen !== fetchGenRef.current) return;
        setData(res);
        setNowMs(Date.now());
      } catch (err) {
        if (!mountedRef.current || gen !== fetchGenRef.current) return;
        if (handleEquipmentFailure(err)) return;
        setLoadError(equipmentErrorMessage(err, 'booking'));
      } finally {
        if (mountedRef.current && gen === fetchGenRef.current) {
          setLoading(false);
        }
      }
    },
    [handleEquipmentFailure],
  );

  useEffect(() => {
    void loadBookings(page, size);
  }, [loadBookings, page, size]);

  const handleConfirmReturn = async () => {
    if (!returnTarget || returnGuardRef.current) return;
    const freshNow = Date.now();
    setNowMs(freshNow);

    if (!canReturnBooking(returnTarget.status, returnTarget.slotStart, freshNow)) {
      setReturnTarget(null);
      setNotice({
        kind: 'error',
        text: 'Chưa tới giờ bắt đầu, chưa thể ghi nhận trả. Hãy quay lại từ giờ bắt đầu ca.',
      });
      return;
    }

    returnGuardRef.current = true;
    setReturnBusy(true);

    try {
      const updated = await returnEquipmentBookingApi(returnTarget.id, actor);
      if (!mountedRef.current) return;
      setReturnTarget(null);
      setNotice({
        kind: 'success',
        text: `Đã ghi nhận trả đơn #${updated.id}.`,
      });
      await loadBookings(page, size);
    } catch (err) {
      if (!mountedRef.current) return;
      setReturnTarget(null);
      if (handleEquipmentFailure(err)) return;

      if (isUncertainEquipmentOutcome(err)) {
        setNotice({
          kind: 'warning',
          text: 'Chưa xác định được kết quả ghi nhận trả. Danh sách đã được tải lại để bạn kiểm tra.',
        });
        await loadBookings(page, size);
        return;
      }

      const code = err instanceof ApiHttpError ? err.problem.code : undefined;
      setNotice({
        kind: 'error',
        text: equipmentErrorMessage(err, 'booking'),
      });
      if (
        code === 'EQUIPMENT_SLOT_NOT_STARTED' ||
        code === 'EQUIPMENT_BOOKING_NOT_ACTIVE' ||
        code === 'EQUIPMENT_BOOKING_NOT_FOUND'
      ) {
        await loadBookings(page, size);
      }
    } finally {
      returnGuardRef.current = false;
      if (mountedRef.current) {
        setReturnBusy(false);
      }
    }
  };

  return (
    <div className="eqp-page">
      <ScreenHeader
        screenCode="EQP-03"
        title="Mượn dụng cụ"
        description="Quản lý đơn mượn và danh mục dụng cụ dùng chung."
        contract="api-live"
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading || returnBusy}
            onClick={() => {
              setNowMs(Date.now());
              void loadBookings(page, size);
            }}
          >
            <Icon name="refresh" size={16} />
            Tải lại
          </button>
        }
      />

      <nav className="eqp-tabs" aria-label="Mục quản lý dụng cụ">
        <Link className="eqp-tab active" to="/admin/equipment/bookings" aria-current="page">
          Đơn mượn
        </Link>
        <Link className="eqp-tab" to="/admin/equipment">
          Danh mục dụng cụ
        </Link>
      </nav>

      {notice ? (
        <div
          ref={noticeRef}
          tabIndex={-1}
          className={`eqp-notice is-${notice.kind === 'success' ? 'success' : notice.kind === 'error' ? 'error' : 'info'}`}
          role={notice.kind === 'success' ? 'status' : 'alert'}
        >
          <strong>
            {notice.kind === 'success'
              ? 'Thành công'
              : notice.kind === 'error'
                ? 'Không thể thực hiện'
                : 'Cần kiểm tra lại'}
          </strong>
          <p>{notice.text}</p>
        </div>
      ) : null}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : loadError ? (
        <ErrorRetryPanel message={loadError} onRetry={() => void loadBookings(page, size)} />
      ) : !data || data.content.length === 0 ? (
        <EmptyStatePanel
          title="Chưa có đơn mượn"
          description="Đơn đã đặt, đã hủy và đã trả sẽ xuất hiện tại đây."
          actionLabel="Tải lại"
          onAction={() => void loadBookings(page, size)}
        />
      ) : (
        <>
          <section className="eqp-panel eqp-table-wrap">
            <div className="eqp-section-head">
              <h2>Sổ đơn mượn</h2>
              <small>Giờ mượn muộn nhất trước</small>
            </div>
            <EquipmentBookingList
              bookings={data.content}
              mode="admin"
              nowMs={nowMs}
              busy={returnBusy}
              onReturn={(booking) => setReturnTarget(booking)}
            />
            <PaginationBar
              label="Phân trang sổ đơn mượn"
              page={page}
              pageSize={size}
              totalItems={data.totalElements}
              pageSizeOptions={[10, 20, 50, 100]}
              onPageChange={setPage}
              onPageSizeChange={setSize}
            />
          </section>
          <p className="eqp-footnote">
            Chỉ ghi trả từ giờ bắt đầu. Đơn chưa ghi trả không chặn các ca sau.
          </p>
        </>
      )}

      <ConfirmDialog
        open={returnTarget !== null}
        title={returnTarget ? `Ghi trả đơn #${returnTarget.id}?` : ''}
        consequence="Xác nhận dụng cụ đã được trả. Đơn sẽ chuyển sang Đã trả và không thể hoàn tác."
        confirmLabel="Xác nhận ghi trả"
        busy={returnBusy}
        onConfirm={() => void handleConfirmReturn()}
        onCancel={() => {
          if (!returnBusy) setReturnTarget(null);
        }}
      >
        {returnTarget ? (
          <div className="eqp-facts">
            <div className="eqp-fact-row">
              <span>Đơn</span>
              <strong className="tabular">#{returnTarget.id}</strong>
            </div>
            <div className="eqp-fact-row">
              <span>Dụng cụ</span>
              <strong>
                <bdi>{sanitizeDisplayText(returnTarget.equipmentName)}</bdi>
              </strong>
            </div>
            <div className="eqp-fact-row">
              <span>Mã hộ</span>
              <strong>{returnTarget.householdCode}</strong>
            </div>
            <div className="eqp-fact-row">
              <span>Ca mượn</span>
              <strong className="tabular">{formatInstantVn(returnTarget.slotStart)}</strong>
            </div>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
