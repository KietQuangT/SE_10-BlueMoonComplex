import type { FeedbackDto } from '../../api/feedback';
import { Icon } from '../../components/Icon';
import { formatInstantVn } from '../../lib/format';
import { FeedbackStatusMark, excerpt } from './feedbackShared';

/** Một hàng đọc được bằng bàn phím; chọn theo id thật của phản ánh. */
export function FeedbackRow({
  item,
  showHousehold,
  selected,
  onSelect,
}: {
  item: FeedbackDto;
  showHousehold?: boolean;
  selected?: boolean;
  onSelect: (id: number) => void;
}) {
  return (
    <li>
      <button
        type="button"
        data-feedback-id={item.id}
        className={`fb-row${selected ? ' active' : ''}`}
        aria-pressed={selected === undefined ? undefined : selected}
        onClick={() => onSelect(item.id)}
      >
        <span className="fb-row-line">
          <span className="fb-ref">#{item.id}{showHousehold ? ` · ${item.householdCode}` : ''}</span>
          <FeedbackStatusMark status={item.status} />
        </span>
        <span className="fb-excerpt">{excerpt(item.description)}</span>
        <span className="fb-meta">
          <time dateTime={item.createdAt}>{formatInstantVn(item.createdAt)}</time>
          <span className="fb-meta-item">
            <Icon name="image" size={14} />
            {item.images.length} ảnh
          </span>
          {item.assignee ? <span className="fb-wrap">Phụ trách: {item.assignee}</span> : null}
        </span>
      </button>
    </li>
  );
}
