import { makeDate } from './dates';
import { Account } from './types';

/** The `YYYYMMDD` folder a picked file sits in, as a date. */
export function folderDate(relativePath: string): string | undefined {
  const parts = relativePath.split('/');
  const m = (parts[parts.length - 2] ?? '').match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? makeDate(+m[1], +m[2], +m[3]) : undefined;
}

const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function accountForFile(fileName: string, accounts: Account[]): Account | undefined {
  const name = plain(fileName);
  return accounts
    .flatMap(account => account.fileNamePatterns.map(pattern => ({ account, pattern: plain(pattern.trim()) })))
    .filter(c => c.pattern && name.includes(c.pattern))
    .sort((a, b) => b.pattern.length - a.pattern.length)[0]?.account;
}
