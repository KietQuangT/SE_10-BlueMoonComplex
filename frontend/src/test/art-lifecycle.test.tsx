import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AmbientBackground } from '../art/AmbientBackground';
import { LoginArt } from '../art/LoginArt';
import { MotionToggle } from '../art/MotionToggle';
import { drawArt } from '../art/drawArt';
import { drawAmbient } from '../art/drawAmbient';

vi.mock('../state/AppStateContext', () => ({ useAppState: () => ({ mode: 'api', user: null }) }));
vi.mock('../components/QaDrawer', () => ({ QaDrawer: () => null }));
vi.mock('../screens/common/LoginPage', () => ({ LoginPage: () => <LoginArt /> }));
vi.mock('../screens/common/ErrorPage', () => ({ StandaloneErrorPage: () => <p>404</p> }));
vi.mock('../art/drawArt', () => ({ drawArt: vi.fn() }));
vi.mock('../art/drawAmbient', () => ({ drawAmbient: vi.fn() }));

const media = Object.assign(new EventTarget(), { matches: false });
const queued = new Map<number, FrameRequestCallback>();
let nextId = 0;

function advance(time: number) {
  expect(queued.size).toBe(1);
  const [id, tick] = [...queued][0];
  queued.delete(id);
  tick(time);
}

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  media.matches = false;
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal('requestAnimationFrame', (tick: FrameRequestCallback) => {
    queued.set(++nextId, tick);
    return nextId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queued.delete(id));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  queued.clear();
});

it('shares one frame clock, preserves login time on rerender, and releases its listeners', () => {
  const addWindow = vi.spyOn(window, 'addEventListener');
  const removeWindow = vi.spyOn(window, 'removeEventListener');
  const addDoc = vi.spyOn(document, 'addEventListener');
  const removeDoc = vi.spyOn(document, 'removeEventListener');
  const addMedia = vi.spyOn(media, 'addEventListener');
  const removeMedia = vi.spyOn(media, 'removeEventListener');
  const ambient = render(<AmbientBackground />);
  const login = render(<LoginArt />);
  advance(100);
  advance(140);
  login.rerender(<LoginArt />);
  advance(180);
  expect(vi.mocked(drawArt).mock.lastCall?.[1].elapsed).toBe(80);
  expect(vi.mocked(drawAmbient).mock.lastCall?.[1].elapsed).toBe(80);
  login.unmount();
  advance(220);
  ambient.unmount();
  expect(queued.size).toBe(0);
  for (const type of ['resize', 'pointermove', 'pointerleave']) {
    const added = addWindow.mock.calls.filter(([name]) => name === type);
    expect(added).toHaveLength(1);
    expect(removeWindow).toHaveBeenCalledWith(type, added[0][1]);
  }
  const visibility = addDoc.mock.calls.find(([type]) => type === 'visibilitychange');
  expect(removeDoc).toHaveBeenCalledWith('visibilitychange', visibility?.[1]);
  expect(removeMedia).toHaveBeenCalledWith('change', addMedia.mock.calls[0][1]);
});

it('stops when hidden and resumes without advancing through hidden time', () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  render(<LoginArt />);
  advance(40);
  advance(80);
  hidden.mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  expect(queued.size).toBe(0);
  hidden.mockReturnValue(false);
  fireEvent(document, new Event('visibilitychange'));
  advance(20000);
  expect(vi.mocked(drawArt).mock.lastCall?.[1].elapsed).toBe(40);
});

it('paints a complete still for reduced motion and for a persisted pause', () => {
  media.matches = true;
  render(<><LoginArt /><MotionToggle /></>);
  expect(queued.size).toBe(0);
  expect(vi.mocked(drawArt).mock.lastCall?.[1].moving).toBe(false);
  act(() => {
    media.matches = false;
    media.dispatchEvent(new Event('change'));
  });
  advance(50);
  fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng chuyển động' }));
  expect(vi.mocked(drawArt).mock.lastCall?.[1].moving).toBe(false);
  expect(queued.size).toBe(0);
  expect(localStorage.getItem('bm-motion')).toBe('off');
  const resume = screen.getByRole('button', { name: 'Bật chuyển động', pressed: true });
  fireEvent.click(resume);
  expect(queued.size).toBe(1);
  expect(vi.mocked(drawArt).mock.lastCall?.[1].elapsed).toBeGreaterThanOrEqual(6500);
  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event('change'));
  });
  expect(queued.size).toBe(0);
});

it('disables the motion toggle while the system prefers reduced motion', () => {
  media.matches = true;
  render(<MotionToggle />);
  const button = screen.getByRole('button', {
    name: 'Chuyển động đã tắt theo cài đặt hệ thống',
    pressed: true,
  });
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(localStorage.getItem('bm-motion')).toBeNull();

  act(() => {
    media.matches = false;
    media.dispatchEvent(new Event('change'));
  });
  expect(screen.getByRole('button', { name: 'Tạm dừng chuyển động', pressed: false })).toBeEnabled();
});

it('keeps the same ambient canvas through ten route changes while motion is off', () => {
  media.matches = true;
  window.history.replaceState(null, '', '/login');
  render(<App />);
  const canvas = document.querySelector('.bm-ambient');
  expect(canvas).toBeInstanceOf(HTMLCanvasElement);
  for (let index = 0; index < 10; index++) {
    const login = index % 2 === 1;
    window.history.pushState(null, '', login ? '/login' : '/error/404');
    fireEvent(window, new PopStateEvent('popstate'));
    expect(Boolean(document.querySelector('.bm-login-art'))).toBe(login);
    const ambient = document.querySelectorAll('.bm-ambient');
    expect(ambient).toHaveLength(1);
    expect(ambient[0]).toBe(canvas);
    expect(queued.size).toBe(0);
  }
});
