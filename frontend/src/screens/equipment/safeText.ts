/**
 * Chuẩn hóa chuỗi theo quy tắc Java String.strip() và làm sạch hiển thị cho tên do người dùng nhập.
 */

const JAVA_STRIP_RE =
  /^[\u0009-\u000d\u001c-\u001f\u0020\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]+|[\u0009-\u000d\u001c-\u001f\u0020\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]+$/g;

const UNSAFE_CONTROL_OR_BIDI_RE =
  /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c]/g;

export function stripJavaSemantics(value: string): string {
  return value.replace(JAVA_STRIP_RE, '');
}

export function codePointLength(value: string): number {
  return Array.from(value).length;
}

export function sanitizeDisplayText(value: string | null | undefined): string {
  if (value == null) return '';
  return String(value).replace(UNSAFE_CONTROL_OR_BIDI_RE, (ch) => {
    const hex = (ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');
    return `⟦U+${hex}⟧`;
  });
}
