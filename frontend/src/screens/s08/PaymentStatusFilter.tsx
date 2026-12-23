import { FILTER_OPTIONS, type PaymentFilter } from './liveCollection';

export function PaymentStatusFilter({ value, onChange }: { value: PaymentFilter; onChange: (value: PaymentFilter) => void }) {
  return <select className="select" aria-label="Lọc theo tình trạng nộp" value={value} onChange={(e) => onChange(e.target.value as PaymentFilter)}>
    {FILTER_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select>;
}
