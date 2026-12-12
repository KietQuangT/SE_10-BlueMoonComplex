import React from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { formatPeriod, formatVnd } from '../../lib/format';
import type { ResidentPaymentRequest } from '../../api/paymentRequests';
import './paymentLedger.css';

interface CreatePaymentRequestDialogProps {
  open: boolean;
  scope: 'ALL' | 'SINGLE';
  amount: string;
  invoiceCount?: number;
  period?: string;
  existingPending: ResidentPaymentRequest | null;
  busy: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function CreatePaymentRequestDialog({
  open,
  scope,
  amount,
  invoiceCount,
  period,
  existingPending,
  busy,
  error,
  onConfirm,
  onCancel,
}: CreatePaymentRequestDialogProps): React.ReactElement {
  const scopeDesc =
    scope === 'ALL'
      ? `Toàn bộ công nợ hiện tại${invoiceCount ? ` (${invoiceCount} hóa đơn)` : ''}. Số tiền chính thức do máy chủ tính tại thời điểm tạo yêu cầu.`
      : `Một hóa đơn kỳ ${formatPeriod(period)}. Số tiền chính thức do máy chủ tính tại thời điểm tạo yêu cầu.`;

  return (
    <ConfirmDialog
      open={open}
      title="Tạo yêu cầu thanh toán"
      consequence={scopeDesc}
      confirmLabel="Tạo yêu cầu"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <div className="v223-money" style={{ marginBottom: '12px' }}>
        {formatVnd(amount)}
      </div>

      {error ? (
        <div className="notice-box notice-danger" role="alert" style={{ marginBottom: '12px' }}>
          {error}
        </div>
      ) : null}

      <div className="v223-notice" role="note" style={{ marginBottom: existingPending ? '10px' : 0 }}>
        <Icon name="info" size={17} />
        <div>
          <strong>MÔ PHỎNG</strong>
          <p>Không có tiền thật được chuyển. Chỉ kế toán mới xác nhận và ghi nhận thanh toán.</p>
        </div>
      </div>

      {existingPending ? (
        <div className="v223-notice v223-notice-warn" role="note">
          <Icon name="alert" size={17} />
          <div>
            <strong>Yêu cầu đang chờ sẽ bị hủy</strong>
            <p>
              Khi tạo yêu cầu mới thành công, yêu cầu #{existingPending.requestId} (
              {formatVnd(existingPending.amount)}) đang chờ sẽ bị hủy và thay thế.
            </p>
          </div>
        </div>
      ) : null}
    </ConfirmDialog>
  );
}
