import { useSyncExternalStore } from 'react';
import { isPaused, subscribeControl, toggleMotion } from './motion';
import './art.css';

export function MotionToggle() {
  const paused = useSyncExternalStore(subscribeControl, isPaused);
  const label = paused ? 'Bật chuyển động' : 'Tạm dừng chuyển động';
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm motion-pause"
      aria-label={label}
      aria-pressed={paused}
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
