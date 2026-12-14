import React from 'react';
import type { Fund, FundActor, FundPublication } from '../../api/funds';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatInstantVn, formatPeriod } from '../../lib/format';
import type { FundDialogState } from './FundDialogs';
import { Free } from './fundShared';

/** Tab "Công bố theo tháng": ADMIN công bố và ẩn, kế toán chỉ đọc. */
export function FundPublications({ fund, role, publications, error, disabled, onRetry, onOpen }: {
  fund: Fund;
  role: FundActor['role'];
  /** undefined: chưa tải được, không được coi là "chưa có kỳ". */
  publications: FundPublication[] | undefined;
  error: string | undefined;
  disabled: boolean;
  onRetry: () => void;
  onOpen: (dialog: FundDialogState) => void;
}): React.ReactElement {
  const admin = role === 'ADMIN';
  const publishable = admin && fund.status === 'APPROVED' && publications !== undefined && !disabled;
  const hideable = admin && (fund.status === 'APPROVED' || fund.status === 'STOPPED') && !disabled;

  return (
    <div className="surface-box">
      <div className="box-toolbar">
        <div>
          <h2 className="box-title">Các kỳ đã công bố hoặc ẩn</h2>
          <p className="fund-hint">Khóa sổ không đồng nghĩa với công khai. Không có bản xem trước.</p>
        </div>
        {admin ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!publishable}
            onClick={() => onOpen({ kind: 'publish', fund, publications: publications! })}
          >
            Công bố tháng
          </button>
        ) : (
          <span className="topbar-meta">Chỉ đọc</span>
        )}
      </div>

      {error ? (
        <ErrorRetryPanel message={error} onRetry={onRetry} />
      ) : !publications ? (
        <SkeletonRows rows={3} />
      ) : publications.length === 0 ? (
        <EmptyStatePanel title="Chưa có kỳ công bố" description="Tháng đã công bố sẽ xuất hiện tại đây." />
      ) : (
        <div className="table-scroll">
          <table className="fund-publications">
            <thead>
              <tr>
                <th scope="col">Kỳ</th>
                <th scope="col">Hiển thị cư dân</th>
                <th scope="col">Khóa sổ</th>
                <th scope="col">Công bố lúc</th>
                <th scope="col">Ẩn lúc / lý do</th>
                {admin ? <th scope="col">Thao tác</th> : null}
              </tr>
            </thead>
            <tbody>
              {publications.map((item) => (
                <tr key={item.month}>
                  <td data-label="Kỳ"><strong className="tabular">{formatPeriod(item.month)}</strong></td>
                  <td data-label="Hiển thị cư dân">
                    <span className={`badge ${item.hiddenAt ? 'badge-neutral' : 'badge-paid'}`}>
                      {item.hiddenAt ? 'Đã ẩn' : 'Đã công bố'}
                    </span>
                  </td>
                  <td data-label="Khóa sổ">Đã khóa</td>
                  <td data-label="Công bố lúc" className="tabular">{formatInstantVn(item.publishedAt)}</td>
                  <td data-label="Ẩn lúc / lý do">
                    {item.hiddenAt ? (
                      // Một khối để ở màn hẹp nhãn bên trái, giờ và lý do xếp dọc bên phải.
                      <div>
                        <span className="fund-main tabular">{formatInstantVn(item.hiddenAt)}</span>
                        <span className="fund-sub"><Free text={item.hiddenReason} /></span>
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  {admin ? (
                    <td data-label="Thao tác">
                      {item.hiddenAt ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={!publishable}
                          onClick={() => onOpen({ kind: 'publish', fund, publications, month: item.month })}
                        >
                          Công bố lại
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={!hideable}
                          onClick={() => onOpen({ kind: 'hide', fund, month: item.month })}
                        >
                          Ẩn
                        </button>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="fund-footnote fund-publications-note">
        Có thể công bố bù hoặc bỏ qua tháng. Công bố tháng M khóa cả M và các tháng trước, kể cả khi báo cáo chưa hiển thị cho cư dân.
      </p>
    </div>
  );
}
