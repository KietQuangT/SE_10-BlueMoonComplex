import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError } from '../api/client';
import { AppStateProvider, useAppState } from '../state/AppStateContext';

/**
 * Bản nháp phản ánh nằm trong bộ nhớ của phiên: khôi phục cho CÙNG tài khoản sau khi đăng nhập lại,
 * nhưng không bao giờ sang tài khoản khác, sau đăng xuất, hay giữa hai chế độ dữ liệu.
 */
let me = { username: 'cudan1', role: 'RESIDENT', householdId: 7, fullName: 'Cư dân', mustChangePassword: false };

function stubServer() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/auth/csrf')) return new Response(JSON.stringify({ headerName: 'X-CSRF-TOKEN', token: 't' }));
      if (url.includes('/auth/login')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { username: string };
        me = { ...me, username: body.username };
        return new Response(JSON.stringify(me));
      }
      if (url.includes('/auth/logout')) return new Response(null, { status: 204 });
      if (url.includes('/auth/')) return new Response(JSON.stringify(me));
      if (url.includes('/residency-declarations')) return new Response(JSON.stringify({ content: [], totalElements: 0 }));
      return new Response(JSON.stringify([]));
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  me = { username: 'cudan1', role: 'RESIDENT', householdId: 7, fullName: 'Cư dân', mustChangePassword: false };
});

const file = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'a.png', { type: 'image/png' });

async function mount() {
  stubServer();
  const hook = renderHook(() => useAppState(), { wrapper: AppStateProvider });
  await waitFor(() => expect(hook.result.current.user?.username).toBe('cudan1'));
  return hook;
}

describe('feedback draft recovery', () => {
  it('starts empty', async () => {
    const { result } = await mount();
    expect(result.current.feedbackDraft).toEqual({ description: '', images: [], householdId: null, uncertain: false });
  });

  it('survives a 401 and is restored for the same account after re-login', async () => {
    const { result } = await mount();
    const image = file();
    act(() => result.current.setFeedbackDraft({ description: 'Đèn hỏng', images: [image], householdId: 7, uncertain: false }));
    act(() => {
      result.current.handleCallFailure(new ApiHttpError({ status: 401 }));
    });
    expect(result.current.user).toBeNull();
    await act(async () => {
      await result.current.login('cudan1', 'password');
    });
    expect(result.current.feedbackDraft.description).toBe('Đèn hỏng');
    expect(result.current.feedbackDraft.images).toEqual([image]);
  });

  it('never leaks to another account that signs in', async () => {
    const { result } = await mount();
    act(() => result.current.setFeedbackDraft({ description: 'Riêng tư', images: [file()], householdId: 7, uncertain: true }));
    act(() => {
      result.current.handleCallFailure(new ApiHttpError({ status: 401 }));
    });
    await act(async () => {
      await result.current.login('cudan2', 'password');
    });
    expect(result.current.feedbackDraft).toEqual({ description: '', images: [], householdId: null, uncertain: false });
  });

  it('is cleared on explicit logout', async () => {
    const { result } = await mount();
    act(() => result.current.setFeedbackDraft({ description: 'Riêng tư', images: [], householdId: 7, uncertain: false }));
    await act(async () => {
      await result.current.logout();
    });
    expect(result.current.feedbackDraft.description).toBe('');
  });

  it('is cleared when the data mode changes', async () => {
    const { result } = await mount();
    act(() => result.current.setFeedbackDraft({ description: 'Chế độ API', images: [], householdId: 7, uncertain: false }));
    act(() => result.current.setMode('demo'));
    expect(result.current.feedbackDraft.description).toBe('');
  });
});

describe('markFeedbackUncertain', () => {
  it('flags a live draft but never resurrects one cleared by logout while the request was in flight', async () => {
    const { markFeedbackUncertain, EMPTY_FEEDBACK_DRAFT } = await import('../state/AppStateContext');
    const live = { description: 'nội dung', images: [], householdId: 7, uncertain: false };
    expect(markFeedbackUncertain(live, 7)).toEqual({ ...live, uncertain: true });
    expect(markFeedbackUncertain(EMPTY_FEEDBACK_DRAFT, 7)).toBe(EMPTY_FEEDBACK_DRAFT);
  });
});
