import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/feedback';
import { ApiHttpError, clearCsrfMemory } from '../api/client';
import { AdminFeedbackWorkspace } from '../screens/feedback/AdminFeedbackWorkspace';
import { FeedbackComposerPage } from '../screens/feedback/FeedbackComposerPage';
import { ResidentFeedbackPage } from '../screens/feedback/ResidentFeedbackPage';

// Kho trạng thái tối thiểu thay AppStateContext: cùng hình dạng với phần mà màn phản ánh dùng.
const store = vi.hoisted(() => {
  const empty = { description: '', images: [] as File[], householdId: null as number | null, uncertain: false };
  const listeners = new Set<() => void>();
  type TestUser = { username: string; role: string; householdId: number | null };
  const state = {
    snap: { user: { username: 'cudan1', role: 'RESIDENT', householdId: 7 } as TestUser, draft: empty },
    failure: vi.fn(() => 'fail'),
  };
  const emit = () => listeners.forEach((l) => l());
  return {
    empty,
    state,
    subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
    getSnapshot: () => state.snap,
    setDraft: (next: unknown) => {
      const draft = typeof next === 'function' ? (next as (d: typeof empty) => typeof empty)(state.snap.draft) : (next as typeof empty);
      state.snap = { ...state.snap, draft };
      emit();
    },
    setUser: (user: { username: string; role: string; householdId: number | null }) => {
      state.snap = { ...state.snap, user };
      emit();
    },
  };
});

vi.mock('../state/AppStateContext', async () => {
  const React = await import('react');
  return {
    EMPTY_FEEDBACK_DRAFT: store.empty,
    markFeedbackUncertain: (await vi.importActual<typeof import('../state/AppStateContext')>('../state/AppStateContext')).markFeedbackUncertain,
    useAppState: () => {
      const snap = React.useSyncExternalStore(store.subscribe, store.getSnapshot);
      return {
        user: snap.user,
        handleCallFailure: store.state.failure,
        feedbackDraft: snap.draft,
        setFeedbackDraft: store.setDraft,
      };
    },
  };
});

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

let urlCounter = 0;
const revoked: string[] = [];
beforeEach(() => {
  urlCounter = 0;
  revoked.length = 0;
  URL.createObjectURL = vi.fn(() => `blob:fb-${++urlCounter}`);
  URL.revokeObjectURL = vi.fn((u: string) => void revoked.push(u));
  store.state.snap = { user: { username: 'cudan1', role: 'RESIDENT', householdId: 7 }, draft: store.empty };
  store.state.failure.mockClear();
});
afterEach(() => {
  cleanup();
  clearCsrfMemory();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const dto = (over: Partial<api.FeedbackDto> = {}): api.FeedbackDto => ({
  id: 12,
  householdCode: 'HD-007',
  description: 'Đèn hành lang tầng 3 không sáng',
  status: 'NEW',
  createdAt: '2026-12-10T03:00:00Z',
  completedAt: null,
  images: [],
  assignee: null,
  ...over,
});
const page = (content: api.FeedbackDto[], over: Partial<api.FeedbackPage> = {}): api.FeedbackPage => ({
  content,
  page: 0,
  size: 20,
  totalElements: content.length,
  totalPages: content.length ? 1 : 0,
  ...over,
});
const problem = (status: number, code?: string) => new ApiHttpError({ status, code });

const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'),
  (byte) => byte.charCodeAt(0),
);
const png = (name = 'a.png') => new File([PNG], name, { type: 'image/png' });
const bitmap = () => ({ width: 1, height: 1, close: vi.fn() });

function deferDecode() {
  let resolve!: (image: ReturnType<typeof bitmap>) => void;
  const promise = new Promise<ReturnType<typeof bitmap>>((done) => { resolve = done; });
  return { promise, finish: () => resolve(bitmap()) };
}

function Probe() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.pathname}{(loc.state as { createdId?: number } | null)?.createdId ? `#${(loc.state as { createdId: number }).createdId}` : ''}</div>;
}

function renderResident(initial = '/resident/feedback') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Probe />
      <Routes>
        <Route path="/resident/feedback" element={<ResidentFeedbackPage />} />
        <Route path="/resident/feedback/new" element={<FeedbackComposerPage />} />
      </Routes>
    </MemoryRouter>,
  );
}
const renderAdmin = () =>
  render(
    <MemoryRouter initialEntries={['/admin/feedback']}>
      <AdminFeedbackWorkspace />
    </MemoryRouter>,
  );

