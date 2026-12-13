import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import { buildRegisterBody, isUncertainVisitorWrite, registerVisitor, visitorErrorMessage } from '../../api/visitors';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { EmptyStatePanel } from '../../components/StateFrame';
import {
  EMPTY_VISITOR_DRAFT,
  markVisitorUncertain,
  useAppState,
  visitorDraftOwner,
  type VisitorFormDraft,
} from '../../state/AppStateContext';
import { hasHiddenChars, visitorNameAsText } from './VisitorName';
import { formatVnDateTime, validateVisitAt, visitDateInputBounds, visitInstantMs } from './visitorTime';
import { MSG_NAME, MSG_PLATE, MSG_VISIT_AT, VISITOR_NAME_MAX, checkVisitorName, checkVisitorPlate } from './visitorValidation';
import { useVisitorActor } from './visitorShared';
import './visitors.css';

type FieldKey = 'name' | 'date' | 'plate';
type FieldErrors = Partial<Record<FieldKey, string>>;

const PLATE_HINT = 'Chữ A–Z, Đ và số; 4–15 ký tự sau chuẩn hóa.';
const INACTIVE_NOTICE =
  'Hộ của bạn đã ngừng hoạt động. Bạn vẫn có thể xem danh sách khách thăm cũ nhưng không thể đăng ký mới.';

/** Chủ sở hữu có lượt gửi đang chờ kết quả; tồn tại cả khi màn hình bị gỡ rồi dựng lại giữa chừng. */
const inflightOwners = new Set<string>();

