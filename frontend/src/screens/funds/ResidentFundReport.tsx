import React, { useRef, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import { messageForError } from '../../api/errors';
import { fetchResidentFundReport, fetchResidentFunds, type FundReport } from '../../api/funds';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatBusinessDate, formatInstantVn, formatPeriod, formatVnd } from '../../lib/format';
import { sanitizeDisplayText } from '../equipment/safeText';
import { Free, Grouped, useLoad } from './fundShared';
import './funds.css';

/** Báo cáo quỹ đã công bố. Mọi con số lấy nguyên từ máy chủ, không tính lại. */
export function ResidentFundReport(): React.ReactElement {
  const [fundId, setFundId] = useState<number | null>(null);
  const [month, setMonth] = useState('');
  const [notice, setNotice] = useState('');
  const funds = useLoad('resident-funds', fetchResidentFunds);
  const fund = funds.data?.find((item) => item.id === fundId) ?? funds.data?.[0];
  const shownMonth = fund ? (fund.months.includes(month) ? month : fund.months[0]) : undefined;

  const reportKey = fund && shownMonth ? `${fund.id}|${shownMonth}` : null;
  const latestKey = useRef(reportKey);
  latestKey.current = reportKey;
  const report = useLoad(reportKey, () =>
    fetchResidentFundReport(fund!.id, shownMonth!).catch((err) => {
      const code = err instanceof ApiHttpError ? err.problem.code : undefined;
      // Tháng vừa bị ẩn: danh sách đang giữ đã cũ. Phản hồi của tháng đã rời thì bỏ qua.
      if (code === 'FUND_REPORT_NOT_FOUND' && latestKey.current === reportKey) {
        setNotice(messageForError(err));
        void funds.reload();
      }
      // Câu chung của INVALID_FILTER nói về bộ lọc; ở báo cáo, lỗi là tháng.
      if (err instanceof ApiHttpError && code === 'INVALID_FILTER') {
        throw new ApiHttpError({ ...err.problem, code: 'FUND_REPORT_MONTH_INVALID' });
      }
      throw err;
    }),
  );

  function select(nextFund: number, nextMonth: string) {
    setFundId(nextFund);
    setMonth(nextMonth);
    setNotice('');
  }

  return (
    <div className="wayfinding-page fund-page fund-resident">
      <ScreenHeader
        screenCode="V2-51"
        contract="api-live"
        title="Báo cáo quỹ"
        description="Các kỳ đã công bố cho cư dân."
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setNotice('');
              void funds.reload();
              void report.reload();
            }}
          >
            Tải lại
          </button>
        }
      />

      {notice ? (
        <div className="fund-notice is-danger" role="alert">
          <p>{notice}</p>
        </div>
      ) : null}

      {funds.error ? (
        <ErrorRetryPanel message={funds.error} onRetry={() => void funds.reload()} />
      ) : !funds.data ? (
        <SkeletonRows rows={4} />
      ) : !fund || !shownMonth ? (
        <EmptyStatePanel title="Chưa có báo cáo công khai" description="Báo cáo sẽ xuất hiện khi Ban quản trị công bố." />
      ) : (
        <>
          <div className="surface-box fund-report-select">
            <label>
              <span className="field-label">Chọn quỹ</span>
              <select
                className="select"
                value={fund.id}
                onChange={(event) => select(Number(event.target.value), '')}
              >
                {funds.data.map((item) => (
                  <option key={item.id} value={item.id}>
                    {sanitizeDisplayText(item.name)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="field-label">Chọn tháng</span>
              <select className="select" value={shownMonth} onChange={(event) => select(fund.id, event.target.value)}>
                {fund.months.map((value) => (
                  <option key={value} value={value}>
                    {formatPeriod(value)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {report.error ? (
            <ErrorRetryPanel message={report.error} onRetry={() => void report.reload()} />
          ) : !report.data ? (
            <SkeletonRows rows={5} />
          ) : (
            <Statement report={report.data} />
          )}
        </>
      )}
    </div>
  );
}

function Statement({ report }: { report: FundReport }) {
  const totals = [
    ['Số dư đầu tháng', report.openingBalance],
    ['Tổng thu', report.totalIncome],
    ['Tổng chi', report.totalExpense],
    ['Số dư cuối tháng', report.closingBalance],
  ] as const;

  return (
    <article className="surface-box fund-statement">
      <div className="fund-statement-head">
        <div>
          <div className="fund-statement-kicker">
            <strong>Tháng {formatPeriod(report.month)}</strong>
            <span className="badge badge-paid">Đã công bố</span>
          </div>
          <h2><Free text={report.fundName} /></h2>
        </div>
        <small>Công bố: {formatInstantVn(report.publishedAt)}</small>
      </div>

      <dl className="fund-report-rows">
        {totals.map(([label, amount], index) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={`tabular${index === 3 && report.negative ? ' danger-text' : ''}`}>
              <Grouped text={formatVnd(amount)} />
            </dd>
          </div>
        ))}
      </dl>
      {report.negative ? (
        <p className="fund-negative" role="status">
          <strong>Số dư cuối tháng đang âm.</strong>
        </p>
      ) : null}

      <div className="fund-expenses-head">
        <h3>Chi tiết khoản chi</h3>
        <small>{report.expenses.length} khoản</small>
      </div>
      {report.expenses.length === 0 ? (
        <p className="text-secondary">Không có khoản chi</p>
      ) : (
        <div className="table-scroll">
          <table className="fund-expenses">
            <thead>
              <tr>
                <th scope="col">Ngày chi</th>
                <th scope="col">Loại chi phí / nội dung</th>
                <th scope="col" className="fund-money">Số tiền</th>
              </tr>
            </thead>
            <tbody>
              {report.expenses.map((expense, index) => (
                // Báo cáo không có mã khoản; danh sách cố định theo kỳ đã khóa.
                <tr key={index}>
                  <td className="tabular">{formatBusinessDate(expense.entryDate)}</td>
                  <td>
                    <span className="fund-main"><Free text={expense.category} /></span>
                    <span className="fund-sub"><Free text={expense.description} /></span>
                  </td>
                  <td className="fund-money"><Grouped text={formatVnd(expense.amount)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="fund-footnote">Khoản thu chỉ được công khai dưới dạng tổng. Số liệu của kỳ đã khóa sổ.</p>
    </article>
  );
}
