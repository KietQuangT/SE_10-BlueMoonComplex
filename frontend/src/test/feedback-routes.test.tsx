import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AppShell } from '../components/AppShell';

const state = vi.hoisted(() => ({ role: 'RESIDENT' as string | null, mode: 'api' }));

vi.mock('../state/AppStateContext', () => ({
  EMPTY_FEEDBACK_DRAFT: { description: '', images: [], householdId: null, uncertain: false },
  useAppState: () => ({
    mode: state.mode,
    user: state.role
      ? { role: state.role, username: 'u1', fullName: 'Người Dùng', householdId: 7, mustChangePassword: false }
      : null,
    authLoading: false,
    handleCallFailure: vi.fn(),
    households: [],
    residencyChanges: [],
    invoices: [],
    absenceCount: 0,
    forcedUiState: 'normal',
    logout: vi.fn(),
  }),
}));

vi.mock('../components/QaDrawer', () => ({ QaDrawer: () => null }));
vi.mock('../screens/feedback/AdminFeedbackWorkspace', () => ({ AdminFeedbackWorkspace: () => <div>ADMIN FEEDBACK WORKSPACE</div> }));
vi.mock('../screens/feedback/ResidentFeedbackPage', () => ({ ResidentFeedbackPage: () => <div>RESIDENT FEEDBACK LIST</div> }));
vi.mock('../screens/feedback/FeedbackComposerPage', () => ({ FeedbackComposerPage: () => <div>RESIDENT FEEDBACK COMPOSER</div> }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open(path: string, role: string | null, mode = 'api') {
  state.role = role;
  state.mode = mode;
  window.history.pushState({}, '', path);
  return render(<App />);
}

describe('feedback route guards', () => {
  it.each([
    ['ADMIN', '/admin/feedback', 'ADMIN FEEDBACK WORKSPACE'],
    ['RESIDENT', '/resident/feedback', 'RESIDENT FEEDBACK LIST'],
    ['RESIDENT', '/resident/feedback/new', 'RESIDENT FEEDBACK COMPOSER'],
  ])('lets %s open %s', (role, path, marker) => {
    open(path, role);
    expect(screen.getByText(marker)).toBeInTheDocument();
  });

  it.each([
    ['ACCOUNTANT', '/admin/feedback'],
    ['ACCOUNTANT', '/resident/feedback'],
    ['ACCOUNTANT', '/resident/feedback/new'],
    ['RESIDENT', '/admin/feedback'],
    ['ADMIN', '/resident/feedback'],
    ['ADMIN', '/resident/feedback/new'],
  ])('denies %s on %s without rendering or fetching feedback', (role, path) => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    open(path, role);
    expect(screen.getByText('Bạn không có quyền truy cập trang này.')).toBeInTheDocument();
    expect(screen.queryByText(/FEEDBACK/)).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('shows an API-only notice in demo mode instead of calling the server', () => {
    open('/resident/feedback', 'RESIDENT', 'demo');
    expect(screen.getByText(/chỉ khả dụng trong chế độ kết nối máy chủ/)).toBeInTheDocument();
  });
});

describe('feedback navigation', () => {
  const nav = (role: string) => {
    state.role = role;
    state.mode = 'api';
    return render(
      <MemoryRouter initialEntries={['/']}>
        <AppShell />
        <Outlet />
      </MemoryRouter>,
    );
  };

  it('offers Phản ánh to residents and admins but never to accountants', () => {
    nav('RESIDENT');
    expect(screen.getAllByRole('link', { name: /Phản ánh/ }).length).toBeGreaterThan(0);
    cleanup();
    nav('ADMIN');
    expect(screen.getAllByRole('link', { name: /Phản ánh/ }).length).toBeGreaterThan(0);
    cleanup();
    nav('ACCOUNTANT');
    expect(screen.queryByRole('link', { name: /Phản ánh/ })).not.toBeInTheDocument();
  });

  it('keeps exactly the four resident bottom tabs', () => {
    nav('RESIDENT');
    const tabs = screen.getByRole('navigation', { name: 'Điều hướng cư dân' });
    expect(Array.from(tabs.querySelectorAll('a')).map((a) => a.textContent?.trim())).toEqual([
      'Hóa đơn',
      'Hộ của tôi',
      'Khai báo',
      'Đóng góp',
    ]);
  });
});