describe('Resident feedback list', () => {
  it('shows the empty state', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([]));
    renderResident();
    expect(await screen.findByText('Bạn chưa có phản ánh')).toBeInTheDocument();
    expect(screen.getByText('Các phản ánh bạn gửi sẽ xuất hiện tại đây.')).toBeInTheDocument();
  });

  it('lists real records and opens a detail from the loaded data without another request', async () => {
    const spy = vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(
      page([
        dto({ id: 30, status: 'COMPLETED', description: null, assignee: 'Tổ kỹ thuật', completedAt: '2026-12-11T03:00:00Z' }),
        dto({ id: 29 }),
      ]),
    );
    renderResident();
    expect(await screen.findByText('#30')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('RESIDENT', 0);
    expect(screen.getByText('Nội dung mô tả đã được dọn.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /#30/ }));
    expect(screen.getByText('Nội dung phản ánh đã được dọn theo thời hạn lưu trữ.')).toBeInTheDocument();
    expect(screen.getByText('Không có ảnh đính kèm.')).toBeInTheDocument();
    expect(screen.getByText('Tổ kỹ thuật')).toBeInTheDocument();
    expect(screen.queryByText('Ảnh đã bị xóa')).not.toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('does not filter by the current household code (history stays visible after a household change)', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto({ id: 5, householdCode: 'HD-OLD' })]));
    renderResident();
    expect(await screen.findByText('#5')).toBeInTheDocument();
  });

  it('explains an unassociated account', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockRejectedValue(problem(403, 'HOUSEHOLD_REQUIRED'));
    renderResident();
    expect(await screen.findByText(/chưa được gắn với hộ gia đình/)).toBeInTheDocument();
  });

  it('requests the next zero-based server page', async () => {
    const spy = vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto()], { totalPages: 2, totalElements: 21 }));
    renderResident();
    await screen.findByText('#12');
    spy.mockResolvedValue(page([dto({ id: 3 })], { page: 1, totalPages: 2 }));
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await screen.findByText('#3');
    expect(spy).toHaveBeenLastCalledWith('RESIDENT', 1);
  });

  it('recovers to the last valid page when the requested one no longer exists', async () => {
    const spy = vi.spyOn(api, 'fetchFeedbackPage');
    spy.mockResolvedValueOnce(page([dto()], { totalPages: 3, totalElements: 41 }));
    renderResident();
    await screen.findByText('#12');
    spy.mockResolvedValueOnce(page([], { page: 1, totalPages: 1, totalElements: 0 }));
    spy.mockResolvedValueOnce(page([dto({ id: 8 })], { page: 0, totalPages: 1 }));
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await screen.findByText('#8');
    expect(spy).toHaveBeenLastCalledWith('RESIDENT', 0);
  });

  it('routes a 401 to session recovery instead of showing stale data', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockRejectedValue(problem(401));
    renderResident();
    await waitFor(() => expect(store.state.failure).toHaveBeenCalled());
  });
});

