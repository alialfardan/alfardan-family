/** فتح صفحة الختمة داخل الموقع دون إعادة تحميل (App يستمع لـ popstate) */
export function openKhatmaPage(id: string): void {
  try {
    window.history.pushState({ khatma: id }, '', `/k/${id}`);
    window.dispatchEvent(new PopStateEvent('popstate', { state: { khatma: id } }));
  } catch {
    window.location.assign(`/k/${id}`);
  }
}

export function parseKhatmaPath(pathname: string): string | null {
  const m = pathname.match(/^\/k\/([a-z0-9]{6,20})\/?$/);
  return m ? m[1] : null;
}
