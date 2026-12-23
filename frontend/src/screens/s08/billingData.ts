import { periodInvoices, periodPreview, periodSubmission, type Line, type Period, type Submission } from '../../api/billing';
import type { ImportService } from '../../api/feeImports';
import { formatVndDecimal, sumVndStrings } from '../../lib/format';

export interface Bill { householdCode: string; apartmentCode: string; areaM2: string | null; lines: Line[]; total: string; status?: string }
export type Exclusion = NonNullable<Submission['exclusions']>[number];
export interface Bills {
  households: Bill[];
  exclusions: Exclusion[];
  missing: NonNullable<Submission['missingImports']>;
  total: string;
  householdCount: number;
  version: number | null;
  revision: number | null;
}
export interface Fee { feeTypeId: number | null; code: string; name: string; method: string; excludable: boolean; excludedCount: number; importMode: string | null }

export const STATUS_LABEL: Record<string, string> = { DRAFT: 'Nháp', PENDING_APPROVAL: 'Chờ duyệt', ISSUED: 'Đã phát hành', CANCELLED: 'Đã hủy' };
export const METHOD_LABEL: Record<string, string> = { PER_HOUSEHOLD: 'Cố định mỗi hộ', AREA: 'Theo diện tích', PER_MEMBER: 'Theo số thành viên', PER_VEHICLE: 'Theo dữ liệu xe', IMPORTED: 'Nhập theo từng hộ' };
const UNIT: Record<string, string> = { PER_HOUSEHOLD: 'hộ', AREA: 'm²', PER_MEMBER: 'người', PER_VEHICLE: 'xe' };
export const serviceOf = (code: string): ImportService | null =>
  code === 'ELECTRICITY_FEE' ? 'ELECTRICITY' : code === 'WATER_FEE' ? 'WATER' : code === 'INTERNET_FEE' ? 'INTERNET' : null;
export const monthLabel = (period: string) => period.split('-').reverse().join('/');
export const lineOf = (bill: Bill | undefined, code: string) => bill?.lines.find((l) => l.feeTypeCode === code);
export const unitText = (method: string, unitPrice?: string) =>
  method === 'IMPORTED' ? 'Theo từng hộ' : unitPrice == null ? '—' : `${formatVndDecimal(unitPrice)} / ${UNIT[method] ?? 'tháng'}`;
export const feeLines = (bills: Bills, code: string) => bills.households.flatMap((h) => h.lines.filter((l) => l.feeTypeCode === code));
// Tiền là số nguyên đồng (DECIMAL(24,0)); bỏ đuôi ".00" nếu có vì sumVndStrings chỉ giữ chữ số.
export const sumAmounts = (amounts: string[]) => sumVndStrings(amounts.map((a) => a.replace(/\.0+$/, '')));
export const feeTotal = (bills: Bills, code: string) => sumAmounts(feeLines(bills, code).map((l) => l.amount));

// ponytail: tải mọi trang (100 hộ/trang) để tìm hộ và cộng theo khoản phí mà không đổi backend;
// đủ cho một chung cư vài trăm hộ, lớn hơn thì cần API tìm và tổng theo khoản.
export async function allPages<R>(load: (page: number) => Promise<R>, totalPages: (r: R) => number): Promise<R[]> {
  const first = await load(0);
  const rest: R[] = [];
  for (let page = 1; page < totalPages(first); page++) rest.push(await load(page));
  return [first, ...rest];
}

const fromSubmissions = (pages: Submission[]): Bills => ({
  households: pages.flatMap((p) => p.households.content),
  exclusions: pages[0].exclusions ?? [],
  missing: pages[0].missingImports ?? [],
  total: pages[0].total,
  householdCount: pages[0].householdCount,
  version: pages[0].version,
  revision: pages[0].revision,
});

export async function loadBills(period: Period, revision: number | null): Promise<Bills> {
  if (revision !== null) return fromSubmissions(await allPages((p) => periodSubmission(period.id, revision, p, 100), (r) => r.households.totalPages));
  if (period.status === 'ISSUED' || period.status === 'CANCELLED') {
    const pages = await allPages((p) => periodInvoices(period.id, p, 100), (r) => r.totalPages);
    const invoices = pages.flatMap((p) => p.content);
    // Danh sách miễn nằm ở bản trình đã phát hành; thiếu nó thì hóa đơn vẫn xem được.
    const submitted = period.latestRevision > 0 ? await periodSubmission(period.id, period.latestRevision, 0, 1).catch(() => null) : null;
    return {
      households: invoices.map((i) => ({ householdCode: i.householdCode, apartmentCode: i.apartmentCode, areaM2: i.lines.find((l) => l.areaM2)?.areaM2 ?? null, lines: i.lines, total: i.total, status: i.status })),
      exclusions: submitted?.exclusions ?? [],
      missing: [],
      total: sumAmounts(invoices.map((i) => i.total)),
      householdCount: invoices.length,
      version: null,
      revision: null,
    };
  }
  return fromSubmissions(await allPages((p) => periodPreview(period.id, p, 100), (r) => r.households.totalPages));
}

/** Khoản phí suy từ hóa đơn và danh sách miễn, cho kỳ không còn API /charges. */
export function feesFromBills(bills: Bills): Fee[] {
  const seen = new Map<string, Fee>();
  const add = (code: string, name: string, method: string) => {
    if (!seen.has(code)) seen.set(code, { feeTypeId: null, code, name, method, excludable: serviceOf(code) !== null || code.startsWith('CUSTOM_'), excludedCount: 0, importMode: null });
  };
  bills.households.forEach((h) => h.lines.forEach((l) => add(l.feeTypeCode, l.feeTypeName, l.calculationMethod ?? '')));
  // Khoản mà mọi hộ đều được miễn không có dòng nào trên hóa đơn.
  bills.exclusions.forEach((x) => add(x.feeTypeCode, x.feeTypeName, serviceOf(x.feeTypeCode) ? 'IMPORTED' : ''));
  return [...seen.values()];
}
