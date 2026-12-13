import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { VisitorName, hasHiddenChars, splitVisitorName, visitorNameAsText } from '../screens/visitors/VisitorName';
import {
  formatVnDateTime,
  parseDateInput,
  parseTimeInput,
  validateVisitAt,
  visitDateInputBounds,
  visitInstantMs,
  vnDayStartMs,
  visitMaxMs,
} from '../screens/visitors/visitorTime';
import { checkVisitorName, checkVisitorPlate, javaStrip } from '../screens/visitors/visitorValidation';

const at = (iso: string) => Date.parse(iso);
const cp = (...codes: number[]) => String.fromCodePoint(...codes);
const NBSP = cp(0xa0);
const NARROW_NBSP = cp(0x202f);
const FIGURE_SPACE = cp(0x2007);
const IDEOGRAPHIC_SPACE = cp(0x3000);
const RLO = cp(0x202e);
const LRM = cp(0x200e);
const ISOLATE = cp(0x2067);
const ZWSP = cp(0x200b);
const ZWJ = cp(0x200d);

describe('giờ đến — khớp VisitorService (Asia/Ho_Chi_Minh, hai đầu tính cả mốc)', () => {
  // 13/12/2026 10:30 giờ Việt Nam
  const now = at('2026-12-13T10:30:00+07:00');

  it('00:00 hôm nay và một giờ sớm hơn trong hôm nay đều hợp lệ', () => {
    expect(validateVisitAt('2026-12-13', '00:00', now).ok).toBe(true);
    expect(validateVisitAt('2026-12-13', '08:15', now).ok).toBe(true);
  });

  it('một giây trước 00:00 hôm nay (23:59:59 hôm qua) bị từ chối', () => {
    expect(validateVisitAt('2026-12-12', '23:59:59', now)).toEqual({ ok: false, reason: 'out-of-range' });
    expect(validateVisitAt('2026-12-12', '23:59', now)).toEqual({ ok: false, reason: 'out-of-range' });
  });

  it('đúng 30 ngày kể từ lúc gửi hợp lệ, trễ hơn một giây thì không', () => {
    expect(validateVisitAt('2027-01-12', '10:30', now).ok).toBe(true);
    expect(validateVisitAt('2027-01-12', '10:30:00', now).ok).toBe(true);
    expect(validateVisitAt('2027-01-12', '10:30:01', now)).toEqual({ ok: false, reason: 'out-of-range' });
    expect(validateVisitAt('2027-01-12', '10:31', now)).toEqual({ ok: false, reason: 'out-of-range' });
    // Không phải "hết ngày thứ 30"
    expect(validateVisitAt('2027-01-12', '23:59', now).ok).toBe(false);
    expect(validateVisitAt('2027-01-13', '00:00', now).ok).toBe(false);
  });

  it('không yêu cầu giờ đến ở tương lai', () => {
    expect(validateVisitAt('2026-12-13', '10:00', now).ok).toBe(true);
  });

  it('qua nửa đêm giờ Việt Nam: hôm qua cũ trở thành không hợp lệ', () => {
    const justBefore = at('2026-12-13T23:59:59+07:00');
    const justAfter = at('2026-12-14T00:00:00+07:00');
    expect(validateVisitAt('2026-12-13', '23:59', justBefore).ok).toBe(true);
    expect(validateVisitAt('2026-12-13', '00:00', justBefore).ok).toBe(true);
    expect(validateVisitAt('2026-12-13', '23:59', justAfter)).toEqual({ ok: false, reason: 'out-of-range' });
    expect(validateVisitAt('2026-12-14', '00:00', justAfter).ok).toBe(true);
    expect(vnDayStartMs(justBefore)).toBe(at('2026-12-13T00:00:00+07:00'));
    expect(vnDayStartMs(justAfter)).toBe(at('2026-12-14T00:00:00+07:00'));
  });

  it('thời điểm 17:00 UTC đã sang ngày hôm sau theo giờ Việt Nam', () => {
    const utcEvening = at('2026-12-13T17:00:00Z'); // 00:00 14/12 giờ VN
    expect(vnDayStartMs(utcEvening)).toBe(at('2026-12-14T00:00:00+07:00'));
    expect(visitDateInputBounds(utcEvening).min).toBe('2026-12-14');
  });

  it('ngày/giờ không có thật bị từ chối chứ không bị cuộn sang tháng sau', () => {
    for (const d of ['2026-02-30', '2026-04-31', '2026-13-01', '2026-00-10', '2026-12-32', '2026-12-1', '26-12-13', 'abc', '2026/12/13']) {
      expect(parseDateInput(d), d).toBeNull();
      expect(validateVisitAt(d, '10:00', now), d).toEqual({ ok: false, reason: 'invalid' });
    }
    for (const t of ['24:00', '12:60', '12:30:60', '9:30', '1230', 'ab:cd']) {
      expect(parseTimeInput(t), t).toBeNull();
      expect(validateVisitAt('2026-12-13', t, now), t).toEqual({ ok: false, reason: 'invalid' });
    }
    expect(parseDateInput('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
    expect(parseDateInput('2027-02-29')).toBeNull();
    expect(validateVisitAt('', '10:00', now)).toEqual({ ok: false, reason: 'incomplete' });
    expect(validateVisitAt('2026-12-13', '', now)).toEqual({ ok: false, reason: 'incomplete' });
  });

  it('chuỗi gửi lên là giờ treo tường Việt Nam kèm +07:00', () => {
    const r = validateVisitAt('2026-12-20', '18:30', now);
    expect(r).toMatchObject({ ok: true, iso: '2026-12-20T18:30:00+07:00' });
    expect(r.ok && r.ms).toBe(at('2026-12-20T11:30:00Z'));
  });

  it('phản hồi UTC của máy chủ hiển thị đúng giờ Việt Nam', () => {
    expect(formatVnDateTime(at('2026-12-20T11:30:00Z'))).toBe('20/12/2026 18:30');
    expect(formatVnDateTime(at('2026-12-20T17:05:00Z'))).toBe('21/12/2026 00:05');
  });

  it('min/max của ô ngày theo giờ Việt Nam; max là ngày của mốc +30 ngày', () => {
    expect(visitDateInputBounds(now)).toEqual({ min: '2026-12-13', max: '2027-01-12' });
    expect(visitMaxMs(now)).toBe(now + 30 * 86_400_000);
  });

  it('dòng xác nhận hiển thị cả khi ngoài khoảng, nhưng không khi chưa đủ/không hợp lệ', () => {
    expect(visitInstantMs('2026-12-20', '18:30')).toBe(at('2026-12-20T11:30:00Z'));
    expect(visitInstantMs('2020-01-01', '08:00')).toBe(at('2020-01-01T01:00:00Z'));
    expect(visitInstantMs('2026-02-30', '08:00')).toBeNull();
    expect(visitInstantMs('', '08:00')).toBeNull();
  });

  describe('không phụ thuộc múi giờ của trình duyệt', () => {
    const original = process.env.TZ;
    afterEach(() => {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    });

    it('cùng kết quả khi TZ là UTC, Los Angeles hay Tokyo', () => {
      const offsets = new Set<number>();
      const results: unknown[] = [];
      for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo', 'Asia/Ho_Chi_Minh']) {
        process.env.TZ = tz;
        offsets.add(new Date(now).getTimezoneOffset());
        results.push([
          validateVisitAt('2026-12-13', '00:00', now),
          validateVisitAt('2026-12-12', '23:59', now),
          validateVisitAt('2027-01-12', '10:30', now),
          validateVisitAt('2027-01-12', '10:31', now),
          vnDayStartMs(now),
          formatVnDateTime(now),
          visitDateInputBounds(now),
        ]);
      }
      // Phải thật sự đổi được múi giờ, nếu không bài này không kiểm tra gì cả.
      expect(offsets.size).toBeGreaterThan(2);
      for (const r of results) expect(r).toEqual(results[0]);
    });
  });
});

describe('tên khách — khớp String.strip() và codePointCount của Java', () => {
  it('cắt khoảng trắng Java hai đầu, giữ khoảng trắng bên trong', () => {
    expect(javaStrip(`  \t An  Văn \n`)).toBe('An  Văn');
    expect(javaStrip(`${IDEOGRAPHIC_SPACE}An${IDEOGRAPHIC_SPACE}`)).toBe('An');
  });

  it('không cắt NBSP, narrow NBSP và figure space (Java isWhitespace loại chúng)', () => {
    expect(javaStrip(`${NBSP}An${NBSP}`)).toBe(`${NBSP}An${NBSP}`);
    expect(javaStrip(`${NARROW_NBSP}An`)).toBe(`${NARROW_NBSP}An`);
    expect(javaStrip(`An${FIGURE_SPACE}`)).toBe(`An${FIGURE_SPACE}`);
  });

  it('trống hoặc chỉ khoảng trắng là không hợp lệ', () => {
    expect(checkVisitorName('').valid).toBe(false);
    expect(checkVisitorName('   \t ').valid).toBe(false);
    expect(checkVisitorName(NBSP).valid).toBe(true); // máy chủ coi NBSP là một ký tự
  });

  it('100 code point hợp lệ, 101 thì không', () => {
    expect(checkVisitorName('a'.repeat(100))).toMatchObject({ count: 100, valid: true });
    expect(checkVisitorName('a'.repeat(101))).toMatchObject({ count: 101, valid: false });
  });

  it('emoji đếm là một code point (không dùng .length)', () => {
    const hundred = cp(0x1f600).repeat(100); // length = 200
    expect(hundred.length).toBe(200);
    expect(checkVisitorName(hundred)).toMatchObject({ count: 100, valid: true });
    expect(checkVisitorName(hundred + cp(0x1f600))).toMatchObject({ count: 101, valid: false });
  });

  it('giữ nguyên chữ Việt có dấu và chỉ gửi bản đã cắt', () => {
    const r = checkVisitorName('  Nguyễn Văn Ân  ');
    expect(r).toMatchObject({ name: 'Nguyễn Văn Ân', count: 13, valid: true });
  });
});

describe('biển số khách — khớp VehiclePlate.normalize()', () => {
  it('chuẩn hóa giống backend', () => {
    expect(checkVisitorPlate('29-a.12345').normalized).toBe('29A12345');
    expect(checkVisitorPlate('29mđ1 123.45').normalized).toBe('29MĐ112345');
  });

  it('Đ khác D', () => {
    expect(checkVisitorPlate('29Đ12345').normalized).toBe('29Đ12345');
    expect(checkVisitorPlate('29đ12345').normalized).toBe('29Đ12345');
    expect(checkVisitorPlate('29D12345').normalized).toBe('29D12345');
    expect(checkVisitorPlate('29đ12345').normalized).not.toBe(checkVisitorPlate('29d12345').normalized);
  });

  it('ô trống hoặc chỉ có khoảng trắng hợp lệ là không có biển số (không gửi chuỗi rỗng)', () => {
    expect(checkVisitorPlate('')).toEqual({ empty: true, normalized: null, valid: true });
    expect(checkVisitorPlate('   \t')).toEqual({ empty: true, normalized: null, valid: true });
  });

  it('chỉ toàn dấu chấm/gạch nối không bị coi là trống', () => {
    for (const raw of ['...', '---', '. - .', '.']) {
      const r = checkVisitorPlate(raw);
      expect(r.empty, raw).toBe(false);
      expect(r.valid, raw).toBe(false);
    }
  });

  it('ký tự Unicode ngoài tập cho phép bị từ chối trước khi viết hoa', () => {
    for (const raw of [`29${cp(0xdf)}12345`, `29${cp(0xfb01)}1234`, `29${cp(0x131)}12345`, '29A@12345', '29Á12345', '29A_12345']) {
      expect(checkVisitorPlate(raw).valid, raw).toBe(false);
    }
  });

  it('NBSP, narrow NBSP và figure space không được bỏ qua như khoảng trắng', () => {
    for (const sp of [NBSP, NARROW_NBSP, FIGURE_SPACE]) {
      expect(checkVisitorPlate(`29A${sp}12345`).valid).toBe(false);
      // Một mình nó cũng không phải "ô trống": máy chủ sẽ từ chối.
      expect(checkVisitorPlate(sp)).toMatchObject({ empty: false, valid: false });
    }
    // Khoảng trắng Java thật vẫn được bỏ
    expect(checkVisitorPlate(`29A${IDEOGRAPHIC_SPACE}12345`).normalized).toBe('29A12345');
  });

  it('độ dài tính sau chuẩn hóa: 3 không, 4 và 15 có, 16 không', () => {
    expect(checkVisitorPlate('29A').valid).toBe(false);
    expect(checkVisitorPlate('29A1').valid).toBe(true);
    expect(checkVisitorPlate('A'.repeat(15)).valid).toBe(true);
    expect(checkVisitorPlate('A'.repeat(16)).valid).toBe(false);
    // Độ dài thô dài hơn 15 nhưng sau chuẩn hóa hợp lệ
    expect(checkVisitorPlate('29-A1 - 2 3.4 5 . 6-7 8 9').valid).toBe(true);
  });
});

describe('hiển thị tên an toàn (D50)', () => {
  it('tên bình thường không bị đổi: chữ Việt, quốc tế, emoji ghép bằng ZWJ', () => {
    const family = `${cp(0x1f468)}${ZWJ}${cp(0x1f469)}${ZWJ}${cp(0x1f467)}`;
    for (const name of ['Nguyễn Văn Ân', 'Đặng Thị Hồng Nhung', 'José Müller', '山田太郎', 'محمد', family]) {
      expect(hasHiddenChars(name), name).toBe(false);
      expect(splitVisitorName(name)).toEqual([{ kind: 'text', text: name }]);
      expect(visitorNameAsText(name)).toBe(name);
    }
  });

  it('ký tự định hướng và điều khiển được biểu diễn nhìn thấy được', () => {
    const name = `An${RLO}gnirts`;
    expect(hasHiddenChars(name)).toBe(true);
    expect(splitVisitorName(name)).toEqual([
      { kind: 'text', text: 'An' },
      { kind: 'hidden', label: 'U+202E' },
      { kind: 'text', text: 'gnirts' },
    ]);
    expect(visitorNameAsText(name)).toBe('An[U+202E]gnirts');
    expect(visitorNameAsText(`a${LRM}b${ISOLATE}c${ZWSP}d`)).toBe('a[U+200E]b[U+2067]c[U+200B]d');
    expect(visitorNameAsText(`a${cp(7)}b${cp(0x7f)}c${cp(0x85)}d${cp(10)}e`)).toBe('a[U+0007]b[U+007F]c[U+0085]d[U+000A]e');
  });

  it('ghép lại các đoạn chữ cho đúng phần còn lại của tên (không mất chữ)', () => {
    const name = `${RLO}${RLO}Văn${cp(1)}`;
    const text = splitVisitorName(name)
      .filter((s) => s.kind === 'text')
      .map((s) => (s as { text: string }).text)
      .join('');
    expect(text).toBe('Văn');
  });

  describe('render', () => {
    it('tên giống HTML chỉ là chữ, không tạo phần tử', () => {
      const { container } = render(<VisitorName value={'<img src=x onerror=alert(1)><b>đậm</b>'} />);
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('b')).toBeNull();
      expect(container.textContent).toBe('<img src=x onerror=alert(1)><b>đậm</b>');
    });

    it('nằm trong <bdi> để hướng chữ không lan ra ngoài', () => {
      const { container } = render(<p>Tên: <VisitorName value={`${RLO}abc`} /> hết</p>);
      expect(container.querySelector('bdi')).not.toBeNull();
      expect(container.textContent).toBe('Tên: [U+202E]abc hết');
      expect(container.textContent).not.toContain(RLO);
    });

    it('tên dài một dòng vẫn render đủ', () => {
      const long = 'Nguyễn '.repeat(14).trim(); // 97 ký tự
      const { container } = render(<VisitorName value={long} />);
      expect(container.textContent).toBe(long);
    });

    it('emoji và chữ Việt hiển thị nguyên vẹn', () => {
      const { container } = render(<VisitorName value={`Ân ${cp(0x1f600)}`} />);
      expect(container.textContent).toBe(`Ân ${cp(0x1f600)}`);
    });
  });
});
