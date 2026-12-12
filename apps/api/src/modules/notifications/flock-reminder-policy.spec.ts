import { describe, expect, it } from 'vitest';
import {
  calendarDaysBetween,
  jamaicaCalendarDate,
  jamaicaHour,
  maturityReminderDue,
  mortalityThresholdReached,
} from './flock-reminder-policy.js';

describe('flock reminder policy', () => {
  it('uses the Jamaica local calendar and hour', () => {
    const beforeNine = new Date('2026-12-12T13:59:00.000Z');
    const atNine = new Date('2026-12-12T14:00:00.000Z');
    expect(jamaicaCalendarDate(beforeNine)).toBe('2026-12-12');
    expect(jamaicaHour(beforeNine)).toBe(8);
    expect(jamaicaHour(atNine)).toBe(9);
  });

  it('counts calendar days without host timezone dependence', () => {
    expect(calendarDaysBetween('2026-12-10', '2026-12-12')).toBe(2);
  });

  it('runs maturity reminders at 09:00 and catches up through the next 09:00', () => {
    expect(
      maturityReminderDue('2026-12-12', new Date('2026-12-12T13:59:00Z')),
    ).toBe(false);
    expect(
      maturityReminderDue('2026-12-12', new Date('2026-12-12T14:00:00Z')),
    ).toBe(true);
    expect(
      maturityReminderDue('2026-12-12', new Date('2026-12-13T13:59:00Z')),
    ).toBe(true);
    expect(
      maturityReminderDue('2026-12-12', new Date('2026-12-13T14:00:00Z')),
    ).toBe(false);
  });

  it('compares mortality against percentage thresholds without float rounding', () => {
    expect(mortalityThresholdReached(1000, 25, 2.5)).toBe(true);
    expect(mortalityThresholdReached(1000, 24, 2.5)).toBe(false);
  });
});
