import { describe, expect, it } from 'vitest';
import type { ExpensePaymentEvent } from '@ancastle/types';
import { outstandingExpenseAmount } from './expense-values';

const recorded = (id: string, amount: string): ExpensePaymentEvent => ({
    id,
    type: 'RECORDED',
    amount,
    paymentDate: '2026-12-06',
    method: 'CASH',
    evidenceReference: null,
    actorMembershipId: '00000000-0000-4000-8000-000000000001',
    createdAt: '2026-12-06T12:00:00.000Z',
});

describe('expense exact payment arithmetic', () => {
    it('subtracts active payment events using integer cents', () => {
        expect(
            outstandingExpenseAmount('150000000000000000000000000000.01', [
                recorded('one', '0.02'),
                recorded('two', '149999999999999999999999999999.99'),
            ]),
        ).toBe('0.00');
    });

    it('removes reversed payments and includes later corrected payments exactly once', () => {
        expect(
            outstandingExpenseAmount('100.00', [
                recorded('payment-a', '80.75'),
                {
                    id: 'reversal-a',
                    type: 'REVERSED',
                    reversesEventId: 'payment-a',
                    reason: 'Correction',
                    actorMembershipId: '00000000-0000-4000-8000-000000000001',
                    createdAt: '2026-12-06T12:01:00.000Z',
                },
                recorded('payment-b', '25.10'),
            ]),
        ).toBe('74.90');
    });
});
