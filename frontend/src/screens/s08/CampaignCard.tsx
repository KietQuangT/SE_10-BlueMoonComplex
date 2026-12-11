import type { ReactNode } from 'react';
import type { Campaign } from '../../api/voluntary';
import { StatusBadge } from '../../components/Badge';
import { formatBusinessDate, formatVndDecimal } from '../../lib/format';

export function campaignStatus(campaign: Campaign) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  if (campaign.status === 'DRAFT') return 'Nháp';
  if (campaign.status === 'CLOSED' || campaign.closesOn < today) return 'Đã kết thúc';
  return campaign.opensOn > today ? 'Sắp bắt đầu' : 'Đang mở';
}

function CampaignStatus({ campaign }: { campaign: Campaign }) {
  const label = campaignStatus(campaign);
  return <StatusBadge label={label} tone={label === 'Đang mở' ? 'paid' : label === 'Sắp bắt đầu' ? 'pending' : 'neutral'} />;
}

export function CampaignCard({ campaign }: { campaign: Campaign }) {
  return (
    <article className="s08-campaign" aria-labelledby={`campaign-${campaign.id}`}>
      <p className="field-hint">
        <time dateTime={campaign.opensOn}>{formatBusinessDate(campaign.opensOn)}</time>
        {' – '}
        <time dateTime={campaign.closesOn}>{formatBusinessDate(campaign.closesOn)}</time>
      </p>
      <h3 id={`campaign-${campaign.id}`} className="box-title">{campaign.name}</h3>
      {campaign.description && <p className="s08-description">{campaign.description}</p>}
      <CampaignStatus campaign={campaign} />
    </article>
  );
}

export function CampaignLedger({ campaigns, selectedId, disabled, onSelect, children }: {
  campaigns: Campaign[];
  selectedId?: number;
  disabled?: boolean;
  onSelect: (campaign: Campaign) => void;
  children?: ReactNode;
}) {
  return <section className="surface-box" aria-labelledby="campaign-list-title">
    <h2 id="campaign-list-title" className="box-title finance-panel-heading">Danh sách đợt vận động</h2>
    <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="campaign-list-title">
      <table className="ledger-table">
        <thead><tr><th scope="col">Tên đợt</th><th scope="col">Bắt đầu</th><th scope="col">Kết thúc</th><th scope="col" className="align-right">Tổng thu đợt này</th><th scope="col">Trạng thái</th><th scope="col" className="align-right">Chi tiết</th></tr></thead>
        <tbody>{campaigns.map((campaign) => {
          const selected = campaign.id === selectedId;
          const titleId = `campaign-${campaign.id}`;
          return <tr key={campaign.id} className={selected ? 'selected-row' : undefined}>
            <th scope="row" className="s08-campaign-name">
              <strong id={titleId} tabIndex={-1}>{campaign.name}</strong>
              {campaign.description && <p className="field-hint">{campaign.description}</p>}
            </th>
            <td><time dateTime={campaign.opensOn}>{formatBusinessDate(campaign.opensOn)}</time></td>
            <td><time dateTime={campaign.closesOn}>{formatBusinessDate(campaign.closesOn)}</time></td>
            <td className="align-right tabular">
              <strong>{formatVndDecimal(campaign.totalCollected ?? '0')}</strong>
              <p className="field-hint">{campaign.postedCount ?? 0} lượt đóng góp</p>
            </td>
            <td><CampaignStatus campaign={campaign} /></td>
            <td className="align-right">
              <button type="button" className="link-btn" disabled={disabled} aria-expanded={selected}
                aria-controls={selected ? 'campaign-details' : undefined} aria-describedby={titleId} onClick={() => onSelect(campaign)}>
                Xem chi tiết
              </button>
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {children}
  </section>;
}
