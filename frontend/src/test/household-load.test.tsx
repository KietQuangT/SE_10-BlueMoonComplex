import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AppStateProvider, useAppState } from '../state/AppStateContext';

const admin = { username: 'admin', fullName: 'Quản trị', role: 'ADMIN', householdId: null, mustChangePassword: false };
const household = { id: 1, householdCode: 'SERVER-1', apartmentCode: 'S01', areaM2: '75.5', address: 'Địa chỉ server', status: 'ACTIVE' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const page = (content: unknown[] = []) => ({ content, totalPages: 1, totalElements: content.length });

function start(path: string, householdFetch: () => Promise<Response>, role: Omit<typeof admin, 'householdId'> & { householdId: number | null } = admin) {
  window.history.pushState({}, '', path);
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/v1/auth/me') return Promise.resolve(json(role));
    if (url.startsWith('/api/v1/households?')) return householdFetch();
    return Promise.resolve(json(page()));
  }));
  return render(<AppStateProvider><App /></AppStateProvider>);
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('API household loading', () => {
  it('shows loading instead of an empty or demo household list', async () => {
    start('/admin/households', () => new Promise<Response>(() => {}));
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument());
    expect(screen.queryByText('Chưa có hộ nào')).not.toBeInTheDocument();
    expect(screen.queryByText('A01')).not.toBeInTheDocument();
  });

  it('returns to login when the household request is unauthorized', async () => {
    start('/admin/households', async () => json({}, 401));
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
  });

  it('shows an error and retries with server data', async () => {
    let calls = 0;
    start('/admin/households', async () => ++calls === 1 ? json({}, 500) : json(page([household])));
    expect(await screen.findByText('Không thể tải dữ liệu')).toBeInTheDocument();
    expect(screen.queryByRole('row')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('SERVER-1')).toBeInTheDocument();
  });

  it('waits before mounting the edit form and fills server values', async () => {
    let resolve!: (response: Response) => void;
    start('/admin/households/1/edit', () => new Promise<Response>((done) => { resolve = done; }));
    await waitFor(() => expect(resolve).toBeTypeOf('function'));
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('SERVER-1')).not.toBeInTheDocument();
    await act(async () => resolve(json(page([household]))));
    for (const value of ['SERVER-1', 'S01', '75.5', 'Địa chỉ server']) expect(await screen.findByDisplayValue(value)).toBeInTheDocument();
  });

  it.each(['/admin/households/1', '/admin/households/1/edit', '/admin/households/1/residents/new'])('shows error on %s', async (path) => {
    start(path, async () => json({}, 500));
    expect(await screen.findByText('Không thể tải dữ liệu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    expect(screen.queryByText('Không tìm thấy.')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows the new household form while loading', async () => {
    start('/admin/households/new', () => new Promise<Response>(() => {}));
    expect(await screen.findByRole('heading', { name: /Thêm hộ/ })).toBeInTheDocument();
    for (const name of ['Mã hộ', 'Mã căn hộ', 'Diện tích (m²)', 'Địa chỉ (tùy chọn)']) {
      expect(screen.getByLabelText(name)).toHaveValue('');
    }
  });

  it('clears demo households and accounts immediately when switching to API', async () => {
    let resolve!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      if (String(input) === '/api/v1/auth/me') return Promise.resolve(json({}, 401));
      if (String(input).startsWith('/api/v1/households?')) return new Promise<Response>((done) => { resolve = done; });
      return Promise.resolve(json(page()));
    }));
    function Probe() {
      const state = useAppState();
      return <><button onClick={() => state.loginDemoAs('admin')}>Demo</button><button onClick={() => state.setMode('api')}>API</button><output>{state.mode}:{state.households.length}:{state.accounts.length}:{String(state.householdListError)}</output>{!state.authLoading && <span>Phiên đã kiểm tra</span>}</>;
    }
    render(<AppStateProvider><Probe /></AppStateProvider>);
    await screen.findByText('Phiên đã kiểm tra');
    expect(screen.getByText('api:0:0:false')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Demo'));
    expect(screen.queryByText('demo:0:0:false')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('API'));
    expect(screen.getByText('api:0:0:false')).toBeInTheDocument();
    await waitFor(() => expect(resolve).toBeTypeOf('function'));
    expect(screen.getByText('api:0:0:false')).toBeInTheDocument();
    await act(async () => resolve(json({}, 500)));
    expect(await screen.findByText('api:0:0:true')).toBeInTheDocument();
  });

  it.each([200, 401])('ignores a stale retry response (%i) after switching to Demo', async (status) => {
    let calls = 0;
    let resolve!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/auth/me') return Promise.resolve(json(admin));
      if (url.startsWith('/api/v1/households?')) {
        if (++calls === 1) return Promise.resolve(json({}, 500));
        return new Promise<Response>((done) => { resolve = done; });
      }
      return Promise.resolve(json(page()));
    }));
    function Probe() {
      const state = useAppState();
      return <><button onClick={() => void state.reloadHouseholds()}>Retry</button><button onClick={() => state.loginDemoAs('admin')}>Demo</button><output>{state.mode}:{state.user?.username}:{state.households.some((h) => h.householdCode === 'SERVER-1') ? 'server' : 'no-server'}:{String(state.dataLoadError)}</output></>;
    }
    render(<AppStateProvider><Probe /></AppStateProvider>);
    await waitFor(() => expect(screen.getByText('api:admin:no-server:true')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Retry'));
    await waitFor(() => expect(resolve).toBeTypeOf('function'));
    fireEvent.click(screen.getByText('Demo'));
    await act(async () => resolve(status === 200 ? json(page([household])) : json({}, status)));
    expect(screen.getByText('demo:demo-admin:no-server:true')).toBeInTheDocument();
  });

  it('hides the resident invoice badge in API mode', async () => {
    start('/resident/household', async () => json(page()), { ...admin, role: 'RESIDENT', householdId: 1 });
    const link = await screen.findByRole('link', { name: 'Hóa đơn và lịch sử' });
    expect(link.querySelector('.rail-count')).not.toBeInTheDocument();
  });
});
