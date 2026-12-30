/**
 * إشارة المتصفح «التثبيت متاح» تصل مرة واحدة، وقد تصل قبل اكتمال الرئيسية.
 * تُلتقط هنا عند بدء الموقع وتُحفظ، فلا يضيع زر التثبيت عند التنقل بين الصفحات.
 */
export interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let state: { prompt: InstallPrompt | null; installed: boolean } = { prompt: null, installed: false };
const listeners = new Set<() => void>();
const set = (next: typeof state) => {
  state = next;
  listeners.forEach((f) => f());
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    set({ prompt: e as InstallPrompt, installed: false });
  });
  window.addEventListener('appinstalled', () => set({ prompt: null, installed: true }));
}

export const installState = () => state;
export const onInstallChange = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
/** المتصفح يقبل استعمال الإشارة مرة واحدة فقط */
export const clearInstallPrompt = () => set({ ...state, prompt: null });
