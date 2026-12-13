import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory, getAuthenticatedBlob, sendAuthenticatedWrite } from '../api/client';
import {
  FeedbackActorChangedError,
  type FeedbackActor,
  type FeedbackDto,
  codePointLength,
  completeFeedback,
  feedbackErrorMessage,
  feedbackImageUrl,
  fetchFeedbackImage,
  fetchFeedbackPage,
  isUncertainWriteOutcome,
  purgeFeedback,
  startFeedback,
  submitFeedback,
} from '../api/feedback';

const csrf = () => new Response(JSON.stringify({ headerName: 'X-CSRF-TOKEN', token: 'csrf' }), { status: 200 });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const me = (username = 'cudan1', role = 'RESIDENT', householdId: number | null = 7) =>
  json({ username, fullName: 'X', role, householdId, mustChangePassword: false });
const resident: FeedbackActor = { username: 'cudan1', role: 'RESIDENT', householdId: 7 };
const admin: FeedbackActor = { username: 'admin', role: 'ADMIN', householdId: null };
const feedback: FeedbackDto = {
  id: 5,
  householdCode: 'HD-007',
  description: 'Đèn hành lang hỏng',
  status: 'NEW',
  createdAt: '2026-12-10T03:00:00Z',
  completedAt: null,
  images: [],
  assignee: null,
};

/** fetch giả theo URL: csrf, /auth/me (có thể đổi tài khoản) và hàng đợi phản hồi cho lệnh ghi. */
function server(opts: { writes: Array<() => Response>; meSequence?: Array<() => Response> }) {
  const writes = [...opts.writes];
  const meSeq = [...(opts.meSequence ?? [])];
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/auth/csrf')) return csrf();
    if (url.includes('/auth/me')) return (meSeq.shift() ?? (() => me('cudan1')))();
    expect(init?.method).toBe('POST');
    const next = writes.shift();
    if (!next) throw new Error(`unexpected write to ${url}`);
    return next();
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}
const posts = (mock: ReturnType<typeof server>) => mock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');

afterEach(() => {
  clearCsrfMemory();
  vi.unstubAllGlobals();
});

describe('sendAuthenticatedWrite regression', () => {
  it('still serialises plain objects as JSON with a JSON content type', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(csrf()).mockResolvedValueOnce(json({ ok: true }, 201));
    vi.stubGlobal('fetch', fetchMock);
    await sendAuthenticatedWrite('/api/v1/x', 'POST', { a: 1 });
    const init = fetchMock.mock.calls[1][1];
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"a":1}');
  });

  it('still passes a Blob through untouched', async () => {
    const blob = new Blob(['x']);
    const fetchMock = vi.fn().mockResolvedValueOnce(csrf()).mockResolvedValueOnce(json({}, 200));
    vi.stubGlobal('fetch', fetchMock);
    await sendAuthenticatedWrite('/api/v1/x', 'POST', blob);
    expect(fetchMock.mock.calls[1][1].body).toBe(blob);
  });

  it('sends FormData as-is without a Content-Type so the browser sets the boundary', async () => {
    const form = new FormData();
    form.append('description', 'x');
    const fetchMock = vi.fn().mockResolvedValueOnce(csrf()).mockResolvedValueOnce(json({}, 201));
    vi.stubGlobal('fetch', fetchMock);
    await sendAuthenticatedWrite('/api/v1/x', 'POST', form, { 'content-type': 'multipart/form-data', 'X-Extra': '1' });
    const init = fetchMock.mock.calls[1][1];
    expect(init.body).toBe(form);
    const names = Object.keys(init.headers).map((n) => n.toLowerCase());
    expect(names).not.toContain('content-type');
    expect(init.headers).toMatchObject({ 'X-CSRF-TOKEN': 'csrf', Accept: 'application/json', 'X-Extra': '1' });
    expect(init.credentials).toBe('include');
  });
});

