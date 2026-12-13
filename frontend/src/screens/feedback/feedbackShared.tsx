import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiHttpError } from '../../api/client';
import {
  fetchFeedbackImage,
  fetchFeedbackPage,
  feedbackErrorMessage,
  type FeedbackDto,
  type FeedbackActor,
  type FeedbackImageInfo,
  type FeedbackPage,
  type FeedbackRole,
  type FeedbackStatus,
} from '../../api/feedback';
import { useAppState } from '../../state/AppStateContext';

export const STATUS_LABEL: Record<FeedbackStatus, string> = {
  NEW: 'Mới',
  IN_PROGRESS: 'Đang xử lý',
  COMPLETED: 'Đã hoàn thành',
};

export const PURGED_DESCRIPTION = 'Nội dung phản ánh đã được dọn theo thời hạn lưu trữ.';

/** Trạng thái luôn có chữ; màu chỉ là phần bổ trợ. */
export function FeedbackStatusMark({ status }: { status: FeedbackStatus }) {
  return <span className={`fb-status fb-status-${status}`}>{STATUS_LABEL[status]}</span>;
}

export interface FeedbackLoadError {
  message: string;
  code?: string;
  status?: number;
  requestId?: string;
}

function toLoadError(err: unknown): FeedbackLoadError {
  if (err instanceof ApiHttpError) {
    return { message: feedbackErrorMessage(err), code: err.problem.code, status: err.problem.status, requestId: err.problem.requestId };
  }
  return { message: feedbackErrorMessage(err) };
}

/**
 * Danh sách phản ánh theo trang của máy chủ (0-based). Phản hồi cũ không được ghi đè phản hồi mới:
 * mỗi lần tải có số thế hệ; đổi tài khoản/hộ hoặc rời màn hình làm mọi phản hồi đang bay bị bỏ.
 */
export function useFeedbackPage(role: FeedbackRole) {
  const { user, handleCallFailure } = useAppState();
  const userKey = `${user?.username ?? ''}:${user?.householdId ?? ''}`;
  const userKeyRef = useRef(userKey);
  userKeyRef.current = userKey;
  const failureRef = useRef(handleCallFailure);
  failureRef.current = handleCallFailure;
  const mountedRef = useRef(true);
  const genRef = useRef(0);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<FeedbackPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<FeedbackLoadError | null>(null);

  const load = useCallback(
    async (target: number): Promise<void> => {
      const gen = ++genRef.current;
      const key = userKeyRef.current;
      const stale = () => !mountedRef.current || gen !== genRef.current || key !== userKeyRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchFeedbackPage(role, target);
        if (stale()) return;
        if (res.totalPages > 0 && target >= res.totalPages) {
          // Trang không còn hợp lệ (ví dụ sau khi dữ liệu thay đổi): quay về trang cuối thật.
          await load(res.totalPages - 1);
          return;
        }
        setData(res);
        setPage(res.page ?? target);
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
    void load(0);
    return () => {
      mountedRef.current = false;
      genRef.current += 1;
    };
  }, [load, userKey]);

  /** Dùng phản hồi đã xác thực của máy chủ cho đúng một bản ghi và bỏ các lần đọc cũ đang bay. */
  const applyUpdated = useCallback((item: FeedbackDto) => {
    genRef.current += 1;
    setData((cur) => (cur ? { ...cur, content: cur.content.map((x) => (x.id === item.id ? item : x)) } : cur));
  }, []);

  return { data, page, loading, error, load, reload: () => load(page), applyUpdated };
}

export type ImageViewState =
  | { status: 'loading' }
  | { status: 'ready'; url: string }
  | { status: 'missing' }
  | { status: 'error'; message: string };

/**
 * Tải ảnh của MỘT phản ánh đang chọn, theo thứ tự của máy chủ. Mỗi ảnh lỗi riêng; mọi object URL được
 * thu hồi khi đổi bản ghi/tài khoản, khi danh sách ảnh đổi (sau purge) và khi rời màn hình.
 */
export function useFeedbackImages(role: FeedbackRole, feedbackId: number, images: readonly FeedbackImageInfo[]) {
  const { user, handleCallFailure } = useAppState();
  const userKey = `${user?.username ?? ''}:${user?.householdId ?? ''}`;
  const failureRef = useRef(handleCallFailure);
  failureRef.current = handleCallFailure;
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const idsKey = images.map((i) => i.id).join(',');
  const [states, setStates] = useState<Record<number, ImageViewState>>({});

  useEffect(() => {
    const controller = new AbortController();
    const urls: string[] = [];
    let active = true;
    const list = imagesRef.current;
    setStates(Object.fromEntries(list.map((i) => [i.id, { status: 'loading' } as ImageViewState])));
    for (const img of list) {
      fetchFeedbackImage(role, feedbackId, img.id, controller.signal)
        .then((blob) => {
          if (!active) return;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          setStates((s) => ({ ...s, [img.id]: { status: 'ready', url } }));
        })
        .catch((err: unknown) => {
          if (!active) return;
          if (err instanceof ApiHttpError && err.problem.status === 401) failureRef.current(err);
          const next: ImageViewState =
            err instanceof ApiHttpError && (err.problem.status === 404 || err.problem.code === 'FEEDBACK_NOT_FOUND')
              ? { status: 'missing' }
              : { status: 'error', message: feedbackErrorMessage(err) };
          setStates((s) => ({ ...s, [img.id]: next }));
        });
    }
    return () => {
      active = false;
      controller.abort();
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [role, feedbackId, idsKey, userKey]);

  return states;
}

export function excerpt(text: string | null, max = 140): string {
  if (text == null) return 'Nội dung mô tả đã được dọn.';
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('');
}

/** Danh tính khóa tại thời điểm mở màn/hộp thoại, dùng cho kiểm tra trước khi ghi. */
export function useFeedbackActor(role: FeedbackRole): FeedbackActor | null {
  const { user } = useAppState();
  if (!user) return null;
  return { username: user.username, role, householdId: user.householdId ?? null };
}

/** Dòng tóm tắt "1–4 / 4" theo dữ liệu máy chủ trả về (không tự suy ra tổng). */
export function FeedbackRange({ data }: { data: { page: number; size: number; totalElements: number; content: readonly unknown[] } }) {
  if (data.content.length === 0) return null;
  const from = data.page * data.size + 1;
  const to = data.page * data.size + data.content.length;
  return <p className="fb-range">{from}–{to} / {data.totalElements}</p>;
}
