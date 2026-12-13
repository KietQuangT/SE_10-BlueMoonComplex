import type { EquipmentBookingStatus } from '../../api/equipment';

export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;
export const MAX_BOOKING_AHEAD_MS = 7 * DAY_MS;

export interface BookingDateOption {
  date: string;
  topLabel: string;
  shortDate: string;
  fullLabel: string;
}

export interface PeriodGroup {
  key: 'night' | 'morning' | 'afternoon' | 'evening';
  title: string;
  rangeLabel: string;
  hours: number[];
}

export const PERIOD_GROUPS: readonly PeriodGroup[] = [
  { key: 'night', title: 'Đêm', rangeLabel: '00:00 – 06:00', hours: [0, 1, 2, 3, 4, 5] },
  { key: 'morning', title: 'Buổi sáng', rangeLabel: '06:00 – 12:00', hours: [6, 7, 8, 9, 10, 11] },
  { key: 'afternoon', title: 'Buổi chiều', rangeLabel: '12:00 – 18:00', hours: [12, 13, 14, 15, 16, 17] },
  { key: 'evening', title: 'Buổi tối', rangeLabel: '18:00 – 24:00', hours: [18, 19, 20, 21, 22, 23] },
];

const vnDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: VN_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const vnWeekdayFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIME_ZONE,
  weekday: 'short',
});

export function vnTodayDateString(nowMs = Date.now()): string {
  return vnDateFormatter.format(new Date(nowMs));
}

export function addDaysToVnDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + days);
  const dt = new Date(utc);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDateVn(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatShortDateVn(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}`;
}

export function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function formatSlotRangeLabel(hour: number): string {
  return `${formatHourLabel(hour)}–${hour === 23 ? '24:00' : formatHourLabel(hour + 1)}`;
}

export function buildSlotStartIso(dateStr: string, hour: number): string {
  return `${dateStr}T${formatHourLabel(hour)}:00+07:00`;
}

export function slotStartMs(dateStr: string, hour: number): number {
  return Date.parse(buildSlotStartIso(dateStr, hour));
}

export function buildBookingDateOptions(nowMs = Date.now()): BookingDateOption[] {
  const startDate = vnTodayDateString(nowMs);
  const endDate = vnTodayDateString(nowMs + MAX_BOOKING_AHEAD_MS);
  const options: BookingDateOption[] = [];
  let cursor = startDate;
  for (let i = 0; i <= 8 && cursor <= endDate; i += 1) {
    const topLabel =
      i === 0
        ? 'Hôm nay'
        : i === 1
          ? 'Ngày mai'
          : vnWeekdayFormatter.format(new Date(`${cursor}T12:00:00+07:00`));
    options.push({
      date: cursor,
      topLabel,
      shortDate: formatShortDateVn(cursor),
      fullLabel: formatDateVn(cursor),
    });
    cursor = addDaysToVnDate(cursor, 1);
  }
  return options;
}

export function isSlotPast(slotMs: number, nowMs = Date.now()): boolean {
  return slotMs <= nowMs;
}

export function isSlotBeyondWindow(slotMs: number, nowMs = Date.now()): boolean {
  return slotMs > nowMs + MAX_BOOKING_AHEAD_MS;
}

export function isSlotBookableTime(slotMs: number, nowMs = Date.now()): boolean {
  return slotMs > nowMs && slotMs <= nowMs + MAX_BOOKING_AHEAD_MS;
}

export function parseTakenSlotSet(takenSlots: readonly string[]): Set<number> {
  const set = new Set<number>();
  for (const raw of takenSlots) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) {
      set.add(ms);
    }
  }
  return set;
}

export function canCancelBooking(
  status: EquipmentBookingStatus,
  slotStartIso: string,
  nowMs = Date.now(),
): boolean {
  if (status !== 'BOOKED') return false;
  const startMs = Date.parse(slotStartIso);
  return Number.isFinite(startMs) && nowMs < startMs;
}

export function canReturnBooking(
  status: EquipmentBookingStatus,
  slotStartIso: string,
  nowMs = Date.now(),
): boolean {
  if (status !== 'BOOKED') return false;
  const startMs = Date.parse(slotStartIso);
  return Number.isFinite(startMs) && nowMs >= startMs;
}

/** Thời điểm tiếp theo (ms) có thể làm thay đổi trạng thái hợp lệ của ca hoặc đơn. */
export function nextHourBoundaryDelayMs(nowMs = Date.now()): number {
  const nextHour = Math.floor(nowMs / HOUR_MS) * HOUR_MS + HOUR_MS;
  return Math.max(250, nextHour - nowMs + 50);
}
