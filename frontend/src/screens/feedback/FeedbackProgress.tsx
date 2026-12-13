import type { FeedbackDto, FeedbackStatus } from '../../api/feedback';
import { formatInstantVn } from '../../lib/format';
import { STATUS_LABEL } from './feedbackShared';

const STEPS: FeedbackStatus[] = ['NEW', 'IN_PROGRESS', 'COMPLETED'];

/**
 * Ba bước Mới → Đang xử lý → Đã hoàn thành. Chỉ dùng mốc thời gian máy chủ có thật:
 * createdAt dưới "Mới" và completedAt dưới "Đã hoàn thành" (không có startedAt, ước tính hay phần trăm).
 */
export function FeedbackProgress({ item }: { item: Pick<FeedbackDto, 'status' | 'createdAt' | 'completedAt'> }) {
  const current = STEPS.indexOf(item.status);
  return (
    <ol className="fb-steps" aria-label="Tiến độ xử lý">
      {STEPS.map((step, index) => {
        const done = index <= current;
        const now = index === current;
        const time = step === 'NEW' ? item.createdAt : step === 'COMPLETED' ? item.completedAt : null;
        return (
          <li
            key={step}
            className={`fb-step${done ? ' done' : ''}${now ? ' now' : ''}`}
            aria-current={now ? 'step' : undefined}
          >
            <span className="fb-step-dot" aria-hidden="true" />
            <span className="fb-step-label">{STATUS_LABEL[step]}</span>
            {time ? <time className="fb-step-time" dateTime={time}>{formatInstantVn(time)}</time> : null}
          </li>
        );
      })}
    </ol>
  );
}
