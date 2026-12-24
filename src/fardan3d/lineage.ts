import type { FamilyTreeProcessed, ProcessedPerson } from '../types/family';

/** الأفراد المسموح عرضهم، من سجل الموقع نفسه (مراجع لا نسخ). */
export type Family = Map<string, ProcessedPerson>;

// لا نجتاز فرعاً مخفياً، ولا نستنتج أباً من تشابه الأسماء.
export function visibleFamily(registry: FamilyTreeProcessed, restricted: boolean) {
  const visible = new Map<string, ProcessedPerson>();
  const visit = (key: string) => {
    const p = registry.people.get(key);
    if (!p || p.deleted || visible.has(key) || (restricted && p.gender === 'f')) return;
    visible.set(key, p);
    for (const child of p.childrenKeys) {
      if (registry.people.get(child)?.parentKey === key) visit(child);
    }
  };
  visit(registry.rootKey);
  return visible;
}

/** «فلان بن فلان» أو «فلانة بنت فلان» حسب جنس كل فرد، من الأقرب إلى الأبعد. */
export function nasab(chain: ProcessedPerson[]) {
  return chain.map((p, i) => p.name + (i < chain.length - 1 ? (p.gender === 'f' ? ' بنت ' : ' بن ') : '')).join('');
}

export function lineage(people: Map<string, ProcessedPerson>, key: string) {
  const chain: ProcessedPerson[] = [];
  const seen = new Set<string>();
  let p = people.get(key);
  while (p && !seen.has(p.key)) {
    seen.add(p.key);
    chain.push(p);
    p = p.parentKey ? people.get(p.parentKey) : undefined;
  }
  return chain.reverse();
}
