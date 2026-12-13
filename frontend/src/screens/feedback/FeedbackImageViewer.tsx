import { useEffect, useRef, useState } from 'react';
import type { FeedbackImageInfo } from '../../api/feedback';
import { Icon } from '../../components/Icon';
import type { ImageViewState } from './feedbackShared';

/**
 * Xem ảnh lớn bằng <dialog> gốc (Esc đóng, giữ focus trong hộp thoại). Xoay chỉ là hiển thị bằng CSS:
 * không sửa ảnh gốc, không gửi gì lên máy chủ. Dùng lại object URL của thư viện nên không tự giữ URL riêng.
 */
export function FeedbackImageViewer({
  images,
  states,
  index,
  onIndexChange,
  onClose,
}: {
  images: readonly FeedbackImageInfo[];
  states: Record<number, ImageViewState>;
  index: number;
  onIndexChange: (next: number) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const rotateRef = useRef<HTMLButtonElement | null>(null);
  const [rotation, setRotation] = useState(0);
  const total = images.length;
  const image = images[index];
  const state = image ? states[image.id] : undefined;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      previous?.focus();
    };
  }, []);

  // Ảnh bị dọn khi đang xem: đóng thay vì giữ nội dung đã mất.
  useEffect(() => {
    if (total === 0) onClose();
  }, [total, onClose]);

  // Nút Trước/Sau bị vô hiệu ở đầu/cuối dãy: giữ tiêu điểm trong hộp thoại thay vì để rơi ra ngoài.
  useEffect(() => {
    const active = document.activeElement;
    const lost = active === document.body || (active instanceof HTMLButtonElement && active.disabled);
    if (lost) rotateRef.current?.focus();
  }, [index]);

  const go = (next: number) => {
    if (next < 0 || next >= total) return;
    setRotation(0);
    onIndexChange(next);
  };

  const sideways = rotation % 180 !== 0;

  return (
    <dialog
      ref={dialogRef}
      className="fb-viewer"
      aria-labelledby="fb-viewer-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(index - 1);
        else if (e.key === 'ArrowRight') go(index + 1);
      }}
    >
      <div className="fb-viewer-head">
        <h2 id="fb-viewer-title" className="fb-viewer-title" aria-live="polite">Ảnh {index + 1}/{total}</h2>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          <Icon name="close" size={16} /> Đóng ảnh
        </button>
      </div>
      <div className="fb-viewer-stage" style={{ ['--rotation' as string]: `${rotation}deg` }}>
        {state?.status === 'ready' ? (
          <img
            className={`fb-viewer-img${sideways ? ' sideways' : ''}`}
            src={state.url}
            alt={`Ảnh phản ánh ${index + 1}`}
          />
        ) : state?.status === 'loading' || state === undefined ? (
          <p role="status">Đang tải ảnh…</p>
        ) : state.status === 'missing' ? (
          <p role="alert">Ảnh không còn khả dụng.</p>
        ) : (
          <p role="alert">{state.message}</p>
        )}
      </div>
      <p className="fb-viewer-hint">Xoay chỉ thay đổi cách xem, không sửa ảnh gốc.</p>
      <div className="fb-viewer-actions">
        <button type="button" className="btn btn-secondary" disabled={index <= 0} onClick={() => go(index - 1)}>
          Trước
        </button>
        <button type="button" ref={rotateRef} className="btn btn-secondary" onClick={() => setRotation((r) => (r + 90) % 360)}>
          <Icon name="rotate" size={16} /> Xoay ảnh
        </button>
        <button type="button" className="btn btn-secondary" disabled={index >= total - 1} onClick={() => go(index + 1)}>
          Sau
        </button>
      </div>
    </dialog>
  );
}
