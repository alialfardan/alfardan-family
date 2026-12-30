/**
 * صور الآباء في الميداليات، من صور الشجرة نفسها. تُجهَّز على جهاز المستخدم وتبقى في ذاكرة الصفحة فقط:
 * لا تُرفع، ولا تُحفظ، ولا تدخل في رابط اللوحة.
 */
const SIDE = 480;
export type FaceMap = ReadonlyMap<string, HTMLImageElement>;

const open = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const i = new Image();
  // صورة من خدمة الصور: نسخة مستقلة عن ذاكرة المتصفح حتى يُسمح برسمها
  if (/^https?:/.test(src) && !src.startsWith(location.origin)) {
    i.crossOrigin = 'anonymous';
    src += (src.includes('?') ? '&' : '?') + 'c=1';
  }
  const late = setTimeout(() => no(Error('مهلة')), 15000);
  i.onload = () => { clearTimeout(late); ok(i); };
  i.onerror = () => { clearTimeout(late); no(Error('تعذّر فتح الصورة')); };
  i.src = src;
});

/** مربّع حول الوجه بحجم يكفي الطباعة، ومستقل عن مصدره */
export async function face(src: string): Promise<HTMLImageElement> {
  const i = await open(src), w = i.naturalWidth, h = i.naturalHeight, side = Math.min(w, h);
  const c = document.createElement('canvas');
  c.width = c.height = Math.min(SIDE, side);
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.fillStyle = 'white';
  g.fillRect(0, 0, c.width, c.width);
  // الصورة الطولية: الوجه في أعلاها غالباً
  g.drawImage(i, (w - side) / 2, (h - side) * 0.2, side, side, 0, 0, c.width, c.width);
  return open(c.toDataURL('image/jpeg', 0.9));
}
