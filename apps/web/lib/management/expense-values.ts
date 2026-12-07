import type { ExpensePaymentEvent } from '@ancastle/types';

function cents(amount: string): bigint {
    const match = /^(0|[1-9]\d*)\.(\d{2})$/.exec(amount);
    if (!match) throw new Error('Invalid JMD amount');
    return BigInt(match[1]!) * BigInt(100) + BigInt(match[2]!);
}

export function outstandingExpenseAmount(amount: string, events: ExpensePaymentEvent[]): string {
    const reversed = new Set(
        events.flatMap((event) => (event.type === 'REVERSED' ? [event.reversesEventId] : [])),
    );
    const paid = events.reduce(
        (sum, event) =>
            event.type === 'RECORDED' && !reversed.has(event.id) ? sum + cents(event.amount) : sum,
        BigInt(0),
    );
    const balance = cents(amount) > paid ? cents(amount) - paid : BigInt(0);
    return `${balance / BigInt(100)}.${String(balance % BigInt(100)).padStart(2, '0')}`;
}
