/** نصوص مشاركة الختمة الجماعية (ملف صغير حتى لا يُحمَّل عارض الختمة مع سجل الراحلين) */
import { SITE_ORIGIN } from '../utils/personLink';
import { TOTAL_PAGES } from './quranData';
import { donePages, readAyahs } from './segments';
import { AYAH_TOTAL } from './quranAyat';
import type { Khatma } from './khatmaService';

/** الرابط العام الوحيد لكل المشاركات (V3) */
export const COLLECTIVE_URL = `${SITE_ORIGIN}/k`;

/** للتوافق: كل الروابط تؤدي إلى الختمة الجماعية */
export function buildKhatmaUrl(_id?: string): string {
  return COLLECTIVE_URL;
}

/** نسبة الإنجاز الدقيقة بالآيات (لا تبلغ 100% إلا بقراءة المصحف كله) */
export function khatmaPercent(sg: string): number {
  const a = readAyahs(sg);
  if (a >= AYAH_TOTAL) return 100;
  return Math.min(99, Math.floor((a / AYAH_TOTAL) * 100));
}

export const COLLECTIVE_TITLE = 'الختمة القرآنية الجماعية';
export const COLLECTIVE_DEDICATION = 'إهداءً لأرواح جميع موتى المؤمنين والمؤمنات.';
export const COLLECTIVE_INVITE = 'ندعوكم للمشاركة في الختمة القرآنية الجماعية، سائلين الله أن يتقبل منا ومنكم صالح الأعمال، وأن يرحم موتانا وموتاكم.';
export const COLLECTIVE_CALL = 'شاركوا معنا بقراءة جزء أو سورة أو صفحة من القرآن الكريم.';

/**
 * الاسم المختصر للمشاركة: أول ثلاثة أسماء ثم لقب العائلة، بلا «بن/بنت».
 * «محمد بن جعفر بن عبد الرؤوف بن إبراهيم …» ← «محمد جعفر عبد الرؤوف الفردان» (الأسماء المركّبة تبقى كاملة).
 */
export function shortFamilyName(full: string): string {
  const parts = String(full || '')
    .trim()
    .split(/\s+(?:بن|بنت|ابن)\s+/)
    .map((x) => x.trim())
    .filter((x) => x && !/^(?:ال)?فردان$/.test(x)); // «فردان» في آخر النسب هو اللقب نفسه
  if (!parts.length) return '';
  const names = parts.slice(0, 3).map((x) => x.replace(/\s+(?:ال)?فردان$/, '').trim()).filter(Boolean);
  return `${names.join(' ')} الفردان`;
}

/** «إهداءً لروح فقيدنا العزيز … وأرواح جميع موتى المؤمنين والمؤمنات.» (بالاسم المختصر) */
export function dedicationLine(name: string, female: boolean): string {
  return `إهداءً لروح ${female ? 'فقيدتنا العزيزة' : 'فقيدنا العزيز'} ${shortFamilyName(name)} وأرواح جميع موتى المؤمنين والمؤمنات.`;
}

/** سطر الإنجاز في المشاركة: يوضّح أنه للختمة الجماعية الحالية */
export function collectiveProgressLine(k: Pick<Khatma, 'sg' | 'status' | 'round'> | null): string | null {
  if (!k) return null;
  if (k.status === 'done') return `اكتملت الختمة الجماعية رقم ${k.round} بحمد الله.`;
  const pages = donePages(k.sg);
  return pages ? `إنجاز الختمة الجماعية الحالية (رقم ${k.round}): ${khatmaPercent(k.sg)}% — قُرئ ${pages} من ${TOTAL_PAGES} صفحة.` : null;
}

/** نص المشاركة: عام، أو إهداءً لروح متوفى معيّن (من بطاقته). الرابط دائماً /k */
export function buildCollectiveShareText(k: Pick<Khatma, 'sg' | 'status' | 'round'> | null, dedicatee?: { name: string; female: boolean } | null): string {
  const lines = [`📖 *${COLLECTIVE_TITLE}*`, ''];
  lines.push(dedicatee ? dedicationLine(dedicatee.name, dedicatee.female) : COLLECTIVE_DEDICATION);
  lines.push(COLLECTIVE_INVITE);
  lines.push(COLLECTIVE_CALL);
  const prog = collectiveProgressLine(k);
  if (prog) lines.push('', prog);
  lines.push('', COLLECTIVE_URL);
  return lines.join('\n');
}

/** للتوافق مع النداءات السابقة: نص المشاركة يدعو للختمة الجماعية إهداءً لصاحب الاسم */
export function buildKhatmaShareText(k: Pick<Khatma, 'name' | 'female' | 'sg' | 'status' | 'id' | 'round'>): string {
  return buildCollectiveShareText(k, k.name ? { name: k.name, female: k.female } : null);
}
