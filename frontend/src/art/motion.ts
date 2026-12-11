export interface ArtFrame {
  elapsed: number;
  moving: boolean;
  cursor: { x: number; y: number };
}

type Painter = (frame: ArtFrame) => void;
const painters = new Set<Painter>();
const controls = new Set<() => void>();
const cursor = { x: 0, y: 0 };
const target = { x: 0, y: 0 };
let reducedMotion: MediaQueryList | undefined;
let frameId: number | null = null;
let previousTime: number | null = null;
let lastPaint = 0;
let elapsed = 0;

function readPaused() {
  try {
    return localStorage.getItem('bm-motion') === 'off';
  } catch {
    return false;
  }
}

let paused = readPaused();
const motionPreference = '(prefers-reduced-motion: reduce)';

export function getMotionControlState() {
  const preference = reducedMotion ?? window.matchMedia?.(motionPreference);
  if (preference?.matches) return 'reduced';
  return paused ? 'paused' : 'playing';
}

function handleMotionChange() {
  updateMotion();
  controls.forEach(listener => listener());
}

function watchMotionPreference() {
  if (reducedMotion) return;
  reducedMotion = window.matchMedia?.(motionPreference);
  reducedMotion?.addEventListener('change', handleMotionChange);
}

function releaseMotionPreference() {
  if (painters.size || controls.size) return;
  reducedMotion?.removeEventListener('change', handleMotionChange);
  reducedMotion = undefined;
}

export function subscribeControl(listener: () => void) {
  controls.add(listener);
  watchMotionPreference();
  return () => {
    controls.delete(listener);
    releaseMotionPreference();
  };
}

export function toggleMotion() {
  paused = !paused;
  try {
    localStorage.setItem('bm-motion', paused ? 'off' : 'on');
  } catch {
    // The current page still honors the choice when storage is unavailable.
  }
  handleMotionChange();
}

function moving() {
  return !paused && !reducedMotion?.matches;
}

function paint() {
  if (document.hidden) return;
  const frame = { elapsed, moving: moving(), cursor };
  painters.forEach(draw => draw(frame));
}

function stop() {
  if (frameId !== null) window.cancelAnimationFrame(frameId);
  frameId = null;
  previousTime = null;
}

function schedule() {
  if (frameId === null && painters.size && moving() && !document.hidden) {
    frameId = window.requestAnimationFrame(tick);
  }
}

function tick(now: number) {
  frameId = null;
  if (previousTime !== null) elapsed += Math.min(50, now - previousTime);
  previousTime = now;
  cursor.x += (target.x - cursor.x) * 0.035;
  cursor.y += (target.y - cursor.y) * 0.035;
  if (now - lastPaint > 30) {
    lastPaint = now;
    paint();
  }
  schedule();
}

function updateMotion() {
  document.documentElement.dataset.motion = moving() ? 'on' : 'off';
  if (document.hidden || !moving()) stop();
  paint();
  schedule();
}

function movePointer(event: PointerEvent) {
  if (event.pointerType === 'touch') return;
  target.x = (event.clientX / window.innerWidth - 0.5) * 2;
  target.y = (event.clientY / window.innerHeight - 0.5) * 2;
}

function resetPointer() {
  target.x = target.y = 0;
}

export function subscribeArt(draw: Painter) {
  painters.add(draw);
  if (painters.size === 1) {
    watchMotionPreference();
    document.addEventListener('visibilitychange', updateMotion);
    window.addEventListener('pointermove', movePointer, { passive: true });
    window.addEventListener('pointerleave', resetPointer);
    window.addEventListener('resize', paint, { passive: true });
  }
  updateMotion();
  return () => {
    painters.delete(draw);
    if (painters.size) return;
    stop();
    releaseMotionPreference();
    document.removeEventListener('visibilitychange', updateMotion);
    window.removeEventListener('pointermove', movePointer);
    window.removeEventListener('pointerleave', resetPointer);
    window.removeEventListener('resize', paint);
    resetPointer();
    cursor.x = cursor.y = lastPaint = elapsed = 0;
  };
}

// A theme, route or canvas size change needs an immediate frame even while paused.
export const repaintArt = paint;
