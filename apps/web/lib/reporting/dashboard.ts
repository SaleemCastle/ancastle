import { reportDateRangeSchema } from '@ancastle/validation';

export type DashboardSearch = Record<string, string | string[] | undefined>;

function singleValue(value: string | string[] | undefined): string | undefined {
    return typeof value === 'string' ? value : undefined;
}

export function jamaicaCalendarDate(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Jamaica',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((value) => value.type === type)!.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}

export function dashboardPeriod(search: DashboardSearch, now = new Date()) {
    const fromDate = singleValue(search.fromDate);
    const toDate = singleValue(search.toDate);
    if (search.fromDate !== undefined || search.toDate !== undefined) {
        const parsed = reportDateRangeSchema.safeParse({ fromDate, toDate });
        return parsed.success
            ? { success: true as const, ...parsed.data }
            : { success: false as const };
    }

    const to = jamaicaCalendarDate(now);
    const from = new Date(`${to}T00:00:00.000Z`);
    from.setUTCDate(from.getUTCDate() - 29);
    return {
        success: true as const,
        fromDate: from.toISOString().slice(0, 10),
        toDate: to,
    };
}

export function previousDashboardPeriod(period: { fromDate: string; toDate: string }) {
    const start = Date.parse(`${period.fromDate}T00:00:00.000Z`);
    const end = Date.parse(`${period.toDate}T00:00:00.000Z`);
    const length = (end - start) / 86_400_000 + 1;
    const previousEnd = new Date(start - 86_400_000);
    const previousStart = new Date(start - length * 86_400_000);
    return {
        fromDate: previousStart.toISOString().slice(0, 10),
        toDate: previousEnd.toISOString().slice(0, 10),
    };
}

export function formatJmd(value: string | null | undefined): string {
    if (!value || !/^-?(?:0|[1-9][0-9]*)\.[0-9]{2}$/.test(value)) return 'Unavailable';
    const negative = value.startsWith('-');
    const [whole, fraction] = value.replace(/^-/, '').split('.');
    const grouped = BigInt(whole!).toLocaleString('en-JM');
    return `JMD ${negative ? '-' : ''}$${grouped}.${fraction}`;
}

export function formatCount(value: string | number | null | undefined): string {
    if (value === null || value === undefined || !/^[0-9]+$/.test(String(value)))
        return 'Unavailable';
    return BigInt(value).toLocaleString('en-JM');
}

export function jmdPeriodDelta(current: string, previous: string): string | null {
    const exactJmd = /^(-?)(0|[1-9][0-9]*)\.([0-9]{2})$/;
    const currentParts = exactJmd.exec(current);
    const previousParts = exactJmd.exec(previous);
    if (!currentParts || !previousParts) return null;
    const cents = (parts: RegExpExecArray) => {
        const amount = BigInt(parts[2]!) * BigInt(100) + BigInt(parts[3]!);
        return parts[1] === '-' ? -amount : amount;
    };
    const difference = cents(currentParts) - cents(previousParts);
    const sign = difference > BigInt(0) ? '+' : difference < BigInt(0) ? '-' : '';
    const absolute = difference < BigInt(0) ? -difference : difference;
    const whole = (absolute / BigInt(100)).toString();
    const fraction = String(absolute % BigInt(100)).padStart(2, '0');
    return `${sign}${whole}.${fraction}`;
}

export function trendBarPercent(value: string, maximum: bigint): number {
    if (!/^[0-9]+$/.test(value) || maximum <= BigInt(0)) return 0;
    const amount = BigInt(value);
    return Number((amount * BigInt(100)) / maximum);
}
