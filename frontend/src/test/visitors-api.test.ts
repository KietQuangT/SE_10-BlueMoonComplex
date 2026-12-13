import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory } from '../api/client';
import {
  MalformedVisitorResponseError,
  VisitorActorChangedError,
  buildRegisterBody,
  fetchVisitorPage,
  isUncertainVisitorWrite,
  purgeVisitors,
  registerVisitor,
  visitorErrorMessage,
  type VisitorActor,
  type VisitorDto,
} from '../api/visitors';

const csrf = () => new Response(JSON.stringify({ headerName: 'X-CSRF-TOKEN', token: 'csrf' }), { status: 200 });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const problem = (status: number, code?: string) =>
  new Response(JSON.stringify({ status, ...(code ? { code } : {}) }), { status, headers: { 'Content-Type': 'application/problem+json' } });
const me = (username = 'cudan1', role = 'RESIDENT', householdId: number | null = 7) =>
  json({ username, fullName: 'X', role, householdId, mustChangePassword: false });
const resident: VisitorActor = { username: 'cudan1', role: 'RESIDENT', householdId: 7 };
const admin: VisitorActor = { username: 'admin', role: 'ADMIN', householdId: null };

const visitor: VisitorDto = {
  id: 41,
  householdCode: 'HD-007',
  visitorName: 'Nguyễn Văn An',
  visitAt: '2026-12-20T11:30:00Z',
  plate: '29A12345',
  createdAt: '2026-12-13T03:00:00Z',
};
const page = (content: unknown[] = [visitor], over: Record<string, unknown> = {}) => ({
  content,
  page: 0,
  size: 20,
  totalElements: content.length,
  totalPages: content.length ? 1 : 0,
  ...over,
});

/** fetch giả theo URL: csrf, /auth/me (có thể đổi tài khoản) và hàng đợi phản hồi cho lệnh ghi. */
function server(opts: { writes: Array<() => Response | Promise<Response>>; meSequence?: Array<() => Response>; defaultMe?: () => Response }) {
  const writes = [...opts.writes];
  const meSeq = [...(opts.meSequence ?? [])];
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/auth/csrf')) return csrf();
    if (url.includes('/auth/me')) return (meSeq.shift() ?? opts.defaultMe ?? (() => me('cudan1')))();
    expect(init?.method).toBe('POST');
    const next = writes.shift();
    if (!next) throw new Error(`unexpected write to ${url}`);
    return next();
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}
const posts = (mock: ReturnType<typeof server>) =>
  mock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');

afterEach(() => {
  clearCsrfMemory();
  vi.unstubAllGlobals();
});

describe('đọc danh sách', () => {
  it('cư dân gọi /resident/visitors chỉ với page và size, không gửi mã hộ', async () => {
    const mock = vi.fn().mockResolvedValue(json(page()));
    vi.stubGlobal('fetch', mock);
    await fetchVisitorPage('RESIDENT', 0, 20);
    const [url, init] = mock.mock.calls[0];
    expect(url).toBe('/api/v1/resident/visitors?page=0&size=20');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect(String(url)).not.toMatch(/household|sort|filter|q=/i);
  });

  it('Ban quản trị gọi /visitors; trang tính từ 0 và size theo lựa chọn', async () => {
    const mock = vi.fn().mockResolvedValue(json(page([], { page: 2, size: 50 })));
    vi.stubGlobal('fetch', mock);
    await fetchVisitorPage('ADMIN', 2, 50);
    expect(mock.mock.calls[0][0]).toBe('/api/v1/visitors?page=2&size=50');
  });

  it('trả đúng dữ liệu máy chủ, giữ thứ tự và không thêm trường', async () => {
    const second = { ...visitor, id: 40, plate: null };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(page([visitor, second]))));
    const res = await fetchVisitorPage('ADMIN', 0, 20);
    expect(res.content.map((v) => v.id)).toEqual([41, 40]);
    expect(Object.keys(res.content[0]).sort()).toEqual(['createdAt', 'householdCode', 'id', 'plate', 'visitAt', 'visitorName']);
    expect(res.content[1].plate).toBeNull();
  });

  it('phản hồi sai định dạng bị từ chối', async () => {
    for (const bad of [
      { content: 'x', page: 0, size: 20, totalElements: 0, totalPages: 0 },
      { content: [], page: 0, size: 20, totalElements: 0 },
      { content: [{ ...visitor, id: '41' }], page: 0, size: 20, totalElements: 1, totalPages: 1 },
      { content: [{ ...visitor, plate: 5 }], page: 0, size: 20, totalElements: 1, totalPages: 1 },
      null,
    ]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(bad)));
      await expect(fetchVisitorPage('ADMIN', 0, 20)).rejects.toBeInstanceOf(MalformedVisitorResponseError);
    }
  });

  it('401 và 400 INVALID_FILTER giữ nguyên mã lỗi của máy chủ', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(problem(400, 'INVALID_FILTER')));
    await expect(fetchVisitorPage('RESIDENT', 0, 20)).rejects.toMatchObject({ problem: { status: 400, code: 'INVALID_FILTER' } });
  });
});

