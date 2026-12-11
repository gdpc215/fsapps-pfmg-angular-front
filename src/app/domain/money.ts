import { Currency } from './types';

export function toCents(value: number): number {
  return Math.round(value * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function toPen(cents: number, currency: Currency, usdRate: number | undefined): number {
  if (currency === 'PEN') return cents;
  if (!usdRate || usdRate <= 0) throw new Error('A USD exchange rate is required.');
  return Math.round(cents * usdRate);
}

export function formatMoney(cents: number, currency: Currency = 'PEN'): string {
  const body = (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${cents < 0 ? '−' : ''}${currency === 'PEN' ? 'S/' : '$'} ${body}`;
}
