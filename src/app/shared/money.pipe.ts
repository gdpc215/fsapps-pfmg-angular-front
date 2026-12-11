import { Pipe, PipeTransform } from '@angular/core';
import { formatMoney } from '../domain/money';
import { Currency } from '../domain/types';

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(cents: number | null | undefined, currency: Currency = 'PEN'): string {
    return cents === null || cents === undefined ? '—' : formatMoney(cents, currency);
  }
}
