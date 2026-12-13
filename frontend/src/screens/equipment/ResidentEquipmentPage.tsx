import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import {
  createEquipmentBookingApi,
  equipmentErrorMessage,
  fetchResidentEquipmentSlots,
  isUncertainEquipmentOutcome,
  type EquipmentActor,
  type EquipmentSlotsDto,
} from '../../api/equipment';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { useAppState } from '../../state/AppStateContext';
import { EquipmentDateSelector } from './EquipmentDateSelector';
import { EquipmentSlotGrid } from './EquipmentSlotGrid';
import {
  buildBookingDateOptions,
  buildSlotStartIso,
  formatDateVn,
  formatSlotRangeLabel,
  isSlotBookableTime,
  nextHourBoundaryDelayMs,
  parseTakenSlotSet,
  slotStartMs,
  vnTodayDateString,
} from './equipmentTime';
import { sanitizeDisplayText } from './safeText';
import { useEquipmentCallFailure } from './useEquipmentCallFailure';
import './equipment.css';

interface BookingConfirmSnapshot {
  equipmentId: number;
  equipmentName: string;
  date: string;
  hour: number;
  slotStart: string;
}

function unknownBookingStorageKey(username: string, householdId: number | null): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(`${username}|${householdId}`)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  const suffix = hash.toString(16).replace(/./g, (digit) => 'abcdefghijklmnop'[parseInt(digit, 16)]);
  return `eqp:unknown-book:${suffix}`;
}

