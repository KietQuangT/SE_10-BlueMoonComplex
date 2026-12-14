import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import { clearCsrfMemory } from '../api/client';
import { AppStateProvider, useAppState } from '../state/AppStateContext';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  clearCsrfMemory();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open(path: string, role: 'ADMIN' | 'ACCOUNTANT' | 'RESIDENT') {
  const fetchMock = vi.fn(async (input: string) => {
    if (input === '/api/v1/auth/me') {
      return json({ username: `qa-${role}`, fullName: 'QA', role, householdId: role === 'RESIDENT' ? 7 : null, mustChangePassword: false });
    }
    if (input === '/api/v1/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 'qa-csrf' });
    if (/\/(households|residency-declarations|invoices)/.test(input)) {
      return json({ content: [], page: 0, size: 20, totalPages: 0, totalElements: 0 });
    }
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  window.history.replaceState({}, '', path);
  render(<AppStateProvider><App /></AppStateProvider>);
  return fetchMock;
}

const fundCalls = (fetchMock: ReturnType<typeof open>) =>
  fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/v1/funds'));

it('qa09 shows the fund navigation group to staff only', async () => {
  for (const [role, path] of [['ADMIN', '/admin/funds'], ['ACCOUNTANT', '/accountant/funds']] as const) {
    open(path, role);
    const group = await screen.findByRole('group', { name: 'Quỹ' });
    const link = within(group).getByRole('link', { name: 'Sổ thu chi quỹ' });
    expect(link).toHaveAttribute('href', path);
    expect(link).toHaveClass('active');
    cleanup();
  }
  open('/resident/invoices', 'RESIDENT');
  await screen.findAllByRole('link', { name: /Hóa đơn/ });
  expect(screen.queryByRole('group', { name: 'Quỹ' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Sổ thu chi quỹ' })).not.toBeInTheDocument();
});

it('qa10 guards the fund routes by role', async () => {
  // Màn thật (không phải placeholder cùng tiêu đề): thấy trạng thái rỗng và đúng một lần đọc quỹ.
  for (const [path, role] of [['/admin/funds', 'ADMIN'], ['/accountant/funds', 'ACCOUNTANT']] as const) {
    const allowed = open(path, role);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sổ thu chi quỹ' })).toBeInTheDocument();
    expect(await screen.findByText('Chưa có quỹ')).toBeInTheDocument();
    expect(fundCalls(allowed)).toHaveLength(1);
    expect(screen.queryByText(/chỉ khả dụng trong chế độ kết nối máy chủ/)).not.toBeInTheDocument();
    cleanup();
  }

  for (const [path, role] of [['/admin/funds', 'RESIDENT'], ['/admin/funds', 'ACCOUNTANT'], ['/accountant/funds', 'ADMIN']] as const) {
    const denied = open(path, role);
    expect((await screen.findAllByText(/403/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: 'Sổ thu chi quỹ' })).not.toBeInTheDocument();
    expect(fundCalls(denied)).toHaveLength(0);
    cleanup();
  }

  // Demo: placeholder, không gọi API quỹ.
  const fetchMock = vi.fn(async (_input: string) => json({}, 401));
  vi.stubGlobal('fetch', fetchMock);
  window.history.replaceState({}, '', '/login');
  render(
    <AppStateProvider>
      <DemoLogin />
      <App />
    </AppStateProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'QA demo accountant' }));
  act(() => {
    window.history.pushState({}, '', '/accountant/funds');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(await screen.findByText(/chỉ khả dụng trong chế độ kết nối máy chủ/)).toBeInTheDocument();
  expect(fundCalls(fetchMock)).toHaveLength(0);
});

function DemoLogin() {
  const { loginDemoAs } = useAppState();
  return (
    <button type="button" onClick={() => loginDemoAs('accountant')}>
      QA demo accountant
    </button>
  );
}