describe('thân yêu cầu đăng ký', () => {
  it('có biển số: đúng ba trường', () => {
    expect(buildRegisterBody('Nguyễn Văn An', '2026-12-20T18:30:00+07:00', '29A12345')).toEqual({
      visitorName: 'Nguyễn Văn An',
      visitAt: '2026-12-20T18:30:00+07:00',
      plate: '29A12345',
    });
  });

  it('không có biển số: bỏ hẳn trường plate (không gửi null hay chuỗi rỗng)', () => {
    const body = buildRegisterBody('Nguyễn Văn An', '2026-12-20T18:30:00+07:00', null);
    expect(Object.keys(body)).toEqual(['visitorName', 'visitAt']);
    expect('plate' in body).toBe(false);
  });
});

describe('đăng ký khách (POST không idempotent)', () => {
  const body = buildRegisterBody('Nguyễn Văn An', '2026-12-20T18:30:00+07:00', '29A12345');

  it('gửi JSON đúng endpoint, có CSRF và cookie, trả bản ghi thật; không có Idempotency-Key', async () => {
    const mock = server({ writes: [() => json(visitor, 201)] });
    const created = await registerVisitor(body, resident);
    expect(created.id).toBe(41);
    const [url, init] = posts(mock)[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('/api/v1/resident/visitors');
    expect(init.credentials).toBe('include');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers['X-CSRF-TOKEN']).toBe('csrf');
    expect(Object.keys(init.headers).map((h) => h.toLowerCase())).not.toContain('idempotency-key');
    expect(JSON.parse(init.body as string)).toEqual(body);
    expect(Object.keys(JSON.parse(init.body as string)).sort()).toEqual(['plate', 'visitAt', 'visitorName']);
  });

  it('không gửi trường nào ngoài ba trường được phép', async () => {
    const mock = server({ writes: [() => json(visitor, 201)] });
    await registerVisitor(buildRegisterBody('An', '2026-12-20T18:30:00+07:00', null), resident);
    const sent = JSON.parse((posts(mock)[0][1] as RequestInit).body as string);
    expect(Object.keys(sent)).toEqual(['visitorName', 'visitAt']);
    for (const forbidden of ['householdId', 'householdCode', 'createdBy', 'status', 'id', 'createdAt']) {
      expect(sent).not.toHaveProperty(forbidden);
    }
  });

  it('xác nhận lại tài khoản trước khi gửi; đổi tài khoản thì không gửi gì', async () => {
    const mock = server({ writes: [() => json(visitor, 201)], meSequence: [() => me('cudan2')] });
    await expect(registerVisitor(body, resident)).rejects.toBeInstanceOf(VisitorActorChangedError);
    expect(posts(mock)).toHaveLength(0);
  });

  it('đổi hộ giữa chừng cũng chặn', async () => {
    const mock = server({ writes: [() => json(visitor, 201)], meSequence: [() => me('cudan1', 'RESIDENT', 9)] });
    await expect(registerVisitor(body, resident)).rejects.toBeInstanceOf(VisitorActorChangedError);
    expect(posts(mock)).toHaveLength(0);
  });

  it('phản hồi 201 sai định dạng được coi là kết quả chưa xác định', async () => {
    server({ writes: [() => json({ ok: true }, 201)] });
    const err = await registerVisitor(body, resident).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MalformedVisitorResponseError);
    expect(isUncertainVisitorWrite(err)).toBe(true);
  });

  it('mất kết nối: đúng một POST, không tự gửi lại', async () => {
    const mock = server({ writes: [() => { throw new TypeError('Failed to fetch'); }, () => json(visitor, 201)] });
    const err = await registerVisitor(body, resident).catch((e: unknown) => e);
    expect(isUncertainVisitorWrite(err)).toBe(true);
    expect(posts(mock)).toHaveLength(1);
  });

  it('5xx: đúng một POST và là kết quả chưa xác định', async () => {
    const mock = server({ writes: [() => problem(500), () => json(visitor, 201)] });
    const err = await registerVisitor(body, resident).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiHttpError);
    expect(isUncertainVisitorWrite(err)).toBe(true);
    expect(posts(mock)).toHaveLength(1);
  });

  it('lỗi nghiệp vụ đã biết không phải kết quả chưa xác định và không bị gửi lại', async () => {
    for (const [status, code] of [[400, 'VALIDATION'], [409, 'VISITOR_LIMIT_EXCEEDED'], [409, 'HOUSEHOLD_INACTIVE']] as const) {
      clearCsrfMemory();
      const mock = server({ writes: [() => problem(status, code), () => json(visitor, 201)] });
      const err = await registerVisitor(body, resident).catch((e: unknown) => e);
      expect(err).toMatchObject({ problem: { status, code } });
      expect(isUncertainVisitorWrite(err), code).toBe(false);
      expect(posts(mock), code).toHaveLength(1);
    }
  });

  it('403 bị từ chối trước khi chạy nghiệp vụ: chỉ làm mới CSRF rồi thử đúng một lần nữa', async () => {
    const mock = server({ writes: [() => problem(403, 'HOUSEHOLD_REQUIRED'), () => problem(403, 'HOUSEHOLD_REQUIRED'), () => json(visitor, 201)] });
    const err = await registerVisitor(body, resident).catch((e: unknown) => e);
    expect(err).toMatchObject({ problem: { status: 403, code: 'HOUSEHOLD_REQUIRED' } });
    expect(posts(mock)).toHaveLength(2);
  });

  it('ActorChanged không phải kết quả chưa xác định', () => {
    expect(isUncertainVisitorWrite(new VisitorActorChangedError())).toBe(false);
  });
});

