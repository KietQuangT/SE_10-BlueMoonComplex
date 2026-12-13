import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import {
  FEEDBACK_MAX_DESCRIPTION,
  FEEDBACK_MAX_IMAGES,
  FEEDBACK_MAX_IMAGE_BYTES,
  FEEDBACK_MAX_PIXELS,
  codePointLength,
  feedbackErrorMessage,
  isUncertainWriteOutcome,
  submitFeedback,
} from '../../api/feedback';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { EMPTY_FEEDBACK_DRAFT, markFeedbackUncertain, useAppState } from '../../state/AppStateContext';
import { useFeedbackActor } from './feedbackShared';
import './feedback.css';

const MSG_INVALID = 'Ảnh không hợp lệ. Hãy chọn ảnh JPEG hoặc PNG.';
const MSG_TOO_LARGE = 'Ảnh vượt giới hạn kích thước cho phép. Hãy chọn ảnh nhỏ hơn.';
const MSG_TOO_MANY = 'Chỉ được đính kèm tối đa 3 ảnh.';
const MSG_DESCRIPTION = 'Nhập nội dung phản ánh từ 1 đến 2.000 ký tự.';

function readHead(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file.slice(0, 12));
  });
}

/** Kiểm tra phía trình duyệt chỉ để tiện cho người dùng; máy chủ vẫn là nơi quyết định cuối cùng. */
async function validateImage(file: File): Promise<string | null> {
  if (file.size === 0) return MSG_INVALID;
  if (file.size > FEEDBACK_MAX_IMAGE_BYTES) return MSG_TOO_LARGE;
  let head: Uint8Array;
  try {
    head = await readHead(file);
  } catch {
    return MSG_INVALID;
  }
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  if (!jpeg && !png) return MSG_INVALID; // không tự chuyển đổi HEIC hay định dạng khác
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const pixels = bitmap.width * bitmap.height;
      bitmap.close?.();
      if (pixels > FEEDBACK_MAX_PIXELS) return MSG_TOO_LARGE;
    } catch {
      return MSG_INVALID;
    }
  }
  return null;
}

