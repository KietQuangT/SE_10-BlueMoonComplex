import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiHttpError, fetchAccountPage } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  clearOtherAdminPendingNotificationSends,
  fetchAdminNotifications,
  getPendingNotificationSend,
  NotificationActorChangedError,
  revokeNotificationApi,
  type AdminNotificationDto,
  type NotificationPage,
} from '../../api/notifications';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatBusinessDate, formatInstantVn, formatVnd } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import './notifications.css';

const PAGE_SIZE = 20;

interface AccountSummary {
  id: number;
  username: string;
  fullName: string;
  householdId: number | null;
}

interface LocationFlashState {
  highlightId?: number;
  sentNotice?: string;
}

export function AdminNotificationsPage(): React.ReactElement {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, households, handleCallFailure } = useAppState();
  const actor = user?.username ?? '';
  const actorRef = useRef(actor);
  actorRef.current = actor;

  useEffect(() => {
    clearOtherAdminPendingNotificationSends(actor || null);
  }, [actor]);

  const flash = (location.state as LocationFlashState | null) ?? null;

  const [page, setPage] = useState(0);
  const [data, setData] = useState<NotificationPage<AdminNotificationDto> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<number | null>(flash?.highlightId ?? null);
  const [mobileInspect, setMobileInspect] = useState<boolean>(Boolean(flash?.highlightId));
  const [banner, setBanner] = useState<string | null>(flash?.sentNotice ?? null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<AdminNotificationDto | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const revokeBusyRef = useRef(false);

  const [accountLookup, setAccountLookup] = useState<Map<number, AccountSummary>>(() => new Map());

  const isMountedRef = useRef(true);
  const listGenRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      listGenRef.current += 1;
    };
  }, []);

  // Load account directory in background to resolve target userId labels safely.
  useEffect(() => {
    if (!actor || user?.role !== 'ADMIN') {
      setAccountLookup(new Map());
      return;
    }
    const controller = new AbortController();
    let active = true;
    const expectedActor = actor;
    void (async () => {
      try {
        const nextMap = new Map<number, AccountSummary>();
        let accPage = 0;
        let totalPages = 1;
        while (accPage < totalPages) {
          const res = await fetchAccountPage(accPage, controller.signal);
          if (!active || actorRef.current !== expectedActor) return;
          for (const item of res.content) {
            nextMap.set(item.id, {
              id: item.id,
              username: item.username,
              fullName: item.fullName,
              householdId: item.householdId,
            });
          }
          totalPages = res.totalPages;
          accPage += 1;
        }
        if (active && actorRef.current === expectedActor) {
          setAccountLookup(nextMap);
        }
      } catch {
        // Optional display enrichment only; fallback renders numeric account ID.
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [actor, user?.role]);

  const householdMap = useMemo(() => {
    const map = new Map<number, { householdCode: string; apartmentCode: string }>();
    for (const h of households) {
      map.set(h.id, { householdCode: h.householdCode, apartmentCode: h.apartmentCode });
    }
    return map;
  }, [households]);

  const formatRecipientScope = useCallback(
    (item: Pick<AdminNotificationDto, 'targetType' | 'householdId' | 'userId'>): string => {
      if (item.targetType === 'ALL') return 'Tất cả cư dân';
      if (item.targetType === 'HOUSEHOLD') {
        if (item.householdId == null) return 'Một hộ gia đình';
        const hh = householdMap.get(item.householdId);
        return hh ? `${hh.householdCode} · ${hh.apartmentCode}` : `Hộ #${item.householdId}`;
      }
      if (item.userId == null) {
        return 'Một tài khoản cư dân';
      }
      const acc = accountLookup.get(item.userId);
      if (!acc) return `Tài khoản #${item.userId}`;
      const hh = acc.householdId != null ? householdMap.get(acc.householdId) : undefined;
      return hh ? `${acc.username} (${hh.householdCode})` : `${acc.username} (${acc.fullName})`;
    },
    [accountLookup, householdMap],
  );

  const loadList = useCallback(
    async (targetPage: number, preserveNotice = false) => {
      const gen = ++listGenRef.current;
      const actorAtStart = actorRef.current;
      setLoading(true);
      setError(null);
      if (!preserveNotice) {
        setActionError(null);
      }

      try {
        const res = await fetchAdminNotifications(targetPage, PAGE_SIZE);
        if (!isMountedRef.current || actorRef.current !== actorAtStart || listGenRef.current !== gen) {
          return;
        }
        if (res.content.length === 0 && targetPage > 0 && res.totalPages > 0) {
          const fallbackPage = Math.max(0, res.totalPages - 1);
          setPage(fallbackPage);
          return;
        }
        setData(res);
        setSelectedId((prev) => {
          if (prev != null && res.content.some((item) => item.id === prev)) {
            return prev;
          }
          return res.content[0]?.id ?? null;
        });
      } catch (err) {
        if (!isMountedRef.current || actorRef.current !== actorAtStart || listGenRef.current !== gen) {
          return;
        }
        setData(null);
        if (err instanceof ApiHttpError) {
          if (err.problem.status === 401) {
            setAuthError(true);
            handleCallFailure(err);
            return;
          }
          if (err.problem.status === 403) {
            if (err.problem.code === 'PASSWORD_CHANGE_REQUIRED') {
              navigate('/profile?tab=password');
              return;
            }
            setForbiddenError(messageForError(err));
            return;
          }
        }
        setError(messageForError(err));
      } finally {
        if (isMountedRef.current && actorRef.current === actorAtStart && listGenRef.current === gen) {
          setLoading(false);
        }
      }
    },
    [handleCallFailure, navigate],
  );

  useEffect(() => {
    if (!authError && !forbiddenError) {
      void loadList(page, true);
    }
  }, [page, loadList, authError, forbiddenError]);

  const handleRefresh = () => {
    setAuthError(false);
    setForbiddenError(null);
    setBanner(null);
    setActionError(null);
    void loadList(page, false);
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget || revokeBusyRef.current || !actor) return;
    const target = revokeTarget;
    const actorAtStart = actorRef.current;
    revokeBusyRef.current = true;
    setRevokeBusy(true);
    setActionError(null);
    setBanner(null);

    try {
      await revokeNotificationApi(target.id, actorAtStart);
      if (!isMountedRef.current || actorRef.current !== actorAtStart) return;
      setRevokeTarget(null);
      setSelectedId(target.id);
      setBanner(`Đã thu hồi thông báo #${target.id}.`);
      await loadList(page, true);
    } catch (err) {
      if (!isMountedRef.current || actorRef.current !== actorAtStart) return;
      setRevokeTarget(null);

      if (err instanceof NotificationActorChangedError) {
        setActionError(err.message);
        return;
      }

      if (err instanceof ApiHttpError) {
        if (err.problem.status === 401) {
          setAuthError(true);
          handleCallFailure(err);
          return;
        }
        if (err.problem.code === 'PASSWORD_CHANGE_REQUIRED') {
          navigate('/profile?tab=password');
          return;
        }
        if (err.problem.status === 409 && err.problem.code === 'NOTIFICATION_ALREADY_REVOKED') {
          setSelectedId(target.id);
          setBanner(
            `Thông báo #${target.id} đã được thu hồi trước đó. Đã đồng bộ trạng thái mới nhất.`,
          );
          await loadList(page, true);
          return;
        }
        if (err.problem.status === 404 && err.problem.code === 'NOTIFICATION_NOT_FOUND') {
          setActionError(messageForError(err));
          await loadList(page, true);
          return;
        }
      }
      setActionError(handleCallFailure(err));
    } finally {
      revokeBusyRef.current = false;
      if (isMountedRef.current) {
        setRevokeBusy(false);
      }
    }
  };

  if (authError) {
    return (
      <div className="surface-box state-panel" role="alert">
        <h2>Phiên đăng nhập đã hết hạn</h2>
        <p>Vui lòng đăng nhập lại để tiếp tục quản lý thông báo.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/login')}>
          Đăng nhập lại
        </button>
      </div>
    );
  }

  if (forbiddenError) {
    return (
      <div className="surface-box state-panel" role="alert">
        <h2>Không có quyền truy cập</h2>
        <p>{forbiddenError}</p>
      </div>
    );
  }

  const pendingSend = getPendingNotificationSend(actor);
  const rows = data?.content ?? [];
  const selected = rows.find((item) => item.id === selectedId) ?? null;
  const totalElements = data?.totalElements ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const rangeStart = rows.length === 0 ? 0 : page * PAGE_SIZE + 1;
  const rangeEnd = page * PAGE_SIZE + rows.length;

  return (
    <div>
      <ScreenHeader
        screenCode="V2-30"
        title="Thông báo"
        description="Gửi và quản lý thông báo của chung cư."
        contract="api-live"
        actions={
          <>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleRefresh}
              disabled={loading}
            >
              <Icon name="refresh" size={16} />
              Tải lại
            </button>
            <Link to="/admin/notifications/new" className="btn btn-primary">
              <Icon name="plus" size={16} />
              Soạn thông báo
            </Link>
          </>
        }
      />

      {pendingSend ? (
        <section
          className="notice-box notice-warn v223-pending-banner"
          aria-label="Thao tác gửi thông báo chưa rõ kết quả"
        >
          <h2>Chưa xác định được kết quả gửi</h2>
          <p>
            Bản soạn gửi tới <strong>{pendingSend.targetSummary}</strong> chưa xác định kết quả phản hồi từ máy chủ.
          </p>
          <Link to="/admin/notifications/new" className="btn btn-primary">
            Mở lại bản soạn để thử lại
          </Link>
        </section>
      ) : null}

      {actionError ? (
        <div className="notice-box notice-danger" role="alert" style={{ marginBottom: '16px' }}>
          {actionError}
        </div>
      ) : null}

      {banner ? (
        <div className="notice-box notice-info" role="status" style={{ marginBottom: '16px' }}>
          {banner}
        </div>
      ) : null}

      {loading && !data ? (
        <SkeletonRows rows={5} />
      ) : error ? (
        <ErrorRetryPanel message={error} onRetry={handleRefresh} />
      ) : rows.length === 0 ? (
        <section className="surface-box state-panel" role="status">
          <Icon name="bell" size={32} />
          <h2>Chưa có thông báo</h2>
          <p>Các thông báo gửi cư dân và thông báo nhắc nợ tự động sẽ hiển thị tại đây.</p>
          <Link to="/admin/notifications/new" className="btn btn-primary">
            <Icon name="plus" size={16} />
            Soạn thông báo
          </Link>
        </section>
      ) : (
        <div className={`v260-desk${mobileInspect && selected ? ' inspect' : ''}`}>
          <section className="surface-box v260-dispatch-list" aria-label="Thông báo đã gửi">
            <div className="v260-panelhead">
              <h2>Thông báo đã gửi</h2>
              <small className="v223-muted tabular">
                {totalElements} thông báo · Mới nhất trước
              </small>
            </div>

            <div>
              {rows.map((item) => {
                const isSelected = item.id === selected?.id;
                const isAutomatic = item.reminder !== null || item.createdBy === null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`v260-dispatch-row${isSelected ? ' selected' : ''}${
                      item.urgent && item.status === 'ACTIVE' ? ' urgent' : ''
                    }`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedId(item.id);
                      setMobileInspect(true);
                    }}
                  >
                    <div className="v260-row v260-between">
                      <small>{formatRecipientScope(item)}</small>
                      <small className="tabular">{formatInstantVn(item.createdAt)}</small>
                    </div>
                    <div className="v260-dispatch-subject">{item.title}</div>
                    <div className="v260-excerpt">{item.body}</div>
                    <div className="v260-row" style={{ marginTop: '8px' }}>
                      <span
                        className={`v260-status${
                          item.status === 'ACTIVE' ? ' v260-status-good' : ''
                        }`}
                      >
                        {item.status === 'ACTIVE' ? 'Đang hiển thị' : 'Đã thu hồi'}
                      </span>
                      {item.urgent ? <span className="v260-urgent-text">· Khẩn</span> : null}
                      {isAutomatic ? <span className="v260-kind">· Tự động</span> : null}
                    </div>
                  </button>
                );
              })}
            </div>

            <nav className="v260-pager" aria-label="Phân trang thông báo">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={loading || page <= 0}
                onClick={() => {
                  setMobileInspect(false);
                  setPage((p) => Math.max(0, p - 1));
                }}
              >
                Trước
              </button>
              <small>
                {rangeStart}–{rangeEnd} / {totalElements}
              </small>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={loading || page + 1 >= totalPages}
                onClick={() => {
                  setMobileInspect(false);
                  setPage((p) => p + 1);
                }}
              >
                Sau
              </button>
            </nav>
          </section>

          <section className="surface-box v260-dispatch-detail" aria-label="Chi tiết thông báo">
            {selected ? (
              <>
                <div className="surface-box-pad">
                  <div className="v260-row v260-between">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm v260-detail-mobile-back"
                      onClick={() => setMobileInspect(false)}
                    >
                      <Icon name="arrow-left" size={16} />
                      Danh sách
                    </button>
                    <small className="v223-muted tabular">Thông báo #{selected.id}</small>
                    <span
                      className={`v260-status${
                        selected.status === 'ACTIVE' ? ' v260-status-good' : ''
                      }`}
                    >
                      {selected.status === 'ACTIVE' ? 'Đang hiển thị' : 'Đã thu hồi'}
                    </span>
                  </div>

                  {selected.urgent ? (
                    <div className="v260-urgent-text" style={{ marginTop: '12px' }}>
                      Khẩn
                    </div>
                  ) : null}

                  <h2>{selected.title}</h2>

                  <div className="v260-letter-meta">
                    <span>Người nhận: {formatRecipientScope(selected)}</span>
                    <span className="tabular">
                      {formatInstantVn(selected.createdAt)} ·{' '}
                      {selected.reminder
                        ? 'Hệ thống tự động (Nhắc nợ phí)'
                        : selected.createdBy === null
                          ? 'Hệ thống tự động'
                          : 'Ban quản trị'}
                    </span>
                  </div>

                  <div className="v260-rule" />

                  <div className="v260-letter-body">{selected.body}</div>

                  {selected.reminder ? (
                    <>
                      <div className="v260-rule" />
                      <div className="v223-muted">Công nợ tại thời điểm nhắc</div>
                      <div className="v260-reminder-money">
                        {formatVnd(selected.reminder.debtAmount)}
                      </div>
                      <dl className="v260-facts">
                        <div>
                          <dt>Hạn nộp sớm nhất</dt>
                          <dd>{formatBusinessDate(selected.reminder.dueDate)}</dd>
                        </div>
                        <div>
                          <dt>Số dư nộp thừa</dt>
                          <dd>{formatVnd(selected.reminder.creditAmount)}</dd>
                        </div>
                      </dl>
                    </>
                  ) : null}

                  {selected.status === 'REVOKED' ? (
                    <>
                      <div className="v260-rule" />
                      <div className="v260-notice" role="note">
                        <Icon name="info" size={17} />
                        <div>
                          <strong>Đã thu hồi</strong>
                          <p>
                            {selected.revokedAt
                              ? `Thu hồi lúc ${formatInstantVn(selected.revokedAt)}. Cư dân không còn thấy thông báo này.`
                              : 'Cư dân không còn thấy thông báo này.'}
                          </p>
                        </div>
                      </div>
                    </>
                  ) : null}
                </div>

                {selected.status === 'ACTIVE' ? (
                  <div className="v260-panel-actions">
                    <small className="v223-muted v260-grow">
                      Thu hồi sẽ ẩn thông báo khỏi cư dân.
                    </small>
                    <button
                      type="button"
                      className="btn btn-secondary danger-text"
                      disabled={revokeBusy}
                      onClick={() => setRevokeTarget(selected)}
                    >
                      Thu hồi
                    </button>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="surface-box-pad v223-muted">
                Chọn một thông báo để xem chi tiết.
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={revokeTarget !== null}
        title="Thu hồi thông báo này?"
        consequence="Sau khi thu hồi, cư dân sẽ không còn thấy thông báo. Thông báo vẫn được giữ trong lịch sử quản trị."
        confirmLabel="Thu hồi"
        confirmTone="danger"
        busy={revokeBusy}
        onConfirm={() => void handleConfirmRevoke()}
        onCancel={() => setRevokeTarget(null)}
      >
        {revokeTarget ? (
          <dl className="v260-facts" style={{ marginTop: '8px' }}>
            <div>
              <dt>Mã thông báo</dt>
              <dd>#{revokeTarget.id}</dd>
            </div>
            <div>
              <dt>Tiêu đề</dt>
              <dd>{revokeTarget.title}</dd>
            </div>
            <div>
              <dt>Phạm vi nhận</dt>
              <dd>{formatRecipientScope(revokeTarget)}</dd>
            </div>
          </dl>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
