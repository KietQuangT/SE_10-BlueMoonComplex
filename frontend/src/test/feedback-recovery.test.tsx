import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/feedback';
import { ApiHttpError } from '../api/client';
import { FeedbackComposerPage } from '../screens/feedback/FeedbackComposerPage';
import { AppStateProvider, useAppState } from '../state/AppStateContext';

/** Composer + AppStateProvider thật: bản nháp sống sót qua 401 và đăng nhập lại cùng tài khoản. */
let me = { username: 'cudan1', role: 'RESIDENT', householdId: 7, fullName: 'Cư dân', mustChangePassword: false };
let ctx!: ReturnType<typeof useAppState>;

function Capture() {
  ctx = useAppState();
  return null;
}

function stubServer() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/auth/csrf')) return new Response(JSON.stringify({ headerName: 'X-CSRF-TOKEN', token: 't' }));
      if (url.includes('/auth/login')) {
        me = { ...me, username: (JSON.parse(String(init?.body)) as { username: string }).username };
        return new Response(JSON.stringify(me));
      }
      if (url.includes('/auth/')) return new Response(JSON.stringify(me));
      if (url.includes('/residency-declarations')) return new Response(JSON.stringify({ content: [], totalElements: 0 }));
      return new Response(JSON.stringify([]));
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  me = { username: 'cudan1', role: 'RESIDENT', householdId: 7, fullName: 'Cư dân', mustChangePassword: false };
});

const mount = async () => {
  stubServer();
  render(
    <AppStateProvider>
      <Capture />
      <MemoryRouter initialEntries={['/resident/feedback/new']}>
        <Routes>
          <Route path="/resident/feedback/new" element={<FeedbackComposerPage />} />
        </Routes>
      </MemoryRouter>
    </AppStateProvider>,
  );
  await waitFor(() => expect(ctx.user?.username).toBe('cudan1'));
};

describe('composer draft across session expiry', () => {
  it('keeps the typed text after a 401 and re-login as the same account, without auto-resubmitting', async () => {
    await mount();
    const send = vi.spyOn(api, 'submitFeedback').mockRejectedValue(new ApiHttpError({ status: 401 }));
    fireEvent.change(screen.getByLabelText(/Nội dung phản ánh/), { target: { value: 'Thang máy kẹt tầng 5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản ánh' }));
    await waitFor(() => expect(ctx.user).toBeNull());
    expect(ctx.sessionExpiredBanner).toBe(true);
    await act(async () => {
      await ctx.login('cudan1', 'password');
    });
    await waitFor(() => expect(ctx.user?.username).toBe('cudan1'));
    expect(screen.getByLabelText(/Nội dung phản ánh/)).toHaveValue('Thang máy kẹt tầng 5');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not show the previous account\'s text to a different account', async () => {
    await mount();
    vi.spyOn(api, 'submitFeedback').mockRejectedValue(new ApiHttpError({ status: 401 }));
    fireEvent.change(screen.getByLabelText(/Nội dung phản ánh/), { target: { value: 'Nội dung riêng tư' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản ánh' }));
    await waitFor(() => expect(ctx.user).toBeNull());
    await act(async () => {
      await ctx.login('cudan2', 'password');
    });
    await waitFor(() => expect(ctx.user?.username).toBe('cudan2'));
    expect(screen.getByLabelText(/Nội dung phản ánh/)).toHaveValue('');
  });
});