export function FeedbackComposerPage() {
  const navigate = useNavigate();
  const { user, feedbackDraft, setFeedbackDraft, handleCallFailure } = useAppState();
  const householdId = user?.householdId ?? null;
  const userKey = `${user?.username ?? ''}:${householdId ?? ''}`;
  const actor = useFeedbackActor('RESIDENT');

  const [sending, setSending] = useState(false);
  const [checkingImages, setCheckingImages] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [imageErrors, setImageErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [inactive, setInactive] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [resendOpen, setResendOpen] = useState(false);

  const sendingRef = useRef(false);
  const mountedRef = useRef(true);
  const pendingFilesRef = useRef<File[] | null>(null);
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;
  const imagesRef = useRef(feedbackDraft.images);
  imagesRef.current = feedbackDraft.images;
  const fileInput = useRef<HTMLInputElement | null>(null);
  const textarea = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setCheckingImages(false);
    return () => { pendingFilesRef.current = null; };
  }, [userKey]);

  // Bản nháp của hộ khác (đổi hộ giữa chừng) không được dùng lại.
  useEffect(() => {
    // Chỉ so sánh khi đang có người đăng nhập: lúc phiên hết hạn (user = null) bản nháp phải được giữ lại.
    if (user && feedbackDraft.householdId !== null && feedbackDraft.householdId !== householdId) {
      setFeedbackDraft(EMPTY_FEEDBACK_DRAFT);
    }
  }, [user, feedbackDraft.householdId, householdId, setFeedbackDraft]);

  useEffect(() => {
    const urls = feedbackDraft.images.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [feedbackDraft.images]);

  const description = feedbackDraft.description;
  const text = description.trim();
  const count = codePointLength(text);
  const overLimit = count > FEEDBACK_MAX_DESCRIPTION;
  const dirty = text !== '' || feedbackDraft.images.length > 0;
  const uncertain = feedbackDraft.uncertain;

  const patchDraft = (patch: Partial<typeof feedbackDraft>) =>
    setFeedbackDraft((d) => ({ ...d, householdId, ...patch }));

  const addFiles = async (list: FileList | null) => {
    if (!list || list.length === 0 || sendingRef.current) return;
    const incoming = Array.from(list);
    if (pendingFilesRef.current) {
      // Nối lượt chọn mới vào hàng đợi đang kiểm tra để giữ thứ tự chọn.
      for (const file of incoming) pendingFilesRef.current.push(file);
      return;
    }
    pendingFilesRef.current = incoming;
    setCheckingImages(true);
    const accepted: File[] = [];
    const problems = new Set<string>();
    for (const file of incoming) {
      if (imagesRef.current.length + accepted.length >= FEEDBACK_MAX_IMAGES) {
        problems.add(MSG_TOO_MANY);
        break;
      }
      const problem = await validateImage(file);
      if (pendingFilesRef.current !== incoming || userKey !== userKeyRef.current) return;
      if (problem) problems.add(problem);
      else accepted.push(file);
    }
    if (accepted.length > 0) {
      setFeedbackDraft((d) => ({ ...d, householdId, images: [...d.images, ...accepted].slice(0, FEEDBACK_MAX_IMAGES) }));
    }
    setImageErrors([...problems]);
    pendingFilesRef.current = null;
    setCheckingImages(false);
  };

  const cancelImageChecks = () => {
    pendingFilesRef.current = null;
    setCheckingImages(false);
    setImageErrors([]);
  };

  const removeImage = (index: number) => {
    if (sendingRef.current) return;
    cancelImageChecks();
    setFeedbackDraft((d) => ({ ...d, images: d.images.filter((_, i) => i !== index) }));
  };

  const discardDraft = () => {
    cancelImageChecks();
    setFeedbackDraft(EMPTY_FEEDBACK_DRAFT);
  };

  const doSubmit = async () => {
    if (sendingRef.current || pendingFilesRef.current || !actor) return;
    if (count < 1 || overLimit) {
      setFieldError(MSG_DESCRIPTION);
      textarea.current?.focus();
      return;
    }
    // Đóng băng đúng nội dung và tệp đã chọn tại thời điểm gửi.
    const frozenFiles = [...feedbackDraft.images];
    sendingRef.current = true;
    setSending(true);
    setFieldError(null);
    setSubmitError(null);
    try {
      const created = await submitFeedback(text, frozenFiles, actor);
      setFeedbackDraft(EMPTY_FEEDBACK_DRAFT);
      if (mountedRef.current) navigate('/resident/feedback', { replace: true, state: { createdId: created.id } });
    } catch (err) {
      if (err instanceof ApiHttpError && err.problem.status === 401) {
        handleCallFailure(err); // bản nháp vẫn nằm trong bộ nhớ của phiên để khôi phục sau khi đăng nhập lại
      } else if (isUncertainWriteOutcome(err)) {
        // Không biết đã tạo bản ghi hay chưa: giữ bản nháp, tuyệt đối không tự gửi lại.
        // Ghi cờ cả khi người dùng đã rời màn hình, để danh sách vẫn cảnh báo.
        // Bỏ qua nếu bản nháp đã bị xóa (đăng xuất/đổi tài khoản) trong lúc chờ phản hồi.
        setFeedbackDraft((d) => markFeedbackUncertain(d, householdId));
      } else if (mountedRef.current) {
        if (err instanceof ApiHttpError && err.problem.code === 'HOUSEHOLD_INACTIVE') setInactive(true);
        setSubmitError(feedbackErrorMessage(err));
      }
    } finally {
      sendingRef.current = false;
      if (mountedRef.current) setSending(false);
    }
  };

  const leave = () => {
    if (!uncertain && dirty && !sending) setLeaveOpen(true);
    else navigate('/resident/feedback');
  };

  const locked = sending;

  return (
    <div className="fb-page fb-compose">
      <button type="button" className="fb-back" onClick={leave}>
        <Icon name="arrow-left" size={16} /> Phản ánh của tôi
      </button>
      <header className="fb-pagehead">
        <h1 className="screen-title">Gửi phản ánh</h1>
        <p className="screen-desc">Mô tả vấn đề để ban quản trị có thể hỗ trợ bạn.</p>
      </header>

      {uncertain ? (
        <div className="fb-notice fb-notice-warn" role="alert">
          <h2>Chưa xác định được kết quả gửi.</h2>
          <p>Phản ánh có thể đã được gửi thành công. Hãy kiểm tra danh sách trước khi quyết định gửi lại.</p>
          <div className="fb-notice-actions">
            <button type="button" className="btn btn-primary" onClick={() => navigate('/resident/feedback')}>
              Kiểm tra danh sách
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setResendOpen(true)} disabled={locked || checkingImages}>
              Vẫn gửi lại…
            </button>
            <button type="button" className="btn btn-secondary" onClick={discardDraft} disabled={locked}>
              Bỏ bản nháp
            </button>
          </div>
        </div>
      ) : null}

      {inactive ? (
        <p className="fb-notice fb-notice-warn" role="alert">
          Hộ của bạn đã ngừng hoạt động. Bạn vẫn có thể xem phản ánh cũ nhưng không thể gửi mới.
        </p>
      ) : null}
      {submitError && !inactive ? <p className="fb-notice fb-notice-error" role="alert">{submitError}</p> : null}

      <form
        className="surface-box fb-panel fb-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!uncertain) void doSubmit();
        }}
      >
        <fieldset className="fb-fieldset" disabled={locked}>
          <div className="fb-field">
            <label htmlFor="fb-description">Nội dung phản ánh *</label>
            <p id="fb-description-hint" className="fb-hint">
              Mô tả vấn đề bạn gặp phải để Ban quản trị có thể kiểm tra và xử lý.
            </p>
            <textarea
              id="fb-description"
              ref={textarea}
              rows={6}
              placeholder="Ví dụ: Đèn ở hành lang tầng 3 không sáng…"
              value={description}
              aria-invalid={fieldError || overLimit ? true : undefined}
              aria-describedby={`fb-description-hint fb-count${fieldError ? ' fb-description-error' : ''}`}
              onChange={(e) => {
                setFieldError(null);
                patchDraft({ description: e.target.value });
              }}
            />
            <div className="fb-field-foot">
              {fieldError ? <p id="fb-description-error" className="fb-error" role="alert">{fieldError}</p> : <span />}
              <span id="fb-count" className={`fb-counter${overLimit ? ' over' : ''}`}>
                {count.toLocaleString('vi-VN')}/2.000 ký tự
              </span>
            </div>
            <p className="fb-sr" role="status">{overLimit ? 'Nội dung vượt quá 2.000 ký tự.' : ''}</p>
          </div>

          <div className="fb-field">
            <span className="fb-label" id="fb-images-label">Ảnh đính kèm (không bắt buộc)</span>
            <p className="fb-hint">JPEG hoặc PNG · Tối đa 3 ảnh · Mỗi ảnh tối đa 5 MB.</p>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png"
              multiple
              hidden
              data-testid="fb-file-input"
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="fb-upload"
              aria-describedby="fb-images-label"
              disabled={locked || feedbackDraft.images.length >= FEEDBACK_MAX_IMAGES}
              onClick={() => fileInput.current?.click()}
            >
              <Icon name="image" size={18} /> Thêm ảnh ({feedbackDraft.images.length}/{FEEDBACK_MAX_IMAGES})
            </button>
            {imageErrors.length > 0 ? (
              <ul className="fb-error-list" role="alert">
                {imageErrors.map((m) => <li key={m}>{m}</li>)}
              </ul>
            ) : null}
            {feedbackDraft.images.length > 0 ? (
              <ul className="fb-attachments">
                {feedbackDraft.images.map((file, i) => (
                  <li key={`${i}-${file.size}-${file.lastModified}`} className="fb-attachment">
                    {previews[i] ? <img src={previews[i]} alt={`Ảnh đã chọn ${i + 1}`} /> : null}
                    <span>Ảnh {i + 1}</span>
                    <button type="button" aria-label={`Bỏ ảnh ${i + 1}`} onClick={() => removeImage(i)} disabled={locked}>
                      <Icon name="close" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </fieldset>

        <div className="fb-form-actions">
          <button type="button" className="btn btn-secondary" onClick={leave} disabled={locked}>Quay lại</button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={locked || checkingImages || uncertain || inactive || overLimit}
            aria-busy={sending || checkingImages}
          >
            {sending ? 'Đang gửi phản ánh…' : 'Gửi phản ánh'}
          </button>
        </div>
        <p className="fb-sr" role="status">{sending ? 'Đang gửi phản ánh…' : checkingImages ? 'Đang kiểm tra ảnh…' : ''}</p>
        <p className="fb-hint">Bạn chỉ xem được phản ánh do tài khoản mình gửi.</p>
      </form>

      <ConfirmDialog
        open={leaveOpen}
        title="Rời màn gửi phản ánh?"
        consequence="Nội dung và ảnh chưa gửi sẽ bị bỏ nếu bạn rời màn hình."
        confirmLabel="Bỏ bản nháp"
        confirmTone="danger"
        onCancel={() => setLeaveOpen(false)}
        onConfirm={() => {
          setLeaveOpen(false);
          discardDraft();
          navigate('/resident/feedback');
        }}
      />
      <ConfirmDialog
        open={resendOpen}
        title="Gửi lại phản ánh?"
        consequence="Nếu lần gửi trước đã thành công, gửi lại sẽ tạo thêm một phản ánh trùng. Chỉ tiếp tục khi bạn đã kiểm tra danh sách và chưa thấy phản ánh này."
        confirmLabel="Xác nhận gửi lại"
        confirmDisabled={checkingImages}
        onCancel={() => setResendOpen(false)}
        onConfirm={() => {
          if (pendingFilesRef.current) return;
          setResendOpen(false);
          setFeedbackDraft((d) => ({ ...d, uncertain: false }));
          void doSubmit();
        }}
      />
    </div>
  );
}
