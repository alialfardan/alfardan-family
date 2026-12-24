// مرجع ضعيف للصورة التي عرضها الموقع. لا نحتفظ بنسخة أو نمنع تحريرها.
const loaded = new Map<string, WeakRef<HTMLImageElement>>();
export function rememberAvatar(image: HTMLImageElement) {
  if (typeof WeakRef === 'undefined' || !image.naturalWidth || !image.src.startsWith('http')) return;
  if (loaded.size >= 512) loaded.delete(loaded.keys().next().value!);
  loaded.set(image.src, new WeakRef(image));
}
export function siteImage(url: string) {
  const image = loaded.get(url)?.deref();
  if (image?.complete && image.naturalWidth && image.src === url && image.currentSrc === url) return image;
  return undefined;
}
