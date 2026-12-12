import { useState } from 'react';
import type { FeedbackImageInfo, FeedbackRole } from '../../api/feedback';
import { FeedbackImageViewer } from './FeedbackImageViewer';
import { useFeedbackImages } from './feedbackShared';

/**
 * Ảnh của bản ghi đang chọn, tải lười theo từng ảnh. Một ảnh lỗi không làm mất chi tiết hay ảnh khác.
 * `images` rỗng có thể là chưa từng đính kèm hoặc đã bị dọn: máy chủ không phân biệt nên không khẳng định.
 */
export function FeedbackImageGallery({
  role,
  feedbackId,
  images,
}: {
  role: FeedbackRole;
  feedbackId: number;
  images: readonly FeedbackImageInfo[];
}) {
  const states = useFeedbackImages(role, feedbackId, images);
  const [viewing, setViewing] = useState<number | null>(null);

  if (images.length === 0) {
    return <p className="fb-hint">Không có ảnh đính kèm.</p>;
  }

  return (
    <>
      <p className="fb-hint">Chạm vào ảnh để xem lớn. Có thể xoay ảnh khi xem.</p>
      <ul className="fb-gallery">
        {images.map((img, i) => {
          const state = states[img.id];
          return (
            <li key={img.id}>
              {state?.status === 'ready' ? (
                <button type="button" className="fb-thumb" aria-label={`Xem ảnh ${i + 1}`} onClick={() => setViewing(i)}>
                  <img src={state.url} alt={`Ảnh phản ánh ${i + 1}`} />
                  <span className="fb-thumb-index">{i + 1}</span>
                </button>
              ) : state?.status === 'missing' ? (
                <div className="fb-thumb-state" role="status">Ảnh không còn khả dụng.</div>
              ) : state?.status === 'error' ? (
                <div className="fb-thumb-state" role="alert">{state.message}</div>
              ) : (
                <div className="fb-thumb-state" role="status" aria-busy="true">Đang tải ảnh {i + 1}…</div>
              )}
            </li>
          );
        })}
      </ul>
      {viewing !== null ? (
        <FeedbackImageViewer
          images={images}
          states={states}
          index={Math.min(viewing, images.length - 1)}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </>
  );
}
