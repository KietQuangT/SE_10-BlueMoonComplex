import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import {
  cancelEquipmentBookingApi,
  equipmentErrorMessage,
  fetchResidentEquipmentBookings,
  isUncertainEquipmentOutcome,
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
import { canCancelBooking, nextHourBoundaryDelayMs } from './equipmentTime';
import { sanitizeDisplayText } from './safeText';
import { useEquipmentCallFailure } from './useEquipmentCallFailure';
import './equipment.css';

interface LocationFlashState {
  notice?: string;
}

export function ResidentEquipmentBookings(): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, households } = useAppState();
  const handleEquipmentFailure = useEquipmentCallFailure();
  const household = households.find((h) => h.id === user?.householdId);
  const flash = (location.state as LocationFlashState | null) ?? null;

  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [data, setData] = useState<PageResponse<EquipmentBookingDto> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'warning'; text: string } | null>(
    flash?.notice ? { kind: 'success', text: flash.notice } : null,
  );
  const [cancelTarget, setCancelTarget] = useState<EquipmentBookingDto | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const cancelGuardRef = useRef(false);
  const fetchGenRef = useRef(0);
  const mountedRef = useRef(true);
  const noticeRef = useRef<HTMLDivElement>(null);

  const actor: EquipmentActor = useMemo(
    () => ({
      username: user?.username ?? '',
      role: 'RESIDENT',
      householdId: user?.householdId ?? null,
    }),
    [user?.householdId, user?.username],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      fetchGenRef.current += 1;
    };
  }, []);

  useEffect(() => {
    // AppShell focuses the main region on navigation. Focus the notice after that effect.
    queueMicrotask(() => noticeRef.current?.focus());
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
      if (actor.householdId == null) {
        setData(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchResidentEquipmentBookings(targetPage - 1, targetSize);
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
    [actor, handleEquipmentFailure],
  );

  useEffect(() => {
    let active = true;
    // Start after the effect settles so a StrictMode setup replay sends one GET.
    queueMicrotask(() => {
      if (active) void loadBookings(page, size);
    });
    return () => {
      active = false;
      fetchGenRef.current += 1;
    };
  }, [loadBookings, page, size]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget || cancelGuardRef.current) return;
    const freshNow = Date.now();
    setNowMs(freshNow);

    if (!canCancelBooking(cancelTarget.status, cancelTarget.slotStart, freshNow)) {
      setCancelTarget(null);
      setNotice({
        kind: 'error',
        text: 'Ca đã tới giờ bắt đầu nên không thể hủy. Hãy kiểm tra đơn của hộ.',
      });
      return;
    }

    cancelGuardRef.current = true;
    setCancelBusy(true);

    try {
      const updated = await cancelEquipmentBookingApi(cancelTarget.id, actor);
      if (!mountedRef.current) return;
      setCancelTarget(null);
      setNotice({
        kind: 'success',
        text: `Đã hủy đơn mượn #${updated.id}.`,
      });
      await loadBookings(page, size);
    } catch (err) {
      if (!mountedRef.current) return;
      setCancelTarget(null);
      if (handleEquipmentFailure(err)) return;

      if (isUncertainEquipmentOutcome(err)) {
        setNotice({
          kind: 'warning',
          text: 'Chưa xác định được kết quả hủy đơn. Danh sách đã được tải lại để bạn kiểm tra.',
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
        code === 'EQUIPMENT_SLOT_STARTED' ||
        code === 'EQUIPMENT_BOOKING_NOT_ACTIVE' ||
        code === 'EQUIPMENT_BOOKING_NOT_FOUND'
      ) {
        await loadBookings(page, size);
      }
    } finally {
      cancelGuardRef.current = false;
      if (mountedRef.current) {
        setCancelBusy(false);
      }
    }
  };

  if (user?.householdId == null) {
    return (
      <div className="eqp-page">
        <ScreenHeader
          screenCode="EQP-02"
          title="Mượn dụng cụ"
          description="Đặt ca một giờ cho dụng cụ dùng chung của hộ."
          contract="api-live"
        />
        <EmptyStatePanel
          title="Tài khoản chưa được gắn hộ"
          description="Tài khoản chưa được gắn hộ. Vui lòng liên hệ Ban quản trị."
        />
      </div>
    );
  }

  return (
    <div className="eqp-page">
      <ScreenHeader
        screenCode="EQP-02"
        title="Mượn dụng cụ"
        description="Đặt ca một giờ cho dụng cụ dùng chung của hộ."
        contract="api-live"
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading || cancelBusy}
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

      <nav className="eqp-tabs" aria-label="Mục mượn dụng cụ">
        <Link className="eqp-tab" to="/resident/equipment">
          Đặt ca
        </Link>
        <Link className="eqp-tab active" to="/resident/equipment/bookings" aria-current="page">
          Đơn của hộ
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
          title="Hộ của bạn chưa có đơn mượn."
          description="Đơn đã đặt, đã hủy và đã trả sẽ xuất hiện tại đây."
          actionLabel="Đặt ca"
          onAction={() => navigate('/resident/equipment')}
        />
      ) : (
        <>
          <section className="eqp-panel eqp-table-wrap">
            <div className="eqp-section-head">
              <h2>Đơn của hộ{household ? ` ${household.householdCode}` : ''}</h2>
              <small>Giờ mượn muộn nhất trước</small>
            </div>
            <EquipmentBookingList
              bookings={data.content}
              mode="resident"
              nowMs={nowMs}
              busy={cancelBusy}
              onCancel={(booking) => setCancelTarget(booking)}
            />
            <PaginationBar
              label="Phân trang đơn mượn của hộ"
              page={page}
              pageSize={size}
              totalItems={data.totalElements}
              pageSizeOptions={[10, 20, 50, 100]}
              onPageChange={setPage}
              onPageSizeChange={setSize}
            />
          </section>
          <p className="eqp-footnote">
            Chỉ hủy được trước giờ bắt đầu. Thành viên cùng hộ đều có thể hủy.
          </p>
        </>
      )}

      <ConfirmDialog
        open={cancelTarget !== null}
        title={cancelTarget ? `Hủy đơn mượn #${cancelTarget.id}?` : ''}
        consequence="Sau khi hủy, ca này có thể được hộ khác đặt. Không thể khôi phục đơn."
        confirmLabel="Xác nhận hủy"
        confirmTone="danger"
        busy={cancelBusy}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => {
          if (!cancelBusy) setCancelTarget(null);
        }}
      >
        {cancelTarget ? (
          <div className="eqp-facts">
            <div className="eqp-fact-row">
              <span>Đơn</span>
              <strong className="tabular">#{cancelTarget.id}</strong>
            </div>
            <div className="eqp-fact-row">
              <span>Dụng cụ</span>
              <strong>
                <bdi>{sanitizeDisplayText(cancelTarget.equipmentName)}</bdi>
              </strong>
            </div>
            <div className="eqp-fact-row">
              <span>Ca mượn</span>
              <strong className="tabular">{formatInstantVn(cancelTarget.slotStart)}</strong>
            </div>
            <div className="eqp-fact-row">
              <span>Hộ</span>
              <strong>{cancelTarget.householdCode}</strong>
            </div>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
