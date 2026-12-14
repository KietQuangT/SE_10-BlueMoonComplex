import React, { useEffect, useRef, useState } from 'react';
import type { Fund, FundEntry, FundEntryStatus, FundStatus } from '../../api/funds';
import { messageForError } from '../../api/errors';
import { formatVnd } from '../../lib/format';
import { sanitizeDisplayText } from '../equipment/safeText';
import { useEquipmentCallFailure } from '../equipment/useEquipmentCallFailure';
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

/** Tải theo `key`; phản hồi của key hoặc lần gọi cũ bị bỏ. `reload` trả true khi tải thành công. */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const onFailure = useEquipmentCallFailure();
  const [state, setState] = useState<{ key: string | null; data?: T; error?: string }>({ key: null });
  const sequence = useRef(0);
  const latest = useRef({ key, load });
  latest.current = { key, load };

  async function reload(): Promise<boolean> {
    const current = ++sequence.current;
    const { key: requested, load: run } = latest.current;
    if (requested === null) return true;
    try {
      const data = await run();
      if (current !== sequence.current) return false;
      setState({ key: requested, data });
      return true;
    } catch (err) {
      if (current !== sequence.current) return false;
      onFailure(err);
      setState({ key: requested, error: messageForError(err) });
      return false;
    }
  }

  useEffect(() => {
    void reload();
    return () => {
      sequence.current += 1;
    };
  }, [key]);

  const fresh = state.key === key;
  return { data: fresh ? state.data : undefined, error: fresh ? state.error : undefined, reload };
}
