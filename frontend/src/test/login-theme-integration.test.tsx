import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LoginPage } from '../screens/common/LoginPage';
import * as canvas from '../art/canvas';
import { toggleMotion } from '../art/motion';

vi.mock('../state/AppStateContext', () => ({ useAppState: () => ({ user: null, authLoading: false, mode: 'api', backendReachable: true, forcedUiState: 'normal' }) }));

const media = Object.assign(new EventTarget(), { matches: false });
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
let calls: Map<HTMLCanvasElement, unknown[][]>;
let mutationDisconnect: ReturnType<typeof vi.fn>;
let resizeDisconnect: ReturnType<typeof vi.fn>;

function contextFor(element: HTMLCanvasElement) {
  const output: unknown[][] = [];
  calls.set(element, output);
  return new Proxy<Record<string, unknown>>({}, {
    get(target, key) {
      if (key in target) return target[key as string];
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return (...args: unknown[]) => {
        output.push([key, ...args]);
        return { addColorStop: (...stop: unknown[]) => output.push(['addColorStop', ...stop]) };
      };
      return (...args: unknown[]) => { output.push([key, ...args]); };
    },
    set(target, key, value) {
      target[key as string] = value;
      output.push([key, value && typeof value === 'object' ? 'gradient' : value]);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function advance(time: number) {
  const [id, callback] = [...frames][0];
  frames.delete(id);
  callback(time);
}

beforeEach(() => {
  calls = new Map();
  media.matches = false;
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const NativeObserver = MutationObserver;
  mutationDisconnect = vi.fn();
  vi.stubGlobal('MutationObserver', class extends NativeObserver {
    disconnect() { mutationDisconnect(); super.disconnect(); }
  });
  resizeDisconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() { resizeDisconnect(); } });
  const contexts = new Map<HTMLCanvasElement, CanvasRenderingContext2D>();
  vi.spyOn(canvas, 'fit').mockImplementation(element => {
    if (!contexts.has(element)) contexts.set(element, contextFor(element));
    return { ctx: contexts.get(element)!, w: 760, h: 700 };
  });
  vi.spyOn(canvas, 'grain').mockReturnValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  frames.clear();
  document.documentElement.removeAttribute('data-theme');
});

it('repaints both canvases while motion is paused and releases them on LoginPage unmount', async () => {
  const removeWindow = vi.spyOn(window, 'removeEventListener');
  const view = render(<MemoryRouter><LoginPage /></MemoryRouter>);
  fireEvent.click(view.getByRole('button', { name: 'Tạm dừng chuyển động' }));
  expect(document.documentElement.dataset.motion).toBe('off');
  expect(frames.size).toBe(0);
  const left = view.container.querySelector<HTMLCanvasElement>('.bm-login-art')!;
  const right = view.container.querySelector<HTMLCanvasElement>('.login-main .bm-login-sky')!;
  calls.get(left)!.length = 0;
  calls.get(right)!.length = 0;
  await act(async () => { document.documentElement.dataset.theme = 'light'; });
  expect(calls.get(left)!.length).toBeGreaterThan(0);
  expect(calls.get(right)!.length).toBeGreaterThan(0);
  view.unmount();
  expect(mutationDisconnect).toHaveBeenCalledTimes(2);
  expect(resizeDisconnect).toHaveBeenCalledTimes(2);
  expect(removeWindow).toHaveBeenCalledWith('resize', expect.any(Function));
  expect(frames.size).toBe(0);
  calls.get(left)!.length = 0;
  calls.get(right)!.length = 0;
  fireEvent(window, new Event('resize'));
  expect(calls.get(left)).toHaveLength(0);
  expect(calls.get(right)).toHaveLength(0);
  toggleMotion();
});

it('draws the same frame through the real reduced-motion preference at different elapsed times', () => {
  const view = render(<MemoryRouter><LoginPage /></MemoryRouter>);
  const sky = view.container.querySelector<HTMLCanvasElement>('.bm-login-sky')!;
  act(() => { advance(100); advance(150); media.matches = true; media.dispatchEvent(new Event('change')); });
  expect(document.documentElement.dataset.motion).toBe('off');
  calls.get(sky)!.length = 0;
  fireEvent(window, new Event('resize'));
  const still = calls.get(sky)!.slice();
  act(() => { media.matches = false; media.dispatchEvent(new Event('change')); advance(200); advance(250); advance(300); media.matches = true; media.dispatchEvent(new Event('change')); });
  expect(frames.size).toBe(0);
  calls.get(sky)!.length = 0;
  fireEvent(window, new Event('resize'));
  expect(calls.get(sky)).toEqual(still);
});
