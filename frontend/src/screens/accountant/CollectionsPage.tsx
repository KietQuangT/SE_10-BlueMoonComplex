import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonRows } from '../../components/StateFrame';
import { formatVnd, formatBusinessDate, formatPeriod, normalizeApartmentCode } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import type { InvoiceRecord, PaymentTransaction } from '../../types/domain';

export function CollectionsPage({ readOnly = false }: { readOnly?: boolean }) {
  const { invoices, collectInvoiceCashDemo, forcedUiState } = useAppState();

  const [searchTerm, setSearchTerm] = useState('');
  const [viewedId, setViewedId] = useState<number | null>(null);
  const balanceHeading = useRef<HTMLHeadingElement>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recentReceipt, setRecentReceipt] = useState<PaymentTransaction | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const unpaidInvoices = invoices.filter((i) => i.status === 'CHUA_DONG');

  const filteredInvoices = searchTerm.trim()
    ? unpaidInvoices.filter((i) => {
        const query = searchTerm.trim().toLowerCase();
        const normalized = normalizeApartmentCode(searchTerm.trim()).toLowerCase();
        return (
          i.apartmentCode.toLowerCase().includes(query) ||
          i.apartmentCode.toLowerCase().includes(normalized)
        );
      })
    : unpaidInvoices;
  const viewedInvoice = invoices.find((invoice) => invoice.id === viewedId);

  useEffect(() => {
    if (viewedId != null) balanceHeading.current?.focus();
  }, [viewedId]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
  };

  const handleInitiateCollect = (inv: InvoiceRecord) => {
    setErrorBanner(null);
    setRecentReceipt(null);
    setSelectedInvoice(inv);
    setNote('');
  };

  const handleConfirmCollect = () => {
    if (!selectedInvoice) return;
    setIsSubmitting(true);

    try {
      const receipt = collectInvoiceCashDemo(selectedInvoice.id, note.trim() || undefined);
      setIsSubmitting(false);
      setSelectedInvoice(null);
      if (receipt) {
        setRecentReceipt(receipt);
      }
    } catch {
      setIsSubmitting(false);
      setErrorBanner('Khoản này đã được thu trước đó hoặc hệ thống đang xử lý giao dịch đồng thời.');
      setSelectedInvoice(null);
    }
  };

  if (forcedUiState === 'loading') {
    return (
      <div className="wayfinding-page finance-page">
        <ScreenHeader
          screenCode="M-21"
          contract="assumed"
          tierLabel="Mức C"
          title={readOnly ? 'Tra cứu thu tiền' : 'Thu tiền mặt tại quầy'}
          description="Ghi nhận thanh toán tiền mặt trực tiếp cho các hóa đơn phí dịch vụ."
        />
        <SkeletonRows rows={4} />
      </div>
    );
  }

  if (forcedUiState === 'error') {
    return (
      <div className="wayfinding-page finance-page">
        <ScreenHeader
          screenCode="M-21"
          contract="assumed"
          tierLabel="Mức C"
          title={readOnly ? 'Tra cứu thu tiền' : 'Thu tiền mặt tại quầy'}
          description="Ghi nhận thanh toán tiền mặt trực tiếp cho các hóa đơn phí dịch vụ."
        />
        <ErrorRetryPanel onRetry={() => window.location.reload()} />
      </div>
    );
  }

  return (
    <div className="wayfinding-page finance-page">
      <ScreenHeader
        screenCode="M-21"
        contract="assumed"
        tierLabel="Mức C"
        title={readOnly ? 'Tra cứu thu tiền' : 'Thu tiền mặt tại quầy'}
        description="Tìm căn hộ, kiểm tra khoản còn nợ và xác nhận tiền mặt đã nhận."
      />

      {errorBanner && (
        <div className="notice-box notice-danger mb-6">
          <p>{errorBanner}</p>
        </div>
      )}

      <p className="notice-box notice-info">{readOnly ? 'Ban quản trị chỉ tra cứu các giao dịch thu tiền.' : 'Kiểm tra căn hộ và số tiền trước khi xác nhận thu tiền mặt.'}</p>

      <section className="surface-box" aria-labelledby="demo-collections-title">
        <div className="box-toolbar">
          <h2 id="demo-collections-title" className="box-title">Các khoản đang nợ phí ({filteredInvoices.length} khoản)</h2>
          <form onSubmit={handleSearchSubmit} className="filter-row finance-search">
            <label className="inline-field">
              <Icon name="search" size={16} />
              <input type="search" aria-label="Mã căn hộ cần thu" className="input" value={searchTerm} placeholder="Mã căn hộ (A01, B05…)" onChange={(event) => setSearchTerm(event.target.value)} />
            </label>
            <button type="submit" className="btn btn-secondary">Tìm kiếm</button>
          </form>
        </div>
        {filteredInvoices.length === 0 ? (
          <EmptyStatePanel
            title="Không có khoản nợ nào"
            description={searchTerm.trim()
              ? `Không tìm thấy khoản nợ nào cho căn "${searchTerm}".`
              : 'Hiện tại tất cả các căn hộ đã hoàn thành nghĩa vụ đóng phí.'}
          />
        ) : (
          <div className="table-scroll" tabIndex={0} role="region" aria-labelledby="demo-collections-title">
            <table className="ledger-table">
              <thead><tr>
                <th scope="col">Căn hộ</th>
                <th scope="col">Kỳ hóa đơn</th>
                <th scope="col">Chi tiết các khoản</th>
                <th scope="col" className="align-right">Tổng phải thu</th>
                <th scope="col">Hạn nộp</th>
                <th scope="col" className="align-right">Chi tiết</th>
              </tr></thead>
              <tbody>{filteredInvoices.map((invoice) => (
                <tr key={invoice.id} className={invoice.id === viewedId ? 'selected-row' : undefined}>
                  <td><strong>{invoice.apartmentCode}</strong></td>
                  <td className="tabular">{formatPeriod(invoice.period)}</td>
                  <td>{invoice.lines.map((line, index) => <div key={index}>{line.feeName}: <span className="tabular">{formatVnd(line.amount)}</span></div>)}</td>
                  <td className="align-right"><strong>{formatVnd(invoice.remaining)}</strong></td>
                  <td className="tabular">{formatBusinessDate(invoice.dueDate)}</td>
                  <td><div className="row-actions justify-end">
                    <button type="button" className="link-btn" onClick={() => setViewedId(invoice.id)} aria-label={`Xem ${invoice.apartmentCode}, kỳ ${formatPeriod(invoice.period)}`}>Xem</button>
                    {!readOnly && <button type="button" onClick={() => handleInitiateCollect(invoice)} className="btn btn-secondary">Đã thu tiền</button>}
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      {(viewedInvoice || recentReceipt) && <div className="s09-detail">
        {viewedInvoice && <section className="surface-box s09-balance" aria-labelledby="demo-collections-balance">
          <h2 className="box-title finance-panel-heading" id="demo-collections-balance" ref={balanceHeading} tabIndex={-1}>Căn {viewedInvoice.apartmentCode} · Kỳ {formatPeriod(viewedInvoice.period)}</h2>
          <div className="surface-box-pad s09-balance-body">
            <dl className="s09-due"><dt>Số tiền còn nợ</dt><dd className="station-figure">{formatVnd(viewedInvoice.remaining)}</dd></dl>
            <dl className="s09-totals">
              <div><dt>Tổng hóa đơn</dt><dd>{formatVnd(viewedInvoice.total)}</dd></div>
              <div><dt>Đã thanh toán</dt><dd>{formatVnd(viewedInvoice.paid)}</dd></div>
              <div><dt>Hạn nộp</dt><dd>{formatBusinessDate(viewedInvoice.dueDate)}</dd></div>
            </dl>
            {!readOnly && viewedInvoice.status === 'CHUA_DONG' && <div className="s09-actions">
              <button type="button" className="btn btn-primary" onClick={() => handleInitiateCollect(viewedInvoice)}>Ghi nhận thu tiền</button>
            </div>}
          </div>
        </section>}
        {recentReceipt && <section className="surface-box" aria-labelledby="demo-collections-receipt" role="status">
          <h2 className="box-title finance-panel-heading" id="demo-collections-receipt">Biên lai thu phí</h2>
          <div className="surface-box-pad s09-balance-body">
            <p className="field-hint">TX-{recentReceipt.id} · Căn {recentReceipt.apartmentCode} · Kỳ {formatPeriod(recentReceipt.period)}</p>
            <strong className="station-figure">{formatVnd(recentReceipt.amount)}</strong>
            <p className="field-hint">
              {recentReceipt.receivedBy} · {new Date(recentReceipt.paidAt).toLocaleTimeString('vi-VN')}{' '}
              {new Date(recentReceipt.paidAt).toLocaleDateString('vi-VN')}
            </p>
            {recentReceipt.note && <p className="field-hint">Ghi chú: {recentReceipt.note}</p>}
          </div>
        </section>}
      </div>}

      <ConfirmDialog open={!!selectedInvoice}
        title={`Xác nhận thu tiền căn ${selectedInvoice?.apartmentCode ?? ''}`}
        consequence={`Kỳ ${formatPeriod(selectedInvoice?.period)} · ${formatVnd(selectedInvoice?.remaining ?? '0')}. Kiểm đếm tiền mặt trước khi ghi nhận.`}
        confirmLabel="Xác nhận đã thu tiền" busy={isSubmitting}
        onCancel={() => setSelectedInvoice(null)} onConfirm={() => void handleConfirmCollect()}>
        <p className="field-hint">Ở chế độ Demo, thao tác này ghi nhận toàn bộ khoản còn nợ.</p>
        <label className="form-field" htmlFor="collection-note">Ghi chú giao dịch (không bắt buộc)
          <input id="collection-note" className="input" value={note} disabled={isSubmitting} onChange={(e) => setNote(e.target.value)} />
        </label>
      </ConfirmDialog>
    </div>
  );
}
