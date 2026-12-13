import { normalizeVehiclePlate } from '../../api/vehicles';

export const VISITOR_NAME_MAX = 100;

export const MSG_NAME = 'Nhập tên khách từ 1 đến 100 ký tự.';
export const MSG_VISIT_AT = 'Chọn giờ đến từ 00:00 hôm nay đến đúng 30 ngày kể từ lúc gửi.';
export const MSG_PLATE = 'Biển số phải gồm 4–15 ký tự A–Z, Đ hoặc số sau chuẩn hóa.';

/**
 * Khoảng trắng theo Java `Character.isWhitespace` (dùng bởi `String.strip()` của máy chủ):
 * có tab, xuống dòng, U+001C–U+001F, U+1680, U+2000–U+2006, U+2008–U+200A, U+2028/9, U+205F, U+3000;
 * KHÔNG có NBSP (U+00A0), figure space (U+2007) và narrow NBSP (U+202F). `\s` của JavaScript khác tập này.
 */
const JAVA_WS = '\\t\\n\\u000b\\f\\r\\u001c-\\u001f\\u0020\\u1680\\u2000-\\u2006\\u2008-\\u200a\\u2028\\u2029\\u205f\\u3000';
const STRIP_RE = new RegExp(`^[${JAVA_WS}]+|[${JAVA_WS}]+$`, 'g');

/** Giống `String.strip()` của Java: chỉ cắt hai đầu, giữ nguyên khoảng trắng bên trong. */
export function javaStrip(value: string): string {
  return value.replace(STRIP_RE, '');
}

/** Đếm theo code point (emoji và ký tự ngoài BMP tính 1), khớp `codePointCount` của Java. */
export function codePointCount(value: string): number {
  let n = 0;
  for (const _ of value) n += 1;
  return n;
}

export interface NameCheck {
  /** Tên đã cắt hai đầu — đúng giá trị sẽ gửi đi. */
  name: string;
  count: number;
  valid: boolean;
}

export function checkVisitorName(raw: string): NameCheck {
  const name = javaStrip(raw);
  const count = codePointCount(name);
  return { name, count, valid: count >= 1 && count <= VISITOR_NAME_MAX };
}

export interface PlateCheck {
  /** Ô trống hoặc chỉ có khoảng trắng hợp lệ: không gửi `plate`. */
  empty: boolean;
  /** Biển số đã chuẩn hóa, hoặc null khi trống/không hợp lệ. */
  normalized: string | null;
  valid: boolean;
}

/**
 * Dùng lại bộ chuẩn hóa biển số của phương tiện (VehiclePlate.normalize): kiểm ký tự trên chuỗi gốc
 * trước khi viết hoa, Đ giữ riêng, độ dài 4–15 tính sau chuẩn hóa. Chuỗi toàn dấu chấm/gạch nối KHÔNG
 * được coi là trống: máy chủ sẽ từ chối nó nên giao diện cũng báo lỗi.
 */
export function checkVisitorPlate(raw: string): PlateCheck {
  if (javaStrip(raw) === '') return { empty: true, normalized: null, valid: true };
  const { normalized } = normalizeVehiclePlate(raw);
  return { empty: false, normalized, valid: normalized !== null };
}
