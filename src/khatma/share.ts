/** نص مشاركة الختمة في واتساب (ملف صغير حتى لا يُحمَّل عارض الختمة مع سجل الراحلين) */
import { SITE_ORIGIN } from '../utils/personLink';
import { TOTAL_PAGES } from './quranData';
import { donePages, readAyahs } from './segments';
import { AYAH_TOTAL } from './quranAyat';
import type { Khatma } from './khatmaService';

export function buildKhatmaUrl(id: string): string {
  return `${SITE_ORIGIN}/k/${id}`;
}

/** نسبة الإنجاز الدقيقة بالآيات (لا تبلغ 100% إلا بقراءة المصحف كله) */
export function khatmaPercent(sg: string): number {
  const a = readAyahs(sg);
  if (a >= AYAH_TOTAL) return 100;
  return Math.min(99, Math.floor((a / AYAH_TOTAL) * 100));
}

export function buildKhatmaShareText(k: Pick<Khatma, 'name' | 'female' | 'sg' | 'status' | 'id' | 'round'>): string {
  const pages = donePages(k.sg);
  const lines = [`📖 *ختمة القرآن الكريم*`, `لروح ${k.female ? 'المرحومة' : 'المرحوم'} *${k.name}*`, ''];
  if (k.status === 'done') lines.push(`✅ اكتملت الختمة${k.round > 1 ? ` رقم ${k.round}` : ''} بحمد الله، جزاكم الله خيراً.`);
  else {
    lines.push(k.sg.includes('1') ? `قُرئ ${pages} من ${TOTAL_PAGES} صفحة (${khatmaPercent(k.sg)}%)` : `بدأت الختمة، وصفحاتها الـ${TOTAL_PAGES} كلها متاحة.`);
    lines.push('اختر جزءاً أو سورة أو صفحات، واقرأها من المصحف داخل الصفحة:');
  }
  lines.push(buildKhatmaUrl(k.id));
  return lines.join('\n');
}
