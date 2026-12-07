import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createApiClient, pages, partialAmount, readSecret, seed, validateBaseUrl, wholeAmount } from '../../scripts/seed-demo.mjs';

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

test('stops without writes when a non-cancelled current-month period exists', async () => {
  const mock = mockFetch(({ path, body }) => {
    if (path.endsWith('/auth/csrf')) return { data: { headerName: 'X-CSRF-TOKEN', token: 'csrf' } };
    if (path.endsWith('/auth/login')) return { data: { role: body.username === 'admin' ? 'ADMIN' : 'ACCOUNTANT', mustChangePassword: false } };
    if (path.startsWith('/api/v1/households?')) return { data: page([]) };
    if (path.startsWith('/api/v1/billing-periods?')) return { data: page([{ id: 4, status: 'DRAFT' }]) };
    return { status: 500, data: {} };
  });
  const result = await seed({ baseUrl: 'http://localhost:8080', adminUsername: 'admin', adminPassword: 'secret', accountantUsername: 'acct', accountantPassword: 'secret', fetchImpl: mock.fetchImpl, now: new Date('2026-12-07T08:00:00Z') });
  assert.deepEqual(result, { stopped: true, reason: 'Đã có kỳ thu 2026-12; không thay đổi dữ liệu.' });
  assert.equal(mock.calls.filter((call) => call.method === 'POST' && !call.path.endsWith('/auth/login')).length, 0);
});

test('refuses accounts that must change their password before seeding', async () => {
  const mock = mockFetch(({ path }) => {
    if (path.endsWith('/auth/csrf')) return { data: { headerName: 'X-CSRF-TOKEN', token: 'csrf' } };
    if (path.endsWith('/auth/login')) return { data: { role: 'ADMIN', mustChangePassword: true } };
    return { status: 500, data: {} };
  });
  await assert.rejects(seed({ baseUrl: 'http://localhost:8080', adminUsername: 'admin', adminPassword: 'secret', accountantUsername: 'acct', accountantPassword: 'secret', fetchImpl: mock.fetchImpl }), /đổi mật khẩu ADMIN/);
  assert.equal(mock.calls.filter((call) => call.method !== 'GET').length, 1);
});

test('uses the documented session, CSRF, billing, issue, and receipt order', async () => {
  const events = [];
  let nextId = 1;
  const householdIds = [];
  const receipts = [];
  const mock = mockFetch(({ method, path, body }) => {
    events.push(`${method} ${path}`);
    if (path.endsWith('/auth/csrf')) return { data: { headerName: 'X-CSRF-TOKEN', token: 'csrf' } };
    if (path.endsWith('/auth/login')) return { data: { role: events.filter((item) => item.endsWith('/auth/login')).length === 1 ? 'ADMIN' : 'ACCOUNTANT', mustChangePassword: false } };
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
    if (/\/invoices\/\d+\/receipts$/.test(path)) {
      if (!/^\d+$/.test(String(body.amount)) || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.idempotencyKey)) return { status: 400, data: { detail: 'invalid receipt request' } };
      receipts.push(body);
      return { data: { receiptId: nextId++ } };
    }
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
  assert.deepEqual(receipts.map((receipt) => receipt.amount), ['100', '100']);
  assert.notEqual(receipts[0].idempotencyKey, receipts[1].idempotencyKey);
  assert.equal(events.findIndex((event) => event === 'POST /api/v1/billing-periods') >= 0, true);
  assert.equal(mock.calls.find((call) => call.path === '/api/v1/billing-periods').body.dueDate, '2026-12-31');
  assert.ok(mock.calls.every((call) => call.redirect === 'manual'));
});

test('rewrites page query instead of appending a duplicate', async () => {
  const requested = [];
  const values = await pages({ request: async (_method, path) => {
    requested.push(path);
    return { ...page([{ page: requested.length - 1 }]), totalPages: 2 };
  } }, '/billing-periods?period=2026-12&page=0&size=100', 'pages');
  assert.deepEqual(requested, ['/billing-periods?period=2026-12&page=0&size=100', '/billing-periods?period=2026-12&page=1&size=100']);
  assert.equal(values.length, 2);
});

test('password entry accepts pasted text followed by Enter and restores stream mode', async () => {
  const input = new EventEmitter();
  input.isTTY = true;
  const modes = [];
  input.setRawMode = (value) => modes.push(value);
  input.resume = () => { input.resumed = true; };
  input.pause = () => { input.paused = true; };
  const output = { text: '', write(value) { this.text += value; } };
  const pending = readSecret(input, output, 'secret: ');
  input.emit('data', Buffer.from('private-password\r'));
  assert.equal(await pending, 'private-password');
  assert.deepEqual(modes, [true, false]);
  assert.equal(input.resumed, true);
  assert.equal(input.paused, true);
  assert.equal(output.text, 'secret: \n');
});

test('partial receipt amount uses integer VND', () => {
  assert.equal(wholeAmount('1234.99'), '1234');
  assert.equal(partialAmount('1235.99'), '617');
});

test('does not follow redirects', async () => {
  const client = createApiClient('http://localhost:8080', async () => new Response(null, { status: 302, headers: { location: 'https://example.com' } }));
  await assert.rejects(client.request('GET', '/households', undefined, 'probe'), /redirect/);
});
