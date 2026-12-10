/** يجهّز بيانات منشور الذكرى من بطاقة الشخص في الشجرة. */
import type { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { formatLineageString, getGraveMapLink } from '../data/treeManager';
import { todayYMD, buildHijriLookahead, nextHijriAnniversary, anniversaryOrdinal, daysUntilLabel } from './hijri';
import type { MemorialInfo } from './memorialShare';
import { getSilhouetteDataUri } from '../components/MemberAvatar';

const directUrl = (u?: string | null) => (typeof u === 'string' && (/^https?:\/\//.test(u) || u.startsWith('/')) ? u : null);

export function buildMemorialInfo(person: ProcessedPerson, registry: FamilyTreeProcessed, hidePhoto = false): MemorialInfo {
  let anniversary: string | null = null;
  let anniversaryTitle: string | null = null;
  let anniversaryWhen: string | null = null;
  if (person.deathDate) {
    // الذكرى الهجرية القادمة (خلال سنة)، ورقمها
    const a = nextHijriAnniversary(person.deathDate, buildHijriLookahead(todayYMD(), 360));
    if (a) {
      const ord = anniversaryOrdinal(a.years).replace(/^الذكرى /, '');
      anniversaryTitle = /^\d/.test(ord) ? `الذكرى الهجرية ${ord} لوفاة` : `الذكرى الهجرية ${ord} لوفاة`;
      anniversaryWhen = a.daysUntil === 0 ? 'تحلّ اليوم' : `تحلّ ${daysUntilLabel(a.daysUntil)}`;
      if (a.daysUntil <= 60) anniversary = `${anniversaryOrdinal(a.years)} الهجرية — ${daysUntilLabel(a.daysUntil)}`;
    }
  }
  // الاسم المختصر: الاسم + اسم الأب + الفردان
  const father = person.parentKey ? registry.people.get(person.parentKey) : undefined;
  const shortName = `${person.name}${father ? ` ${person.gender === 'f' ? 'بنت' : 'بن'} ${father.name}` : ''} الفردان`;
  return {
    key: person.key,
    fullName: formatLineageString(person.key, registry.people) || person.name,
    female: person.gender === 'f',
    deathDate: person.deathDate || null,
    deathYear: (person as any).deathYear ?? null,
    anniversary,
    anniversaryTitle,
    anniversaryWhen,
    shortName,
    burialPlace: (person as any).burialPlace || null,
    mapUrl: getGraveMapLink((person as any).graveMapUrl),
    photoUrl: hidePhoto ? null : directUrl(person.photo),
    // بلا صورة: الصورة الافتراضية للرجل أو المرأة (كما في بقية الموقع)
    defaultPhotoUrl: getSilhouetteDataUri(person.gender === 'f' ? 'f' : 'm'),
    graveUrl: directUrl(person.graveImageUrl)
  };
}
