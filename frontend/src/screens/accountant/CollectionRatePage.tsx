import { useState } from 'react';
import { StatusBadge } from '../../components/Badge';
import { OpenQuestions, ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatVnd } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';

export function CollectionRatePage() {
  const { invoices, forcedUiState } = useAppState();

  const [selectedPeriod, setSelectedPeriod] = useState('2026-10');

  // Compute stats for selected period
  const periodInvoices = invoices.filter((i) => i.period === selectedPeriod);
  const periodTotalRequired = periodInvoices.reduce((sum, inv) => sum + BigInt(inv.total), 0n);
  const periodTotalPaid = periodInvoices.reduce((sum, inv) => sum + BigInt(inv.paid), 0n);
  const periodTotalRemaining = periodInvoices.reduce((sum, inv) => sum + BigInt(inv.remaining), 0n);

  const ratePercent =
    periodTotalRequired > 0n
      ? ((Number(periodTotalPaid) / Number(periodTotalRequired)) * 100).toFixed(1)
      : '0.0';

  if (forcedUiState === 'loading') {
    return (
      <div className="wayfinding-page finance-page">
        <ScreenHeader
          screenCode="M-22"
          contract="assumed"
          tierLabel="Mức C"
          title="Báo cáo tỷ lệ thu phí"
          description="Thống kê tỷ lệ hoàn thành thu các khoản phí dịch vụ theo từng kỳ."
        />
        <SkeletonRows rows={4} />
      </div>
    );
  }

  if (forcedUiState === 'error') {
    return (
      <div className="wayfinding-page finance-page">
        <ScreenHeader
          screenCode="M-22"
          contract="assumed"
          tierLabel="Mức C"
          title="Báo cáo tỷ lệ thu phí"
          description="Thống kê tỷ lệ hoàn thành thu các khoản phí dịch vụ theo từng kỳ."
        />
        <ErrorRetryPanel onRetry={() => window.location.reload()} />
      </div>
    );
  }

  return (
    <div className="wayfinding-page finance-page">
      <ScreenHeader
          screenCode="M-22"
          contract="assumed"
          tierLabel="Mức C"
          title="Báo cáo tỷ lệ thu phí"
          description="Theo dõi số tiền đã thu, còn nợ và tỷ lệ hoàn thành theo kỳ."
          actions={<button
            disabled aria-describedby="collection-export-note"
            className="btn btn-primary"
          >
            <span>Xuất bảng Excel</span>
          </button>}
        />

      <div className="notice-box notice-warning mb-6">
        <p className="font-semibold">Công thức tỷ lệ thu: Chờ chốt quy tắc</p>
        <p className="text-sm mt-1">
          Chưa có quy định chính thức về mẫu số của tỷ lệ: tính theo tổng số tiền phải thu bắt buộc hay tính theo số lượng căn hộ? Các khoản tự nguyện hiện được hạch toán tách rời và không nằm trong mẫu số này.
        </p>
      </div>

      <p id="collection-export-note" className="field-hint mb-4">Xuất bảng Excel chưa khả dụng. Số liệu của kỳ đã chọn hiển thị bên dưới.</p>

      <section className="surface-box" aria-label="Tình hình thu theo kỳ">
        <div className="box-toolbar">
          <label htmlFor="collection-report-period" className="inline-field">
            Chọn kỳ thu phí
            <select id="collection-report-period" value={selectedPeriod} onChange={(event) => setSelectedPeriod(event.target.value)} className="select">
              <option value="2026-10">Kỳ 10/2026</option>
              <option value="2026-09">Kỳ 09/2026</option>
              <option value="2026-08">Kỳ 08/2026</option>
            </select>
          </label>
          <span className="field-hint">{periodInvoices.length} căn đã được phát hành hóa đơn</span>
        </div>

        {periodInvoices.length === 0 ? (
          <EmptyStatePanel title="Không có dữ liệu hóa đơn" description={`Kỳ ${selectedPeriod} chưa có hóa đơn nào được phát hành.`} />
        ) : (
          <>
            <div className="surface-box-pad">
              <h2 className="box-title">Tình hình thu theo kỳ</h2>
              <div className="finance-report-rate">
                <span>{selectedPeriod}</span>
                <progress max={100} value={Number(ratePercent)} aria-label="Tỷ lệ hoàn thành thu" />
                <strong className="tabular">{ratePercent} %</strong>
              </div>
              <dl className="s09-totals finance-report-totals">
                <div><dt>Tổng tiền đã thu</dt><dd>{formatVnd(periodTotalPaid.toString())}</dd></div>
                <div><dt>Tổng công nợ còn lại</dt><dd>{formatVnd(periodTotalRemaining.toString())}</dd></div>
              </dl>
              <p className="field-hint">Tỷ lệ tính trên tổng tiền phải thu bắt buộc và không gồm đóng góp tự nguyện.</p>
            </div>

            <div className="table-scroll" tabIndex={0} role="region" aria-label="Chi tiết theo từng căn hộ">
              <table className="ledger-table">
                <caption className="sr-only">Chi tiết theo từng căn hộ trong kỳ {selectedPeriod}</caption>
                <thead><tr>
                  <th scope="col">Căn hộ</th>
                  <th scope="col" className="align-right">Phải thu</th>
                  <th scope="col" className="align-right">Đã nộp</th>
                  <th scope="col" className="align-right">Còn nợ</th>
                  <th scope="col">Trạng thái</th>
                </tr></thead>
                <tbody>{periodInvoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td><strong>Căn {invoice.apartmentCode}</strong></td>
                    <td className="align-right">{formatVnd(invoice.total)}</td>
                    <td className="align-right">{formatVnd(invoice.paid)}</td>
                    <td className="align-right">{formatVnd(invoice.remaining)}</td>
                    <td><StatusBadge tone={invoice.status === 'DA_DONG' ? 'paid' : 'pending'} label={invoice.status === 'DA_DONG' ? 'Đã đóng đủ' : 'Chưa đóng'} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <OpenQuestions
        items={[
          {
            code: 'Q10',
            text: 'Công thức tính tỷ lệ thu phí tính theo số tiền (Doanh thu thu được / Doanh thu dự kiến) hay theo số căn hộ (Số hộ đã đóng / Tổng số hộ)?',
            owner: 'Quân / Sơn',
          },
          {
            code: 'Q10.1',
            text: 'Các khoản thu nộp muộn của các kỳ trước được kết chuyển vào tỷ lệ của kỳ phát sinh hay kỳ hiện tại?',
            owner: 'Quân / Kiệt',
          },
        ]}
      />
    </div>
  );
}
