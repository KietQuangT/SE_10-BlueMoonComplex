import React from 'react';
import type { EquipmentBookingDto } from '../../api/equipment';
import { formatInstantVn } from '../../lib/format';
import { canCancelBooking, canReturnBooking } from './equipmentTime';
import { sanitizeDisplayText } from './safeText';

interface EquipmentBookingListProps {
  bookings: readonly EquipmentBookingDto[];
  mode: 'resident' | 'admin';
  nowMs: number;
  busy?: boolean;
  onCancel?: (booking: EquipmentBookingDto) => void;
  onReturn?: (booking: EquipmentBookingDto) => void;
}

function BookingStatusBadge({ status }: { status: EquipmentBookingDto['status'] }): React.ReactElement {
  switch (status) {
    case 'BOOKED':
      return <span className="eqp-status is-booked">Đã đặt</span>;
    case 'RETURNED':
      return <span className="eqp-status is-returned">Đã trả</span>;
    case 'CANCELLED':
      return <span className="eqp-status is-cancelled">Đã hủy</span>;
  }
}

export function EquipmentBookingList({
  bookings,
  mode,
  nowMs,
  busy = false,
  onCancel,
  onReturn,
}: EquipmentBookingListProps): React.ReactElement {
  const isAdmin = mode === 'admin';

  return (
    <table className="eqp-table">
      <thead>
        <tr>
          <th scope="col">Dụng cụ</th>
          {isAdmin ? <th scope="col">Mã hộ</th> : null}
          <th scope="col">Ca mượn</th>
          <th scope="col">Trạng thái</th>
          <th scope="col">Tạo lúc</th>
          <th scope="col">Trả lúc</th>
          <th scope="col">Thao tác</th>
        </tr>
      </thead>
      <tbody>
        {bookings.map((b) => {
          const canCancel = !isAdmin && canCancelBooking(b.status, b.slotStart, nowMs);
          const canReturn = isAdmin && canReturnBooking(b.status, b.slotStart, nowMs);
          const slotStarted = Date.parse(b.slotStart) <= nowMs;

          return (
            <tr key={b.id}>
              <td data-label="Dụng cụ">
                <strong>
                  <bdi>{sanitizeDisplayText(b.equipmentName)}</bdi>
                </strong>
                <small className="tabular">
                  Đơn #{b.id} · Món #{b.equipmentId}
                </small>
              </td>
              {isAdmin ? <td data-label="Mã hộ">{b.householdCode}</td> : null}
              <td data-label="Ca mượn" className="tabular">
                <strong>{formatInstantVn(b.slotStart)}</strong>
                <small>1 giờ</small>
              </td>
              <td data-label="Trạng thái">
                <BookingStatusBadge status={b.status} />
              </td>
              <td data-label="Tạo lúc" className="tabular">
                {formatInstantVn(b.createdAt)}
              </td>
              <td data-label="Trả lúc" className="tabular">
                {b.returnedAt ? formatInstantVn(b.returnedAt) : '—'}
              </td>
              <td data-label="Thao tác">
                {canCancel && onCancel ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busy}
                    onClick={() => onCancel(b)}
                  >
                    Hủy đơn
                  </button>
                ) : canReturn && onReturn ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => onReturn(b)}
                  >
                    Ghi trả
                  </button>
                ) : b.status === 'BOOKED' ? (
                  <small>{slotStarted ? 'Đã tới giờ, không thể hủy' : 'Chưa tới giờ'}</small>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
