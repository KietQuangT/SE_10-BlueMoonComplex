/**
 * Kiểm tra phía client, khớp FundService (strip kiểu Java, đếm code point). Máy chủ vẫn là nơi quyết.
 */
import type { FundEntryInput, FundEntryType, FundInput, FundPublication } from '../../api/funds';
import { vnTodayDateString } from '../equipment/equipmentTime';
import { codePointCount, javaStrip } from '../visitors/visitorValidation';

export interface FundForm {
  name: string;
  openingBalance: string;
  startDate: string;
}

export interface EntryForm {
  type: FundEntryType;
  amount: string;
  entryDate: string;
  category: string;
  voucherNo: string;
  description: string;
  lateReason: string;
}

export interface EntryRules {
  startDate: string;
  /** Ngày (giờ VN) khoản được ghi lần đầu; khoản mới là hôm nay. */
  createdDate: string;
  today: string;
  lockedThrough: string | null;
  /** Ngày khoản hiện lưu trên máy chủ khi đang sửa. */
  originalDate?: string;
}

export type Errors<T> = Partial<Record<keyof T, string>>;
export type Checked<B, F> = { body: B; errors?: undefined } | { body?: undefined; errors: Errors<F> };

/** Ngày theo giờ Việt Nam của một mốc thời gian UTC. */
export function vnDateOf(instant: string): string {
  return vnTodayDateString(new Date(instant).getTime());
}

export function isMoney(raw: string, allowZero: boolean): boolean {
  return (allowZero ? /^(0|[1-9][0-9]{0,17})$/ : /^[1-9][0-9]{0,17}$/).test(raw);
}

function isDate(raw: string, today: string): boolean {
  if (!/^2[0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(raw) || raw > today) return false;
  const parsed = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(raw);
}

function inRange(value: string, max: number): boolean {
  const count = codePointCount(value);
  return count >= 1 && count <= max;
}

export function checkReason(raw: string): { reason: string; error?: string } {
  const reason = javaStrip(raw);
  return inRange(reason, 255) ? { reason } : { reason, error: 'Nhập lý do từ 1 đến 255 ký tự.' };
}

export function lockedThroughOf(publications: readonly FundPublication[]): string | null {
  return publications.reduce<string | null>(
    (max, { month }) => (max === null || month > max ? month : max),
    null,
  );
}

export function isLocked(date: string, lockedThrough: string | null): boolean {
  return lockedThrough !== null && date.slice(0, 7) <= lockedThrough;
}

export function checkFundForm(form: FundForm, today: string): Checked<FundInput, FundForm> {
  const errors: Errors<FundForm> = {};
  const name = javaStrip(form.name);
  if (!inRange(name, 100)) errors.name = 'Nhập tên quỹ từ 1 đến 100 ký tự.';
  if (!isMoney(form.openingBalance, true)) {
    errors.openingBalance = 'Nhập số nguyên đồng không âm, tối đa 18 chữ số.';
  }
  if (!isDate(form.startDate, today)) errors.startDate = 'Chọn ngày hợp lệ, không ở tương lai.';
  return Object.keys(errors).length
    ? { errors }
    : { body: { name, openingBalance: form.openingBalance, startDate: form.startDate } };
}

export function checkEntryForm(form: EntryForm, rules: EntryRules): Checked<FundEntryInput, EntryForm> {
  const errors: Errors<EntryForm> = {};
  const category = javaStrip(form.category);
  const voucherNo = javaStrip(form.voucherNo);
  const description = javaStrip(form.description);
  const lateReason = javaStrip(form.lateReason);

  if (!isMoney(form.amount, false)) errors.amount = 'Nhập số nguyên đồng lớn hơn 0, tối đa 18 chữ số.';

  if (!isDate(form.entryDate, rules.today)) {
    errors.entryDate = 'Chọn ngày hợp lệ, không ở tương lai.';
  } else if (form.entryDate < rules.startDate) {
    errors.entryDate = 'Ngày khoản trước ngày bắt đầu quỹ.';
  } else if (
    isLocked(form.entryDate, rules.lockedThrough) ||
    (rules.originalDate !== undefined && isLocked(rules.originalDate, rules.lockedThrough))
  ) {
    errors.entryDate = 'Tháng đã khóa, không thể thực hiện thao tác này.';
  }

  if (form.type === 'EXPENSE' && !inRange(category, 100)) {
    errors.category = 'Nhập loại chi phí từ 1 đến 100 ký tự.';
  }
  if (!inRange(voucherNo, 50)) errors.voucherNo = 'Nhập số chứng từ từ 1 đến 50 ký tự.';
  if (!inRange(description, 500)) errors.description = 'Nhập mô tả từ 1 đến 500 ký tự.';

  if (codePointCount(lateReason) > 255) {
    errors.lateReason = 'Lý do ghi muộn tối đa 255 ký tự.';
  } else if (!lateReason && form.entryDate && form.entryDate < rules.createdDate) {
    errors.lateReason = 'Nhập lý do ghi muộn.';
  }

  if (Object.keys(errors).length) return { errors };
  return {
    body: {
      type: form.type,
      amount: form.amount,
      entryDate: form.entryDate,
      ...(form.type === 'EXPENSE' ? { category } : {}),
      voucherNo,
      description,
      lateReason: lateReason || null,
    },
  };
}

/** Các tháng "YYYY-MM" từ tháng bắt đầu quỹ tới tháng của `today`, mới nhất trước. */
export function monthsSince(startDate: string, today: string): string[] {
  const start = startDate.slice(0, 7);
  let [year, month] = today.slice(0, 7).split('-').map(Number);
  const months: string[] = [];
  for (;;) {
    const value = `${year}-${String(month).padStart(2, '0')}`;
    if (value < start) return months;
    months.push(value);
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
}

export type PublishTag = 'Đã ẩn' | 'Chưa công bố' | 'Đã khóa, chưa công bố';

/** Tháng đã kết thúc (giờ VN) và chưa đang hiện; máy chủ vẫn là nơi quyết định. */
export function publishCandidates(
  startDate: string,
  today: string,
  publications: FundPublication[],
): { month: string; tag: PublishTag }[] {
  const lock = lockedThroughOf(publications);
  return monthsSince(startDate, today)
    .filter((month) => month < today.slice(0, 7))
    .flatMap((month) => {
      const known = publications.find((item) => item.month === month);
      if (known && !known.hiddenAt) return [];
      const tag: PublishTag = known ? 'Đã ẩn' : lock === null || month > lock ? 'Chưa công bố' : 'Đã khóa, chưa công bố';
      return [{ month, tag }];
    });
}
