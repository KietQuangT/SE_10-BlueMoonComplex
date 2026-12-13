import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AppShell } from '../components/AppShell';
import { MyHouseholdPage } from '../screens/resident/MyHouseholdPage';

const state = vi.hoisted(() => ({ role: 'RESIDENT' as string | null, mode: 'api' }));

vi.mock('../state/AppStateContext', () => ({
  EMPTY_FEEDBACK_DRAFT: { description: '', images: [], householdId: null, uncertain: false },
  EMPTY_VISITOR_DRAFT: { name: '', date: '', time: '', plate: '', owner: null, uncertain: false },
  useAppState: () => ({
    mode: state.mode,
    user: state.role
      ? { role: state.role, username: 'u1', fullName: 'Người Dùng', householdId: 7, mustChangePassword: false }
      : null,
    authLoading: false,
    handleCallFailure: vi.fn(),
    households: [{ id: 7, householdCode: 'HD-007', apartmentCode: 'A-101', areaM2: '70.0' }],
    residents: [],
    residencyChanges: [],
    invoices: [],
    absenceCount: 0,
    forcedUiState: 'normal',
    setForcedUiState: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock('../components/QaDrawer', () => ({ QaDrawer: () => null }));
vi.mock('../screens/vehicles/VehicleRegistrySection', () => ({ VehicleRegistrySection: () => null }));
vi.mock('../screens/visitors/AdminVisitorsPage', () => ({ AdminVisitorsPage: () => <div>ADMIN VISITOR REGISTER</div> }));
vi.mock('../screens/visitors/ResidentVisitorsPage', () => ({ ResidentVisitorsPage: () => <div>RESIDENT VISITOR LIST</div> }));
vi.mock('../screens/visitors/VisitorRegistrationPage', () => ({ VisitorRegistrationPage: () => <div>RESIDENT VISITOR FORM</div> }));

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

describe('visitor route guards', () => {
  it.each([
    ['ADMIN', '/admin/visitors', 'ADMIN VISITOR REGISTER'],
    ['RESIDENT', '/resident/visitors', 'RESIDENT VISITOR LIST'],
    ['RESIDENT', '/resident/visitors/new', 'RESIDENT VISITOR FORM'],
  ])('lets %s open %s', (role, path, marker) => {
    open(path, role);
    expect(screen.getByText(marker)).toBeInTheDocument();
  });

  it.each([
    ['ACCOUNTANT', '/admin/visitors'],
    ['ACCOUNTANT', '/resident/visitors'],
    ['ACCOUNTANT', '/resident/visitors/new'],
    ['RESIDENT', '/admin/visitors'],
    ['ADMIN', '/resident/visitors'],
    ['ADMIN', '/resident/visitors/new'],
  ])('denies %s on %s without rendering or fetching visitors', (role, path) => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    open(path, role);
    expect(screen.getByText('Bạn không có quyền truy cập trang này.')).toBeInTheDocument();
    expect(screen.queryByText(/VISITOR/)).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('shows an API-only notice in demo mode instead of calling the server', () => {
    open('/resident/visitors', 'RESIDENT', 'demo');
    expect(screen.getByText(/Khách thăm chỉ khả dụng trong chế độ kết nối máy chủ/)).toBeInTheDocument();
  });

  it('does not add a detail route', () => {
    open('/resident/visitors/41', 'RESIDENT');
    expect(screen.queryByText('RESIDENT VISITOR LIST')).not.toBeInTheDocument();
    expect(screen.queryByText('RESIDENT VISITOR FORM')).not.toBeInTheDocument();
  });
});

describe('visitor navigation', () => {
  const nav = (role: string, path = '/') => {
    state.role = role;
    state.mode = 'api';
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AppShell />
        <Outlet />
      </MemoryRouter>,
    );
  };

  it('offers Khách thăm to residents and admins but never to accountants', () => {
    nav('RESIDENT');
    expect(screen.getAllByRole('link', { name: /Khách thăm/ }).map((a) => a.getAttribute('href'))).toEqual(['/resident/visitors']);
    cleanup();
    nav('ADMIN');
    expect(screen.getAllByRole('link', { name: /Khách thăm/ }).map((a) => a.getAttribute('href'))).toEqual(['/admin/visitors']);
    cleanup();
    nav('ACCOUNTANT');
    expect(screen.queryByRole('link', { name: /Khách thăm/ })).not.toBeInTheDocument();
  });

  it('puts Khách thăm under "Hộ của tôi" for residents and "Hộ và cư trú" for admins', () => {
    nav('RESIDENT');
    const link = screen.getByRole('link', { name: /Khách thăm/ });
    const group = link.closest('.rail-group, section, div[role="group"], nav')!;
    expect(group.textContent).toContain('Hộ của tôi');
    cleanup();
    nav('ADMIN');
    const adminLink = screen.getByRole('link', { name: /Khách thăm/ });
    expect(adminLink.closest('.rail-group, section, div[role="group"], nav')!.textContent).toContain('Hộ và cư trú');
  });

  it('keeps exactly the four resident bottom tabs on visitor screens', () => {
    for (const path of ['/resident/visitors', '/resident/visitors/new']) {
      nav('RESIDENT', path);
      const tabs = screen.getByRole('navigation', { name: 'Điều hướng cư dân' });
      expect(Array.from(tabs.querySelectorAll('a')).map((a) => a.textContent?.trim())).toEqual([
        'Hóa đơn',
        'Hộ của tôi',
        'Khai báo',
        'Đóng góp',
      ]);
      cleanup();
    }
  });

  it('highlights Hộ của tôi on visitor screens without changing where it leads', () => {
    for (const path of ['/resident/visitors', '/resident/visitors/new']) {
      nav('RESIDENT', path);
      const tabs = screen.getByRole('navigation', { name: 'Điều hướng cư dân' });
      const active = Array.from(tabs.querySelectorAll('a.active'));
      expect(active.map((a) => a.textContent?.trim())).toEqual(['Hộ của tôi']);
      expect(active[0].getAttribute('href')).toBe('/resident/household');
      cleanup();
    }
  });

  it('does not highlight Hộ của tôi on unrelated screens', () => {
    nav('RESIDENT', '/resident/invoices');
    const tabs = screen.getByRole('navigation', { name: 'Điều hướng cư dân' });
    expect(Array.from(tabs.querySelectorAll('a.active')).map((a) => a.textContent?.trim())).toEqual(['Hóa đơn']);
  });

  it('keeps the bottom navigation and the drawer links visible on the registration screen', () => {
    nav('RESIDENT', '/resident/visitors/new');
    expect(screen.getByRole('navigation', { name: 'Điều hướng cư dân' })).toBeInTheDocument();
    expect(document.querySelector('.rail-link.active')?.textContent).toContain('Khách thăm');
  });

  it('shows the screen title for the registration route', () => {
    nav('RESIDENT', '/resident/visitors/new');
    expect(screen.getAllByText('Đăng ký khách').length).toBeGreaterThan(0);
  });
});

describe('quick access on Hộ gia đình của tôi', () => {
  it('adds a Khách thăm shortcut in API mode and keeps the feedback shortcut', () => {
    state.role = 'RESIDENT';
    state.mode = 'api';
    render(
      <MemoryRouter>
        <MyHouseholdPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Khách thăm' }).getAttribute('href')).toBe('/resident/visitors');
    expect(screen.getByRole('link', { name: 'Phản ánh của tôi' }).getAttribute('href')).toBe('/resident/feedback');
    expect(screen.getByRole('heading', { level: 1, name: 'Hộ gia đình của tôi' })).toBeInTheDocument();
  });

  it('shows no visitor shortcut in demo mode', () => {
    state.role = 'RESIDENT';
    state.mode = 'demo';
    render(
      <MemoryRouter>
        <MyHouseholdPage />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: 'Khách thăm' })).not.toBeInTheDocument();
  });
});
