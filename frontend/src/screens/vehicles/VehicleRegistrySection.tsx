import React, { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  VEHICLE_LIMITS,
  VehicleActorChangedError,
  createHouseholdVehicle,
  fetchHouseholdVehicles,
  fetchResidentVehicles,
  isAmbiguousVehicleOutcome,
  normalizeVehiclePlate,
  stopVehicleApi,
  type VehicleDto,
  type VehicleType,
} from '../../api/vehicles';
import { StatusBadge } from '../../components/Badge';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormDialog } from '../../components/FormDialog';
import { Icon } from '../../components/Icon';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatInstantVn } from '../../lib/format';
import './vehicles.css';

export interface VehicleRegistrySectionProps {
  viewerRole: 'ADMIN' | 'ACCOUNTANT' | 'RESIDENT';
  householdId: number;
  householdCode?: string;
  apartmentCode?: string;
  householdStatus?: 'ACTIVE' | 'INACTIVE';
  actor: string;
  onCallFailure: (err: unknown) => string;
  /** Optional header action (e.g. close button inside Accountant S09 panel). */
  headerAction?: React.ReactNode;
}

const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  CAR: 'Ô tô',
  MOTORBIKE: 'Xe máy',
};

function formatDateOnlyVn(iso: string): string {
  const full = formatInstantVn(iso);
  if (!full || full === '—') return '—';
  // formatInstantVn returns "dd/MM/yyyy HH:mm"
  return full.split(' ')[0] || full;
}

