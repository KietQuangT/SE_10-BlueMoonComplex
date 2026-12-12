import { useEffect, useState, type FormEvent } from 'react';
import { FEEDBACK_MAX_ASSIGNEE, codePointLength } from '../../api/feedback';
import { FormDialog } from '../../components/FormDialog';

export interface StartTarget {
  id: number;
  householdCode: string;
}

/**
 * Bắt đầu xử lý: người phụ trách là văn bản tự do (không phải tài khoản hệ thống) và không đổi được sau khi xác nhận.
 * `target` là bản chụp lúc mở hộp thoại để danh tính phản ánh không đổi theo dữ liệu tải lại.
 */
export function StartFeedbackDialog({
  target,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  target: StartTarget | null;
  busy: boolean;
  error: string | null;
  onSubmit: (id: number, assignee: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setValue('');
      setLocalError(null);
    }
  }, [target]);

  const length = codePointLength(value.trim());

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!target || busy) return;
    if (length < 1 || length > FEEDBACK_MAX_ASSIGNEE) {
      setLocalError('Nhập người phụ trách từ 1 đến 100 ký tự.');
      return;
    }
    onSubmit(target.id, value.trim());
  };

  const shownError = localError ?? error;

  return (
    <FormDialog
      open={target !== null}
      title="Bắt đầu xử lý"
      description="Sau khi xác nhận, không thể thay đổi người phụ trách. Cư dân sẽ nhận thông báo khi trạng thái được cập nhật."
      submitLabel="Xác nhận bắt đầu"
      busy={busy}
      onSubmit={submit}
      onCancel={onCancel}
    >
      {target ? (
        <>
          <p className="fb-muted">Phản ánh #{target.id} · {target.householdCode}</p>
          <label htmlFor="fb-assignee">Người phụ trách *</label>
          <p id="fb-assignee-hint" className="fb-hint">Nhập tên người hoặc tổ phụ trách.</p>
          <input
            id="fb-assignee"
            type="text"
            className="input"
            autoComplete="off"
            value={value}
            placeholder="Ví dụ: Tổ kỹ thuật"
            aria-invalid={shownError ? true : undefined}
            aria-describedby={`fb-assignee-hint fb-assignee-count${shownError ? ' fb-assignee-error' : ''}`}
            onChange={(e) => {
              setLocalError(null);
              setValue(e.target.value);
            }}
          />
          <span id="fb-assignee-count" className={`fb-counter${length > FEEDBACK_MAX_ASSIGNEE ? ' over' : ''}`}>
            {length}/{FEEDBACK_MAX_ASSIGNEE} ký tự
          </span>
          {shownError ? <p id="fb-assignee-error" className="fb-error" role="alert">{shownError}</p> : null}
        </>
      ) : null}
    </FormDialog>
  );
}
