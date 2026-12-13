import { describe, expect, it } from 'vitest';
import {
  calendarDateOffset,
  invoiceHasOutstandingBalance,
  scheduledReminderDue,
} from './sales-reminder-policy.js';

describe('sales reminder policy', () => {
  it('uses Jamaica calendar dates and one bounded 24-hour recovery window', () => {
    expect(calendarDateOffset('2026-03-01', -1)).toBe('2026-02-28');
    expect(calendarDateOffset('2026-12-31', 1)).toBe('2027-01-01');
    expect(
      scheduledReminderDue('2026-12-13', new Date('2026-12-13T13:59:00Z')),
    ).toBe(false);
    expect(
      scheduledReminderDue('2026-12-13', new Date('2026-12-13T14:00:00Z')),
    ).toBe(true);
    expect(
      scheduledReminderDue('2026-12-13', new Date('2026-12-14T13:59:00Z')),
    ).toBe(true);
    expect(
      scheduledReminderDue('2026-12-13', new Date('2026-12-14T14:00:00Z')),
    ).toBe(false);
    expect(
      scheduledReminderDue(
        calendarDateOffset('2026-12-13', 1),
        new Date('2026-12-14T14:00:00Z'),
      ),
    ).toBe(true);
  });

  it('derives the JMD balance in exact cents and ignores reversed allocations', () => {
    expect(
      invoiceHasOutstandingBalance('100.00', [
        { amount: '65.10', reversed: false },
        { amount: '34.90', reversed: false },
      ]),
    ).toBe(false);
    expect(
      invoiceHasOutstandingBalance('100.00', [
        { amount: '99.99', reversed: false },
        { amount: '0.01', reversed: true },
      ]),
    ).toBe(true);
  });
});
