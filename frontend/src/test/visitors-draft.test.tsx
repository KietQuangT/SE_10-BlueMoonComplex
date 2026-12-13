import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError } from '../api/client';
import {
  AppStateProvider,
  EMPTY_VISITOR_DRAFT,
  isVisitorDraftEmpty,
  markVisitorUncertain,
  useAppState,
  visitorDraftOwner,
  type VisitorFormDraft,
} from '../state/AppStateContext';

/**
 * Bản nháp khách thăm nằm trong bộ nhớ của phiên: khôi phục cho CÙNG tài khoản sau khi đăng nhập lại,
 * nhưng không bao giờ sang tài khoản khác (kể cả cùng hộ), sau đăng xuất, hay giữa hai chế độ dữ liệu.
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

const owner1 = 'cudan1|RESIDENT|7';
const draft = (over: Partial<VisitorFormDraft> = {}): VisitorFormDraft => ({
  name: 'Nguyễn Văn An',
  date: '2026-12-20',
  time: '18:30',
  plate: '29A12345',
  owner: owner1,
  uncertain: false,
  ...over,
});

async function mount() {
  stubServer();
  const hook = renderHook(() => useAppState(), { wrapper: AppStateProvider });
  await waitFor(() => expect(hook.result.current.user?.username).toBe('cudan1'));
  return hook;
}

describe('visitor draft recovery', () => {
  it('starts empty', async () => {
    const { result } = await mount();
    expect(result.current.visitorDraft).toEqual(EMPTY_VISITOR_DRAFT);
  });

  it('survives a 401 and is restored for the same account after re-login', async () => {
    const { result } = await mount();
    act(() => result.current.setVisitorDraft(draft()));
    act(() => {
      result.current.handleCallFailure(new ApiHttpError({ status: 401 }));
    });
    expect(result.current.user).toBeNull();
    expect(result.current.visitorDraft.name).toBe('Nguyễn Văn An'); // vẫn nằm trong bộ nhớ khi chờ đăng nhập
    await act(async () => {
      await result.current.login('cudan1', 'password');
    });
    expect(result.current.visitorDraft).toEqual(draft());
  });

  it('never leaks to another account that signs in, even in the same household', async () => {
    const { result } = await mount();
    act(() => result.current.setVisitorDraft(draft({ uncertain: true })));
    act(() => {
      result.current.handleCallFailure(new ApiHttpError({ status: 401 }));
    });
    await act(async () => {
      await result.current.login('cudan2', 'password'); // cùng hộ 7
    });
    expect(result.current.visitorDraft).toEqual(EMPTY_VISITOR_DRAFT);
  });

  it('is cleared on explicit logout', async () => {
    const { result } = await mount();
    act(() => result.current.setVisitorDraft(draft()));
    await act(async () => {
      await result.current.logout();
    });
    expect(result.current.visitorDraft).toEqual(EMPTY_VISITOR_DRAFT);
  });

  it('is cleared when the data mode changes', async () => {
    const { result } = await mount();
    act(() => result.current.setVisitorDraft(draft()));
    act(() => result.current.setMode('demo'));
    expect(result.current.visitorDraft).toEqual(EMPTY_VISITOR_DRAFT);
  });

  it('does not touch localStorage or sessionStorage', async () => {
    const { result } = await mount();
    const local = vi.spyOn(Storage.prototype, 'setItem');
    act(() => result.current.setVisitorDraft(draft()));
    expect(local.mock.calls.map((c) => String(c[1])).join('|')).not.toContain('Nguyễn Văn An');
    local.mockRestore();
  });
});

describe('visitorDraftOwner / markVisitorUncertain', () => {
  it('owner key binds username, role and household', () => {
    const base = { username: 'cudan1', role: 'RESIDENT' as const, householdId: 7 };
    expect(visitorDraftOwner(base)).toBe('cudan1|RESIDENT|7');
    expect(visitorDraftOwner({ ...base, householdId: 8 })).not.toBe(visitorDraftOwner(base));
    expect(visitorDraftOwner({ ...base, role: 'ADMIN' })).not.toBe(visitorDraftOwner(base));
    expect(visitorDraftOwner({ ...base, username: 'cudan2' })).not.toBe(visitorDraftOwner(base));
    expect(visitorDraftOwner({ ...base, householdId: null })).toBe('cudan1|RESIDENT|');
  });

  it('flags a live draft of the same owner', () => {
    expect(markVisitorUncertain(draft(), owner1)).toEqual(draft({ uncertain: true }));
  });

  it('never resurrects a draft cleared while the request was in flight', () => {
    expect(markVisitorUncertain(EMPTY_VISITOR_DRAFT, owner1)).toBe(EMPTY_VISITOR_DRAFT);
    expect(isVisitorDraftEmpty(EMPTY_VISITOR_DRAFT)).toBe(true);
  });

  it('never flags a draft that now belongs to someone else', () => {
    const other = draft({ owner: 'cudan2|RESIDENT|7' });
    expect(markVisitorUncertain(other, owner1)).toBe(other);
  });
});
