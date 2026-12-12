import type { ReactNode } from 'react';
import type { FeedbackDto, FeedbackRole } from '../../api/feedback';
import { formatInstantVn } from '../../lib/format';
import { FeedbackImageGallery } from './FeedbackImageGallery';
import { FeedbackProgress } from './FeedbackProgress';
import { FeedbackStatusMark, PURGED_DESCRIPTION } from './feedbackShared';

/**
 * Chi tiết dùng chung cho cư dân và Ban quản trị. Máy chủ không có endpoint chi tiết nên chỉ dùng bản ghi
 * đã có từ danh sách hoặc phản hồi thao tác. Không hiển thị danh tính người gửi (API không trả).
 */
export function FeedbackDetail({
  item,
  role,
  actions,
}: {
  item: FeedbackDto;
  role: FeedbackRole;
  actions?: ReactNode;
}) {
  return (
    <article className="fb-detail" aria-labelledby={`fb-detail-${item.id}`}>
      <header className="fb-detail-head">
        <div>
          <p className="fb-muted">Phản ánh</p>
          <h2 id={`fb-detail-${item.id}`} className="fb-detail-title">#{item.id}</h2>
        </div>
        <FeedbackStatusMark status={item.status} />
      </header>

      <dl className="fb-facts">
        <div><dt>Mã hộ khi gửi</dt><dd>{item.householdCode}</dd></div>
        <div><dt>Ngày gửi</dt><dd>{formatInstantVn(item.createdAt)}</dd></div>
        <div><dt>Người phụ trách</dt><dd className="fb-wrap">{item.assignee ?? 'Chưa phân công'}</dd></div>
        <div><dt>Ngày hoàn thành</dt><dd>{formatInstantVn(item.completedAt)}</dd></div>
      </dl>

      <section className="fb-section" aria-labelledby={`fb-desc-${item.id}`}>
        <h3 id={`fb-desc-${item.id}`}>Nội dung phản ánh</h3>
        {item.description === null ? (
          <p className="fb-hint">{PURGED_DESCRIPTION}</p>
        ) : (
          <p className="fb-description">{item.description}</p>
        )}
      </section>

      <section className="fb-section" aria-labelledby={`fb-img-${item.id}`}>
        <h3 id={`fb-img-${item.id}`}>Ảnh đính kèm</h3>
        <FeedbackImageGallery role={role} feedbackId={item.id} images={item.images} />
      </section>

      <section className="fb-section" aria-labelledby={`fb-prog-${item.id}`}>
        <h3 id={`fb-prog-${item.id}`}>Tiến độ xử lý</h3>
        <FeedbackProgress item={item} />
      </section>

      {actions ? <div className="fb-actions">{actions}</div> : null}
    </article>
  );
}