/** Mốc thời gian được làm mới mỗi phút để giới hạn ngày của ô chọn đúng khi màn hình mở qua nửa đêm giờ Việt Nam. */
function useNowMs(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function VisitorRegistrationPage() {
  const navigate = useNavigate();
  const { user, households, visitorDraft, setVisitorDraft, handleCallFailure } = useAppState();
  const actor = useVisitorActor('RESIDENT');
  const owner = user ? visitorDraftOwner(user) : null;
  const household = households.find((h) => h.id === user?.householdId);
  const nowMs = useNowMs();

  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [inactive, setInactive] = useState(false);
  const [resendOpen, setResendOpen] = useState(false);

  const sendingRef = useRef(false);
  const mountedRef = useRef(true);
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  const refs = {
    name: useRef<HTMLInputElement>(null),
    date: useRef<HTMLInputElement>(null),
    plate: useRef<HTMLInputElement>(null),
  };

  // Sau khi gửi xong mà còn ở lại màn hình (lỗi hoặc chưa xác định), fieldset vừa được mở lại: đưa tiêu điểm về ô tên.
  const wasSending = useRef(false);
  useEffect(() => {
    if (wasSending.current && !sending) refs.name.current?.focus();
    wasSending.current = sending;
  }, [sending]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Bản nháp của tài khoản/hộ khác không được dùng lại. Khi phiên hết hạn (user = null) bản nháp phải được giữ.
  useEffect(() => {
    if (user && visitorDraft.owner !== null && visitorDraft.owner !== owner) setVisitorDraft(EMPTY_VISITOR_DRAFT);
  }, [user, owner, visitorDraft.owner, setVisitorDraft]);

  // Đổi tài khoản/hộ: bỏ trạng thái của người trước.
  useEffect(() => {
    setErrors({});
    setSubmitError(null);
    setInactive(false);
    setResendOpen(false);
  }, [owner]);

  const patch = (change: Partial<VisitorFormDraft>) =>
    setVisitorDraft((d) => ({ ...d, owner: ownerRef.current ?? d.owner, ...change }));

  const nameCheck = checkVisitorName(visitorDraft.name);
  const plateCheck = checkVisitorPlate(visitorDraft.plate);
  const bounds = visitDateInputBounds(nowMs);
  const summaryMs = visitInstantMs(visitorDraft.date, visitorDraft.time);
  const uncertain = visitorDraft.uncertain;
  const locked = sending;
  const nameOver = nameCheck.count > VISITOR_NAME_MAX;

  const clearError = (key: FieldKey) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

  const doSubmit = async (resend = false) => {
    if (!actor || !owner) return;
    if (sendingRef.current || inflightOwners.has(owner)) {
      // Lượt gửi trước (có thể từ lần hiển thị màn hình trước đó) chưa có kết quả: không gửi chồng.
      setSubmitError('Lượt đăng ký trước vẫn đang được gửi. Vui lòng chờ kết quả rồi kiểm tra danh sách.');
      return;
    }
    // Kiểm tra lại với đồng hồ tại lúc gửi (có thể đã qua nửa đêm giờ VN kể từ lúc mở màn hình).
    const name = checkVisitorName(visitorDraft.name);
    const plate = checkVisitorPlate(visitorDraft.plate);
    const visit = validateVisitAt(visitorDraft.date, visitorDraft.time, Date.now());
    const found: FieldErrors = {};
    if (!name.valid) found.name = MSG_NAME;
    if (!visit.ok) found.date = MSG_VISIT_AT;
    if (!plate.valid) found.plate = MSG_PLATE;
    setErrors(found);
    if (found.name || found.date || found.plate || !visit.ok) {
      setSubmitError(null);
      (found.name ? refs.name : found.date ? refs.date : refs.plate).current?.focus();
      return;
    }
    // Đóng băng đúng nội dung tại thời điểm gửi.
    const body = buildRegisterBody(name.name, visit.iso, plate.empty ? null : plate.normalized);
    sendingRef.current = true;
    inflightOwners.add(owner);
    setSending(true);
    setSubmitError(null);
    // Chỉ bỏ cờ "chưa xác định" khi yêu cầu thật sự được gửi đi.
    if (resend) setVisitorDraft((d) => (d.owner === owner ? { ...d, uncertain: false } : d));
    try {
      const created = await registerVisitor(body, actor);
      setVisitorDraft((d) => (d.owner === owner ? EMPTY_VISITOR_DRAFT : d));
      if (mountedRef.current) navigate('/resident/visitors', { replace: true, state: { createdId: created.id } });
    } catch (err) {
      if (err instanceof ApiHttpError && err.problem.status === 401) {
        if (!mountedRef.current) return;
        handleCallFailure(err); // bản nháp vẫn nằm trong bộ nhớ của phiên để khôi phục sau khi đăng nhập lại
      } else if (isUncertainVisitorWrite(err)) {
        // Không biết đã tạo lượt khách hay chưa: giữ bản nháp, tuyệt đối không tự gửi lại.
        setVisitorDraft((d) => markVisitorUncertain(d, owner));
      } else if (mountedRef.current) {
        if (err instanceof ApiHttpError && err.problem.code === 'HOUSEHOLD_INACTIVE') setInactive(true);
        else setSubmitError(visitorErrorMessage(err));
      }
    } finally {
      sendingRef.current = false;
      inflightOwners.delete(owner);
      if (mountedRef.current) setSending(false);
    }
  };

  if (user && user.householdId == null) {
    return (
      <div className="vis-page vis-compose">
        <EmptyStatePanel title="Chưa gắn hộ gia đình" description="Tài khoản chưa được gắn với hộ gia đình. Vui lòng liên hệ Ban quản trị." />
      </div>
    );
  }

  const describe = (key: FieldKey, extra = '') => `${errors[key] ? `vis-${key}-error ` : ''}${extra}`.trim() || undefined;

  return (
    <div className="vis-page vis-compose">
      <button type="button" className="vis-back" onClick={() => navigate('/resident/visitors')} disabled={locked}>
        <Icon name="arrow-left" size={16} /> Khách thăm của hộ
      </button>
      <header className="vis-pagehead">
        <h1 className="screen-title">Đăng ký khách</h1>
        <p className="screen-desc">Nhập thông tin của một khách cho lượt đến này.</p>
      </header>

      {uncertain ? (
        <div className="vis-notice vis-notice-warn" role="alert">
          <h2>Chưa xác định được kết quả đăng ký.</h2>
          <p>Lượt khách có thể đã được lưu thành công. Hãy kiểm tra danh sách trước khi quyết định đăng ký lại.</p>
          <div className="vis-notice-actions">
            <button type="button" className="btn btn-primary" onClick={() => navigate('/resident/visitors')}>
              Kiểm tra danh sách
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setResendOpen(true)} disabled={locked}>
              Vẫn đăng ký lại…
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setVisitorDraft(EMPTY_VISITOR_DRAFT)} disabled={locked}>
              Bỏ bản nháp
            </button>
          </div>
        </div>
      ) : null}

      {inactive ? (
        <p className="vis-notice vis-notice-warn" role="alert">{INACTIVE_NOTICE}</p>
      ) : null}
      {submitError ? <p className="vis-notice vis-notice-error" role="alert">{submitError}</p> : null}

      <section className="surface-box vis-panel">
        <div className="vis-context">
          <Icon name="building" size={18} />
          <div>
            <b>{household ? `Hộ ${household.householdCode}` : 'Hộ của bạn'}</b>
            <small>Thành viên cùng hộ đều xem được đăng ký này.</small>
          </div>
        </div>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!uncertain) void doSubmit();
          }}
        >
          <fieldset className="vis-fieldset" disabled={locked}>
            <div className="vis-field">
              <div className="vis-fieldhead">
                <label htmlFor="vis-name">Tên khách *</label>
                <small id="vis-name-count" className={`tabular${nameOver ? ' over' : ''}`}>
                  {nameCheck.count}/{VISITOR_NAME_MAX}
                </small>
              </div>
              <input
                id="vis-name"
                ref={refs.name}
                type="text"
                autoComplete="off"
                placeholder="Ví dụ: Nguyễn Văn An"
                value={visitorDraft.name}
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={describe('name', `vis-name-count${hasHiddenChars(nameCheck.name) ? ' vis-name-hidden' : ''}`)}
                onChange={(e) => {
                  clearError('name');
                  patch({ name: e.target.value });
                }}
              />
              {hasHiddenChars(nameCheck.name) ? (
                <p className="vis-hint" id="vis-name-hidden">
                  Tên có ký tự điều khiển hoặc ký tự ẩn; sẽ hiển thị là: <bdi>{visitorNameAsText(nameCheck.name)}</bdi>
                </p>
              ) : null}
              {errors.name ? <p id="vis-name-error" className="vis-error" role="alert">{errors.name}</p> : null}
              <p className="vis-sr" role="status">{nameOver ? 'Tên khách vượt quá 100 ký tự.' : ''}</p>
            </div>

            <div className="vis-field">
              <span className="vis-label" id="vis-when-label">Thời gian đến *</span>
              <div className="vis-dategrid" role="group" aria-labelledby="vis-when-label">
                <div>
                  <label htmlFor="vis-date" className="vis-sublabel">Ngày đến</label>
                  <input
                    id="vis-date"
                    ref={refs.date}
                    type="date"
                    min={bounds.min}
                    max={bounds.max}
                    value={visitorDraft.date}
                    aria-invalid={errors.date ? true : undefined}
                    aria-describedby={describe('date', 'vis-when-hint')}
                    onChange={(e) => {
                      clearError('date');
                      patch({ date: e.target.value });
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="vis-time" className="vis-sublabel">Giờ đến</label>
                  <input
                    id="vis-time"
                    type="time"
                    value={visitorDraft.time}
                    aria-invalid={errors.date ? true : undefined}
                    aria-describedby={describe('date', 'vis-when-hint')}
                    onChange={(e) => {
                      clearError('date');
                      patch({ time: e.target.value });
                    }}
                  />
                </div>
              </div>
              <p className="vis-summary" aria-live="polite">{summaryMs !== null ? `Giờ đến: ${formatVnDateTime(summaryMs)}` : ''}</p>
              <p className="vis-hint" id="vis-when-hint">Giờ Việt Nam. Từ 00:00 hôm nay đến đúng 30 ngày kể từ lúc gửi.</p>
              {errors.date ? <p id="vis-date-error" className="vis-error" role="alert">{errors.date}</p> : null}
            </div>

            <div className="vis-field vis-field-plate">
              <label htmlFor="vis-plate">
                Biển số xe <span className="vis-optional">(không bắt buộc)</span>
              </label>
              <input
                id="vis-plate"
                ref={refs.plate}
                type="text"
                autoComplete="off"
                placeholder="Ví dụ: 29A-123.45"
                value={visitorDraft.plate}
                aria-invalid={errors.plate ? true : undefined}
                aria-describedby={describe('plate', 'vis-plate-hint')}
                onChange={(e) => {
                  clearError('plate');
                  patch({ plate: e.target.value });
                }}
              />
              <p className="vis-hint" id="vis-plate-hint" aria-live="polite">
                {plateCheck.normalized ? `Biển số sau chuẩn hóa: ${plateCheck.normalized}` : PLATE_HINT}
              </p>
              {errors.plate ? <p id="vis-plate-error" className="vis-error" role="alert">{errors.plate}</p> : null}
            </div>
          </fieldset>

          <footer className="vis-form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/resident/visitors')} disabled={locked}>
              Quay lại
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={locked || uncertain || inactive}
              aria-busy={sending}
            >
              {sending ? 'Đang đăng ký…' : 'Đăng ký khách'}
            </button>
          </footer>
          <p className="vis-sr" role="status">{sending ? 'Đang đăng ký…' : ''}</p>
        </form>
      </section>

      <p className="vis-retention">
        <Icon name="info" size={16} />
        <span>Không thể sửa hoặc hủy sau khi đăng ký. Vui lòng kiểm tra kỹ tên và giờ đến.</span>
      </p>

      <ConfirmDialog
        open={resendOpen}
        title="Đăng ký lại?"
        consequence="Lượt đăng ký trước có thể đã được lưu. Nếu tiếp tục, hệ thống có thể tạo thêm một lượt giống hệt. Chỉ tiếp tục khi bạn đã kiểm tra danh sách và chưa thấy lượt khách này."
        confirmLabel="Xác nhận đăng ký lại"
        cancelLabel="Quay lại"
        onCancel={() => setResendOpen(false)}
        onConfirm={() => {
          setResendOpen(false);
          void doSubmit(true);
        }}
      />
    </div>
  );
}
