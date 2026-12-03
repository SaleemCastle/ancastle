import type { CurrencyRules } from './payment-provider.contract.js';

const canonicalUnits = /^(?:0|[1-9][0-9]{0,33})$/;
const decimalAmount = /^(0|[1-9][0-9]{0,33})(?:\.([0-9]{1,32}))?$/;
export const currencyCodePattern = /^[A-Z]{3}$/;

function isCanonicalUnits(units: unknown): units is string {
  return typeof units === 'string' && canonicalUnits.test(units);
}

export function isPositiveMinorUnits(units: unknown): units is string {
  return isCanonicalUnits(units) && units !== '0';
}

function validateRules(rules: CurrencyRules): void {
  if (
    typeof rules.currency !== 'string' ||
    !currencyCodePattern.test(rules.currency) ||
    !Number.isInteger(rules.scale) ||
    rules.scale < 0 ||
    rules.scale > 32 ||
    !isCanonicalUnits(rules.minimumMinorUnits) ||
    !isPositiveMinorUnits(rules.maximumMinorUnits) ||
    BigInt(rules.minimumMinorUnits) > BigInt(rules.maximumMinorUnits)
  ) {
    throw new RangeError('Invalid provider currency rules');
  }
}

function checkLimits(units: string, rules: CurrencyRules): void {
  if (
    !isPositiveMinorUnits(units) ||
    BigInt(units) < BigInt(rules.minimumMinorUnits) ||
    BigInt(units) > BigInt(rules.maximumMinorUnits)
  ) {
    throw new RangeError('Amount is outside provider limits');
  }
}

export function toMinorUnits(amount: string, rules: CurrencyRules): string {
  validateRules(rules);
  const match = typeof amount === 'string' ? decimalAmount.exec(amount) : null;
  const fraction = match?.[2] ?? '';
  if (!match || fraction.length > rules.scale) {
    throw new RangeError('Invalid decimal amount or precision');
  }

  const units = BigInt(match[1] + fraction.padEnd(rules.scale, '0')).toString();
  checkLimits(units, rules);
  return units;
}

export function fromMinorUnits(units: string, rules: CurrencyRules): string {
  validateRules(rules);
  checkLimits(units, rules);
  if (rules.scale === 0) return units;

  const padded = units.padStart(rules.scale + 1, '0');
  return `${padded.slice(0, -rules.scale)}.${padded.slice(-rules.scale)}`;
}
