/** نص مشاركة الختمة في واتساب (ملف صغير حتى لا يُحمَّل عارض الختمة مع سجل الراحلين) */
import { SITE_ORIGIN } from '../utils/personLink';
import { TOTAL_PAGES } from './quranData';
import type { Khatma } from './khatmaService';

export function buildKhatmaUrl(id: string): string {
  return `${SITE_ORIGIN}/k/${id}`;
}

export function buildKhatmaShareText(k: Pick<Khatma, 'name' | 'female' | 'rd' | 'status' | 'id' | 'round'>): string {
  const read = (k.rd.match(/1/g) || []).length;
  const pct = Math.round((read / TOTAL_PAGES) * 100);
  const lines = [`📖 *ختمة القرآن الكريم*`, `لروح ${k.female ? 'المرحومة' : 'المرحوم'} *${k.name}*`, ''];
  if (k.status === 'done') lines.push(`✅ اكتملت الختمة${k.round > 1 ? ` رقم ${k.round}` : ''} بحمد الله، جزاكم الله خيراً.`);
  else {
    lines.push(read ? `قُرئ ${read} من ${TOTAL_PAGES} صفحة (${pct}%)` : `بدأت الختمة، وصفحاتها الـ${TOTAL_PAGES} كلها متاحة.`);
    lines.push('اختر جزءاً أو سورة أو صفحات، واقرأها من المصحف داخل الصفحة:');
  }
  lines.push(buildKhatmaUrl(k.id));
  return lines.join('\n');
}