describe('Feedback composer', () => {
  const type = (value: string) =>
    fireEvent.change(screen.getByLabelText(/Nội dung phản ánh/), { target: { value } });
  const submitBtn = () => screen.getByRole('button', { name: /Gửi phản ánh|Đang gửi/ });

  it('rejects a blank description without calling the server', async () => {
    const send = vi.spyOn(api, 'submitFeedback');
    renderResident('/resident/feedback/new');
    type('   ');
    fireEvent.click(submitBtn());
    expect(await screen.findByText('Nhập nội dung phản ánh từ 1 đến 2.000 ký tự.')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('counts Unicode code points after trimming: 2000 emoji pass, 2001 are blocked', () => {
    renderResident('/resident/feedback/new');
    type(`  ${'😀'.repeat(2000)} \t`);
    expect(screen.getByText('2.000/2.000 ký tự')).toBeInTheDocument();
    expect(submitBtn()).toBeEnabled();
    type(`  ${'😀'.repeat(2001)} \t`);
    expect(screen.getByText('2.001/2.000 ký tự')).toBeInTheDocument();
    expect(submitBtn()).toBeDisabled();
  });

  it('blocks submission during decoding, then sends the image as multipart and returns with the real id', async () => {
    const pending = deferDecode();
    const decode = vi.fn(() => pending.promise);
    vi.stubGlobal('createImageBitmap', decode);
    const created = dto({ id: 55, description: 'Rò nước ở tầng hầm', images: [{ id: 3, contentType: 'image/png' }] });
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url === '/api/v1/auth/csrf') return Response.json({ headerName: 'X-CSRF-TOKEN', token: 'csrf' });
      if (url === '/api/v1/auth/me') return Response.json({ ...store.state.snap.user, fullName: 'Cư dân', mustChangePassword: false });
      if (url === '/api/v1/resident/feedback') return Response.json(created, { status: 201 });
      throw new Error(`Unexpected request to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([created]));
    renderResident('/resident/feedback/new');
    type('  Rò nước ở tầng hầm  ');
    const file = png();
    fireEvent.change(screen.getByTestId('fb-file-input'), { target: { files: [file] } });
    await waitFor(() => expect(decode).toHaveBeenCalledWith(file));
    expect(submitBtn()).toBeDisabled();
    fireEvent.click(submitBtn());
    fireEvent.submit(screen.getByLabelText(/Nội dung phản ánh/).closest('form')!);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.state.snap.draft.description).toBe('  Rò nước ở tầng hầm  ');

    await act(async () => pending.finish());
    await screen.findByAltText('Ảnh đã chọn 1');
    fireEvent.click(submitBtn());
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/resident/feedback#55'));
    const posts = fetchMock.mock.calls.filter(([url, init]) => url === '/api/v1/resident/feedback' && init?.method === 'POST');
    expect(posts).toHaveLength(1);
    const body = posts[0][1]?.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('description')).toBe('Rò nước ở tầng hầm');
    expect(body.getAll('images')).toHaveLength(1);
    expect(body.get('images')).toBe(file);
    expect(await screen.findByText(/Đã gửi phản ánh #55/)).toBeInTheDocument();
    expect(store.state.snap.draft.description).toBe('');
  });

  it('keeps overlapping selections in order and caps the draft at three images', async () => {
    const first = deferDecode();
    const second = deferDecode();
    const decode = vi.fn(async (_file: File) => bitmap())
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    vi.stubGlobal('createImageBitmap', decode);
    renderResident('/resident/feedback/new');
    const input = screen.getByTestId('fb-file-input');
    const files = ['1.png', '2.png', '3.png', '4.png'].map(png);
    fireEvent.change(input, { target: { files: files.slice(0, 1) } });
    await waitFor(() => expect(decode).toHaveBeenCalledWith(files[0]));
    fireEvent.change(input, { target: { files: files.slice(1) } });

    await act(async () => first.finish());
    await waitFor(() => expect(decode).toHaveBeenCalledWith(files[1]));
    expect(submitBtn()).toBeDisabled();
    await act(async () => second.finish());
    expect(await screen.findByText('Chỉ được đính kèm tối đa 3 ảnh.')).toBeInTheDocument();
    expect(store.state.snap.draft.images).toEqual(files.slice(0, 3));
    expect(submitBtn()).toBeEnabled();
  });

  it.each(['removal', 'account change'])('discards an unfinished selection after %s', async (reason) => {
    const pending = deferDecode();
    const decode = vi.fn(async (_file: File) => bitmap()).mockReturnValueOnce(pending.promise);
    vi.stubGlobal('createImageBitmap', decode);
    store.setDraft({ ...store.empty, householdId: 7, images: [png('previous.png')] });
    renderResident('/resident/feedback/new');
    const input = screen.getByTestId('fb-file-input');
    const oldFile = png('old.png');
    fireEvent.change(input, { target: { files: [oldFile] } });
    await waitFor(() => expect(decode).toHaveBeenCalledWith(oldFile));
    if (reason === 'removal') fireEvent.click(screen.getByRole('button', { name: 'Bỏ ảnh 1' }));
    else act(() => store.setUser({ username: 'cudan2', role: 'RESIDENT', householdId: 8 }));
    expect(submitBtn()).toBeEnabled();

    const newFile = png('new.png');
    fireEvent.change(input, { target: { files: [newFile] } });
    await screen.findByAltText('Ảnh đã chọn 1');
    await act(async () => pending.finish());
    expect(store.state.snap.draft.images).toEqual([newFile]);
  });

  it('prevents duplicate submission while pending and locks the form', async () => {
    let resolve!: (v: api.FeedbackDto) => void;
    const send = vi.spyOn(api, 'submitFeedback').mockReturnValue(new Promise((r) => { resolve = r; }));
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([]));
    renderResident('/resident/feedback/new');
    type('Nội dung hợp lệ');
    fireEvent.click(submitBtn());
    fireEvent.click(submitBtn());
    fireEvent.submit(screen.getByLabelText(/Nội dung phản ánh/).closest('form')!);
    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Đang gửi phản ánh…', { selector: 'button' })).toBeDisabled();
    expect(screen.getByLabelText(/Nội dung phản ánh/)).toBeDisabled();
    await act(async () => resolve(dto({ id: 1 })));
  });

  it('keeps the draft and explains a known validation failure, without retrying', async () => {
    const send = vi.spyOn(api, 'submitFeedback').mockRejectedValue(problem(429, 'FEEDBACK_RATE_LIMITED'));
    renderResident('/resident/feedback/new');
    type('Nội dung hợp lệ');
    fireEvent.click(submitBtn());
    expect(await screen.findByText(/giới hạn 10 phản ánh trong 24 giờ/)).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.state.snap.draft.description).toBe('Nội dung hợp lệ');
    expect(store.state.snap.draft.uncertain).toBe(false);
  });

  it('blocks sending after HOUSEHOLD_INACTIVE but keeps the draft', async () => {
    vi.spyOn(api, 'submitFeedback').mockRejectedValue(problem(409, 'HOUSEHOLD_INACTIVE'));
    renderResident('/resident/feedback/new');
    type('Nội dung hợp lệ');
    fireEvent.click(submitBtn());
    expect(await screen.findByText('Hộ đã ngừng hoạt động nên không thể thực hiện thao tác này.')).toBeInTheDocument();
    expect(submitBtn()).toBeDisabled();
    expect(store.state.snap.draft.description).toBe('Nội dung hợp lệ');
  });

  it('treats a lost response as an uncertain outcome: no automatic retry and no plain resend', async () => {
    const send = vi.spyOn(api, 'submitFeedback').mockRejectedValue(new TypeError('Failed to fetch'));
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([]));
    renderResident('/resident/feedback/new');
    type('Nội dung hợp lệ');
    fireEvent.click(submitBtn());
    expect(await screen.findByText('Chưa xác định được kết quả gửi.')).toBeInTheDocument();
    expect(screen.getByText(/Phản ánh có thể đã được gửi thành công/)).toBeInTheDocument();
    expect(store.state.snap.draft.uncertain).toBe(true);
    expect(store.state.snap.draft.description).toBe('Nội dung hợp lệ');
    expect(send).toHaveBeenCalledTimes(1);
    expect(submitBtn()).toBeDisabled();
    // Gửi lại chỉ sau khi xác nhận cảnh báo trùng lặp.
    fireEvent.click(screen.getByRole('button', { name: 'Vẫn gửi lại…' }));
    expect(screen.getByText(/tạo thêm một phản ánh trùng/)).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra danh sách' }));
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/resident/feedback'));
    expect(store.state.snap.draft.description).toBe('Nội dung hợp lệ');
  });

  it('reports a blocked write after an account change as NOT sent, without marking it uncertain', async () => {
    vi.spyOn(api, 'submitFeedback').mockRejectedValue(new api.FeedbackActorChangedError());
    renderResident('/resident/feedback/new');
    type('Nội dung hợp lệ');
    fireEvent.click(submitBtn());
    expect(await screen.findByText(/chưa gửi gì/)).toBeInTheDocument();
    expect(screen.queryByText('Chưa xác định được kết quả gửi.')).not.toBeInTheDocument();
    expect(store.state.snap.draft.uncertain).toBe(false);
    expect(store.state.snap.draft.description).toBe('Nội dung hợp lệ');
  });

  it('rejects an image over the 20-million-pixel limit when the browser can decode it', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 5001, height: 4000, close: vi.fn() })));
    renderResident('/resident/feedback/new');
    fireEvent.change(screen.getByTestId('fb-file-input'), { target: { files: [png()] } });
    expect(await screen.findByText(/vượt giới hạn kích thước/)).toBeInTheDocument();
    expect(store.state.snap.draft.images).toHaveLength(0);
  });

  it('accepts an image exactly at the pixel limit', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 5000, height: 4000, close: vi.fn() })));
    renderResident('/resident/feedback/new');
    fireEvent.change(screen.getByTestId('fb-file-input'), { target: { files: [png()] } });
    await screen.findByAltText('Ảnh đã chọn 1');
  });

  it('treats a 5xx as uncertain too', async () => {
    vi.spyOn(api, 'submitFeedback').mockRejectedValue(problem(502));
    renderResident('/resident/feedback/new');
    type('Nội dung hợp lệ');
    fireEvent.click(submitBtn());
    expect(await screen.findByText('Chưa xác định được kết quả gửi.')).toBeInTheDocument();
  });

  it('keeps the draft in memory on 401 so the same account can recover it', async () => {
    vi.spyOn(api, 'submitFeedback').mockRejectedValue(problem(401));
    renderResident('/resident/feedback/new');
    type('Nội dung giữ lại');
    fireEvent.click(submitBtn());
    await waitFor(() => expect(store.state.failure).toHaveBeenCalled());
    expect(store.state.snap.draft.description).toBe('Nội dung giữ lại');
  });

  it('rejects invalid image content, empty files and more than three images', async () => {
    renderResident('/resident/feedback/new');
    const input = screen.getByTestId('fb-file-input');
    const fake = new File(['not an image'], 'x.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [fake] } });
    expect(await screen.findByText('Ảnh không hợp lệ. Hãy chọn ảnh JPEG hoặc PNG.')).toBeInTheDocument();
    expect(screen.queryByAltText('Ảnh đã chọn 1')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { files: [new File([], 'empty.png', { type: 'image/png' })] } });
    await waitFor(() => expect(store.state.snap.draft.images).toHaveLength(0));

    fireEvent.change(input, { target: { files: [png('1.png'), png('2.png'), png('3.png'), png('4.png')] } });
    expect(await screen.findByText('Chỉ được đính kèm tối đa 3 ảnh.')).toBeInTheDocument();
    expect(store.state.snap.draft.images).toHaveLength(3);
    expect(screen.getByRole('button', { name: /Thêm ảnh \(3\/3\)/ })).toBeDisabled();
  });

  it('rejects an image over 5 MB and lets the resident remove an attachment', async () => {
    renderResident('/resident/feedback/new');
    const input = screen.getByTestId('fb-file-input');
    const big = new File([new Uint8Array(5_242_881)], 'big.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [big] } });
    expect(await screen.findByText(/vượt giới hạn kích thước/)).toBeInTheDocument();
    fireEvent.change(input, { target: { files: [png()] } });
    await screen.findByAltText('Ảnh đã chọn 1');
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ ảnh 1' }));
    expect(screen.queryByAltText('Ảnh đã chọn 1')).not.toBeInTheDocument();
    expect(revoked.length).toBeGreaterThan(0);
  });

  it('discards a draft that belongs to another household', async () => {
    store.setDraft({ description: 'cũ', images: [], householdId: 99, uncertain: false });
    renderResident('/resident/feedback/new');
    await waitFor(() => expect(store.state.snap.draft.description).toBe(''));
  });
});

describe('Admin feedback workspace', () => {
  beforeEach(() => store.setUser({ username: 'admin', role: 'ADMIN', householdId: null }));

  it('lists with household codes and selects a record by id', async () => {
    const spy = vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(
      page([dto({ id: 21, householdCode: 'HD-021' }), dto({ id: 20, householdCode: 'HD-020', description: 'Cửa kẹt' })]),
    );
    renderAdmin();
    expect(await screen.findByText('#21 · HD-021')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('ADMIN', 0);
    fireEvent.click(screen.getByRole('button', { name: /#20 · HD-020/ }));
    expect(within(screen.getByRole('article')).getByText('Cửa kẹt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /#20 · HD-020/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('requires an assignee (1–100 code points) and sends exactly that value', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto({ id: 21 })]));
    const start = vi
      .spyOn(api, 'startFeedback')
      .mockResolvedValue(dto({ id: 21, status: 'IN_PROGRESS', assignee: 'Tổ kỹ thuật' }));
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu xử lý' }));
    const dialog = screen.getByRole('dialog', { name: 'Bắt đầu xử lý' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận bắt đầu' }));
    expect(await screen.findByText('Nhập người phụ trách từ 1 đến 100 ký tự.')).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Người phụ trách/), { target: { value: '😀'.repeat(101) } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận bắt đầu' }));
    expect(start).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Người phụ trách/), { target: { value: '  Tổ kỹ thuật  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận bắt đầu' }));
    await waitFor(() => expect(start).toHaveBeenCalledWith(21, 'Tổ kỹ thuật', { username: 'admin', role: 'ADMIN', householdId: null }));
  });

  it('after start the inspector offers completion, never reopening or editing the assignee', async () => {
    const list = vi.spyOn(api, 'fetchFeedbackPage');
    list.mockResolvedValueOnce(page([dto({ id: 21 })]));
    vi.spyOn(api, 'startFeedback').mockResolvedValue(dto({ id: 21, status: 'IN_PROGRESS', assignee: 'Tổ kỹ thuật' }));
    list.mockResolvedValue(page([dto({ id: 21, status: 'IN_PROGRESS', assignee: 'Tổ kỹ thuật' })]));
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu xử lý' }));
    fireEvent.change(screen.getByLabelText(/Người phụ trách/), { target: { value: 'Tổ kỹ thuật' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận bắt đầu' }));
    expect(await screen.findByRole('button', { name: 'Đánh dấu đã hoàn thành' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bắt đầu xử lý' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Tổ kỹ thuật').length).toBeGreaterThan(0);
  });

  it('completes through a confirmation and then offers no mutation controls', async () => {
    const list = vi.spyOn(api, 'fetchFeedbackPage');
    list.mockResolvedValueOnce(page([dto({ id: 21, status: 'IN_PROGRESS', assignee: 'Tổ A' })]));
    const done = vi
      .spyOn(api, 'completeFeedback')
      .mockResolvedValue(dto({ id: 21, status: 'COMPLETED', assignee: 'Tổ A', completedAt: '2026-12-11T03:00:00Z' }));
    list.mockResolvedValue(page([dto({ id: 21, status: 'COMPLETED', assignee: 'Tổ A', completedAt: '2026-12-11T03:00:00Z' })]));
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Đánh dấu đã hoàn thành' }));
    expect(screen.getByText(/phản ánh không thể mở lại/)).toBeInTheDocument();
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hoàn thành' }));
    await waitFor(() => expect(done).toHaveBeenCalledWith(21, { username: 'admin', role: 'ADMIN', householdId: null }));
    expect(await screen.findByText('Phản ánh đã hoàn thành. Không thể mở lại.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đánh dấu đã hoàn thành' })).not.toBeInTheDocument();
  });

  it('handles a concurrent transition: message, authoritative reload, no retry', async () => {
    const list = vi.spyOn(api, 'fetchFeedbackPage');
    list.mockResolvedValueOnce(page([dto({ id: 21 })]));
    const start = vi.spyOn(api, 'startFeedback').mockRejectedValue(problem(409, 'FEEDBACK_INVALID_TRANSITION'));
    list.mockResolvedValue(page([dto({ id: 21, status: 'IN_PROGRESS', assignee: 'Người khác' })]));
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu xử lý' }));
    fireEvent.change(screen.getByLabelText(/Người phụ trách/), { target: { value: 'Tôi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận bắt đầu' }));
    expect(await screen.findByText(/Trạng thái phản ánh đã thay đổi/)).toBeInTheDocument();
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(start).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('Người khác').length).toBeGreaterThan(0);
  });

  it('reconciles an uncertain mutation by reloading and never retries or claims success', async () => {
    const list = vi.spyOn(api, 'fetchFeedbackPage');
    list.mockResolvedValueOnce(page([dto({ id: 21, status: 'IN_PROGRESS', assignee: 'Tổ A' })]));
    const done = vi.spyOn(api, 'completeFeedback').mockRejectedValue(new TypeError('network'));
    list.mockResolvedValue(page([dto({ id: 21, status: 'IN_PROGRESS', assignee: 'Tổ A' })]));
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Đánh dấu đã hoàn thành' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hoàn thành' }));
    expect(await screen.findByText(/Chưa xác định được kết quả/)).toBeInTheDocument();
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(done).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Đã cập nhật tiến độ phản ánh.')).not.toBeInTheDocument();
  });

  it('purges globally after a destructive confirmation and shows only real counts', async () => {
    const list = vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto()]));
    const purge = vi.spyOn(api, 'purgeFeedback').mockResolvedValue({ imagesDeleted: 12, descriptionsCleared: 4 });
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Dọn dữ liệu cũ' }));
    expect(screen.getByText('Dọn dữ liệu phản ánh cũ?')).toBeInTheDocument();
    expect(screen.getByText(/Không thể hoàn tác/)).toBeInTheDocument();
    expect(screen.getByText(/toàn bộ hệ thống/)).toBeInTheDocument();
    expect(screen.getByText(/90 ngày/)).toBeInTheDocument();
    expect(screen.queryByText(/sẽ dọn \d+/)).not.toBeInTheDocument();
    expect(purge).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận dọn dữ liệu' }));
    expect(await screen.findByText('Đã xóa 12 ảnh và dọn 4 mô tả.')).toBeInTheDocument();
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(purge).toHaveBeenCalledTimes(1);
  });

  it('does not fabricate purge counts when the outcome is unknown', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto()]));
    vi.spyOn(api, 'purgeFeedback').mockRejectedValue(new TypeError('network'));
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Dọn dữ liệu cũ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận dọn dữ liệu' }));
    expect(await screen.findByText(/Chưa xác định được kết quả dọn dữ liệu/)).toBeInTheDocument();
    expect(screen.queryByText(/Đã xóa \d+ ảnh/)).not.toBeInTheDocument();
  });
});

describe('Evidence images', () => {
  beforeEach(() => store.setUser({ username: 'admin', role: 'ADMIN', householdId: null }));
  const withImages = () =>
    dto({ id: 40, images: [{ id: 1, contentType: 'image/png' }, { id: 2, contentType: 'image/jpeg' }, { id: 3, contentType: 'image/png' }] });

  it('fetches images only for the selected record with the role-specific endpoint, keeping server order', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([withImages(), dto({ id: 39, images: [{ id: 9, contentType: 'image/png' }] })]));
    const fetchImage = vi.spyOn(api, 'fetchFeedbackImage').mockImplementation(async () => new Blob(['x']));
    renderAdmin();
    await screen.findAllByAltText(/Ảnh phản ánh/);
    expect(fetchImage.mock.calls.map((c) => [c[0], c[1], c[2]])).toEqual([
      ['ADMIN', 40, 1],
      ['ADMIN', 40, 2],
      ['ADMIN', 40, 3],
    ]);
    expect(screen.getAllByAltText(/Ảnh phản ánh/).map((i) => i.getAttribute('alt'))).toEqual([
      'Ảnh phản ánh 1',
      'Ảnh phản ánh 2',
      'Ảnh phản ánh 3',
    ]);
  });

  it('isolates a failed image and says it is unavailable without claiming it was purged', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([withImages()]));
    vi.spyOn(api, 'fetchFeedbackImage').mockImplementation(async (_r, _f, imageId) => {
      if (imageId === 2) throw problem(404, 'FEEDBACK_NOT_FOUND');
      return new Blob(['x']);
    });
    renderAdmin();
    expect(await screen.findByText('Ảnh không còn khả dụng.')).toBeInTheDocument();
    expect(screen.getAllByAltText(/Ảnh phản ánh/)).toHaveLength(2);
    expect(screen.getByText('Phản ánh', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText(/đã bị xóa/)).not.toBeInTheDocument();
  });

  it('opens the viewer, navigates, rotates (presentation only) and revokes URLs on unmount', async () => {
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([withImages()]));
    vi.spyOn(api, 'fetchFeedbackImage').mockImplementation(async () => new Blob(['x']));
    const { unmount } = renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Xem ảnh 1' }));
    const viewer = screen.getByRole('dialog', { hidden: true, name: /Ảnh 1\/3/ });
    expect(within(viewer).getByRole('button', { name: 'Trước' })).toBeDisabled();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Sau' }));
    expect(within(viewer).getByText('Ảnh 2/3')).toBeInTheDocument();
    fireEvent.click(within(viewer).getByRole('button', { name: /Xoay ảnh/ }));
    expect(within(viewer).getByAltText('Ảnh phản ánh 2')).toHaveClass('sideways');
    // Ở ảnh 2/3: tiêu điểm đang ở nút Sau (bật); bấm sang ảnh cuối làm nút này bị vô hiệu → tiêu điểm phải ở lại trong hộp thoại.
    within(viewer).getByRole('button', { name: 'Sau' }).focus();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Sau' }));
    expect(within(viewer).getByText('Ảnh 3/3')).toBeInTheDocument();
    expect(within(viewer).getByRole('button', { name: 'Sau' })).toBeDisabled();
    await waitFor(() => expect(within(viewer).getByRole('button', { name: /Xoay ảnh/ })).toHaveFocus());
    expect(within(viewer).getByAltText('Ảnh phản ánh 3')).not.toHaveClass('sideways');
    fireEvent.click(within(viewer).getByRole('button', { name: /Đóng ảnh/ }));
    expect(screen.queryByRole('dialog', { hidden: true, name: /Ảnh/ })).not.toBeInTheDocument();
    unmount();
    expect(revoked.length).toBe(3);
  });

  it('revokes URLs and drops images when a purge removes them from the record', async () => {
    const list = vi.spyOn(api, 'fetchFeedbackPage');
    list.mockResolvedValueOnce(page([withImages()]));
    vi.spyOn(api, 'fetchFeedbackImage').mockImplementation(async () => new Blob(['x']));
    vi.spyOn(api, 'purgeFeedback').mockResolvedValue({ imagesDeleted: 3, descriptionsCleared: 0 });
    list.mockResolvedValue(page([dto({ id: 40, status: 'COMPLETED', images: [] })]));
    renderAdmin();
    await screen.findAllByAltText(/Ảnh phản ánh/);
    fireEvent.click(screen.getByRole('button', { name: 'Dọn dữ liệu cũ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận dọn dữ liệu' }));
    await screen.findByText('Đã xóa 3 ảnh và dọn 0 mô tả.');
    await waitFor(() => expect(screen.queryAllByAltText(/Ảnh phản ánh/)).toHaveLength(0));
    expect(revoked.length).toBe(3);
  });

  it('keeps focus on the pager when paging after a row was selected (no focus steal)', async () => {
    const spy = vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto({ id: 1 })], { totalPages: 2, totalElements: 21 }));
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: /#1\b/ }));
    const next = screen.getByRole('button', { name: 'Trang sau' });
    next.focus();
    spy.mockResolvedValue(page([dto({ id: 3 })], { page: 1, totalPages: 2, totalElements: 21 }));
    fireEvent.click(next);
    await screen.findByRole('button', { name: /#3\b/ });
    expect(document.activeElement?.classList.contains('fb-row')).toBe(false);
    expect(document.activeElement).not.toBe(document.body);
  });

  it('shows the server-reported range and puts the primary action first, as in the approved design', async () => {
    store.setUser({ username: 'cudan1', role: 'RESIDENT', householdId: 7 });
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto({ id: 40 }), dto({ id: 41 })], { page: 1, size: 20, totalElements: 22, totalPages: 2 }));
    renderResident();
    expect(await screen.findByText('21–22 / 22')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button').map((b) => b.textContent?.trim());
    expect(buttons.indexOf('Gửi phản ánh')).toBeLessThan(buttons.indexOf('Tải lại'));
  });

  it('moves keyboard focus to Back on opening a detail and back to the same row on return', async () => {
    store.setUser({ username: 'cudan1', role: 'RESIDENT', householdId: 7 });
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto({ id: 40 }), dto({ id: 41 })]));
    renderResident();
    fireEvent.click(await screen.findByRole('button', { name: /#41/ }));
    const back = await screen.findByRole('button', { name: /Phản ánh của tôi/ });
    await waitFor(() => expect(back).toHaveFocus());
    fireEvent.click(back);
    const row = await screen.findByRole('button', { name: /#41/ });
    await waitFor(() => expect(row).toHaveFocus());
  });

  it('uses the resident endpoint for a resident', async () => {
    store.setUser({ username: 'cudan1', role: 'RESIDENT', householdId: 7 });
    vi.spyOn(api, 'fetchFeedbackPage').mockResolvedValue(page([dto({ id: 40, images: [{ id: 1, contentType: 'image/png' }] })]));
    const fetchImage = vi.spyOn(api, 'fetchFeedbackImage').mockImplementation(async () => new Blob(['x']));
    renderResident();
    fireEvent.click(await screen.findByRole('button', { name: /#40/ }));
    await screen.findByAltText('Ảnh phản ánh 1');
    expect(fetchImage).toHaveBeenCalledWith('RESIDENT', 40, 1, expect.anything());
  });
});
