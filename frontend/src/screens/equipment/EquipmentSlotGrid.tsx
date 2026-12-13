import React from 'react';
import {
  formatHourLabel,
  formatSlotRangeLabel,
  isSlotBeyondWindow,
  isSlotPast,
  PERIOD_GROUPS,
  slotStartMs,
} from './equipmentTime';

interface EquipmentSlotGridProps {
  selectedDate: string;
  takenTimestamps: ReadonlySet<number>;
  selectedHour: number | null;
  nowMs: number;
  disabledReason?: 'inactive' | 'unknown' | 'busy' | null;
  onSelectHour: (hour: number) => void;
}

export function EquipmentSlotGrid({
  selectedDate,
  takenTimestamps,
  selectedHour,
  nowMs,
  disabledReason = null,
  onSelectHour,
}: EquipmentSlotGridProps): React.ReactElement {
  return (
    <div className="eqp-periods">
      {PERIOD_GROUPS.map((group) => (
        <section key={group.key} className="eqp-period" aria-label={group.title}>
          <h3>
            {group.title} <small>{group.rangeLabel}</small>
          </h3>
          <div className="eqp-slot-grid">
            {group.hours.map((hour) => {
              const startMs = slotStartMs(selectedDate, hour);
              const past = isSlotPast(startMs, nowMs);
              const beyond = isSlotBeyondWindow(startMs, nowMs);
              const taken = takenTimestamps.has(startMs);
              const isSelected = selectedHour === hour;
              const disabled = past || beyond || taken || disabledReason !== null;

              const statusText = past
                ? 'Đã qua'
                : beyond
                  ? 'Ngoài 7 ngày'
                  : taken
                    ? 'Đã đặt'
                    : disabledReason === 'inactive'
                      ? 'Hộ đã ngừng'
                      : disabledReason === 'unknown'
                        ? 'Chờ kiểm tra'
                        : isSelected
                          ? 'Đang chọn'
                          : 'Còn trống';

              const isFree = !past && !beyond && !taken && disabledReason === null && !isSelected;

              return (
                <button
                  key={hour}
                  type="button"
                  className={`eqp-slot${taken && !past && !beyond ? ' taken' : ''}${past ? ' past' : ''}${beyond ? ' beyond' : ''}${isFree ? ' free' : ''}`}
                  aria-label={`${formatSlotRangeLabel(hour)}, ${statusText.toLowerCase()}`}
                  aria-pressed={isSelected}
                  disabled={disabled}
                  onClick={() => onSelectHour(hour)}
                >
                  <span>{formatHourLabel(hour)}</span>
                  <small>{statusText}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
