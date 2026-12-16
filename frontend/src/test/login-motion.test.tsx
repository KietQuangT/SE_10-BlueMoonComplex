import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LoginPage } from '../screens/common/LoginPage';
vi.mock('../state/AppStateContext', () => ({ useAppState: () => ({ user: null, authLoading: false, mode: 'api', backendReachable: true, forcedUiState: 'normal' }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('lets the visitor pause and resume the decorative login background', () => {
  const setItem = vi.fn();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem });
  const { container } = render(<MemoryRouter><LoginPage /></MemoryRouter>);
  expect(container.querySelector('canvas.bm-login-art')).toHaveAttribute('aria-hidden', 'true');
  expect(container.querySelector('.login-main canvas.bm-login-sky')).toHaveAttribute('aria-hidden', 'true');
  const pause = screen.getByRole('button', { name: 'Tạm dừng chuyển động' });
  fireEvent.click(pause);
  const resume = screen.getByRole('button', { name: 'Bật chuyển động' });
  expect(resume).toHaveAttribute('aria-pressed', 'true');
  expect(document.documentElement).toHaveAttribute('data-motion', 'off');
  expect(setItem).toHaveBeenLastCalledWith('bm-motion', 'off');
  fireEvent.click(resume);
  expect(pause).toHaveAttribute('aria-pressed', 'false');
  expect(document.documentElement).toHaveAttribute('data-motion', 'on');
  expect(setItem).toHaveBeenLastCalledWith('bm-motion', 'on');
});

it('renders the Midnight Print exhibition with a stable canvas and the existing form controls', () => {
  const { container } = render(<MemoryRouter><LoginPage /></MemoryRouter>);
  expect(screen.queryByText(/MIDNIGHT PRINT/)).not.toBeInTheDocument();
  expect(screen.getByText('Không gian sống.')).toBeInTheDocument();
  expect(screen.getByText('Quản lý an tâm.')).toBeInTheDocument();
  expect(screen.queryByText('Hệ thống quản lý cư trú và tài chính của chung cư BlueMoon.')).not.toBeInTheDocument();
  expect(screen.queryByText(/Sử dụng tài khoản do Ban quản lý cung cấp/)).not.toBeInTheDocument();
  expect(screen.queryByText(/BLUEMOON \/ 2026/)).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
  const art = container.querySelector('canvas.bm-login-art');
  expect(art).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText('Nhập tên đăng nhập'), { target: { value: 'bluemoon' } });
  expect(container.querySelector('canvas.bm-login-art')).toBe(art);
  const passwordInput = screen.getByPlaceholderText('Nhập mật khẩu') as HTMLInputElement;
  expect(passwordInput.type).toBe('password');
  const toggleBtn = screen.getByRole('button', { name: 'Hiện mật khẩu' });
  fireEvent.click(toggleBtn);
  expect(passwordInput.type).toBe('text');
  fireEvent.click(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
  expect(passwordInput.type).toBe('password');
  expect(screen.getByRole('button', { name: /^Giao diện:/ })).toBeInTheDocument();
});
