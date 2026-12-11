import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LoginArt } from '../art/LoginArt';
import { LoginSky, drawLoginSky } from '../art/LoginSky';
import { drawArt } from '../art/drawArt';
import * as canvas from '../art/canvas';
import * as motion from '../art/motion';

const frame = { elapsed: 100, moving: false, cursor: { x: 0, y: 0 } };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-theme');
});

function fakeCanvas() {
  const calls: unknown[][] = [];
  const ctx = new Proxy<Record<string, unknown>>({}, {
    get(target, key) {
      if (key in target) return target[key as string];
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return (...args: unknown[]) => { calls.push([key, ...args]); return { addColorStop: () => {} }; };
      return (...args: unknown[]) => { calls.push([key, ...args]); };
    },
    set(target, key, value) {
      target[key as string] = value;
      calls.push([key, value && typeof value === 'object' ? 'gradient' : value]);
      return true;
    },
  });
  const element = document.createElement('canvas');
  vi.spyOn(canvas, 'fit').mockReturnValue({ ctx: ctx as unknown as CanvasRenderingContext2D, w: 760, h: 700 });
  vi.spyOn(canvas, 'grain').mockReturnValue(null);
  return { element, calls };
}

it('uses the paper palette for light and preserves the dark background', () => {
  const { element, calls } = fakeCanvas();
  document.documentElement.dataset.theme = 'light';
  drawArt(element, frame);
  expect(calls).toContainEqual(['fillStyle', '#f8fafb']);
  calls.length = 0;
  document.documentElement.dataset.theme = 'dark';
  drawArt(element, frame);
  expect(calls).toContainEqual(['fillStyle', '#142432']);
});

it('draws an identical still sky at different elapsed times', () => {
  const { element, calls } = fakeCanvas();
  for (const theme of ['light', 'dark']) {
    document.documentElement.dataset.theme = theme;
    calls.length = 0;
    drawLoginSky(element, frame);
    const first = calls.slice();
    calls.length = 0;
    drawLoginSky(element, { ...frame, elapsed: 90000 });
    expect(calls).toEqual(first);
  }
});

it('draws round stars and moving meteors on the connected dark sky', () => {
  const { element, calls } = fakeCanvas();
  document.documentElement.dataset.theme = 'dark';
  drawLoginSky(element, frame);
  expect(calls).toContainEqual(['fillStyle', '#142432']);
  expect(calls.filter(call => call[0] === 'arc').length).toBeGreaterThanOrEqual(120);
  expect(calls.some(call => call[0] === 'createLinearGradient')).toBe(false);
  calls.length = 0;
  drawLoginSky(element, { ...frame, moving: true, elapsed: 500 });
  expect(calls.some(call => call[0] === 'createLinearGradient')).toBe(true);
});

it('repaints both canvases on theme change while paused and unsubscribes on unmount', async () => {
  const painters = new Set<(value: motion.ArtFrame) => void>();
  const unsubscribes: ReturnType<typeof vi.fn>[] = [];
  vi.spyOn(motion, 'subscribeArt').mockImplementation(painter => {
    painters.add(painter);
    painter(frame);
    const unsubscribe = vi.fn(() => { painters.delete(painter); });
    unsubscribes.push(unsubscribe);
    return unsubscribe;
  });
  vi.spyOn(motion, 'repaintArt').mockImplementation(() => painters.forEach(paint => paint(frame)));
  const { calls } = fakeCanvas();
  const result = render(<><LoginArt /><main className="login-main"><LoginSky /></main></>);
  expect(result.container.querySelector('.login-main canvas.bm-login-sky')).toHaveAttribute('aria-hidden', 'true');
  calls.length = 0;
  await act(async () => { document.documentElement.dataset.theme = 'light'; });
  expect(calls.filter(call => call[0] === 'fillStyle' && call[1] === '#f8fafb').length).toBeGreaterThan(0);
  expect(calls.some(call => call[0] === 'createRadialGradient')).toBe(true);
  result.unmount();
  expect(unsubscribes).toHaveLength(2);
  expect(unsubscribes.every(unsubscribe => unsubscribe.mock.calls.length === 1)).toBe(true);
});
