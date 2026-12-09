#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const API = '/api/v1';
const ZONE = 'Asia/Ho_Chi_Minh';

export function validateBaseUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Địa chỉ gốc không hợp lệ.'); }
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('Chỉ chấp nhận địa chỉ http://localhost hoặc http://127.0.0.1.');
  }
  return url.toString().replace(/\/$/, '');
}

function monthDates(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const period = `${values.year}-${values.month}`;
  const lastDay = new Date(Date.UTC(Number(values.year), Number(values.month), 0)).getUTCDate();
  return { period, firstDay: `${period}-01`, today: `${values.year}-${values.month}-${values.day}`, dueDate: `${period}-${String(lastDay).padStart(2, '0')}` };
}

export function wholeAmount(value) {
  const match = /^(\d+)(?:\.\d{1,2})?$/.exec(String(value));
  if (!match) throw new Error('Tính phiếu thu một phần: tổng hóa đơn không hợp lệ; đã dừng.');
  const amount = BigInt(match[1]);
  if (amount < 1n) throw new Error('Tính phiếu thu: tổng hóa đơn quá nhỏ; đã dừng.');
  return String(amount);
}

export function partialAmount(value) {
  const half = BigInt(wholeAmount(value)) / 2n;
  if (half < 1n) throw new Error('Tính phiếu thu một phần: tổng hóa đơn quá nhỏ; đã dừng.');
  return String(half);
}

function cookiesFrom(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie().map((line) => line.split(';', 1)[0]);
  const value = headers.get('set-cookie');
  if (!value) return [];
  return value.split(/,(?=\s*[^;,]+=)/).map((line) => line.trim().split(';', 1)[0]);
}

