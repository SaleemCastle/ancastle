import { describe, expect, it } from 'vitest';
import { subtractDeliveryQuantity } from './delivery-quantity';

describe('subtractDeliveryQuantity', () => {
    it.each([
        ['12', '9', '3'],
        ['1.250', '0.25', '1'],
        ['100000000000000.001', '99999999999999.999', '0.002'],
        ['0.003', '0.002', '0.001'],
        ['4.000', '4', '0'],
    ])('subtracts %s minus %s exactly', (total, delivered, expected) => {
        expect(subtractDeliveryQuantity(total, delivered)).toBe(expected);
    });
});
