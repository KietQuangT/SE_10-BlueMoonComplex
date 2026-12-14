import React from 'react';
import type { Fund, FundEntry, FundEntryStatus, FundStatus } from '../../api/funds';
import { formatVnd } from '../../lib/format';
import { sanitizeDisplayText } from '../equipment/safeText';
import { isLocked } from './fundValidation';

export const STATUS_LABELS: Record<FundStatus | FundEntryStatus, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  STOPPED: 'Đã ngừng',
  CANCELLED: 'Đã hủy',
};

const STATUS_CLASS: Record<FundStatus | FundEntryStatus, string> = {
  PENDING: 'badge-pending',
  APPROVED: 'badge-paid',
  REJECTED: 'badge-danger',
  STOPPED: 'badge-neutral',
  CANCELLED: 'badge-danger',
};

export function Status({ status }: { status: FundStatus | FundEntryStatus }): React.ReactElement {
  return <span className={`badge ${STATUS_CLASS[status]}`}>{STATUS_LABELS[status]}</span>;
}

/** Chữ do người dùng nhập: hiện ký tự điều khiển/đảo chiều và cô lập hướng chữ. */
export function Free({ text }: { text: string | null }): React.ReactElement {
  return <bdi>{sanitizeDisplayText(text)}</bdi>;
}

/** Số dài xuống dòng sau dấu chấm nhóm nghìn, không cắt giữa một nhóm. */
export function Grouped({ text }: { text: string }): React.ReactElement {
  return (
    <>
      {text.split('.').map((part, index) => (
        <React.Fragment key={index}>
          {index ? (
            <>
              .<wbr />
            </>
          ) : null}
          {/* NBSP giữ chữ "đ" đi cùng nhóm số cuối. */}
          {part.replace(' đ', ' đ')}
        </React.Fragment>
      ))}
    </>
  );
}

/** Số dư null là "chưa có", không được hiện thành 0 đ. */
export function balanceText(fund: Fund, missing: string): string {
  return fund.balance === null ? missing : formatVnd(fund.balance);
}

export interface EntryActions {
  edit: boolean;
  remove: boolean;
  approve: boolean;
  reject: boolean;
  cancel: boolean;
}

/** lockedThrough === undefined: chưa biết mốc khóa, nên chặn mọi thao tác phụ thuộc mốc. */
export function entryActions(
  role: 'ADMIN' | 'ACCOUNTANT',
  fund: Fund,
  entry: FundEntry,
  lockedThrough: string | null | undefined,
): EntryActions {
  const open =
    fund.status === 'APPROVED' && lockedThrough !== undefined && !isLocked(entry.entryDate, lockedThrough);
  const pending = entry.status === 'PENDING';
  const accountant = role === 'ACCOUNTANT';
  return {
    edit: accountant && pending && open,
    remove: accountant && pending,
    approve: !accountant && pending && open,
    reject: !accountant && pending,
    cancel: !accountant && entry.status === 'APPROVED' && open,
  };
}
