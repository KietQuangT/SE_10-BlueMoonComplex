import React from 'react';
import type { BookingDateOption } from './equipmentTime';

interface EquipmentDateSelectorProps {
  options: readonly BookingDateOption[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  disabled?: boolean;
}

export function EquipmentDateSelector({
  options,
  selectedDate,
  onSelectDate,
  disabled = false,
}: EquipmentDateSelectorProps): React.ReactElement {
  return (
    <section className="eqp-control-group">
      <div className="eqp-control-head">
        <h2>
          <span className="eqp-step">1.</span>Chọn ngày
        </h2>
        <small className="text-secondary">Giờ Việt Nam</small>
      </div>
      <div className="eqp-date-grid" role="group" aria-label="Ngày mượn">
        {options.map((opt) => (
          <button
            key={opt.date}
            type="button"
            className="eqp-date-btn"
            aria-pressed={selectedDate === opt.date}
            aria-label={`${opt.topLabel}, ${opt.fullLabel}`}
            disabled={disabled}
            onClick={() => onSelectDate(opt.date)}
          >
            <small>{opt.topLabel}</small>
            <strong>{opt.shortDate}</strong>
          </button>
        ))}
      </div>
      <p className="eqp-control-note">Đặt trước tối đa 7 ngày.</p>
    </section>
  );
}
