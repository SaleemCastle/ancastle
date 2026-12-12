export const FLOCK_REMINDER_TIME_ZONE = 'America/Jamaica';
export const FLOCK_MATURITY_REMINDER_HOUR = 9;

export function jamaicaCalendarDate(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: FLOCK_REMINDER_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function jamaicaHour(at: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: FLOCK_REMINDER_TIME_ZONE,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(at),
  );
}

export function maturityReminderDue(expectedDate: string, at: Date): boolean {
  const today = jamaicaCalendarDate(at);
  const hour = jamaicaHour(at);
  return (
    (today === expectedDate && hour >= FLOCK_MATURITY_REMINDER_HOUR) ||
    (calendarDaysBetween(expectedDate, today) === 1 &&
      hour < FLOCK_MATURITY_REMINDER_HOUR)
  );
}

export function calendarDaysBetween(start: string, end: string): number {
  const parse = (value: string) => {
    const [year, month, day] = value.split('-').map(Number);
    return Date.UTC(year!, month! - 1, day!);
  };
  return (parse(end) - parse(start)) / 86_400_000;
}

export function mortalityThresholdReached(
  startingBirdCount: number,
  mortality: number,
  thresholdPercent: number,
): boolean {
  // Integer arithmetic avoids floating point at the configured decimal boundary.
  return mortality * 10_000 >= startingBirdCount * thresholdPercent * 100;
}
