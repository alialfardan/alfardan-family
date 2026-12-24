// مرجع ضعيف للصورة التي عرضها الموقع. لا نحتفظ بنسخة أو نمنع تحريرها.
const loaded = new Map<string, WeakRef<HTMLImageElement>>();
export function rememberAvatar(image: HTMLImageElement) {
  if (typeof WeakRef === 'undefined' || !image.naturalWidth || !image.src.startsWith('http')) return;
  if (loaded.size >= 512) loaded.delete(loaded.keys().next().value!);
  loaded.set(image.src, new WeakRef(image));
}
/** آخر الصور التي حمّلها القسم: تبقى في الذاكرة لتظهر في القوائم أيضاً دون تنزيل ثانٍ. */
const kept: HTMLImageElement[] = [];
const failed = new Set<string>();
/** يحمّل صورة واحدة بالرابط الذي يستعمله الموقع نفسه، فيأخذها المتصفح من ذاكرته إن وُجدت. */
export async function loadPortrait(url: string) {
  if (failed.has(url)) return undefined;
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  try {
    await image.decode();
  } catch {
    failed.add(url);
    return undefined;
  }
  rememberAvatar(image);
  kept.push(image);
  if (kept.length > 60) kept.shift();
  return image;
}
export function siteImage(url: string) {
  const image = loaded.get(url)?.deref();
  if (image?.complete && image.naturalWidth && image.src === url && image.currentSrc === url) return image;
  return undefined;
}