export function VehicleRegistrySection({
  viewerRole,
  householdId,
  householdCode,
  apartmentCode,
  householdStatus,
  actor,
  onCallFailure,
  headerAction,
}: VehicleRegistrySectionProps): React.ReactElement {
  const isAdmin = viewerRole === 'ADMIN';
  const isResident = viewerRole === 'RESIDENT';
  const canShowStoppedHistory = viewerRole === 'ADMIN' || viewerRole === 'ACCOUNTANT';
  const isHouseholdInactive = householdStatus === 'INACTIVE';
  const canRegister = isAdmin && !isHouseholdInactive;

  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  // Banner feedback for mutations & reconciliation
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Register dialog state
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerType, setRegisterType] = useState<VehicleType>('CAR');
  const [rawPlate, setRawPlate] = useState('');
  const [registerFormError, setRegisterFormError] = useState('');

  // Stop confirmation dialog state
  const [stopTarget, setStopTarget] = useState<VehicleDto | null>(null);
  const [stopDialogError, setStopDialogError] = useState('');

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const generationRef = useRef(0);
  const contextKeyRef = useRef(`${viewerRole}:${actor}:${householdId}`);
  const failureRef = useRef(onCallFailure);
  failureRef.current = onCallFailure;

  const currentContextKey = `${viewerRole}:${actor}:${householdId}`;
  contextKeyRef.current = currentContextKey;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadVehicles = useCallback(async () => {
    const gen = ++generationRef.current;
    const expectedKey = `${viewerRole}:${actor}:${householdId}`;
    setLoading(true);
    setLoadError('');
    try {
      const data = isResident
        ? await fetchResidentVehicles()
        : await fetchHouseholdVehicles(householdId);
      if (!mountedRef.current || generationRef.current !== gen || contextKeyRef.current !== expectedKey) {
        return;
      }
      setVehicles(data);
    } catch (err) {
      if (!mountedRef.current || generationRef.current !== gen || contextKeyRef.current !== expectedKey) {
        return;
      }
      setVehicles([]);
      setLoadError(failureRef.current(err));
    } finally {
      if (mountedRef.current && generationRef.current === gen && contextKeyRef.current === expectedKey) {
        setLoading(false);
      }
    }
  }, [actor, householdId, isResident, viewerRole]);

  // Reset all household/actor-scoped state whenever identity changes to prevent cross-household leakage
  useEffect(() => {
    setVehicles([]);
    setLoadError('');
    setStatusMessage('');
    setErrorMessage('');
    setHistoryOpen(false);
    setRegisterOpen(false);
    setRawPlate('');
    setRegisterFormError('');
    setStopTarget(null);
    setStopDialogError('');
    void loadVehicles();
  }, [loadVehicles]);

  const activeVehicles = vehicles.filter((v) => v.status === 'ACTIVE');
  const stoppedVehicles = canShowStoppedHistory
    ? vehicles.filter((v) => v.status === 'INACTIVE')
    : [];

  const activeCars = activeVehicles.filter((v) => v.vehicleType === 'CAR');
  const activeBikes = activeVehicles.filter((v) => v.vehicleType === 'MOTORBIKE');

  const householdContextLabel =
    householdCode && apartmentCode
      ? `Hộ ${householdCode} · Căn ${apartmentCode}`
      : householdCode
        ? `Hộ ${householdCode}`
        : `Hộ #${householdId}`;

  const plateCheck = normalizeVehiclePlate(rawPlate);

  function openRegisterDialog(type: VehicleType) {
    if (!canRegister || busyRef.current) return;
    setRegisterType(type);
    setRawPlate('');
    setRegisterFormError('');
    setErrorMessage('');
    setStatusMessage('');
    setRegisterOpen(true);
  }

  async function handleRegisterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRegister || busyRef.current || !actor) return;

    const currentCount = registerType === 'CAR' ? activeCars.length : activeBikes.length;
    const limit = VEHICLE_LIMITS[registerType];
    if (currentCount >= limit) {
      setRegisterFormError(
        `Hộ đã đạt giới hạn ${limit} ${VEHICLE_TYPE_LABELS[registerType].toLowerCase()} đang hoạt động.`,
      );
      return;
    }

    const parsed = normalizeVehiclePlate(rawPlate);
    if (!parsed.normalized) {
      setRegisterFormError(parsed.error ?? 'Biển số xe không hợp lệ.');
      return;
    }

    const expectedKey = contextKeyRef.current;
    busyRef.current = true;
    setBusy(true);
    setRegisterFormError('');
    setErrorMessage('');
    setStatusMessage('');

    try {
      await createHouseholdVehicle(
        householdId,
        { vehicleType: registerType, plate: rawPlate },
        actor,
      );
      if (!mountedRef.current || contextKeyRef.current !== expectedKey) return;
      setRegisterOpen(false);
      setRawPlate('');
      setStatusMessage('Đã đăng ký phương tiện. Danh sách đã được cập nhật.');
      await loadVehicles();
    } catch (err) {
      if (!mountedRef.current || contextKeyRef.current !== expectedKey) return;
      if (err instanceof VehicleActorChangedError) {
        setRegisterOpen(false);
        setErrorMessage(err.message);
        return;
      }
      if (isAmbiguousVehicleOutcome(err)) {
        // Vehicle endpoints do not have an Idempotency-Key contract:
        // never blindly retry; reconcile authoritative server state first.
        setRegisterOpen(false);
        setErrorMessage(
          'Chưa xác định được kết quả đăng ký do lỗi kết nối hoặc máy chủ. Hệ thống đã tải lại danh sách thực tế; kiểm tra trước khi đăng ký lại.',
        );
        await loadVehicles();
        return;
      }
      const code = err instanceof ApiHttpError ? err.problem.code : undefined;
      if (code === 'VEHICLE_LIMIT_EXCEEDED' || code === 'HOUSEHOLD_INACTIVE') {
        setRegisterFormError(messageForError(err));
        await loadVehicles();
      } else if (code === 'VEHICLE_PLATE_EXISTS') {
        // Never treat duplicate plate as proof of prior success or reveal owning household.
        setRegisterFormError(messageForError(err));
      } else if (err instanceof ApiHttpError && (err.problem.status === 401 || err.problem.status === 403)) {
        setRegisterOpen(false);
        setErrorMessage(failureRef.current(err));
      } else {
        setRegisterFormError(messageForError(err));
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  }

  async function handleConfirmStop() {
    if (!isAdmin || !stopTarget || busyRef.current || !actor) return;
    const expectedKey = contextKeyRef.current;
    const targetId = stopTarget.id;

    busyRef.current = true;
    setBusy(true);
    setStopDialogError('');
    setErrorMessage('');
    setStatusMessage('');

    try {
      await stopVehicleApi(targetId, actor);
      if (!mountedRef.current || contextKeyRef.current !== expectedKey) return;
      setStopTarget(null);
      setStatusMessage('Đã ngừng hoạt động phương tiện. Danh sách đã được cập nhật.');
      await loadVehicles();
    } catch (err) {
      if (!mountedRef.current || contextKeyRef.current !== expectedKey) return;
      if (err instanceof VehicleActorChangedError) {
        setStopTarget(null);
        setErrorMessage(err.message);
        return;
      }
      const code = err instanceof ApiHttpError ? err.problem.code : undefined;
      if (code === 'VEHICLE_ALREADY_STOPPED') {
        setStopTarget(null);
        setStatusMessage('Phương tiện này đã ngừng hoạt động trước đó. Danh sách đã được cập nhật.');
        await loadVehicles();
        return;
      }
      if (isAmbiguousVehicleOutcome(err)) {
        setStopTarget(null);
        setErrorMessage(
          'Chưa xác định được kết quả ngừng phương tiện do lỗi kết nối hoặc máy chủ. Hệ thống đã tải lại danh sách thực tế để đối chiếu.',
        );
        await loadVehicles();
        return;
      }
      if (err instanceof ApiHttpError && (err.problem.status === 401 || err.problem.status === 403)) {
        setStopTarget(null);
        setErrorMessage(failureRef.current(err));
        return;
      }
      setStopDialogError(messageForError(err));
      await loadVehicles();
    } finally {
      busyRef.current = false;
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  }

  function renderVehicleGroup(type: VehicleType, list: VehicleDto[]) {
    const limit = VEHICLE_LIMITS[type];
    const remaining = Math.max(0, limit - list.length);
    const label = VEHICLE_TYPE_LABELS[type];
    const iconName = type === 'CAR' ? 'car' : 'bike';

    return (
      <section
        className="v260-vehicle-group"
        aria-labelledby={`v260-group-${type.toLowerCase()}-${householdId}`}
      >
        <div className="v260-vehicle-group-head">
          <h3 id={`v260-group-${type.toLowerCase()}-${householdId}`}>{label}</h3>
          <span>
            {list.length} / {limit} xe đang hoạt động
          </span>
        </div>

        {list.length === 0 && !canRegister ? (
          <p className="v260-vehicle-empty-group">
            Không có {label.toLowerCase()} đang hoạt động.
          </p>
        ) : (
          <div className="v260-vehicle-grid">
            {list.map((v) => (
              <article key={v.id} className="v260-vehicle-card">
                <div className="v260-vehicle-top">
                  <span className="v260-vehicle-type">
                    <Icon name={iconName} size={16} />
                    {label}
                  </span>
                  <StatusBadge tone="paid" label="Đang hoạt động" />
                </div>

                <div className="v260-vehicle-plate">{v.plate}</div>

                <div className="v260-vehicle-bottom">
                  <span>Đăng ký {formatDateOnlyVn(v.createdAt)}</span>
                  {isAdmin ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => {
                        setStopDialogError('');
                        setStopTarget(v);
                      }}
                    >
                      Ngừng xe
                    </button>
                  ) : null}
                </div>
              </article>
            ))}

            {canRegister
              ? Array.from({ length: remaining }, (_, idx) => (
                  <button
                    key={`slot-${type}-${idx}`}
                    type="button"
                    className="v260-vehicle-slot"
                    disabled={busy}
                    onClick={() => openRegisterDialog(type)}
                  >
                    <Icon name="plus" size={18} />
                    <span className="v260-vehicle-slot-title">
                      Thêm {label.toLowerCase()}
                    </span>
                    <span className="v260-vehicle-slot-sub">
                      Còn trống hạn mức đăng ký
                    </span>
                  </button>
                ))
              : null}
          </div>
        )}
      </section>
    );
  }

  const registerLimit = VEHICLE_LIMITS[registerType];
  const registerActiveCount = registerType === 'CAR' ? activeCars.length : activeBikes.length;
  const registerRemaining = Math.max(0, registerLimit - registerActiveCount);

  return (
    <div className="v260-vehicles">
      <div className="v260-house-summary">
        <div className="v260-house-summary-meta">
          {householdStatus ? (
            <StatusBadge
              tone={householdStatus === 'ACTIVE' ? 'paid' : 'neutral'}
              label={
                householdStatus === 'ACTIVE'
                  ? 'Hộ đang hoạt động'
                  : 'Hộ ngừng hoạt động'
              }
            />
          ) : null}
          <span className="v260-house-summary-counts">
            Ô tô: {activeCars.length}/{VEHICLE_LIMITS.CAR} · Xe máy: {activeBikes.length}/
            {VEHICLE_LIMITS.MOTORBIKE}
            {viewerRole === 'ACCOUNTANT' ? ' · Chỉ xem' : ''}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ minWidth: '44px', minHeight: '44px' }}
            disabled={loading || busy}
            onClick={() => void loadVehicles()}
          >
            <Icon name="refresh" size={15} />
            Tải lại
          </button>
          {headerAction}
        </div>
      </div>

      {isAdmin && isHouseholdInactive ? (
        <div className="notice-box notice-info" role="note">
          Hộ đã ngừng hoạt động nên không thể đăng ký thêm phương tiện mới. Bạn vẫn có thể ngừng các
          phương tiện đang hoạt động của hộ này.
        </div>
      ) : null}

      {statusMessage ? (
        <div className="notice-box" role="status">
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="notice-box notice-danger" role="alert">
          {errorMessage}
        </div>
      ) : null}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : loadError ? (
        <ErrorRetryPanel message={loadError} onRetry={() => void loadVehicles()} />
      ) : isResident && activeVehicles.length === 0 ? (
        <div className="surface-box">
          <div className="state-panel" role="status">
            <Icon name="car" size={32} />
            <h3>Hộ của bạn chưa có phương tiện đăng ký.</h3>
            <p>
              Liên hệ Ban quản trị chung cư để đăng ký hoặc cập nhật danh sách phương tiện của hộ.
            </p>
          </div>
        </div>
      ) : (
        <>
          {renderVehicleGroup('CAR', activeCars)}
          {renderVehicleGroup('MOTORBIKE', activeBikes)}

          <p className="v260-vehicle-footnote">
            Giới hạn đăng ký: 2 ô tô và 3 xe máy đang hoạt động mỗi hộ. Đây không phải sơ đồ chỗ đỗ
            xe.
          </p>

          {canShowStoppedHistory ? (
            <div>
              <button
                type="button"
                className="v260-history-toggle"
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen((prev) => !prev)}
              >
                <Icon name="archive" size={16} />
                Xe đã ngừng ({stoppedVehicles.length})
              </button>

              {historyOpen ? (
                <div className="v260-history-list" role="region" aria-label="Danh sách xe đã ngừng">
                  {stoppedVehicles.length === 0 ? (
                    <p className="surface-box-pad" style={{ margin: 0, color: 'var(--ink-muted)' }}>
                      Chưa có phương tiện đã ngừng hoạt động.
                    </p>
                  ) : (
                    stoppedVehicles.map((v) => (
                      <div key={v.id} className="v260-history-row">
                        <span className="v260-history-plate">{v.plate}</span>
                        <span>{VEHICLE_TYPE_LABELS[v.vehicleType]}</span>
                        <span className="v260-history-dates">
                          Đăng ký {formatInstantVn(v.createdAt)} · Ngừng{' '}
                          {v.stoppedAt ? formatInstantVn(v.stoppedAt) : '—'}
                        </span>
                        <StatusBadge tone="neutral" label="Đã ngừng" />
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      {isAdmin ? (
        <>
          <FormDialog
            open={registerOpen}
            title={`Đăng ký ${VEHICLE_TYPE_LABELS[registerType].toLowerCase()}`}
            description={`${householdContextLabel} · Hạn mức còn lại: ${registerRemaining}/${registerLimit} xe.`}
            submitLabel="Đăng ký phương tiện"
            busy={busy}
            onCancel={() => {
              if (!busy) setRegisterOpen(false);
            }}
            onSubmit={handleRegisterSubmit}
          >
            {registerFormError ? (
              <p className="notice-box notice-danger" role="alert">
                {registerFormError}
              </p>
            ) : null}

            <label className="form-field">
              <span className="field-label">Loại phương tiện</span>
              <select
                className="input"
                value={registerType}
                disabled={busy}
                onChange={(e) => {
                  setRegisterType(e.target.value as VehicleType);
                  setRegisterFormError('');
                }}
              >
                <option value="CAR" disabled={activeCars.length >= VEHICLE_LIMITS.CAR}>
                  Ô tô ({activeCars.length}/{VEHICLE_LIMITS.CAR})
                </option>
                <option value="MOTORBIKE" disabled={activeBikes.length >= VEHICLE_LIMITS.MOTORBIKE}>
                  Xe máy ({activeBikes.length}/{VEHICLE_LIMITS.MOTORBIKE})
                </option>
              </select>
            </label>

            <label className="form-field">
              <span className="field-label">Biển số xe</span>
              <input
                className="input"
                type="text"
                autoComplete="off"
                placeholder="Ví dụ: 29A-123.45 hoặc 29MĐ1 123.45"
                maxLength={40}
                value={rawPlate}
                disabled={busy}
                onChange={(e) => {
                  setRawPlate(e.target.value);
                  setRegisterFormError('');
                }}
              />
              <span className="field-hint">
                Hệ thống tự bỏ khoảng trắng, dấu chấm, gạch nối và giữ nguyên chữ Đ/đ (4–15 ký tự
                sau chuẩn hóa).
              </span>
            </label>

            {rawPlate.length > 0 ? (
              <div className="v260-plate-preview" aria-live="polite">
                <span>Biển số sau chuẩn hóa</span>
                {plateCheck.normalized ? (
                  <strong>{plateCheck.normalized}</strong>
                ) : (
                  <span style={{ color: 'var(--status-danger)' }}>Chưa hợp lệ</span>
                )}
              </div>
            ) : null}
          </FormDialog>

          <ConfirmDialog
            open={stopTarget !== null}
            title="Ngừng phương tiện này?"
            consequence="Phương tiện sẽ chuyển sang trạng thái đã ngừng và không thể kích hoạt lại bản ghi này. Biển số có thể được đăng ký lại dưới dạng bản ghi mới nếu cần."
            confirmLabel="Ngừng xe"
            confirmTone="danger"
            busy={busy}
            onCancel={() => {
              if (!busy) {
                setStopTarget(null);
                setStopDialogError('');
              }
            }}
            onConfirm={() => void handleConfirmStop()}
          >
            {stopTarget ? (
              <dl className="detail-dl" style={{ marginTop: '8px' }}>
                <div>
                  <dt>Hộ gia đình</dt>
                  <dd>{householdContextLabel}</dd>
                </div>
                <div>
                  <dt>Loại xe</dt>
                  <dd>{VEHICLE_TYPE_LABELS[stopTarget.vehicleType]}</dd>
                </div>
                <div>
                  <dt>Biển số</dt>
                  <dd className="tabular">
                    <strong>{stopTarget.plate}</strong>
                  </dd>
                </div>
              </dl>
            ) : null}
            {stopDialogError ? (
              <p className="field-error" role="alert">
                {stopDialogError}
              </p>
            ) : null}
          </ConfirmDialog>
        </>
      ) : null}
    </div>
  );
}
