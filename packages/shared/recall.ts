import type { WorkFact, WorkItem } from './work-items';

export interface RecallItem {
  item: WorkItem
  facts: WorkFact[]
}

// Only use the last active date already approved by the workday reader.
// Today's and pinned items have their own entries and actions on the board.
export function recallItems(items: WorkItem[], date: string, today: string): RecallItem[] {
  if (date >= today)
    return [];
  const previous: RecallItem[] = [];
  for (const item of items) {
    if (item.pinned || item.finished || item.incomplete || item.facts.some(f => f.date === today))
      continue;
    const facts = item.facts.filter(f => f.date === date);
    if (facts.length)
      previous.push({ item, facts });
  }
  return previous.sort((a, b) => b.facts[0].time.localeCompare(a.facts[0].time));
}

export function workSearchTerms(query: string) {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

export function matchesWorkFact(item: WorkItem, fact: WorkFact, terms: string[], origin: string) {
  const text = [item.title, origin, fact.hash, fact.time, fact.text].join(' ').toLowerCase();
  return terms.every(term => text.includes(term));
}

export function findRecall(entries: RecallItem[], query: string, origin: (fact: WorkFact) => string) {
  const terms = workSearchTerms(query);
  if (!terms.length)
    return entries;
  return entries.flatMap(({ item, facts }) => {
    const matches = facts.filter(fact => matchesWorkFact(item, fact, terms, origin(fact)));
    return matches.length ? [{ item, facts: matches }] : [];
  });
}
