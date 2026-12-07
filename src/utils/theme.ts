/**
 * الوضع الليلي: يتبع إعداد الجهاز تلقائياً، ويستطيع الزائر تغييره بالزر (يُحفظ اختياره).
 * يُطبَّق أيضاً قبل ظهور الصفحة عبر سكربت صغير في index.html حتى لا تومض بيضاء.
 */
export type ThemePref = 'light' | 'dark' | 'auto';
const KEY = 'alfardan-theme';
const LIGHT_BAR = '#064e3b';
const DARK_BAR = '#0b1813';

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

export function isDarkActive(pref: ThemePref = getThemePref()): boolean {
  return pref === 'dark' || (pref === 'auto' && systemPrefersDark());
}

export function applyTheme(pref: ThemePref = getThemePref()): boolean {
  const dark = isDarkActive(pref);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? DARK_BAR : LIGHT_BAR);
  return dark;
}

export function setThemePref(pref: ThemePref): boolean {
  try {
    if (pref === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* التخزين غير متاح */
  }
  return applyTheme(pref);
}

/** يتابع تغيّر إعداد الجهاز ما دام الاختيار «تلقائي». */
export function watchSystemTheme(onChange: (dark: boolean) => void): () => void {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  if (!mq) return () => {};
  const handler = () => {
    if (getThemePref() === 'auto') onChange(applyTheme('auto'));
  };
  mq.addEventListener?.('change', handler);
  return () => mq.removeEventListener?.('change', handler);
}
