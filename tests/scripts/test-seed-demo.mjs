import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient, seed, validateBaseUrl } from '../../scripts/seed-demo.mjs';

function mockFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const path = new URL(url).pathname + new URL(url).search;
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ method: options.method ?? 'GET', path, body, headers: options.headers, redirect: options.redirect });
    const result = await handler(calls.at(-1), calls);
    const headers = new Headers({ 'content-type': 'application/json' });
    if (result.cookie) headers.append('set-cookie', result.cookie);
    return new Response(result.data === undefined ? null : JSON.stringify(result.data), { status: result.status ?? 200, headers });
  };
  return { fetchImpl, calls };
}

const page = (content = []) => ({ content, page: 0, size: 100, totalElements: content.length, totalPages: 1 });

test('rejects non-local URLs before making a request', async () => {
  assert.throws(() => validateBaseUrl('http://example.com'), /Chỉ chấp nhận/);
  let called = false;
  await assert.rejects(seed({ baseUrl: 'http://192.168.1.2:8080', fetchImpl: async () => { called = true; } }), /Chỉ chấp nhận/);
  assert.equal(called, false);
});

test('stops without writes when a DEMO household already exists', async () => {
  const mock = mockFetch(({ path, body }) => {
    if (path.endsWith('/auth/csrf')) return { data: { headerName: 'X-CSRF-TOKEN', token: 'csrf' } };
    if (path.endsWith('/auth/login')) return { data: { role: body.username === 'admin' ? 'ADMIN' : 'ACCOUNTANT' } };
    if (path === '/api/v1/households?page=0&size=100') return { data: page([{ id: 3, householdCode: 'DEMO-OLD', status: 'ACTIVE' }]) };
    return { status: 500, data: {} };
  });
  let csrfCalls = 0;
  const fetchImpl = async (url, options) => {
    if (new URL(url).pathname.endsWith('/auth/csrf')) csrfCalls += 1;
    const response = await mock.fetchImpl(url, options);
    return response;
  };
  // Both mock accounts receive the expected role; login identity is not echoed or inspected.
  const result = await seed({ baseUrl: 'http://localhost:8080', adminUsername: 'admin', adminPassword: 'secret', accountantUsername: 'acct', accountantPassword: 'secret', fetchImpl });
  assert.deepEqual(result, { stopped: true, reason: 'Đã có hộ DEMO-; không thay đổi dữ liệu.' });
  assert.equal(csrfCalls, 4);
  assert.equal(mock.calls.filter((call) => call.method !== 'GET' && !call.path.endsWith('/auth/login')).length, 0);
});

test('stops before writes when issuing would include a non-demo active household', async () => {
  const mock = mockFetch(({ path, body }) => {
    if (path.endsWith('/auth/csrf')) return { data: { headerName: 'X-CSRF-TOKEN', token: 'csrf' } };
    if (path.endsWith('/auth/login')) return { data: { role: body.username === 'admin' ? 'ADMIN' : 'ACCOUNTANT' } };
    if (path === '/api/v1/households?page=0&size=100') return { data: page([{ id: 8, householdCode: 'H-008', status: 'ACTIVE' }]) };
    if (path.startsWith('/api/v1/billing-periods?')) return { data: page([]) };
    return { status: 500, data: {} };
  });
  const result = await seed({ baseUrl: 'http://127.0.0.1:8080', adminUsername: 'admin', adminPassword: 'secret', accountantUsername: 'acct', accountantPassword: 'secret', fetchImpl: mock.fetchImpl });
  assert.equal(result.stopped, true);
  assert.match(result.reason, /hộ ACTIVE ngoài DEMO-/);
  assert.equal(mock.calls.filter((call) => call.method === 'POST' && !call.path.endsWith('/auth/login')).length, 0);
});

test('uses the documented session, CSRF, billing, issue, and receipt order', async () => {
  const events = [];
  let nextId = 1;
  const householdIds = [];
  const mock = mockFetch(({ method, path, body }) => {
    events.push(`${method} ${path}`);
    if (path.endsWith('/auth/csrf')) return { data: { headerName: 'X-CSRF-TOKEN', token: 'csrf' } };
    if (path.endsWith('/auth/login')) return { data: { role: events.filter((item) => item.endsWith('/auth/login')).length === 1 ? 'ADMIN' : 'ACCOUNTANT' } };
    if (path === '/api/v1/households?page=0&size=100') return { data: page([]) };
    if (path.startsWith('/api/v1/billing-periods?')) return { data: page([]) };
    if (path === '/api/v1/fee-types') return { data: [{ id: 1, code: 'MANAGEMENT_FEE', calculationMethod: 'AREA' }, { id: 2, code: 'WASTE_FEE', calculationMethod: 'PER_HOUSEHOLD' }] };
    if (path.startsWith('/api/v1/fee-rates?')) return { data: page([]) };
    if (path === '/api/v1/fee-rates') return { data: { id: nextId++ } };
    if (path === '/api/v1/households') {
      const household = { id: nextId++, householdCode: body.householdCode, status: 'ACTIVE' };
      householdIds.push(household.id);
      return { data: household };
    }
    if (/\/households\/\d+\/residents$/.test(path)) return { data: { id: nextId++ } };
    if (path === '/api/v1/billing-periods') return { data: { id: 77, version: 0 } };
    if (path === '/api/v1/billing-periods/77/submit') return { data: { version: 1, latestRevision: 1 } };
    if (path === '/api/v1/billing-periods/77/issue') return { data: { status: 'ISSUED' } };
    if (path.startsWith('/api/v1/billing-periods/77/invoices?')) return { data: page(householdIds.map((householdId, index) => ({ id: 100 + index, householdId, total: `${(index + 1) * 100}.00` }))) };
    if (/\/invoices\/\d+\/receipts$/.test(path)) return { data: { receiptId: nextId++ } };
    return { status: 500, data: {} };
  });
  const result = await seed({ baseUrl: 'http://localhost:8080', adminUsername: 'admin', adminPassword: 'secret', accountantUsername: 'acct', accountantPassword: 'secret', fetchImpl: mock.fetchImpl, now: new Date('2026-12-07T08:00:00Z') });
  const index = (needle) => events.findIndex((event) => event.includes(needle));
  assert.ok(index('POST /api/v1/billing-periods') < index('/submit'));
  assert.ok(index('/submit') < index('/issue'));
  assert.ok(index('/issue') < index('/invoices?'));
  assert.ok(index('/invoices?') < index('/invoices/100/receipts'));
  assert.ok(index('/invoices/100/receipts') < index('/invoices/101/receipts'));
  assert.equal(result.invoiceCount, 5);
  assert.ok(mock.calls.every((call) => call.redirect === 'manual'));
});

test('does not follow redirects', async () => {
  const client = createApiClient('http://localhost:8080', async () => new Response(null, { status: 302, headers: { location: 'https://example.com' } }));
  await assert.rejects(client.request('GET', '/households', undefined, 'probe'), /redirect/);
});
