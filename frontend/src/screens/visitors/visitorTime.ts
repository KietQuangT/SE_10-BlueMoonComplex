/**
 * Giờ đến của khách (V2-40). Khớp VisitorService.register(): múi giờ Asia/Ho_Chi_Minh,
 * nhỏ nhất = 00:00 của ngày hiện tại (giờ VN), lớn nhất = bây giờ + đúng 30 × 24 giờ; hai đầu đều hợp lệ.
 *
 * Việt Nam cố định UTC+7 (không có giờ mùa hè), nên mọi phép tính dùng `now + 7h` với getUTC*;
 * không bao giờ dùng múi giờ của trình duyệt. Mọi hàm nhận `nowMs` để test bằng đồng hồ giả.
 */
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * HOUR_MS;

export const VISIT_WINDOW_DAYS = 30;

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

function vnParts(ms: number) {
  const d = new Date(ms + VN_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

/** `YYYY-MM-DD` của ngày theo giờ Việt Nam. */
export function vnDateString(ms: number): string {
  const p = vnParts(ms);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** Thời điểm 00:00 (giờ VN) của ngày hiện tại — mốc nhỏ nhất, tính cả mốc. */
export function vnDayStartMs(nowMs: number): number {
  return Math.floor((nowMs + VN_OFFSET_MS) / DAY_MS) * DAY_MS - VN_OFFSET_MS;
}

/** Mốc lớn nhất, tính cả mốc: đúng 30 ngày kể từ lúc kiểm tra (không phải cuối ngày thứ 30). */
export function visitMaxMs(nowMs: number): number {
  return nowMs + VISIT_WINDOW_DAYS * DAY_MS;
}

/** Giá trị `min`/`max` cho ô ngày gốc của trình duyệt (chỉ gợi ý; kiểm tra chính xác nằm ở validateVisitAt). */
export function visitDateInputBounds(nowMs: number): { min: string; max: string } {
  return { min: vnDateString(nowMs), max: vnDateString(visitMaxMs(nowMs)) };
}

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

/** `YYYY-MM-DD` chặt chẽ; ngày không có thật (30/02, 31/04…) bị từ chối thay vì bị Date tự cuộn sang tháng sau. */
export function parseDateInput(value: string): DateParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const probe = new Date(Date.UTC(2000, month - 1, day));
  probe.setUTCFullYear(year);
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return { year, month, day };
}

export interface TimeParts {
  hour: number;
  minute: number;
  second: number;
}

/** `HH:mm` hoặc `HH:mm:ss`. */
export function parseTimeInput(value: string): TimeParts | null {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  const second = m[3] === undefined ? 0 : Number(m[3]);
  if (hour > 23 || minute > 59 || second > 59) return null;
  return { hour, minute, second };
}

export type VisitAtResult =
  | { ok: true; iso: string; ms: number }
  | { ok: false; reason: 'incomplete' | 'invalid' | 'out-of-range' };

/**
 * Ngày và giờ người dùng chọn là giờ treo tường Việt Nam. Trả về chuỗi gửi lên
 * (`2026-12-20T18:30:00+07:00`) và thời điểm tương ứng, hoặc lý do bị từ chối.
 */
export function validateVisitAt(date: string, time: string, nowMs: number): VisitAtResult {
  if (!date || !time) return { ok: false, reason: 'incomplete' };
  const d = parseDateInput(date);
  const t = parseTimeInput(time);
  if (!d || !t) return { ok: false, reason: 'invalid' };
  const iso = `${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}T${pad(t.hour)}:${pad(t.minute)}:${pad(t.second)}+07:00`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return { ok: false, reason: 'invalid' };
  if (ms < vnDayStartMs(nowMs) || ms > visitMaxMs(nowMs)) return { ok: false, reason: 'out-of-range' };
  return { ok: true, iso, ms };
}

/** Thời điểm ứng với ngày + giờ đã chọn (chưa kiểm khoảng cho phép) — chỉ để hiển thị dòng xác nhận. */
export function visitInstantMs(date: string, time: string): number | null {
  const r = validateVisitAt(date, time, 0);
  if (r.ok) return r.ms;
  if (r.reason !== 'out-of-range') return null;
  const d = parseDateInput(date)!;
  const t = parseTimeInput(time)!;
  return Date.parse(`${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}T${pad(t.hour)}:${pad(t.minute)}:${pad(t.second)}+07:00`);
}

/** `dd/MM/yyyy HH:mm` theo giờ Việt Nam, dùng cho dòng xác nhận dưới ô chọn ngày giờ. */
export function formatVnDateTime(ms: number): string {
  const p = vnParts(ms);
  return `${pad(p.day)}/${pad(p.month)}/${pad(p.year, 4)} ${pad(p.hour)}:${pad(p.minute)}`;
}
