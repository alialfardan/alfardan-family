/** يجهّز بيانات منشور الذكرى من بطاقة الشخص في الشجرة. */
import type { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { formatLineageString, getGraveMapLink } from '../data/treeManager';
import { todayYMD, buildHijriLookahead, nextHijriAnniversary, anniversaryOrdinal, daysUntilLabel } from './hijri';
import type { MemorialInfo } from './memorialShare';

const directUrl = (u?: string | null) => (typeof u === 'string' && (/^https?:\/\//.test(u) || u.startsWith('/')) ? u : null);

export function buildMemorialInfo(person: ProcessedPerson, registry: FamilyTreeProcessed, hidePhoto = false): MemorialInfo {
  let anniversary: string | null = null;
  if (person.deathDate) {
    const a = nextHijriAnniversary(person.deathDate, buildHijriLookahead(todayYMD(), 60));
    if (a) anniversary = `${anniversaryOrdinal(a.years)} الهجرية — ${daysUntilLabel(a.daysUntil)}`;
  }
  return {
    key: person.key,
    fullName: formatLineageString(person.key, registry.people) || person.name,
    female: person.gender === 'f',
    deathDate: person.deathDate || null,
    deathYear: (person as any).deathYear ?? null,
    anniversary,
    burialPlace: (person as any).burialPlace || null,
    mapUrl: getGraveMapLink((person as any).graveMapUrl),
    photoUrl: hidePhoto ? null : directUrl(person.photo),
    graveUrl: directUrl(person.graveImageUrl)
  };
}
