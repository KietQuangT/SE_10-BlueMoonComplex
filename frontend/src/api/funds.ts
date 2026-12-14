import { ApiHttpError, fetchCurrentUser, getAuthenticated, sendAuthenticatedWrite } from './client';
import type { PageResponse } from './residentBilling';

// Tiền luôn là chuỗi số nguyên đồng; không đổi sang number ở bất kỳ đâu.

export type FundStatus = 'PENDING' | 'APPROVED' | 'STOPPED' | 'REJECTED';
export type FundEntryStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type FundEntryType = 'INCOME' | 'EXPENSE';

export interface Fund {
  id: number;
  name: string;
  status: FundStatus;
  openingBalance: string;
  startDate: string;
  /** null khi quỹ PENDING hoặc REJECTED: chưa có số dư, không phải 0. */
  balance: string | null;
  negative: boolean;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface FundEntry {
  id: number;
  fundId: number;
  type: FundEntryType;
  amount: string;
  entryDate: string;
  category: string | null;
  voucherNo: string;
  description: string;
  lateReason: string | null;
  status: FundEntryStatus;
  version: number;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
  cancelledAt: string | null;
}

export interface FundPublication {
  month: string;
  publishedAt: string;
  hiddenAt: string | null;
  hiddenReason: string | null;
}

/** Báo cáo tháng đã công bố: chỉ tổng thu và từng khoản chi, không có số chứng từ. */
export interface FundReport {
  fundId: number;
  fundName: string;
  month: string;
  openingBalance: string;
  totalIncome: string;
  totalExpense: string;
  closingBalance: string;
  negative: boolean;
  publishedAt: string;
  expenses: { entryDate: string; category: string; description: string; amount: string }[];
}

export interface ResidentFund {
  id: number;
  name: string;
  /** Các tháng đang hiện, mới nhất trước. */
  months: string[];
}

export interface FundInput {
  name: string;
  openingBalance: string;
  startDate: string;
}

export interface FundEntryInput {
  type: FundEntryType;
  amount: string;
  entryDate: string;
  /** Chỉ khoản chi; khoản thu không gửi khóa này. */
  category?: string;
  voucherNo: string;
  description: string;
  lateReason: string | null;
}

export interface FundActor {
  username: string;
  role: 'ADMIN' | 'ACCOUNTANT';
}

export interface FundEntryQuery {
  /** Trang tính từ 0 như API. */
  page: number;
  size: number;
  status?: FundEntryStatus | '';
  month?: string;
}

/** Tài khoản đăng nhập đã đổi trước khi gửi: chưa có yêu cầu nào được thực thi. */
export class FundActorChangedError extends Error {
  constructor() {
    super('Tài khoản đang đăng nhập đã thay đổi.');
    this.name = 'FundActorChangedError';
  }
}

/** Đã gửi nhưng không biết máy chủ có ghi hay không (mất mạng hoặc 5xx). Không được tự gửi lại. */
export class FundUnknownOutcomeError extends Error {
  constructor() {
    super('Chưa xác định được kết quả ghi.');
    this.name = 'FundUnknownOutcomeError';
  }
}

async function write<T>(
  actor: FundActor,
  url: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<T> {
  let sent = false;
  try {
    return await sendAuthenticatedWrite<T>(url, method, body, undefined, async () => {
      const current = await fetchCurrentUser();
      if (current.username !== actor.username || current.role !== actor.role) {
        throw new FundActorChangedError();
      }
      sent = true;
    });
  } catch (err) {
    if (err instanceof FundActorChangedError) throw err;
    if (sent && (!(err instanceof ApiHttpError) || err.problem.status >= 500)) {
      throw new FundUnknownOutcomeError();
    }
    throw err;
  }
}

export function fetchFunds(): Promise<Fund[]> {
  return getAuthenticated<Fund[]>('/api/v1/funds');
}

export function fetchFundEntries(fundId: number, query: FundEntryQuery): Promise<PageResponse<FundEntry>> {
  const params = new URLSearchParams({ page: String(query.page), size: String(query.size) });
  if (query.status) params.set('status', query.status);
  if (query.month) params.set('month', query.month);
  return getAuthenticated<PageResponse<FundEntry>>(`/api/v1/funds/${fundId}/entries?${params}`);
}

export function fetchFundPublications(fundId: number): Promise<FundPublication[]> {
  return getAuthenticated<FundPublication[]>(`/api/v1/funds/${fundId}/publications`);
}

export function createFund(body: FundInput, actor: FundActor): Promise<Fund> {
  return write<Fund>(actor, '/api/v1/funds', 'POST', body);
}

export function fundAction(
  fundId: number,
  action: 'approve' | 'reject' | 'stop' | 'reopen',
  actor: FundActor,
  reason?: string,
): Promise<Fund> {
  return write<Fund>(
    actor,
    `/api/v1/funds/${fundId}/${action}`,
    'POST',
    action === 'reject' ? { reason } : undefined,
  );
}

export function createFundEntry(fundId: number, body: FundEntryInput, actor: FundActor): Promise<FundEntry> {
  return write<FundEntry>(actor, `/api/v1/funds/${fundId}/entries`, 'POST', body);
}

export function updateFundEntry(entryId: number, body: FundEntryInput, actor: FundActor): Promise<FundEntry> {
  return write<FundEntry>(actor, `/api/v1/fund-entries/${entryId}`, 'PUT', body);
}

export function deleteFundEntry(entryId: number, actor: FundActor): Promise<void> {
  return write<void>(actor, `/api/v1/fund-entries/${entryId}`, 'DELETE');
}

export function approveFundEntry(entryId: number, version: number, actor: FundActor): Promise<FundEntry> {
  return write<FundEntry>(actor, `/api/v1/fund-entries/${entryId}/approve`, 'POST', { version });
}

export function rejectFundEntry(
  entryId: number,
  version: number,
  reason: string,
  actor: FundActor,
): Promise<FundEntry> {
  return write<FundEntry>(actor, `/api/v1/fund-entries/${entryId}/reject`, 'POST', { version, reason });
}

export function cancelFundEntry(entryId: number, reason: string, actor: FundActor): Promise<FundEntry> {
  return write<FundEntry>(actor, `/api/v1/fund-entries/${entryId}/cancel`, 'POST', { reason });
}

export function publishFundMonth(fundId: number, month: string, actor: FundActor): Promise<FundReport> {
  return write<FundReport>(actor, `/api/v1/funds/${fundId}/publications`, 'POST', { month });
}

export function hideFundMonth(
  fundId: number,
  month: string,
  reason: string,
  actor: FundActor,
): Promise<FundPublication> {
  return write<FundPublication>(actor, `/api/v1/funds/${fundId}/publications/${month}/hide`, 'POST', { reason });
}

export function fetchResidentFunds(): Promise<ResidentFund[]> {
  return getAuthenticated<ResidentFund[]>('/api/v1/resident/funds');
}

export function fetchResidentFundReport(fundId: number, month: string): Promise<FundReport> {
  return getAuthenticated<FundReport>(`/api/v1/resident/funds/${fundId}/reports/${month}`);
}
