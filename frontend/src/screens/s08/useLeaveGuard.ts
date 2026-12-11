import { useEffect, useState } from 'react';

/** Giữ người dùng lại khi còn thay đổi chưa lưu: nút trong màn, link trong app, tải lại và đóng tab. */
export function useLeaveGuard(dirty: boolean) {
  const [leave, setLeave] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const click = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || link.getAttribute('href')?.startsWith('#')) return;
      e.preventDefault();
      e.stopPropagation();
      setLeave(() => () => { document.removeEventListener('click', click, true); link.click(); });
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    return () => { window.removeEventListener('beforeunload', unload); document.removeEventListener('click', click, true); };
  }, [dirty]);
  return {
    asking: leave !== null,
    guard: (go: () => void) => { if (dirty) setLeave(() => go); else go(); },
    stay: () => setLeave(null),
    discard: () => { const go = leave; setLeave(null); go?.(); },
  };
}
