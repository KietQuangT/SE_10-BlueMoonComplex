import { useSyncExternalStore } from 'react';
import { getMotionControlState, subscribeControl, toggleMotion } from './motion';
import './art.css';

export function MotionToggle() {
  const state = useSyncExternalStore(subscribeControl, getMotionControlState);
  const reduced = state === 'reduced';
  const paused = state !== 'playing';
  const label = reduced ? 'Chuyển động đã tắt theo cài đặt hệ thống'
    : paused ? 'Bật chuyển động' : 'Tạm dừng chuyển động';
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm motion-pause"
      aria-label={label}
      aria-pressed={paused}
      disabled={reduced}
      title={label}
      onClick={toggleMotion}
    >
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none"
        stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d={paused ? 'm8 5 12 7-12 7z' : 'M9 5v14M15 5v14'} />
      </svg>
      <span>{paused ? 'Tĩnh' : 'Chuyển động'}</span>
    </button>
  );
}
