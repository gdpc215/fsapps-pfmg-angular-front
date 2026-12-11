import { Account } from './types';

const position = (account: Account) => account.order ?? Number.MAX_SAFE_INTEGER;

/** The user's order; accounts never placed come last, by name. */
export function compareAccounts(a: Account, b: Account): number {
  return position(a) - position(b) || a.name.localeCompare(b.name);
}

/** A card with a credit line is entered as the available line; the debt is the rest. */
export function usesAvailableLine(account: Account): boolean {
  return account.kind === 'card' && account.creditLimit !== undefined;
}

/** What you owe, in cents, from the figure typed for a card: the available line, or the debt itself. */
export function owedFor(account: Account, typedCents: number): number {
  return usesAvailableLine(account) ? account.creditLimit! - typedCents : typedCents;
}
