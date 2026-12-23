import { useEffect, useRef, useState } from 'react';
import { listIssuedPeriods, type Period } from '../../api/billing';
import { ApiHttpError } from '../../api/client';
import { listPaymentInvoices, type PaymentInvoice } from '../../api/payments';
import { useAppState } from '../../state/AppStateContext';
import { allPages } from './billingData';

export const POLL_MS = 10_000;
/** Phiên hết hạn sau 30 phút không có request: poll mãi thì màn bỏ không sẽ không bao giờ đăng xuất. */
export const IDLE_PAUSE_MS = 600_000;

export interface LiveState {
  periods: Period[] | null;
  month: string;
  rows: PaymentInvoice[] | null;
  updatedAt: Date | null;
  failed: boolean;
  error: string;
  loading: boolean;
  paused: boolean;
  halted: boolean;
  nextAt: number | null;
}

const INITIAL: LiveState = { periods: null, month: '', rows: null, updatedAt: null, failed: false, error: '', loading: true, paused: false, halted: false, nextAt: null };

const loadRows = async (period: string) =>
  (await allPages((page) => listPaymentInvoices({ q: '', period, paymentStatus: 'ALL', page, size: 100 }), (r) => r.totalPages))
    .flatMap((r) => r.content);

export function useLiveCollection() {
  const { handleCallFailure } = useAppState();
  const failureRef = useRef(handleCallFailure);
  failureRef.current = handleCallFailure;
  const [state, setState] = useState<LiveState>(INITIAL);
  const controls = useRef({ refresh: () => {}, select: (_month: string) => {} });

  useEffect(() => {
    let alive = true;
    let month = '';
    let sequence = 0; // đổi kỳ thì tăng; kết quả của kỳ cũ về muộn bị bỏ
    let running = -1; // sequence đang có request, để không gọi chồng
    let timer: number | undefined;
    let lastActive = Date.now();
    let pointer = '';
    let paused = false;
    let halted = false; // 401/403: chỉ thử lại khi người dùng bấm

    const patch = (next: Partial<LiveState>) => setState((s) => ({ ...s, ...next }));
    const stopTimer = () => { window.clearTimeout(timer); timer = undefined; };

    function schedule() {
      stopTimer();
      if (document.hidden) { patch({ nextAt: null }); return; }
      patch({ nextAt: Date.now() + POLL_MS });
      timer = window.setTimeout(() => { void load(); }, POLL_MS);
    }

    async function load() {
      if (!alive || document.hidden || running === sequence) return;
      stopTimer();
      if (Date.now() - lastActive >= IDLE_PAUSE_MS) { paused = true; patch({ paused: true, nextAt: null }); return; }
      const mine = sequence;
      const current = () => alive && mine === sequence;
      running = mine;
      paused = false;
      halted = false;
      patch({ loading: true, paused: false, halted: false, nextAt: null });
      try {
        const periods = (await listIssuedPeriods()).content;
        if (!current()) return;
        const wanted = periods.some((p) => p.period === month) ? month : periods[0]?.period ?? '';
        if (wanted !== month) { month = wanted; patch({ rows: null, updatedAt: null }); }
        patch({ periods, month });
        const rows = wanted ? await loadRows(wanted) : [];
        if (!current()) return;
        patch({ rows, updatedAt: new Date(), failed: false, error: '', loading: false });
        schedule();
      } catch (error) {
        if (!current()) return;
        halted = error instanceof ApiHttpError && (error.problem.status === 401 || error.problem.status === 403);
        patch({ failed: true, error: failureRef.current(error), loading: false, halted });
        if (!halted) schedule();
      } finally {
        if (running === mine) running = -1;
      }
    }

    function onActivity(event: Event) {
      if (event.type === 'pointermove') {
        const { screenX, screenY } = event as PointerEvent;
        const at = `${screenX},${screenY}`;
        if (at === pointer) return; // trình duyệt tự phát lại khi nội dung đổi dưới con trỏ
        pointer = at;
      }
      lastActive = Date.now();
      if (paused && !halted) void load();
    }

    function onVisibility() {
      if (document.hidden) { stopTimer(); patch({ nextAt: null }); return; }
      lastActive = Date.now();
      if (!halted) void load();
    }

    controls.current = {
      refresh: () => { lastActive = Date.now(); void load(); },
      select: (next) => {
        if (next === month) return;
        month = next;
        sequence += 1;
        lastActive = Date.now();
        patch({ month, rows: null, updatedAt: null, failed: false, error: '' });
        void load();
      },
    };

    // Không nghe 'scroll': code tự cuộn cũng phát sự kiện này.
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
    const options = { capture: true, passive: true };
    events.forEach((name) => document.addEventListener(name, onActivity, options));
    document.addEventListener('visibilitychange', onVisibility);
    void load();
    return () => {
      alive = false;
      stopTimer();
      events.forEach((name) => document.removeEventListener(name, onActivity, options));
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const refresh = useRef(() => controls.current.refresh()).current;
  const select = useRef((month: string) => controls.current.select(month)).current;
  return { ...state, refresh, select };
}
