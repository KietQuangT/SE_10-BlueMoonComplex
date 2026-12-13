import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import {
  VISITOR_DEFAULT_SIZE,
  VISITOR_PAGE_SIZES,
  fetchVisitorPage,
  visitorErrorMessage,
  type VisitorActor,
  type VisitorDto,
  type VisitorPage,
  type VisitorRole,
} from '../../api/visitors';
import { formatInstantVn } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { VisitorName } from './VisitorName';

export interface VisitorLoadError {
  message: string;
  code?: string;
  status?: number;
  requestId?: string;
}

function toLoadError(err: unknown): VisitorLoadError {
  if (err instanceof ApiHttpError) {
    return { message: visitorErrorMessage(err), code: err.problem.code, status: err.problem.status, requestId: err.problem.requestId };
  }
  return { message: visitorErrorMessage(err) };
}

/**
 * Danh sách khách thăm theo trang của máy chủ (trang tính từ 0). Không sắp xếp lại, không phân trang cục bộ.
 * Phản hồi cũ không được ghi đè phản hồi mới: mỗi lần tải có số thế hệ; đổi tài khoản/hộ/vai hoặc rời màn
 * hình làm mọi phản hồi đang bay bị bỏ, và dữ liệu của phạm vi cũ bị xóa ngay.
 */
export function useVisitorPage(role: VisitorRole) {
  const { user, handleCallFailure } = useAppState();
  const userKey = `${user?.username ?? ''}|${user?.role ?? ''}|${user?.householdId ?? ''}`;
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;
  const failureRef = useRef(handleCallFailure);
  failureRef.current = handleCallFailure;
  const mountedRef = useRef(true);
  const genRef = useRef(0);
  const [page, setPage] = useState(0);
  const [size, setSizeState] = useState<number>(VISITOR_DEFAULT_SIZE);
  const [data, setData] = useState<VisitorPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<VisitorLoadError | null>(null);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const load = useCallback(
    async (target: number, pageSize: number = sizeRef.current): Promise<void> => {
      const gen = ++genRef.current;
      const key = userKeyRef.current;
      const stale = () => !mountedRef.current || gen !== genRef.current || key !== userKeyRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchVisitorPage(role, target, pageSize);
        if (stale()) return;
        if (target > 0 && (res.totalPages === 0 || target >= res.totalPages)) {
          // Trang không còn hợp lệ (dữ liệu đổi giữa hai lần tải): quay về trang cuối thật.
          await load(Math.max(0, res.totalPages - 1), pageSize);
          return;
        }
        setData(res);
        setPage(res.page);
        setLoading(false);
      } catch (err) {
        if (stale()) return;
        if (err instanceof ApiHttpError && err.problem.status === 401) {
          setData(null);
          failureRef.current(err);
        }
        setError(toLoadError(err));
        setLoading(false);
      }
    },
    [role],
  );

  useEffect(() => {
    mountedRef.current = true;
    // Phạm vi quyền đã đổi: bỏ ngay dữ liệu của phạm vi trước.
    setData(null);
    setPage(0);
    void load(0);
    return () => {
      mountedRef.current = false;
      genRef.current += 1;
    };
  }, [load, userKey]);

  const setSize = useCallback(
    (next: number) => {
      setSizeState(next);
      sizeRef.current = next;
      void load(0, next);
    },
    [load],
  );

  /** Bỏ mọi lần đọc đang bay (ví dụ vừa ghi/dọn xong) để chúng không ghi đè kết quả tải lại. */
  const invalidate = useCallback(() => {
    genRef.current += 1;
  }, []);

  return { data, page, size, loading, error, load, setSize, invalidate, reload: () => load(page) };
}

/** Danh tính khóa tại thời điểm mở màn hình, dùng cho kiểm tra trước khi ghi. */
export function useVisitorActor(role: VisitorRole): VisitorActor | null {
  const { user } = useAppState();
  if (!user) return null;
  return { username: user.username, role, householdId: user.householdId ?? null };
}

/** Bảng sổ đăng ký dùng chung cho cư dân và Ban quản trị; giữ nguyên thứ tự của máy chủ. */
export function VisitorList({ items, showHousehold }: { items: readonly VisitorDto[]; showHousehold: boolean }) {
  return (
    <table role="table" className={`vis-table${showHousehold ? ' vis-table-admin' : ''}`}>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">Tên khách</th>
          {showHousehold ? <th scope="col" role="columnheader">Mã hộ</th> : null}
          <th scope="col" role="columnheader">Giờ đến</th>
          <th scope="col" role="columnheader">Biển số</th>
          <th scope="col" role="columnheader">{showHousehold ? 'Đăng ký lúc' : 'Ngày đăng ký'}</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {items.map((v) => {
          const [day, hm] = formatInstantVn(v.visitAt).split(' ');
          return (
            <tr key={v.id} role="row">
              <td role="cell" className="vis-cell-name" data-label="Tên khách">
                <span className="vis-name">
                  <VisitorName value={v.visitorName} />
                </span>
                <span className="vis-id tabular">#{v.id}</span>
              </td>
              {showHousehold ? (
                <td role="cell" className="vis-cell-house tabular" data-label="Mã hộ">
                  {v.householdCode}
                </td>
              ) : null}
              <td role="cell" className="vis-cell-arrival tabular" data-label="Giờ đến">
                <time dateTime={v.visitAt}>
                  <b>{day}</b>
                  {hm ? <span className="vis-time">{hm}</span> : null}
                </time>
              </td>
              <td role="cell" className="vis-cell-plate tabular" data-label="Biển số">
                {v.plate ? v.plate : <span className="vis-none">Không có</span>}
              </td>
              <td role="cell" className="vis-cell-created tabular" data-label={showHousehold ? 'Đăng ký lúc' : 'Ngày đăng ký'}>
                <time dateTime={v.createdAt}>{formatInstantVn(v.createdAt)}</time>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Chân bảng: "a–b / tổng" theo số liệu máy chủ, chọn số dòng 10/20/50/100, trang trước/sau (trang từ 0). */
export function VisitorPager({
  data,
  size,
  loading,
  onPage,
  onSize,
}: {
  data: VisitorPage;
  size: number;
  loading: boolean;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}) {
  const from = data.content.length === 0 ? 0 : data.page * data.size + 1;
  const to = data.page * data.size + data.content.length;
  return (
    <footer className="vis-pager">
      <span className="vis-range tabular">{data.content.length === 0 ? '0 lượt' : `${from}–${to} / ${data.totalElements} lượt`}</span>
      <div className="vis-pager-controls">
        <label className="vis-size">
          <span className="vis-size-label">Số dòng</span>
          <select
            aria-label="Số lượt mỗi trang"
            value={size}
            disabled={loading}
            onChange={(e) => onSize(Number(e.target.value))}
          >
            {VISITOR_PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-secondary" aria-label="Trang trước" disabled={loading || data.page <= 0} onClick={() => onPage(data.page - 1)}>
          ‹
        </button>
        <span className="vis-pageno tabular" aria-live="polite">
          {data.page + 1}/{Math.max(data.totalPages, 1)}
        </span>
        <button
          type="button"
          className="btn btn-secondary"
          aria-label="Trang sau"
          disabled={loading || data.page + 1 >= data.totalPages}
          onClick={() => onPage(data.page + 1)}
        >
          ›
        </button>
      </div>
    </footer>
  );
}

export const RETENTION_NOTE =
  'Danh sách không hiển thị các lượt khách đã qua giờ đến từ đủ 30 ngày. Tất cả thời gian theo giờ Việt Nam.';
