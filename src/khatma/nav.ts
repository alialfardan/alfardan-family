/** التنقل إلى صفحات الختمة داخل الموقع دون إعادة تحميل (App يستمع لـ popstate) */
function push(path: string, state: Record<string, unknown>): void {
  try {
    window.history.pushState(state, '', path);
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  } catch {
    window.location.assign(path);
  }
}

/** صفحة ختمة متوفى: /k/<id> (روابط واتساب السابقة كما هي) */
export function openKhatmaPage(id: string): void {
  push(`/k/${id}`, { khatma: id });
}

/** صفحة متابعة الختمات العامة: /k */
export function openKhatmaList(): void {
  push('/k', { khatmaList: true });
}

export function parseKhatmaPath(pathname: string): string | null {
  const m = pathname.match(/^\/k\/([a-z0-9]{6,20})\/?$/);
  return m ? m[1] : null;
}

export function isKhatmaListPath(pathname: string): boolean {
  return /^\/k\/?$/.test(pathname);
}
