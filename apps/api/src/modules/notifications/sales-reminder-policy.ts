import {
  calendarDaysBetween,
  jamaicaCalendarDate,
  jamaicaHour,
} from './flock-reminder-policy.js';

export const SALES_REMINDER_TIME_ZONE = 'America/Jamaica';
export const SALES_REMINDER_HOUR = 9;

export function calendarDateOffset(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const result = new Date(Date.UTC(year!, month! - 1, day!));
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function scheduledReminderDue(reminderDate: string, at: Date): boolean {
  const today = jamaicaCalendarDate(at);
  const hour = jamaicaHour(at);
  return (
    (today === reminderDate && hour >= SALES_REMINDER_HOUR) ||
    (calendarDaysBetween(reminderDate, today) === 1 &&
      hour < SALES_REMINDER_HOUR)
  );
}

function toCents(value: string): bigint {
  const [whole, fraction = '00'] = value.split('.');
  if (!/^\d+$/.test(whole!) || !/^\d{1,2}$/.test(fraction)) {
    throw new Error('INVALID_JMD_AMOUNT');
  }
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
}

export interface InvoiceReminderAllocation {
  amount: string;
  reversed: boolean;
}

export function invoiceHasOutstandingBalance(
  grossAmount: string,
  allocations: readonly InvoiceReminderAllocation[],
): boolean {
  const allocated = allocations.reduce(
    (sum, allocation) =>
      sum + (allocation.reversed ? 0n : toCents(allocation.amount)),
    0n,
  );
  return toCents(grossAmount) - allocated > 0n;
}
