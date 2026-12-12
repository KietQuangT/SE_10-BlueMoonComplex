import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError, clearCsrfMemory, getAuthenticatedBlob, sendAuthenticatedWrite } from '../api/client';
import {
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
    const fetchMock = vi.fn().mockResolvedValueOnce(csrf()).mockResolvedValueOnce(json({ id: 7 }, 201));
    vi.stubGlobal('fetch', fetchMock);
    const a = new File(['a'], 'a.png', { type: 'image/png' });
    const b = new File(['b'], 'b.jpg', { type: 'image/jpeg' });
    await submitFeedback('Đèn hành lang hỏng', [a, b]);
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/resident/feedback');
    const body = fetchMock.mock.calls[1][1].body as FormData;
    expect(Array.from(body.keys())).toEqual(['description', 'images', 'images']);
    expect(body.get('description')).toBe('Đèn hành lang hỏng');
    expect(body.getAll('images')).toEqual([a, b]);
  });

  it('start sends exactly {assignee}; complete and purge send no body', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(json({ id: 5 }))
      .mockResolvedValueOnce(json({ id: 5 }))
      .mockResolvedValueOnce(json({ imagesDeleted: 1, descriptionsCleared: 2 }));
    vi.stubGlobal('fetch', fetchMock);
    await startFeedback(5, 'Tổ kỹ thuật');
    await completeFeedback(5);
    const purged = await purgeFeedback();
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/feedback/5/start');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ assignee: 'Tổ kỹ thuật' });
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/feedback/5/complete');
    expect(fetchMock.mock.calls[2][1].body).toBeUndefined();
    expect(fetchMock.mock.calls[3][0]).toBe('/api/v1/feedback/purge');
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
