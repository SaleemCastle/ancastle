/** Subtracts canonical sales quantities without converting them through floating point. */
export function subtractDeliveryQuantity(total: string, delivered: string) {
    const [totalWhole = '0', totalFraction = ''] = total.split('.');
    const [deliveredWhole = '0', deliveredFraction = ''] = delivered.split('.');
    const scale = Math.max(totalFraction.length, deliveredFraction.length);
    const left = `${totalWhole}${totalFraction.padEnd(scale, '0')}`.replace(/^0+/, '') || '0';
    const right =
        `${deliveredWhole}${deliveredFraction.padEnd(scale, '0')}`.replace(/^0+/, '') || '0';
    const digits: string[] = [];
    let borrow = 0;
    for (let index = 0; index < left.length; index += 1) {
        const leftDigit = Number(left[left.length - 1 - index]) - borrow;
        const rightDigit = Number(right[right.length - 1 - index] ?? '0');
        borrow = leftDigit < rightDigit ? 1 : 0;
        digits.push(String(leftDigit - rightDigit + borrow * 10));
    }
    const absolute = digits.reverse().join('').replace(/^0+/, '') || '0';
    const padded = absolute.padStart(scale + 1, '0');
    if (!scale) return padded;
    const fraction = padded.slice(-scale).replace(/0+$/, '');
    return `${padded.slice(0, -scale)}${fraction ? `.${fraction}` : ''}`;
}
