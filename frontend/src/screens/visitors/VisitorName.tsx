/**
 * Hiển thị tên khách an toàn (D50). Máy chủ cố ý nhận ký tự điều khiển và ký tự định hướng RTL,
 * nên React escape HTML là chưa đủ: các ký tự đó có thể đảo thứ tự chữ hoặc làm hai tên khác nhau
 * trông giống nhau. Tên luôn được render như văn bản (không dangerouslySetInnerHTML), nằm trong
 * <bdi> để hướng chữ không lan ra giao diện xung quanh, và ký tự nguy hiểm/vô hình được thay bằng
 * nhãn nhìn thấy được `[U+202E]`. Giá trị lưu trữ không bị thay đổi.
 *
 * Không thay ZWJ/ZWNJ (U+200D/U+200C): chúng cần cho emoji ghép và chữ Ba Tư/Ấn Độ hợp lệ.
 */
import type { ReactNode } from 'react';

// C0, DEL, C1; dấu định hướng LRM/RLM/ALM; LRE/RLE/PDF/LRO/RLO; isolate LRI/RLI/FSI/PDI;
// dấu phân dòng/đoạn; khoảng rộng bằng 0 (ZWSP, word joiner và họ, BOM).
// Thêm các ký tự định dạng/ô trống dễ dùng để giả tên: soft hyphen, CGJ, chỗ giữ Hangul, U+180E, U+2065,
// braille trống, Hangul filler, chú thích xen dòng, và khối ký tự thẻ (U+E0000–E007F).
const HIDDEN_RE = new RegExp(
  '[\\u0000-\\u001f\\u007f-\\u009f\\u00ad\\u034f\\u061c\\u115f\\u1160\\u180e\\u200b\\u200e\\u200f\\u2028\\u2029\\u202a-\\u202e\\u2060-\\u2069\\u2800\\u3164\\ufeff\\ufff9-\\ufffb\\u{e0000}-\\u{e007f}]',
  'u',
);
const HIDDEN_G = new RegExp(HIDDEN_RE.source, 'gu');

export type NameSegment = { kind: 'text'; text: string } | { kind: 'hidden'; label: string };

const label = (ch: string): string => `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;

export function hasHiddenChars(name: string): boolean {
  return HIDDEN_RE.test(name);
}

/** Tách tên thành đoạn chữ thường và đoạn ký tự bị che; ghép lại các đoạn chữ luôn ra đúng phần còn lại của tên. */
export function splitVisitorName(name: string): NameSegment[] {
  const out: NameSegment[] = [];
  let last = 0;
  for (const m of name.matchAll(HIDDEN_G)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ kind: 'text', text: name.slice(last, at) });
    out.push({ kind: 'hidden', label: label(m[0]) });
    last = at + m[0].length;
  }
  if (last < name.length) out.push({ kind: 'text', text: name.slice(last) });
  return out;
}

/** Bản chuỗi thuần (dùng cho aria-label, nội dung hộp thoại…): ký tự bị che thành `[U+202E]`. */
export function visitorNameAsText(name: string): string {
  return name.replace(HIDDEN_G, (ch) => `[${label(ch)}]`);
}

export function VisitorName({ value, className }: { value: string; className?: string }): ReactNode {
  return (
    <bdi className={className}>
      {splitVisitorName(value).map((seg, i) =>
        seg.kind === 'text' ? (
          seg.text
        ) : (
          <span key={i} className="vis-hidden-char" title={`Ký tự điều khiển hoặc ẩn ${seg.label}`}>
            [{seg.label}]
          </span>
        ),
      )}
    </bdi>
  );
}