describe('feedback API', () => {
  it('uses role-specific list endpoints with zero-based page and size', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => json({ content: [], page: 2, size: 20, totalElements: 0, totalPages: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchFeedbackPage('RESIDENT', 2);
    await fetchFeedbackPage('ADMIN', 0, 20);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/resident/feedback?page=2&size=20');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/feedback?page=0&size=20');
  });

  it('submits description and repeated "images" parts only', async () => {
    const created: FeedbackDto = {
      ...feedback,
      images: [{ id: 1, contentType: 'image/png' }, { id: 2, contentType: 'image/jpeg' }],
    };
    const fetchMock = server({ writes: [() => json(created, 201)] });
    const a = new File(['a'], 'a.png', { type: 'image/png' });
    const b = new File(['b'], 'b.jpg', { type: 'image/jpeg' });
    await expect(submitFeedback('Đèn hành lang hỏng', [a, b], resident)).resolves.toEqual(created);
    const [url, init] = posts(fetchMock)[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/resident/feedback');
    const body = init.body as FormData;
    expect(Array.from(body.keys())).toEqual(['description', 'images', 'images']);
    expect(body.get('description')).toBe('Đèn hành lang hỏng');
    expect(body.getAll('images')).toEqual([a, b]);
  });

  it('start sends exactly {assignee}; complete and purge send no body', async () => {
    const started: FeedbackDto = { ...feedback, status: 'IN_PROGRESS', assignee: 'Tổ kỹ thuật' };
    const completed: FeedbackDto = { ...started, status: 'COMPLETED', completedAt: '2026-12-11T03:00:00Z' };
    const fetchMock = server({
      writes: [() => json(started), () => json(completed), () => json({ imagesDeleted: 1, descriptionsCleared: 2 })],
      meSequence: [() => me('admin', 'ADMIN', null), () => me('admin', 'ADMIN', null), () => me('admin', 'ADMIN', null)],
    });
    await expect(startFeedback(5, 'Tổ kỹ thuật', admin)).resolves.toEqual(started);
    await expect(completeFeedback(5, admin)).resolves.toEqual(completed);
    const purged = await purgeFeedback(admin);
    const sent = posts(fetchMock) as Array<[string, RequestInit]>;
    expect(sent[0][0]).toBe('/api/v1/feedback/5/start');
    expect(JSON.parse(sent[0][1].body as string)).toEqual({ assignee: 'Tổ kỹ thuật' });
    expect(sent[1][0]).toBe('/api/v1/feedback/5/complete');
    expect(sent[1][1].body).toBeUndefined();
    expect(sent[2][0]).toBe('/api/v1/feedback/purge');
    expect(purged).toEqual({ imagesDeleted: 1, descriptionsCleared: 2 });
  });

  it('selects the image endpoint by role and reads a Blob without caching', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('png', { status: 200, headers: { 'Content-Type': 'image/png' } }));
    vi.stubGlobal('fetch', fetchMock);
    expect(feedbackImageUrl('RESIDENT', 3, 9)).toBe('/api/v1/resident/feedback/3/images/9');
    expect(feedbackImageUrl('ADMIN', 3, 9)).toBe('/api/v1/feedback/3/images/9');
    const blob = await fetchFeedbackImage('ADMIN', 3, 9);
    expect(blob.size).toBe(3);
    const init = fetchMock.mock.calls[0][1];
    expect(init).toMatchObject({ credentials: 'include', cache: 'no-store' });
  });

  it('parses ProblemDetail from a failed binary read and tolerates non-JSON bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json({ code: 'FEEDBACK_NOT_FOUND' }, 404)));
    await expect(getAuthenticatedBlob('/x')).rejects.toMatchObject({ problem: { status: 404, code: 'FEEDBACK_NOT_FOUND' } });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response('<html>Payload Too Large</html>', { status: 413 })));
    const err = await getAuthenticatedBlob('/x').catch((e) => e);
    expect(err).toBeInstanceOf(ApiHttpError);
    expect(feedbackErrorMessage(err)).toBe('Tệp tải lên vượt giới hạn. Mỗi ảnh tối đa 5 MB.');
  });
});

describe('actor verification before every write', () => {
  it('does not send at all when the signed-in account already changed', async () => {
    const mock = server({ writes: [], meSequence: [() => me('someone-else')] });
    const err = await submitFeedback('x', [], resident).catch((e) => e);
    expect(err).toBeInstanceOf(FeedbackActorChangedError);
    expect(posts(mock)).toHaveLength(0);
    expect(isUncertainWriteOutcome(err)).toBe(false);
  });

  it('does not resend a CSRF-rejected multipart POST under a different account', async () => {
    // 1st POST -> 403, then the account changed in another tab: the retry must be blocked.
    const mock = server({
      writes: [() => json({}, 403), () => json(feedback, 201)],
      meSequence: [() => me('cudan1'), () => me('cudan1'), () => me('cudan2')],
    });
    const err = await submitFeedback('x', [new File(['a'], 'a.png', { type: 'image/png' })], resident).catch((e) => e);
    expect(err).toBeInstanceOf(FeedbackActorChangedError);
    expect(posts(mock)).toHaveLength(1);
  });

  it('blocks admin transitions when the role changed', async () => {
    const mock = server({ writes: [], meSequence: [() => me('admin', 'RESIDENT', 7)] });
    await expect(completeFeedback(3, admin)).rejects.toBeInstanceOf(FeedbackActorChangedError);
    expect(posts(mock)).toHaveLength(0);
  });

  it('blocks a resident write when the household changed', async () => {
    const mock = server({ writes: [], meSequence: [() => me('cudan1', 'RESIDENT', 99)] });
    await expect(submitFeedback('x', [], resident)).rejects.toBeInstanceOf(FeedbackActorChangedError);
    expect(posts(mock)).toHaveLength(0);
  });
});

describe('feedback helpers', () => {
  it('counts Unicode code points, not UTF-16 units', () => {
    expect(codePointLength('😀😀')).toBe(2);
    expect('😀😀'.length).toBe(4);
    expect(codePointLength('Phản ánh')).toBe(8);
  });

  it('maps feedback-specific error copy', () => {
    const p = (status: number, code?: string) => new ApiHttpError({ status, code });
    expect(feedbackErrorMessage(p(400, 'VALIDATION'))).toBe('Vui lòng kiểm tra thông tin đã nhập.');
    expect(feedbackErrorMessage(p(429, 'FEEDBACK_RATE_LIMITED'))).toContain('10 phản ánh trong 24 giờ');
    expect(feedbackErrorMessage(p(409, 'FEEDBACK_INVALID_TRANSITION'))).toContain('tải lại danh sách');
    expect(feedbackErrorMessage(p(400, 'INVALID_FILTER'))).toContain('Hãy tải lại');
  });

  it('treats network failures and 5xx as uncertain, 4xx as definitive', () => {
    expect(isUncertainWriteOutcome(new TypeError('Failed to fetch'))).toBe(true);
    expect(isUncertainWriteOutcome(new ApiHttpError({ status: 502 }))).toBe(true);
    expect(isUncertainWriteOutcome(new ApiHttpError({ status: 400, code: 'VALIDATION' }))).toBe(false);
    expect(isUncertainWriteOutcome(new ApiHttpError({ status: 429 }))).toBe(false);
  });
});