describe('dọn dữ liệu cũ', () => {
  const adminMe = () => me('admin', 'ADMIN', null);
  it('POST /visitors/purge không có thân, trả số lượng thật', async () => {
    const mock = server({ defaultMe: adminMe, writes: [() => json({ deleted: 3 })] });
    const res = await purgeVisitors(admin);
    expect(res).toEqual({ deleted: 3 });
    const [url, init] = posts(mock)[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/visitors/purge');
    expect(init.body).toBeUndefined();
  });

  it('0 được giữ nguyên là 0', async () => {
    server({ defaultMe: adminMe, writes: [() => json({ deleted: 0 })] });
    expect(await purgeVisitors(admin)).toEqual({ deleted: 0 });
  });

  it('phản hồi sai định dạng là kết quả chưa xác định, không bịa số lượng', async () => {
    for (const bad of [{ deleted: '3' }, { deleted: -1 }, { deleted: 1.5 }, {}, []]) {
      clearCsrfMemory();
      server({ defaultMe: adminMe, writes: [() => json(bad)] });
      const err = await purgeVisitors(admin).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(MalformedVisitorResponseError);
      expect(isUncertainVisitorWrite(err)).toBe(true);
    }
  });

  it('mất kết nối: đúng một POST, không tự dọn lại', async () => {
    const mock = server({ defaultMe: adminMe, writes: [() => { throw new TypeError('Failed to fetch'); }, () => json({ deleted: 9 })] });
    const err = await purgeVisitors(admin).catch((e: unknown) => e);
    expect(isUncertainVisitorWrite(err)).toBe(true);
    expect(posts(mock)).toHaveLength(1);
  });

  it('xác nhận tài khoản Ban quản trị trước khi gửi', async () => {
    const mock = server({ writes: [() => json({ deleted: 1 })], meSequence: [() => me('khac', 'ADMIN', null)] });
    await expect(purgeVisitors(admin)).rejects.toBeInstanceOf(VisitorActorChangedError);
    expect(posts(mock)).toHaveLength(0);
  });
});

describe('thông báo lỗi tiếng Việt', () => {
  const err = (status: number, code?: string) => new ApiHttpError({ status, code });

  it('đúng bảng của brief', () => {
    expect(visitorErrorMessage(err(400, 'VALIDATION'))).toBe('Vui lòng kiểm tra thông tin đã nhập.');
    expect(visitorErrorMessage(err(409, 'VISITOR_LIMIT_EXCEEDED'))).toBe('Hộ đã có đủ 10 lượt đăng ký cho ngày đến này. Vui lòng chọn ngày khác.');
    expect(visitorErrorMessage(err(409, 'HOUSEHOLD_INACTIVE'))).toBe('Hộ của bạn đã ngừng hoạt động, không thể đăng ký khách mới.');
    expect(visitorErrorMessage(err(403, 'HOUSEHOLD_REQUIRED'))).toBe('Tài khoản chưa được gắn với hộ gia đình. Vui lòng liên hệ Ban quản trị.');
    expect(visitorErrorMessage(err(400, 'INVALID_FILTER'))).toBe('Không thể tải danh sách với thông số hiện tại. Hãy tải lại.');
    expect(visitorErrorMessage(err(401))).toBe('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.');
    expect(visitorErrorMessage(err(403))).toBe('Bạn không có quyền thực hiện thao tác này.');
  });

  it('đổi mật khẩu bắt buộc vẫn dùng thông báo chung', () => {
    expect(visitorErrorMessage(err(403, 'PASSWORD_CHANGE_REQUIRED'))).toMatch(/đổi mật khẩu/);
  });

  it('không để lộ chi tiết nội bộ của máy chủ', () => {
    const e = new ApiHttpError({ status: 500, requestId: 'req-1', detail: 'java.lang.NullPointerException at Visitor' } as never);
    expect(visitorErrorMessage(e)).not.toMatch(/NullPointer|java|Visitor/);
    expect(visitorErrorMessage(new TypeError('x'))).toMatch(/Không kết nối được máy chủ/);
  });

  it('không dùng lại thông báo phản ánh cho hộ ngừng hoạt động', () => {
    expect(visitorErrorMessage(err(409, 'HOUSEHOLD_INACTIVE'))).not.toMatch(/phản ánh/i);
  });
});