export function createApiClient(baseUrl, fetchImpl = fetch) {
  const base = validateBaseUrl(baseUrl);
  let cookieJar = new Map();
  let csrfName;
  let csrfToken;
  async function request(method, path, body, step) {
    const headers = new Headers({ accept: 'application/json' });
    if (body !== undefined) headers.set('content-type', 'application/json');
    if (cookieJar.size) headers.set('cookie', [...cookieJar].map(([name, value]) => `${name}=${value}`).join('; '));
    if (method !== 'GET' && csrfName && csrfToken) headers.set(csrfName, csrfToken);
    let response;
    try {
      response = await fetchImpl(`${base}${API}${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual',
      });
    } catch {
      throw new Error(`${step}: không kết nối được ứng dụng local.`);
    }
    for (const pair of cookiesFrom(response.headers)) {
      const separator = pair.indexOf('=');
      if (separator > 0) cookieJar.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    if (response.status >= 300 && response.status < 400) throw new Error(`${step}: ứng dụng trả redirect; đã dừng.`);
    if (!response.ok) throw new Error(`${step}: HTTP ${response.status}; đã dừng.`);
    if (response.status === 204) return undefined;
    try { return await response.json(); } catch { throw new Error(`${step}: phản hồi JSON không hợp lệ; đã dừng.`); }
  }
  async function refreshCsrf() {
    const result = await request('GET', '/auth/csrf', undefined, 'Lấy CSRF');
    csrfName = result.headerName;
    csrfToken = result.token;
  }
  return {
    request,
    async login(username, password, role) {
      await refreshCsrf();
      const result = await request('POST', '/auth/login', { username, password }, `Đăng nhập ${role}`);
      if (result.mustChangePassword === true) throw new Error(`Hãy đổi mật khẩu ${role} trước khi chạy dữ liệu demo.`);
      if (result.role !== role) throw new Error(`Tài khoản đăng nhập không có vai trò ${role}.`);
      await refreshCsrf();
    },
  };
}

async function promptLine(question) {
  const terminal = createInterface({ input: stdin, output: stdout });
  try { return (await terminal.question(question)).trim(); } finally { terminal.close(); }
}

export async function readSecret(input = stdin, output = stdout, question = 'Mật khẩu (không hiển thị): ') {
  if (!input.isTTY || typeof input.setRawMode !== 'function') throw new Error('Cần chạy trong terminal tương tác để nhập mật khẩu an toàn.');
  output.write(question);
  input.setRawMode(true);
  input.resume();
  let value = '';
  try {
    return await new Promise((resolve, reject) => {
      const onData = (chunk) => {
        for (const key of chunk.toString('utf8')) {
          if (key === '\u0003') { cleanup(); reject(new Error('Đã hủy.')); return; }
          if (key === '\r' || key === '\n') { cleanup(); output.write('\n'); resolve(value); return; }
          if (key === '\u007f' || key === '\b') value = Array.from(value).slice(0, -1).join('');
          else if (key !== '\u001b') value += key;
        }
      };
      const cleanup = () => input.removeListener('data', onData);
      input.on('data', onData);
    });
  } finally {
    input.setRawMode(false);
    input.pause();
  }
}

function pagePath(path, page) {
  const url = new URL(path, 'http://localhost');
  url.searchParams.set('page', String(page));
  url.searchParams.set('size', '100');
  return `${url.pathname}${url.search}`;
}

export async function pages(client, path, step) {
  const result = await client.request('GET', pagePath(path, 0), undefined, step);
  if (!Array.isArray(result.content)) throw new Error(`${step}: thiếu danh sách; đã dừng.`);
  const all = [...result.content];
  for (let page = 1; page < result.totalPages; page += 1) {
    const next = await client.request('GET', pagePath(path, page), undefined, step);
    all.push(...next.content);
  }
  return all;
}

async function preflight(admin, accountant, period) {
  const households = await pages(admin, '/households?page=0&size=100', 'Kiểm tra hộ');
  if (households.some((household) => household.householdCode?.startsWith('DEMO-'))) {
    return { stop: 'Đã có hộ DEMO-; không thay đổi dữ liệu.' };
  }
  if (households.some((household) => household.status === 'ACTIVE')) {
    return { stop: 'Có hộ ACTIVE ngoài DEMO-; không thay đổi dữ liệu.' };
  }
  const existingPeriods = await pages(accountant, `/billing-periods?period=${period}&page=0&size=100`, 'Kiểm tra kỳ thu');
  const currentPeriod = existingPeriods.find((entry) => entry.status !== 'CANCELLED');
  if (currentPeriod) return { stop: `Đã có kỳ thu ${period}; không thay đổi dữ liệu.` };
  return { households };
}

export async function seed({ baseUrl, adminUsername, adminPassword, accountantUsername, accountantPassword, fetchImpl = fetch, now = new Date(), log = () => {} }) {
  const base = validateBaseUrl(baseUrl);
  const dates = monthDates(now);
  const admin = createApiClient(base, fetchImpl);
  const accountant = createApiClient(base, fetchImpl);
  await admin.login(adminUsername, adminPassword, 'ADMIN');
  await accountant.login(accountantUsername, accountantPassword, 'ACCOUNTANT');
  const check = await preflight(admin, accountant, dates.period);
  if (check.stop) { log(check.stop); return { stopped: true, reason: check.stop }; }

  const types = await admin.request('GET', '/fee-types', undefined, 'Đọc loại phí');
  if (!Array.isArray(types) || types.length === 0) throw new Error('Đọc loại phí: danh sách trống; đã dừng trước khi ghi dữ liệu.');
  const rates = await pages(admin, '/fee-rates?page=0&size=100', 'Đọc đơn giá');
  for (const type of types) {
    if (type.calculationMethod === 'IMPORTED') continue;
    if (!rates.some((rate) => rate.feeTypeId === type.id && rate.effectiveFrom <= dates.firstDay)) {
      const unitPrice = type.code === 'MOTORBIKE_FEE' ? '70000.00' : type.code === 'CAR_FEE' ? '1200000.00' : type.calculationMethod === 'AREA' ? '25000.00' : '15000.00';
      await accountant.request('POST', '/fee-rates', { feeTypeId: type.id, unitPrice, effectiveFrom: dates.firstDay }, `Tạo đơn giá ${type.code}`);
    }
  }

  const households = [];
  for (let index = 1; index <= 5; index += 1) {
    const suffix = String(index).padStart(2, '0');
    const household = await admin.request('POST', '/households', {
      householdCode: `DEMO-${suffix}`, apartmentCode: `DEMO-APT-${suffix}`,
      areaM2: String(55 + index * 7), address: null,
    }, `Tạo hộ DEMO-${suffix}`);
    households.push(household);
    for (let person = 1; person <= (index % 2 ? 3 : 2); person += 1) {
      await admin.request('POST', `/households/${household.id}/residents`, {
        fullName: `Cư dân mẫu ${suffix}-${person}`, identityNumber: null, dateOfBirth: null,
        phone: null, relationshipToHead: person === 1 ? 'Chủ hộ' : 'Thành viên',
      }, `Tạo nhân khẩu DEMO-${suffix}`);
    }
  }

  const created = await accountant.request('POST', '/billing-periods', { period: dates.period, dueDate: dates.dueDate }, 'Lập kỳ thu');
  for (const service of ['ELECTRICITY', 'WATER', 'INTERNET']) {
    await accountant.request('POST', `/billing-periods/${created.id}/imports/${service}/not-collected`, undefined, `Đánh dấu không thu ${service}`);
  }
  const submitted = await accountant.request('POST', `/billing-periods/${created.id}/submit`, { version: created.version }, 'Trình kỳ thu');
  const issued = await admin.request('POST', `/billing-periods/${created.id}/issue`, {
    version: submitted.version, revision: submitted.latestRevision,
  }, 'Phát hành kỳ thu');
  const invoices = await pages(accountant, `/billing-periods/${created.id}/invoices?page=0&size=100`, 'Đọc hóa đơn');
  const demoIds = new Set(households.map((household) => household.id));
  const demoInvoices = invoices.filter((invoice) => demoIds.has(invoice.householdId));
  if (demoInvoices.length !== households.length) throw new Error('Kiểm tra hóa đơn DEMO: số hóa đơn không khớp; đã dừng trước khi ghi phiếu thu.');
  const fullInvoice = demoInvoices[0];
  const partialInvoice = demoInvoices[1];
  if (!fullInvoice || !partialInvoice) throw new Error('Kiểm tra hóa đơn DEMO: thiếu hóa đơn; đã dừng trước khi ghi phiếu thu.');
  await accountant.request('POST', `/invoices/${fullInvoice.id}/receipts`, {
    amount: wholeAmount(fullInvoice.total), paidOn: dates.today, lateReason: null, idempotencyKey: randomUUID(),
  }, 'Ghi phiếu thu đủ');
  await accountant.request('POST', `/invoices/${partialInvoice.id}/receipts`, {
    amount: partialAmount(partialInvoice.total), paidOn: dates.today, lateReason: null, idempotencyKey: randomUUID(),
  }, 'Ghi phiếu thu một phần');
  log(`Đã tạo 5 hộ DEMO-, ${dates.period}, đơn giá cần thiết và 2 phiếu thu.`);
  return { stopped: false, periodId: created.id, issuedStatus: issued.status, invoiceCount: demoInvoices.length };
}

async function main() {
  let base;
  try { base = validateBaseUrl(process.argv[2] ?? 'http://localhost:8080'); }
  catch (error) { stdout.write(`${error.message}\n`); process.exitCode = 1; return; }
  try {
    const adminUsername = await promptLine('Tên đăng nhập ADMIN: ');
    const adminPassword = await readSecret(stdin, stdout, 'Mật khẩu ADMIN (không hiển thị): ');
    const accountantUsername = await promptLine('Tên đăng nhập ACCOUNTANT: ');
    const accountantPassword = await readSecret(stdin, stdout, 'Mật khẩu ACCOUNTANT (không hiển thị): ');
    await seed({ baseUrl: base, adminUsername, adminPassword, accountantUsername, accountantPassword, log: (message) => stdout.write(`${message}\n`) });
  } catch (error) {
    stdout.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
