import { memo } from 'react';
import { Icon } from '../../components/Icon';
import { formatAreaM2, formatVndDecimal } from '../../lib/format';
import { PAYMENT_META, percentPaid, type LiveHousehold } from './liveCollection';

export const HouseholdPaymentCard = memo(function HouseholdPaymentCard({ household, onDetail }: { household: LiveHousehold; onDetail: (invoiceId: number) => void }) {
  const meta = PAYMENT_META[household.paymentStatus];
  const percent = percentPaid(household.total, household.settled);
  return <article className={`bill-invoice bill-live-card ${meta.tone}`}>
    <h3>{household.apartmentCode}</h3>
    <small>{household.householdCode}{household.areaM2 ? ` · ${formatAreaM2(household.areaM2)}` : ''}</small>
    <span className="bill-pay-tag">{meta.label}</span>
    <dl>
      {household.lines.map((line) => <div key={line.feeTypeCode}><dt>{line.feeTypeName}</dt><dd>{formatVndDecimal(line.amount)}</dd></div>)}
      <div className="sum"><dt>Phải thu</dt><dd>{formatVndDecimal(household.total)}</dd></div>
      <div><dt>Đã nộp</dt><dd>{formatVndDecimal(household.settled)}</dd></div>
      <div className="bill-pay-due"><dt>Còn lại</dt><dd>{formatVndDecimal(household.remaining)}</dd></div>
    </dl>
    <div className="bill-pay-progress" role="progressbar" aria-label={`Đã nộp ${household.apartmentCode}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <i style={{ width: `${percent}%` }} />
    </div>
    <small>Đã nộp {percent}%</small>
    <button type="button" className="btn btn-ghost btn-sm" aria-label={`Chi tiết ${household.householdCode}`} onClick={() => onDetail(household.invoiceId)}><Icon name="chevron" size={14} /> Chi tiết</button>
  </article>;
});
