import { newId } from './ids';
import { isConstantOperationNumber } from './match';
import { Entry } from './types';

/**
 * Pairs movements between own accounts: same non-constant operation number, same date, opposite
 * signs. Returns the changed entries (both sides of each new pair).
 */
export function linkTransfers(candidates: Entry[], all: Entry[], transferCategoryId: string | null): Entry[] {
  const changed = new Map<string, Entry>();
  const taken = (e: Entry) => !!(changed.get(e.id) ?? e).transferGroupId;
  const usable = (e: Entry) =>
    e.status !== 'void' && !!e.operationNumber && !isConstantOperationNumber(e.operationNumber);

  for (const entry of candidates) {
    if (!usable(entry) || taken(entry)) continue;
    const peer = all.find(other =>
      usable(other) && !taken(other) && other.accountId !== entry.accountId &&
      other.operationNumber === entry.operationNumber && other.date === entry.date &&
      Math.sign(other.amount) === -Math.sign(entry.amount));
    if (!peer) continue;

    const transferGroupId = newId();
    for (const side of [entry, peer]) {
      const keep = side.categorySource === 'manual' || !transferCategoryId;
      changed.set(side.id, {
        ...side,
        transferGroupId,
        ...(keep ? {} : { categoryId: transferCategoryId, categorySource: 'transfer' as const }),
      });
    }
  }
  return [...changed.values()];
}
