import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiHttpError, fetchAccountPage } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  buildNotificationSendCommand,
  clearOtherAdminPendingNotificationSends,
  clearPendingNotificationSend,
  countUnicodeCodePoints,
  getPendingNotificationSend,
  isUnknownNotificationOutcome,
  NotificationActorChangedError,
  savePendingNotificationSend,
  sendNotificationCommand,
  stripJavaWhitespace,
  validateNotificationDraft,
  type NotificationTargetType,
  type PendingNotificationSendCommand,
} from '../../api/notifications';
import { fetchHouseholds } from '../../api/residency';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { formatInstantVn } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import type { Household } from '../../types/domain';
import { useLeaveGuard } from '../s08/useLeaveGuard';
import './notifications.css';

interface EligibleResidentAccount {
  id: number;
  username: string;
  fullName: string;
  householdId: number | null;
}

export function NotificationComposerPage(): React.ReactElement {
  const navigate = useNavigate();
  const { user, households: contextHouseholds, handleCallFailure } = useAppState();
  const actor = user?.username ?? '';
  const actorRef = useRef(actor);
  actorRef.current = actor;

  useEffect(() => {
    clearOtherAdminPendingNotificationSends(actor || null);
  }, [actor]);

  const initialPending = useMemo(() => getPendingNotificationSend(actor), [actor]);

  const [pendingCommand, setPendingCommand] = useState<PendingNotificationSendCommand | null>(
    initialPending,
  );
  const [targetType, setTargetType] = useState<NotificationTargetType>(
    initialPending?.payload.targetType ?? 'ALL',
  );
  const [householdId, setHouseholdId] = useState<number | null>(
    initialPending?.payload.householdId ?? null,
  );
  const [userId, setUserId] = useState<number | null>(initialPending?.payload.userId ?? null);
  const [title, setTitle] = useState<string>(initialPending?.payload.title ?? '');
  const [body, setBody] = useState<string>(initialPending?.payload.body ?? '');
  const [urgent, setUrgent] = useState<boolean>(initialPending?.payload.urgent ?? false);
  const [searchTarget, setSearchTarget] = useState<string>('');

  const [formError, setFormError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  // Eligible recipient sources
  const [households, setHouseholds] = useState<Household[]>(contextHouseholds);
  const householdsAttemptedActor = useRef('');
  const [householdsLoading, setHouseholdsLoading] = useState(false);
  const [householdsError, setHouseholdsError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<EligibleResidentAccount[]>([]);
  const [accountsLoadedActor, setAccountsLoadedActor] = useState<string>('');
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const suppressLeaveRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (contextHouseholds.length > 0) {
      setHouseholds(contextHouseholds);
    }
  }, [contextHouseholds]);

  const loadHouseholdsFresh = useCallback(async () => {
    const expectedActor = actorRef.current;
    if (!expectedActor) return;
    householdsAttemptedActor.current = expectedActor;
    setHouseholdsLoading(true);
    setHouseholdsError(null);
    try {
      const list = await fetchHouseholds();
      if (!isMountedRef.current || actorRef.current !== expectedActor) return;
      setHouseholds(list);
    } catch (err) {
      if (!isMountedRef.current || actorRef.current !== expectedActor) return;
      setHouseholdsError(handleCallFailure(err));
    } finally {
      if (isMountedRef.current && actorRef.current === expectedActor) {
        setHouseholdsLoading(false);
      }
    }
  }, [handleCallFailure]);

  const loadAccountsFresh = useCallback(
    async (signal?: AbortSignal) => {
      const expectedActor = actorRef.current;
      if (!expectedActor) return;
      setAccountsLoading(true);
      setAccountsError(null);
      try {
        const eligible: EligibleResidentAccount[] = [];
        let page = 0;
        let totalPages = 1;
        while (page < totalPages) {
          const res = await fetchAccountPage(page, signal);
          if (!isMountedRef.current || actorRef.current !== expectedActor) return;
          for (const item of res.content) {
            // Match CurrentAccountService.refresh() + NotificationWriter.validateTarget():
            // Eligible ACCOUNT targets are ACTIVE accounts with RESIDENT role (temporary lock does not disqualify).
            if (item.role === 'RESIDENT' && item.status === 'ACTIVE') {
              eligible.push({
                id: item.id,
                username: item.username,
                fullName: item.fullName,
                householdId: item.householdId,
              });
            }
          }
          totalPages = res.totalPages;
          page += 1;
        }
        if (isMountedRef.current && actorRef.current === expectedActor) {
          setAccounts(eligible);
          setAccountsLoadedActor(expectedActor);
        }
      } catch (err) {
        if (signal?.aborted || !isMountedRef.current || actorRef.current !== expectedActor) return;
        setAccountsError(handleCallFailure(err));
      } finally {
        if (!signal?.aborted && isMountedRef.current && actorRef.current === expectedActor) {
          setAccountsLoading(false);
        }
      }
    },
    [handleCallFailure],
  );

  useEffect(() => {
    if (targetType !== 'HOUSEHOLD' || households.length > 0 || householdsAttemptedActor.current === actor) return;
    void loadHouseholdsFresh();
  }, [targetType, households.length, actor, loadHouseholdsFresh]);

  useEffect(() => {
    if (targetType !== 'ACCOUNT' || accountsLoadedActor === actor) return;
    const controller = new AbortController();
    void loadAccountsFresh(controller.signal);
    return () => controller.abort();
  }, [targetType, accountsLoadedActor, actor, loadAccountsFresh]);

  const householdById = useMemo(() => {
    const map = new Map<number, Household>();
    for (const h of households) {
      map.set(h.id, h);
    }
    return map;
  }, [households]);

  const activeHouseholds = useMemo(
    () => households.filter((h) => h.status === 'ACTIVE'),
    [households],
  );

  const filteredHouseholds = useMemo(() => {
    const q = searchTarget.trim().toLowerCase();
    if (!q) return activeHouseholds;
    return activeHouseholds.filter((h) =>
      `${h.householdCode} ${h.apartmentCode}`.toLowerCase().includes(q),
    );
  }, [activeHouseholds, searchTarget]);

  const filteredAccounts = useMemo(() => {
    const q = searchTarget.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((acc) => {
      const hh = acc.householdId != null ? householdById.get(acc.householdId) : undefined;
      const context = hh ? `${hh.householdCode} ${hh.apartmentCode}` : '';
      return `${acc.username} ${acc.fullName} ${context}`.toLowerCase().includes(q);
    });
  }, [accounts, householdById, searchTarget]);

  const selectedTargetSummary = useMemo((): string => {
    if (pendingCommand) return pendingCommand.targetSummary;
    if (targetType === 'ALL') return 'Tất cả cư dân';
    if (targetType === 'HOUSEHOLD') {
      if (householdId == null) return 'Chưa chọn hộ gia đình';
      const hh = householdById.get(householdId);
      return hh ? `${hh.householdCode} · Căn ${hh.apartmentCode}` : `Hộ #${householdId}`;
    }
    if (userId == null) return 'Chưa chọn tài khoản cư dân';
    const acc = accounts.find((a) => a.id === userId);
    if (!acc) return `Tài khoản #${userId}`;
    const hh = acc.householdId != null ? householdById.get(acc.householdId) : undefined;
    return hh
      ? `${acc.username} · ${acc.fullName} (${hh.householdCode} · Căn ${hh.apartmentCode})`
      : `${acc.username} · ${acc.fullName}`;
  }, [accounts, householdById, householdId, pendingCommand, targetType, userId]);

  const isLocked = pendingCommand !== null;
  const trimmedTitle = stripJavaWhitespace(title);
  const trimmedBody = stripJavaWhitespace(body);
  const titleCodePoints = countUnicodeCodePoints(trimmedTitle);
  const bodyCodePoints = countUnicodeCodePoints(trimmedBody);

  const hasUnsavedDraft =
    !suppressLeaveRef.current &&
    (isLocked || titleCodePoints > 0 || bodyCodePoints > 0);
  const leaveGuard = useLeaveGuard(hasUnsavedDraft);

  const handleChangeTargetType = (next: NotificationTargetType) => {
    if (isLocked || busy) return;
    setTargetType(next);
    setHouseholdId(null);
    setUserId(null);
    setSearchTarget('');
    setFormError(null);
    setSubmitError(null);
  };

  const handleReviewSend = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (isLocked || busyRef.current) return;
    setFormError(null);
    setSubmitError(null);

    const check = validateNotificationDraft({
      title,
      body,
      urgent,
      targetType,
      householdId,
      userId,
    });
    if (!check.ok) {
      setFormError(check.error);
      return;
    }
    setConfirmOpen(true);
  };

  const executeSend = async (retryExisting: boolean) => {
    if (busyRef.current || !actor) return;
    const actorAtStart = actorRef.current;

    let command: PendingNotificationSendCommand;
    if (retryExisting) {
      if (!pendingCommand) return;
      command = pendingCommand;
    } else {
      const check = validateNotificationDraft({
        title,
        body,
        urgent,
        targetType,
        householdId,
        userId,
      });
      if (!check.ok) {
        setConfirmOpen(false);
        setFormError(check.error);
        return;
      }
      command = buildNotificationSendCommand({
        actor: actorAtStart,
        payload: check.normalized,
        targetSummary: selectedTargetSummary,
      });
      savePendingNotificationSend(command);
      setPendingCommand(command);
    }

    setConfirmOpen(false);
    setFormError(null);
    setSubmitError(null);
    busyRef.current = true;
    setBusy(true);

    try {
      const createdOrReplayed = await sendNotificationCommand(command, actorAtStart);
      clearPendingNotificationSend(actorAtStart);
      if (!isMountedRef.current || actorRef.current !== actorAtStart) return;
      setPendingCommand(null);
      suppressLeaveRef.current = true;
      const statusText =
        createdOrReplayed.status === 'REVOKED'
          ? `Đã đối soát thông báo #${createdOrReplayed.id} (hiện ở trạng thái Đã thu hồi).`
          : `Đã gửi thông báo #${createdOrReplayed.id}.`;
      navigate('/admin/notifications', {
        replace: true,
        state: {
          highlightId: createdOrReplayed.id,
          sentNotice: statusText,
        },
      });
    } catch (err) {
      if (!isMountedRef.current || actorRef.current !== actorAtStart) {
        if (!isUnknownNotificationOutcome(err)) {
          clearPendingNotificationSend(actorAtStart);
        }
        return;
      }

      if (err instanceof NotificationActorChangedError) {
        if (!retryExisting) {
          clearPendingNotificationSend(actorAtStart);
          setPendingCommand(null);
        }
        setSubmitError(
          'Tài khoản quản trị đang đăng nhập đã thay đổi. Không thực hiện gửi cho phiên khác.',
        );
        return;
      }

      if (isUnknownNotificationOutcome(err)) {
        savePendingNotificationSend(command);
        setPendingCommand(command);
        if (err instanceof ApiHttpError && err.problem.status === 401) {
          handleCallFailure(err);
        }
        setSubmitError(
          'Chưa xác định được kết quả gửi. Thử lại để kiểm tra mà không tạo thông báo trùng.',
        );
        return;
      }

      // Definitive 4xx error: safe to release frozen command so admin can correct or reconcile.
      clearPendingNotificationSend(actorAtStart);
      setPendingCommand(null);

      if (err instanceof ApiHttpError) {
        const code = err.problem.code;
        if (code === 'PASSWORD_CHANGE_REQUIRED') {
          suppressLeaveRef.current = true;
          navigate('/profile?tab=password');
          return;
        }
        if (code === 'IDEMPOTENCY_CONFLICT') {
          setSubmitError(
            'Mã định danh gửi tin bị xung đột nội dung trên máy chủ. Hãy kiểm tra danh sách Thông báo đã gửi để đối soát trước khi gửi lại.',
          );
          return;
        }
        if (code === 'HOUSEHOLD_INACTIVE' || code === 'HOUSEHOLD_NOT_FOUND') {
          setHouseholdId(null);
          void loadHouseholdsFresh();
          setSubmitError(`${messageForError(err)} Vui lòng chọn lại hộ gia đình đang hoạt động.`);
          return;
        }
        if (code === 'ACCOUNT_NOT_ELIGIBLE' || code === 'ACCOUNT_NOT_FOUND') {
          setUserId(null);
          setAccountsLoadedActor('');
          void loadAccountsFresh();
          setSubmitError(`${messageForError(err)} Vui lòng chọn lại tài khoản cư dân hợp lệ.`);
          return;
        }
      }

      setSubmitError(handleCallFailure(err));
    } finally {
      busyRef.current = false;
      if (isMountedRef.current) {
        setBusy(false);
      }
    }
  };

  const previewTime = useMemo(() => formatInstantVn(new Date().toISOString()), []);

  return (
    <div>
      <button
        type="button"
        className="v260-back-btn"
        onClick={() => leaveGuard.guard(() => navigate('/admin/notifications'))}
      >
        <Icon name="arrow-left" size={16} />
        Quay lại danh sách thông báo
      </button>

      <ScreenHeader
        screenCode="V2-30"
        title="Soạn thông báo"
        description="Chọn phạm vi nhận và kiểm tra bản xem trước trước khi gửi."
        contract="api-live"
      />

      {isLocked ? (
        <section
          className="notice-box notice-warn v223-pending-banner"
          role="alert"
          aria-label="Chưa xác định được kết quả gửi"
        >
          <h2>Chưa xác định được kết quả gửi</h2>
          <p>
            Chưa xác định được kết quả gửi. Thử lại để kiểm tra mà không tạo thông báo trùng.
          </p>
          <p className="v223-muted">
            Nội dung và mã thao tác đang được khóa cố định để đảm bảo gửi lại an toàn cho cùng quản trị viên.
          </p>
        </section>
      ) : null}

      {submitError && !isLocked ? (
        <div className="notice-box notice-danger" role="alert" style={{ marginBottom: '16px' }}>
          {submitError}
        </div>
      ) : null}

      <div className="v260-composer">
        <section className="surface-box" aria-label="Biểu mẫu soạn thông báo">
          <div className="v260-composer-pad">
            <form id="v260-compose-form" onSubmit={handleReviewSend} noValidate>
              <fieldset
                disabled={isLocked || busy}
                style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
              >
                <div className="v260-field">
                  <span className="v260-field-label" id="v260-scope-heading">
                    Người nhận
                  </span>
                  <div
                    className="v260-scope-options"
                    role="radiogroup"
                    aria-labelledby="v260-scope-heading"
                  >
                    {(
                      [
                        ['ALL', 'Tất cả cư dân'],
                        ['HOUSEHOLD', 'Một hộ gia đình'],
                        ['ACCOUNT', 'Một tài khoản cư dân'],
                      ] as const
                    ).map(([val, label]) => (
                      <label key={val}>
                        <input
                          type="radio"
                          name="targetType"
                          value={val}
                          checked={targetType === val}
                          onChange={() => handleChangeTargetType(val)}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>

                  {targetType !== 'ALL' ? (
                    <div className="v260-picker">
                      <label htmlFor="v260-target-search">
                        {targetType === 'HOUSEHOLD'
                          ? 'Tìm hộ gia đình đang hoạt động'
                          : 'Tìm tài khoản cư dân đang hoạt động'}
                      </label>
                      <input
                        id="v260-target-search"
                        type="search"
                        className="input"
                        placeholder={
                          targetType === 'HOUSEHOLD'
                            ? 'Nhập mã hộ hoặc mã căn hộ...'
                            : 'Nhập tên đăng nhập, họ tên hoặc mã hộ...'
                        }
                        value={searchTarget}
                        onChange={(e) => setSearchTarget(e.target.value)}
                      />

                      {targetType === 'HOUSEHOLD' ? (
                        householdsLoading ? (
                          <div className="surface-box-pad v223-muted">Đang tải danh sách hộ...</div>
                        ) : householdsError ? (
                          <div className="v260-notice v260-notice-danger" role="alert">
                            <Icon name="alert" size={17} />
                            <div>
                              <strong>Không tải được danh sách hộ</strong>
                              <p>{householdsError}</p>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ marginTop: '8px' }}
                                onClick={() => void loadHouseholdsFresh()}
                              >
                                Thử lại
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            className="v260-picker-results"
                            role="group"
                            aria-label="Danh sách hộ đủ điều kiện"
                          >
                            {filteredHouseholds.length === 0 ? (
                              <div className="surface-box-pad v223-muted">
                                Không có hộ đang hoạt động phù hợp.
                              </div>
                            ) : (
                              filteredHouseholds.map((h) => {
                                const selected = householdId === h.id;
                                return (
                                  <button
                                    key={h.id}
                                    type="button"
                                    className="v260-picker-option"
                                    aria-pressed={selected}
                                    onClick={() => {
                                      setHouseholdId(h.id);
                                      setFormError(null);
                                    }}
                                  >
                                    <span>
                                      {h.householdCode} · Căn {h.apartmentCode}
                                      <small>Hộ đang hoạt động</small>
                                    </span>
                                    {selected ? <Icon name="check" size={16} /> : null}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )
                      ) : accountsLoading ? (
                        <div className="surface-box-pad v223-muted">
                          Đang tải danh sách tài khoản cư dân...
                        </div>
                      ) : accountsError ? (
                        <div className="v260-notice v260-notice-danger" role="alert">
                          <Icon name="alert" size={17} />
                          <div>
                            <strong>Không tải được danh sách tài khoản</strong>
                            <p>{accountsError}</p>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ marginTop: '8px' }}
                              onClick={() => void loadAccountsFresh()}
                            >
                              Thử lại
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className="v260-picker-results"
                          role="group"
                          aria-label="Danh sách tài khoản cư dân đủ điều kiện"
                        >
                          {filteredAccounts.length === 0 ? (
                            <div className="surface-box-pad v223-muted">
                              Không có tài khoản cư dân đang hoạt động phù hợp.
                            </div>
                          ) : (
                            filteredAccounts.map((acc) => {
                              const selected = userId === acc.id;
                              const hh =
                                acc.householdId != null
                                  ? householdById.get(acc.householdId)
                                  : undefined;
                              return (
                                <button
                                  key={acc.id}
                                  type="button"
                                  className="v260-picker-option"
                                  aria-pressed={selected}
                                  onClick={() => {
                                    setUserId(acc.id);
                                    setFormError(null);
                                  }}
                                >
                                  <span>
                                    {acc.username} · {acc.fullName}
                                    <small>
                                      {hh
                                        ? `${hh.householdCode} · Căn ${hh.apartmentCode}`
                                        : acc.householdId != null
                                          ? `Hộ #${acc.householdId}`
                                          : 'Tài khoản cư dân'}
                                    </small>
                                  </span>
                                  {selected ? <Icon name="check" size={16} /> : null}
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}

                      <small className="v223-muted">
                        {(targetType === 'HOUSEHOLD' && householdId != null) ||
                        (targetType === 'ACCOUNT' && userId != null)
                          ? `Đã chọn: ${selectedTargetSummary}`
                          : 'Chọn đúng một đối tượng nhận trong danh sách trên.'}
                      </small>
                    </div>
                  ) : (
                    <small className="v223-muted">
                      Thông báo chung hiển thị cho cư dân theo phạm vi xem tại thời điểm mở ứng dụng.
                    </small>
                  )}
                </div>

                <div className="v260-rule" />

                <div className="v260-field">
                  <div className="v260-labelrow">
                    <label htmlFor="v260-title-input">Tiêu đề</label>
                    <small
                      className={titleCodePoints > 200 ? 'danger-text' : undefined}
                      aria-live="polite"
                    >
                      {titleCodePoints}/200
                    </small>
                  </div>
                  <input
                    id="v260-title-input"
                    type="text"
                    className="input"
                    placeholder="Nhập tiêu đề thông báo"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (formError) setFormError(null);
                    }}
                  />
                </div>

                <div className="v260-field">
                  <div className="v260-labelrow">
                    <label htmlFor="v260-body-input">Nội dung</label>
                    <small
                      className={bodyCodePoints > 2000 ? 'danger-text' : undefined}
                      aria-live="polite"
                    >
                      {bodyCodePoints.toLocaleString('vi-VN')}/2.000
                    </small>
                  </div>
                  <textarea
                    id="v260-body-input"
                    className="textarea"
                    rows={6}
                    placeholder="Viết nội dung thông báo..."
                    value={body}
                    onChange={(e) => {
                      setBody(e.target.value);
                      if (formError) setFormError(null);
                    }}
                  />
                  <small className="v223-muted">
                    Văn bản thuần · Giữ xuống dòng · Tối đa 2.000 ký tự Unicode.
                  </small>
                </div>

                <label className="v260-urgent-check">
                  <input
                    type="checkbox"
                    checked={urgent}
                    onChange={(e) => setUrgent(e.target.checked)}
                  />
                  <span>Đánh dấu thông báo khẩn</span>
                </label>
                <small className="v223-muted">
                  Thông báo khẩn được làm nổi bật, không thay đổi thứ tự hiển thị theo thời gian.
                </small>
              </fieldset>

              {formError ? (
                <p className="v260-form-error" role="alert">
                  {formError}
                </p>
              ) : null}
            </form>
          </div>

          <div className="v260-panel-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => leaveGuard.guard(() => navigate('/admin/notifications'))}
            >
              Hủy
            </button>
            {isLocked ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void executeSend(true)}
              >
                <Icon name="refresh" size={16} />
                {busy ? 'Đang kiểm tra...' : 'Thử gửi lại'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => handleReviewSend()}
              >
                <Icon name="send" size={16} />
                Kiểm tra và gửi
              </button>
            )}
          </div>
        </section>

        <aside className="v260-preview-area" aria-label="Bản xem trước giao diện cư dân">
          <div className="v260-preview-label">
            <strong>Bản xem trước</strong>
            <small>360px · Cư dân</small>
          </div>

          <div className="v260-phone-preview">
            <div className="v260-preview-top">
              <span className="v260-row">
                <Icon name="menu" size={16} />
                <strong>BlueMoon</strong>
              </span>
              <Icon name="bell" size={16} />
            </div>

            <div className="v260-preview-content">
              <h2>Thông báo</h2>
              <div className={`v260-preview-letter${urgent ? ' urgent' : ''}`}>
                {urgent ? <span className="v260-urgent-text">Khẩn</span> : null}
                <h3>{trimmedTitle || 'Tiêu đề thông báo'}</h3>
                <small className="tabular">{previewTime}</small>
                <div className="v260-letter-body">
                  {trimmedBody || 'Nội dung sẽ xuất hiện tại đây.'}
                </div>
              </div>
            </div>

            <div className="v260-preview-foot" aria-hidden="true">
              <span>
                <Icon name="receipt" size={16} />
                Hóa đơn
              </span>
              <span>
                <Icon name="users" size={16} />
                Hộ của tôi
              </span>
              <span>
                <Icon name="calendar" size={16} />
                Khai báo
              </span>
              <span>
                <Icon name="heart" size={16} />
                Đóng góp
              </span>
            </div>
          </div>

          <p className="v260-preview-note">
            Bản xem trước phản ánh nội dung bạn đang soạn, không phải thông báo đã gửi.
          </p>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Gửi thông báo?"
        consequence={
          targetType === 'ALL'
            ? 'Thông báo sẽ hiển thị cho toàn bộ tài khoản cư dân thuộc phạm vi xem tại thời điểm mở ứng dụng. Bạn có thể thu hồi sau khi gửi.'
            : 'Thông báo sẽ hiển thị cho cư dân thuộc phạm vi nhận đã chọn. Bạn có thể thu hồi sau khi gửi.'
        }
        confirmLabel="Gửi thông báo"
        busy={busy}
        onConfirm={() => void executeSend(false)}
        onCancel={() => setConfirmOpen(false)}
      >
        <dl className="v260-facts" style={{ marginTop: '8px' }}>
          <div>
            <dt>Tiêu đề</dt>
            <dd>{trimmedTitle}</dd>
          </div>
          <div>
            <dt>Người nhận</dt>
            <dd>{selectedTargetSummary}</dd>
          </div>
          <div>
            <dt>Mức độ</dt>
            <dd>{urgent ? 'Khẩn' : 'Thông thường'}</dd>
          </div>
        </dl>
      </ConfirmDialog>

      <ConfirmDialog
        open={leaveGuard.asking}
        title={isLocked ? 'Bỏ đối soát thao tác gửi chưa rõ kết quả?' : 'Rời bản soạn thông báo?'}
        consequence={
          isLocked
            ? 'Kết quả gửi lên máy chủ chưa được xác nhận; đây không phải lỗi gửi thất bại. Nếu rời trang lúc này, mã định danh chống gửi trùng trong bộ nhớ tạm sẽ bị xóa — hãy kiểm tra danh sách Thông báo đã gửi trước khi soạn lại.'
            : 'Nội dung thông báo chưa gửi sẽ không được giữ lại.'
        }
        confirmLabel={isLocked ? 'Bỏ đối soát và rời trang' : 'Rời trang'}
        confirmTone={isLocked ? 'danger' : 'primary'}
        onConfirm={() => {
          if (isLocked && actor) {
            clearPendingNotificationSend(actor);
            setPendingCommand(null);
          }
          suppressLeaveRef.current = true;
          leaveGuard.discard();
        }}
        onCancel={leaveGuard.stay}
      />
    </div>
  );
}