export function ResidentEquipmentPage(): React.ReactElement {
  const navigate = useNavigate();
  const { user, households } = useAppState();
  const handleEquipmentFailure = useEquipmentCallFailure();
  const household = households.find((h) => h.id === user?.householdId);
  const householdInactiveFromContext = household?.status === 'INACTIVE';
  const unknownBookingKey = unknownBookingStorageKey(user?.username ?? '', user?.householdId ?? null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const dateOptions = useMemo(() => buildBookingDateOptions(nowMs), [nowMs]);

  const [selectedDate, setSelectedDate] = useState<string>(() => vnTodayDateString(Date.now()));
  const [items, setItems] = useState<EquipmentSlotsDto[]>([]);
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<number | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: 'error' | 'warning' | 'info';
    text: string;
    showOrdersLink?: boolean;
  } | null>(null);

  const [householdInactive, setHouseholdInactive] = useState(false);
  const [unknownOutcome, setUnknownOutcome] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(unknownBookingKey) === '1';
    } catch {
      return false;
    }
  });

  const [confirmTarget, setConfirmTarget] = useState<BookingConfirmSnapshot | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitGuardRef = useRef(false);
  const fetchGenRef = useRef(0);
  const mountedRef = useRef(true);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const unknownNoticeRef = useRef<HTMLDivElement>(null);
  const focusBookingNoticeRef = useRef(false);

  const isInactive = householdInactiveFromContext || householdInactive;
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
    const result = unknownNoticeRef.current ?? noticeRef.current;
    if (confirmTarget || !focusBookingNoticeRef.current || !result) return;
    focusBookingNoticeRef.current = false;
    result.focus();
  }, [confirmTarget, notice, unknownOutcome]);

  // Re-evaluate time boundaries on hour rollover and window focus.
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

  // Keep selectedDate inside the 8-day Vietnam window if midnight rolls over.
  useEffect(() => {
    if (dateOptions.length > 0 && !dateOptions.some((opt) => opt.date === selectedDate)) {
      setSelectedDate(dateOptions[0].date);
      setSelectedHour(null);
    }
  }, [dateOptions, selectedDate]);

  const loadAvailability = useCallback(
    async (targetDate: string, opts?: { preserveNotice?: boolean; previousEquipId?: number | null }) => {
      if (!user || user.householdId == null) {
        setLoading(false);
        return false;
      }
      const gen = ++fetchGenRef.current;
      setLoading(true);
      setLoadError(null);
      if (!opts?.preserveNotice) {
        setNotice(null);
      }
      try {
        const list = await fetchResidentEquipmentSlots(targetDate);
        if (!mountedRef.current || gen !== fetchGenRef.current) return false;

        setItems(list);
        setSelectedHour(null);
        setNowMs(Date.now());

        const prevId = opts?.previousEquipId;
        if (prevId != null && !list.some((item) => item.id === prevId)) {
          setSelectedEquipmentId(list[0]?.id ?? null);
          setNotice({
            kind: 'warning',
            text: 'Dụng cụ đã chọn không còn khả dụng. Vui lòng chọn dụng cụ khác.',
          });
        } else if (prevId != null) {
          setSelectedEquipmentId(prevId);
        } else {
          setSelectedEquipmentId((current) =>
            current != null && list.some((item) => item.id === current) ? current : (list[0]?.id ?? null),
          );
        }
        return true;
      } catch (err) {
        if (!mountedRef.current || gen !== fetchGenRef.current) return false;
        if (handleEquipmentFailure(err)) return false;
        setLoadError(equipmentErrorMessage(err, 'booking'));
        return false;
      } finally {
        if (mountedRef.current && gen === fetchGenRef.current) {
          setLoading(false);
        }
      }
    },
    [handleEquipmentFailure, user],
  );

  useEffect(() => {
    void loadAvailability(selectedDate, { previousEquipId: selectedEquipmentId });
    // Only refetch when date or user/household changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, user?.username, user?.householdId]);

  const activeEquipment = useMemo(
    () => items.find((item) => item.id === selectedEquipmentId) ?? items[0] ?? null,
    [items, selectedEquipmentId],
  );

  const takenSet = useMemo(
    () => parseTakenSlotSet(activeEquipment?.takenSlots ?? []),
    [activeEquipment],
  );

  // Clear obsolete selection if time passes or slot becomes unavailable.
  useEffect(() => {
    if (selectedHour === null || !activeEquipment) return;
    const ms = slotStartMs(selectedDate, selectedHour);
    if (!isSlotBookableTime(ms, nowMs) || takenSet.has(ms) || isInactive || unknownOutcome) {
      setSelectedHour(null);
    }
  }, [activeEquipment, isInactive, nowMs, selectedDate, selectedHour, takenSet, unknownOutcome]);

  // Keep CSS --eqp-selection-height synced with actual sticky summary height on mobile.
  useEffect(() => {
    const updateHeight = () => {
      const h = summaryRef.current?.offsetHeight || 85;
      document.documentElement.style.setProperty('--eqp-selection-height', `${h}px`);
    };
    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [selectedHour, activeEquipment?.name]);

  const handleSelectDate = (nextDate: string) => {
    if (nextDate === selectedDate || submitting) return;
    setNowMs(Date.now());
    setSelectedHour(null);
    setSelectedDate(nextDate);
  };

  const handleSelectEquipment = (nextId: number) => {
    if (submitting) return;
    setNowMs(Date.now());
    setSelectedEquipmentId(nextId);
    setSelectedHour(null);
  };

  const handleOpenConfirm = () => {
    if (!activeEquipment || selectedHour === null || isInactive || unknownOutcome || submitting) return;
    const freshNow = Date.now();
    setNowMs(freshNow);
    const ms = slotStartMs(selectedDate, selectedHour);
    if (!isSlotBookableTime(ms, freshNow) || takenSet.has(ms)) {
      setSelectedHour(null);
      setNotice({
        kind: 'error',
        text: 'Chọn ca đúng giờ tròn, chưa bắt đầu và trong 7 ngày tới.',
      });
      return;
    }
    setConfirmTarget({
      equipmentId: activeEquipment.id,
      equipmentName: activeEquipment.name,
      date: selectedDate,
      hour: selectedHour,
      slotStart: buildSlotStartIso(selectedDate, selectedHour),
    });
  };

  const handleConfirmSubmit = async () => {
    if (!confirmTarget || submitGuardRef.current) return;
    focusBookingNoticeRef.current = true;
    const freshNow = Date.now();
    setNowMs(freshNow);

    if (!isSlotBookableTime(Date.parse(confirmTarget.slotStart), freshNow)) {
      setConfirmTarget(null);
      setSelectedHour(null);
      setNotice({
        kind: 'error',
        text: 'Chọn ca đúng giờ tròn, chưa bắt đầu và trong 7 ngày tới.',
      });
      return;
    }

    submitGuardRef.current = true;
    setSubmitting(true);
    setNotice(null);

    try {
      const created = await createEquipmentBookingApi(
        {
          equipmentId: confirmTarget.equipmentId,
          slotStart: confirmTarget.slotStart,
        },
        actor,
      );
      if (!mountedRef.current) return;
      setConfirmTarget(null);
      setSelectedHour(null);
      navigate('/resident/equipment/bookings', {
        state: { notice: `Đã đặt ca thành công. Đơn #${created.id}.` },
      });
    } catch (err) {
      if (!mountedRef.current) return;
      setConfirmTarget(null);
      if (handleEquipmentFailure(err)) return;

      if (isUncertainEquipmentOutcome(err)) {
        setSelectedHour(null);
        setUnknownOutcome(true);
        try {
          sessionStorage.setItem(unknownBookingKey, '1');
        } catch {
          // Ignore storage quota errors
        }
        return;
      }

      const code = err instanceof ApiHttpError ? err.problem.code : undefined;
      if (code === 'HOUSEHOLD_INACTIVE') {
        setHouseholdInactive(true);
        setSelectedHour(null);
        setNotice({
          kind: 'error',
          text: equipmentErrorMessage(err, 'booking'),
        });
        return;
      }

      if (code === 'EQUIPMENT_SLOT_TAKEN') {
        setSelectedHour(null);
        const refreshed = await loadAvailability(selectedDate, {
          preserveNotice: true,
          previousEquipId: confirmTarget.equipmentId,
        });
        setNotice({
          kind: 'error',
          text: refreshed
            ? equipmentErrorMessage(err, 'booking')
            : 'Ca này vừa được đặt và chưa thể làm mới lịch ca. Hãy tải lại lịch để chọn giờ khác.',
        });
        return;
      }

      if (code === 'EQUIPMENT_BOOKING_LIMIT_EXCEEDED') {
        setNotice({
          kind: 'error',
          text: 'Hộ đã có đủ 2 đơn chưa tới giờ. Hãy kiểm tra đơn của hộ.',
          showOrdersLink: true,
        });
        return;
      }

      if (code === 'EQUIPMENT_STOPPED') {
        setSelectedHour(null);
        await loadAvailability(selectedDate, { preserveNotice: true });
        setNotice({
          kind: 'error',
          text: 'Dụng cụ này đã ngừng sử dụng. Vui lòng chọn dụng cụ khác.',
        });
        return;
      }

      if (code === 'VALIDATION') {
        setNowMs(Date.now());
        setSelectedHour(null);
      }

      setNotice({
        kind: 'error',
        text: equipmentErrorMessage(err, 'booking'),
      });
    } finally {
      submitGuardRef.current = false;
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  if (user?.householdId == null) {
    return (
      <div className="eqp-page">
        <ScreenHeader
          screenCode="EQP-01"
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

  const allSlotsUnavailable =
    activeEquipment != null &&
    Array.from({ length: 24 }, (_, h) => slotStartMs(selectedDate, h)).every(
      (ms) => !isSlotBookableTime(ms, nowMs) || takenSet.has(ms),
    );

  const disabledReason = isInactive
    ? 'inactive'
    : unknownOutcome
      ? 'unknown'
      : submitting
        ? 'busy'
        : null;

  return (
    <div className={`eqp-page${selectedHour !== null ? ' has-selection' : ''}`}>
      <ScreenHeader
        screenCode="EQP-01"
        title="Mượn dụng cụ"
        description="Đặt ca một giờ cho dụng cụ dùng chung của hộ."
        contract="api-live"
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading || submitting}
            onClick={() => {
              setNowMs(Date.now());
              void loadAvailability(selectedDate, { previousEquipId: selectedEquipmentId });
            }}
          >
            <Icon name="refresh" size={16} />
            Tải lại
          </button>
        }
      />

      <nav className="eqp-tabs" aria-label="Mục mượn dụng cụ">
        <Link className="eqp-tab active" to="/resident/equipment" aria-current="page">
          Đặt ca
        </Link>
        <Link className="eqp-tab" to="/resident/equipment/bookings">
          Đơn của hộ
        </Link>
      </nav>

      {isInactive ? (
        <div className="eqp-notice" role="status">
          <strong>Hộ đã ngừng hoạt động</strong>
          <p>Hộ đã ngừng hoạt động. Bạn không thể đặt ca mới. Bạn vẫn có thể xem lịch và hủy đơn chưa tới giờ.</p>
        </div>
      ) : null}

      {unknownOutcome ? (
        <div ref={unknownNoticeRef} tabIndex={-1} className="eqp-notice" role="alert">
          <strong>Chưa xác định được kết quả đặt ca.</strong>
          <p>Đơn có thể đã được tạo thành công. Hãy kiểm tra đơn của hộ trước khi quyết định đặt lại.</p>
          <div className="eqp-notice-actions">
            <Link className="btn btn-primary btn-sm" to="/resident/equipment/bookings">
              Kiểm tra đơn của hộ
            </Link>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setUnknownOutcome(false);
                try {
                  sessionStorage.removeItem(unknownBookingKey);
                } catch {
                  // Ignore storage errors
                }
              }}
            >
              Đã kiểm tra, tiếp tục đặt
            </button>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div ref={noticeRef} tabIndex={-1} className={`eqp-notice is-${notice.kind}`} role="alert">
          <strong>{notice.kind === 'error' ? 'Không thể thực hiện' : 'Lưu ý'}</strong>
          <p>{notice.text}</p>
          {notice.showOrdersLink ? (
            <div className="eqp-notice-actions">
              <Link className="btn btn-primary btn-sm" to="/resident/equipment/bookings">
                Kiểm tra đơn của hộ
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : loadError ? (
        <ErrorRetryPanel
          message={loadError}
          onRetry={() => void loadAvailability(selectedDate, { previousEquipId: selectedEquipmentId })}
        />
      ) : items.length === 0 ? (
        <EmptyStatePanel
          title="Chưa có dụng cụ đang dùng"
          description="Danh mục hiện chưa có dụng cụ có thể đặt."
          actionLabel="Tải lại"
          onAction={() => void loadAvailability(selectedDate)}
        />
      ) : (
        <div className="eqp-panel eqp-booking-layout">
          <div className="eqp-controls">
            <EquipmentDateSelector
              options={dateOptions}
              selectedDate={selectedDate}
              disabled={submitting}
              onSelectDate={handleSelectDate}
            />

            <section className="eqp-control-group">
              <h2>
                <span className="eqp-step">2.</span>Chọn dụng cụ
              </h2>
              <div className="eqp-item-list" role="group" aria-label="Dụng cụ">
                {items.map((item) => {
                  const isCurrent = item.id === activeEquipment?.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="eqp-item"
                      aria-pressed={isCurrent}
                      disabled={submitting}
                      onClick={() => handleSelectEquipment(item.id)}
                    >
                      <span>
                        <bdi>{sanitizeDisplayText(item.name)}</bdi>
                      </span>
                      <span className="eqp-item-mark" aria-hidden="true">
                        {isCurrent ? '✓' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>

              <select
                className="select eqp-mobile-item"
                aria-label="Chọn dụng cụ"
                value={activeEquipment?.id ?? ''}
                disabled={submitting}
                onChange={(e) => handleSelectEquipment(Number(e.target.value))}
              >
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {sanitizeDisplayText(item.name)}
                  </option>
                ))}
              </select>
            </section>

            <p className="eqp-rule">Mỗi hộ được có tối đa 2 đơn chưa tới giờ bắt đầu.</p>
          </div>

          <section className="eqp-slotsheet" aria-label="Lịch ca theo giờ">
            <div className="eqp-slotshead">
              <div className="eqp-control-head">
                <h2>
                  <span className="eqp-step">3.</span>Chọn ca
                </h2>
                <small className="text-secondary">1 giờ / ca</small>
              </div>
              {activeEquipment ? (
                <p className="eqp-contextline">
                  <strong>
                    <bdi>{sanitizeDisplayText(activeEquipment.name)}</bdi>
                  </strong>{' '}
                  <span className="text-secondary">· {formatDateVn(selectedDate)}</span>
                </p>
              ) : null}
              <p className="eqp-hint">
                {allSlotsUnavailable
                  ? 'Không còn ca trống trong ngày đã chọn. Hãy chọn ngày khác hoặc dụng cụ khác.'
                  : 'Chọn một giờ còn trống. Giờ bị khóa có ghi lý do.'}
              </p>
              <div className="eqp-legend" aria-hidden="true">
                <span>
                  <i className="eqp-sample" />
                  Còn trống
                </span>
                <span>
                  <i className="eqp-sample sel" />
                  Đang chọn
                </span>
                <span>
                  <i className="eqp-sample taken" />
                  Đã đặt
                </span>
                <span>
                  <i className="eqp-sample past" />
                  Đã qua / ngoài 7 ngày
                </span>
              </div>
            </div>

            <EquipmentSlotGrid
              selectedDate={selectedDate}
              takenTimestamps={takenSet}
              selectedHour={selectedHour}
              nowMs={nowMs}
              disabledReason={disabledReason}
              onSelectHour={(h) => setSelectedHour(h)}
            />

            <div
              ref={summaryRef}
              className={`eqp-summary${selectedHour !== null ? ' selected' : ''}`}
              aria-live="polite"
            >
              <div className="eqp-summary-info">
                {selectedHour !== null && activeEquipment ? (
                  <>
                    <strong>
                      <bdi>{sanitizeDisplayText(activeEquipment.name)}</bdi>
                    </strong>
                    <p className="tabular">
                      {formatDateVn(selectedDate)} · {formatSlotRangeLabel(selectedHour)}
                    </p>
                  </>
                ) : (
                  <>
                    <strong>Chưa chọn ca</strong>
                    <p>Chọn một giờ còn trống để tiếp tục.</p>
                  </>
                )}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={selectedHour === null || isInactive || unknownOutcome || submitting}
                onClick={handleOpenConfirm}
              >
                {submitting ? 'Đang đặt ca…' : 'Đặt ca'}
              </button>
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirmTarget !== null}
        title="Xác nhận đặt ca"
        consequence="Ca được giữ khi hệ thống xác nhận thành công. Bạn có thể hủy trước giờ bắt đầu."
        confirmLabel="Xác nhận đặt"
        busy={submitting}
        onConfirm={() => void handleConfirmSubmit()}
        onCancel={() => {
          if (!submitting) setConfirmTarget(null);
        }}
      >
        {confirmTarget ? (
          <div className="eqp-facts">
            <div className="eqp-fact-row">
              <span>Dụng cụ</span>
              <strong>
                <bdi>{sanitizeDisplayText(confirmTarget.equipmentName)}</bdi>
              </strong>
            </div>
            <div className="eqp-fact-row">
              <span>Ngày</span>
              <strong className="tabular">{formatDateVn(confirmTarget.date)}</strong>
            </div>
            <div className="eqp-fact-row">
              <span>Ca mượn</span>
              <strong className="tabular">{formatSlotRangeLabel(confirmTarget.hour)}</strong>
            </div>
            {household?.householdCode ? (
              <div className="eqp-fact-row">
                <span>Hộ</span>
                <strong>{household.householdCode}</strong>
              </div>
            ) : null}
          </div>
        ) : null}
        {submitting ? <p role="status">Đang đặt ca…</p> : null}
      </ConfirmDialog>
    </div>
  );
}
