/** يجهّز بيانات منشور الذكرى من بطاقة الشخص في الشجرة. */
import type { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { formatLineageString, getGraveMapLink } from '../data/treeManager';
import { todayYMD, nextGregorianAnniversary, anniversaryOrdinal, daysUntilLabel, formatGregorianAr, yearsSinceDeathAr } from './hijri';
import type { MemorialInfo } from './memorialShare';
import { getSilhouetteDataUri } from '../components/MemberAvatar';

// رابط مباشر، أو صورة مضمّنة في بيانات الشجرة (data:image)؛ كلاهما يمكن رسمه في البطاقة
const directUrl = (u?: string | null) => (typeof u === 'string' && (/^https?:\/\//.test(u) || u.startsWith('/') || u.startsWith('data:image/')) ? u : null);

export function buildMemorialInfo(person: ProcessedPerson, registry: FamilyTreeProcessed, hidePhoto = false): MemorialInfo {
  let anniversaryTitle: string | null = null;
  let anniversaryWhen: string | null = null;
  if (person.deathDate) {
    // الذكرى الميلادية القادمة (التاريخ الرسمي)، ورقمها
    const a = nextGregorianAnniversary(person.deathDate, todayYMD(), 366);
    if (a) {
      anniversaryTitle = `${anniversaryOrdinal(a.years)} لوفاة`;
      const on = formatGregorianAr(`${a.date.y}-${a.date.m}-${a.date.d}`);
      anniversaryWhen = `تحلّ ${daysUntilLabel(a.daysUntil)}، ${on}`;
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
    yearsSince: yearsSinceDeathAr(person.deathDate, (person as any).deathYear, person.gender === 'f'),
    anniversaryTitle,
    anniversaryWhen,
    shortName,
    burialPlace: (person as any).burialPlace || null,
    mapUrl: getGraveMapLink((person as any).graveMapUrl),
    // لا تظهر صورة شخصية للمرأة في البطاقة (كما في سجل الراحلين)
    photoUrl: hidePhoto || person.gender === 'f' ? null : directUrl(person.photo),
    // بلا صورة: الصورة الافتراضية للرجل أو المرأة (كما في بقية الموقع)
    defaultPhotoUrl: getSilhouetteDataUri(person.gender === 'f' ? 'f' : 'm'),
    graveUrl: directUrl(person.graveImageUrl)
  };
}
