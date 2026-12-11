import { Entry, Rule } from './types';

/** First matching rule by priority (lowest number first). */
export function categorize(description: string, rules: Rule[]): string | null {
  const text = description.toLowerCase();
  const matches = (rule: Rule): boolean => {
    const pattern = rule.text.toLowerCase();
    if (!pattern) return false;
    switch (rule.matchType) {
      case 'startsWith': return text.startsWith(pattern);
      case 'contains': return text.includes(pattern);
      case 'endsWith': return text.endsWith(pattern);
      case 'equals': return text === pattern;
    }
  };
  return [...rules].sort((a, b) => a.priority - b.priority).find(matches)?.categoryId ?? null;
}

/** Applies rules to uncategorized entries only. Returns the ones that changed. */
export function applyRules(entries: Entry[], rules: Rule[]): Entry[] {
  const changed: Entry[] = [];
  for (const entry of entries) {
    if (entry.categoryId || entry.source === 'interest' || entry.categorySource === 'manual') continue;
    const categoryId = categorize(entry.description, rules);
    if (categoryId) changed.push({ ...entry, categoryId, categorySource: 'rule' });
  }
  return changed;
}
