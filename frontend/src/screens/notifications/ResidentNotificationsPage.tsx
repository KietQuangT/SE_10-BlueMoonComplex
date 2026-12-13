import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import {
  fetchResidentNotifications,
  type NotificationPage,
  type ResidentNotificationDto,
} from '../../api/notifications';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatBusinessDate, formatInstantVn, formatVnd } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import './notifications.css';

const PAGE_SIZE = 20;

export function ResidentNotificationsPage(): React.ReactElement {
  const navigate = useNavigate();
  const { user, handleCallFailure } = useAppState();
  const userKey = `${user?.username ?? ''}:${user?.householdId ?? ''}`;
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;

  const [archivedMode, setArchivedMode] = useState(false);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<NotificationPage<ResidentNotificationDto> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());

  const isMountedRef = useRef(true);
  const genRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      genRef.current += 1;
    };
  }, []);

  const loadBulletin = useCallback(
    async (targetPage: number, archived: boolean) => {
      const gen = ++genRef.current;
      const keyAtStart = userKeyRef.current;
      setLoading(true);
      setError(null);

      try {
        const res = await fetchResidentNotifications({
          page: targetPage,
          size: PAGE_SIZE,
          archived,
        });
        if (!isMountedRef.current || userKeyRef.current !== keyAtStart || genRef.current !== gen) {
          return;
        }
        if (res.content.length === 0 && targetPage > 0 && res.totalPages > 0) {
          setPage(Math.max(0, res.totalPages - 1));
          return;
        }
        setData(res);
      } catch (err) {
        if (!isMountedRef.current || userKeyRef.current !== keyAtStart || genRef.current !== gen) {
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
        if (isMountedRef.current && userKeyRef.current === keyAtStart && genRef.current === gen) {
          setLoading(false);
        }
      }
    },
    [handleCallFailure, navigate],
  );

  useEffect(() => {
    if (!authError && !forbiddenError) {
      void loadBulletin(page, archivedMode);
    }
  }, [page, archivedMode, loadBulletin, authError, forbiddenError]);

  const handleSwitchArchive = (nextArchived: boolean) => {
    if (nextArchived === archivedMode) return;
    genRef.current += 1;
    setData(null);
    setLoading(true);
    setArchivedMode(nextArchived);
    setPage(0);
    setExpandedIds(new Set());
  };

  const handleRefresh = () => {
    setAuthError(false);
    setForbiddenError(null);
    void loadBulletin(page, archivedMode);
  };

  const toggleExpanded = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (authError) {
    return (
      <div className="surface-box state-panel" role="alert">
        <h2>Phiên đăng nhập đã hết hạn</h2>
        <p>Vui lòng đăng nhập lại để xem thông báo của hộ.</p>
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

  const rows = data?.content ?? [];
  const totalElements = data?.totalElements ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const rangeStart = rows.length === 0 ? 0 : page * PAGE_SIZE + 1;
  const rangeEnd = page * PAGE_SIZE + rows.length;

  return (
    <div className="v260-bulletin-wrap">
      <ScreenHeader
        screenCode="V2-30"
        title="Thông báo"
        description="Thông tin từ Ban quản lý chung cư."
        contract="api-live"
        actions={
          <button
            type="button"
            className="btn btn-ghost"
            onClick={handleRefresh}
            disabled={loading}
          >
            <Icon name="refresh" size={16} />
            Tải lại
          </button>
        }
      />

      <div className="v260-tabline" role="group" aria-label="Mục thông báo">
        <button
          type="button"
          className={!archivedMode ? 'active' : ''}
          aria-pressed={!archivedMode}
          onClick={() => handleSwitchArchive(false)}
        >
          Hiện tại
        </button>
        <button
          type="button"
          className={archivedMode ? 'active' : ''}
          aria-pressed={archivedMode}
          onClick={() => handleSwitchArchive(true)}
        >
          Đã lưu trữ
        </button>
      </div>

      {archivedMode ? (
        <p className="v260-archive-note">
          Thông tin tại thời điểm nhắc nợ, không phản ánh công nợ hiện tại.
        </p>
      ) : null}

      {loading && !data ? (
        <SkeletonRows rows={4} />
      ) : error ? (
        <ErrorRetryPanel message={error} onRetry={handleRefresh} />
      ) : (
        <section className="surface-box v260-bulletin" aria-label="Danh sách thông báo cư dân">
          {rows.length === 0 ? (
            <div className="state-panel" role="status">
              <Icon name="bell" size={32} />
              <h2>{archivedMode ? 'Chưa có tin lưu trữ' : 'Chưa có thông báo'}</h2>
              <p>
                {archivedMode
                  ? 'Tin nhắc nợ được hệ thống lưu trữ tự động sau khi thanh toán hết khoản quá hạn.'
                  : 'Thông báo mới từ Ban quản lý chung cư sẽ xuất hiện tại đây.'}
              </p>
            </div>
          ) : (
            <>
              {rows.map((item) => {
                const isArchivedItem = archivedMode || item.archived;
                const isExpanded = expandedIds.has(item.id);
                const contentId = `v260-notice-body-${item.id}`;

                return (
                  <article
                    key={item.id}
                    className={`v260-bulletin-item${
                      item.urgent && !isArchivedItem ? ' urgent' : ''
                    }`}
                  >
                    <div className="v260-row v260-between">
                      {item.urgent ? (
                        <span className="v260-urgent-text">
                          Khẩn{item.reminder ? ' · Nhắc nợ phí' : ''}
                        </span>
                      ) : (
                        <span className="v260-kind">
                          {item.reminder ? 'Nhắc nợ phí' : 'Thông báo'}
                        </span>
                      )}
                      <small className="v223-muted tabular">
                        <time dateTime={item.createdAt}>{formatInstantVn(item.createdAt)}</time>
                      </small>
                    </div>

                    {item.reminder ? (
                      <h2 className="v260-bulletin-title">
                        <span>{item.title}</span>
                      </h2>
                    ) : (
                      <button
                        type="button"
                        className="v260-bulletin-title"
                        aria-expanded={isExpanded}
                        aria-controls={contentId}
                        onClick={() => toggleExpanded(item.id)}
                      >
                        <span>{item.title}</span>
                        <Icon name={isExpanded ? 'close' : 'chevron'} size={17} />
                      </button>
                    )}

                    {item.reminder ? (
                      <div className="v260-reminder-block">
                        <div className="v223-muted">Công nợ tại thời điểm nhắc</div>
                        <div className="v260-reminder-money">
                          {formatVnd(item.reminder.debtAmount)}
                        </div>
                        <dl className="v260-facts">
                          <div>
                            <dt>Hạn nộp sớm nhất</dt>
                            <dd>{formatBusinessDate(item.reminder.dueDate)}</dd>
                          </div>
                          <div>
                            <dt>Số dư nộp thừa</dt>
                            <dd>{formatVnd(item.reminder.creditAmount)}</dd>
                          </div>
                        </dl>

                        <div className="v260-reminder-body">{item.body}</div>

                        {isArchivedItem ? (
                          <>
                            <small className="v260-reminder-hint">
                              Thông tin tại thời điểm nhắc nợ, không phản ánh công nợ hiện tại.
                            </small>
                            <div className="v260-reminder-actions">
                              <Link to="/resident/invoices" className="btn btn-secondary">
                                <Icon name="receipt" size={16} />
                                Xem hóa đơn và lịch sử
                              </Link>
                            </div>
                          </>
                        ) : item.reminder.qrAvailable ? (
                          <>
                            <div className="v260-reminder-actions">
                              <button
                                type="button"
                                className="btn btn-primary"
                                onClick={() =>
                                  navigate('/resident/payment-request', {
                                    state: {
                                      from: '/resident/notifications',
                                      entry: 'debt-reminder',
                                    },
                                  })
                                }
                              >
                                <Icon name="qr" size={16} />
                                Thanh toán bằng QR
                              </button>
                            </div>
                            <small className="v260-reminder-hint">
                              Kiểm tra công nợ hiện tại trước khi thanh toán.
                            </small>
                          </>
                        ) : (
                          <div className="v260-reminder-actions">
                            <div className="v260-notice v260-notice-warn" role="note">
                              <Icon name="info" size={17} />
                              <div>
                                <strong>Liên hệ kế toán để bù trừ</strong>
                                <p>
                                  Hộ có số dư nộp thừa tại thời điểm nhắc. Vui lòng liên hệ kế toán để bù trừ công nợ.
                                </p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : isExpanded ? (
                      <div className="v260-letter-body" id={contentId}>
                        {item.body}
                      </div>
                    ) : (
                      <div className="v260-excerpt" id={contentId}>
                        {item.body}
                      </div>
                    )}
                  </article>
                );
              })}

              <nav className="v260-pager" aria-label="Phân trang thông báo">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={loading || page <= 0}
                  onClick={() => {
                    setExpandedIds(new Set());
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
                    setExpandedIds(new Set());
                    setPage((p) => p + 1);
                  }}
                >
                  Sau
                </button>
              </nav>
            </>
          )}
        </section>
      )}

      <p className="v260-screen-footnote">Hiển thị thông báo trong 12 tháng gần nhất.</p>
    </div>
  );
}
