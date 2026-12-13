import { describe, expect, it } from 'vitest';
import {
  buildBookingDateOptions,
  buildSlotStartIso,
  canCancelBooking,
  canReturnBooking,
  formatSlotRangeLabel,
  isSlotBeyondWindow,
  isSlotBookableTime,
  isSlotPast,
  parseTakenSlotSet,
  slotStartMs,
  vnTodayDateString,
} from '../screens/equipment/equipmentTime';
import {
  codePointLength,
  sanitizeDisplayText,
  stripJavaSemantics,
} from '../screens/equipment/safeText';

describe('equipmentTime (Asia/Ho_Chi_Minh)', () => {
  it('derives Vietnam calendar date across UTC midnight rollover', () => {
    // 2026-12-13T16:59:59Z === 2026-12-13 23:59:59+07:00
    expect(vnTodayDateString(Date.parse('2026-12-13T16:59:59Z'))).toBe('2026-12-13');
    // 2026-12-13T17:00:00Z === 2026-12-14 00:00:00+07:00
    expect(vnTodayDateString(Date.parse('2026-12-13T17:00:00Z'))).toBe('2026-12-14');
  });

  it('builds 8 calendar date options covering today through +7 days', () => {
    const now = Date.parse('2026-12-13T14:25:00+07:00');
    const opts = buildBookingDateOptions(now);
    expect(opts).toHaveLength(8);
    expect(opts[0].date).toBe('2026-12-13');
    expect(opts[0].topLabel).toBe('Hôm nay');
    expect(opts[1].date).toBe('2026-12-14');
    expect(opts[1].topLabel).toBe('Ngày mai');
    expect(opts[7].date).toBe('2026-12-20');
  });

  it('enforces exact > now and <= now + 168h boundaries', () => {
    const now = Date.parse('2026-12-13T14:00:00+07:00');
    const exactNowSlot = slotStartMs('2026-12-13', 14);
    expect(isSlotPast(exactNowSlot, now)).toBe(true);
    expect(isSlotBookableTime(exactNowSlot, now)).toBe(false);

    // 1 second before 14:00
    const oneSecBefore = now - 1000;
    expect(isSlotBookableTime(exactNowSlot, oneSecBefore)).toBe(true);

    // Exactly +7 days (2026-12-20 14:00+07:00) is valid
    const exact7Days = slotStartMs('2026-12-20', 14);
    expect(isSlotBookableTime(exact7Days, now)).toBe(true);
    expect(isSlotBeyondWindow(exact7Days, now)).toBe(false);

    // 2026-12-20 15:00+07:00 is beyond +7 days
    const beyond7Days = slotStartMs('2026-12-20', 15);
    expect(isSlotBeyondWindow(beyond7Days, now)).toBe(true);
    expect(isSlotBookableTime(beyond7Days, now)).toBe(false);

    // Yesterday is past
    expect(isSlotPast(slotStartMs('2026-12-12', 23), now)).toBe(true);
  });

  it('handles partial hours on the final calendar day', () => {
    const now = Date.parse('2026-12-13T14:25:00+07:00');
    expect(isSlotBookableTime(slotStartMs('2026-12-20', 14), now)).toBe(true);
    expect(isSlotBookableTime(slotStartMs('2026-12-20', 15), now)).toBe(false);
  });

  it('compares UTC Instant strings against +07:00 slots by timestamp', () => {
    const taken = parseTakenSlotSet(['2026-12-20T11:00:00Z']);
    const vnSlot = slotStartMs('2026-12-20', 18); // 18:00+07:00 === 11:00Z
    expect(taken.has(vnSlot)).toBe(true);
    expect(buildSlotStartIso('2026-12-20', 18)).toBe('2026-12-20T18:00:00+07:00');
    expect(formatSlotRangeLabel(23)).toBe('23:00–24:00');
  });

  it('evaluates cancellation and return eligibility at exact slotStart', () => {
    const slotStart = '2026-12-20T18:00:00+07:00';
    const exactMs = Date.parse(slotStart);

    expect(canCancelBooking('BOOKED', slotStart, exactMs - 1)).toBe(true);
    expect(canCancelBooking('BOOKED', slotStart, exactMs)).toBe(false);
    expect(canCancelBooking('CANCELLED', slotStart, exactMs - 1000)).toBe(false);

    expect(canReturnBooking('BOOKED', slotStart, exactMs - 1)).toBe(false);
    expect(canReturnBooking('BOOKED', slotStart, exactMs)).toBe(true);
    expect(canReturnBooking('RETURNED', slotStart, exactMs + 1000)).toBe(false);
  });
});

describe('safeText helpers', () => {
  it('counts Unicode code points rather than UTF-16 code units', () => {
    const hundredEmojis = '🔧'.repeat(100);
    expect(hundredEmojis.length).toBe(200);
    expect(codePointLength(hundredEmojis)).toBe(100);
  });

  it('strips leading/trailing whitespace with Java String.strip semantics', () => {
    expect(stripJavaSemantics('\u3000  Máy khoan cầm tay \t\n')).toBe('Máy khoan cầm tay');
  });

  it('escapes bidi and control characters while preserving Vietnamese', () => {
    expect(sanitizeDisplayText('Máy khoan\u202Eabc')).toBe('Máy khoan⟦U+202E⟧abc');
  });
});
