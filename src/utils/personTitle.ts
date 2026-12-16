// اللقب (مثل «ملا» أو «الحاج») يُعرض قبل الاسم فقط إذا لم يكن الاسم يبدأ به أصلاً،
// حتى لا يتكرر: الاسم «ملا حسين» واللقب «ملا» يُعرضان «ملا حسين» لا «ملا ملا حسين».
// للعرض فقط: لا يغيّر أي بيانات.
const norm = (s: string) =>
  s
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .trim()
    .replace(/^ال/, '');

export function displayTitle(person: { title?: string | null; name?: string | null } | null | undefined): string {
  const title = (person?.title || '').trim();
  if (!title) return '';
  const name = (person?.name || '').trim();
  const firstWord = name.split(/\s+/)[0] || '';
  if (norm(firstWord) === norm(title) || norm(name).startsWith(norm(title) + ' ')) return '';
  return title;
}
