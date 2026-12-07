/**
 * قائمة الصور الثابتة (dist/photos/manifest.json) التي تُبنى أثناء النشر من Firestore.
 * الزائر يأخذ الصور من هذه الملفات بلا قراءات، ولا يسأل Firestore إلا عن الأحدث منها.
 */
export interface PhotoManifest {
  generatedAt: string;
  since: { avatars: number; graves: number };
  avatars: Record<string, string>; // key -> 'a/key.jpg?v=..'
  graves: Record<string, { f: string; v: number }>;
}

let pending: Promise<PhotoManifest | null> | null = null;

export function loadPhotoManifest(): Promise<PhotoManifest | null> {
  if (!pending) {
    pending = (async () => {
      try {
        if (typeof fetch !== 'function') return null;
        const r = await fetch('/photos/manifest.json', { cache: 'no-cache' });
        if (!r.ok) return null;
        const m = (await r.json()) as PhotoManifest;
        if (!m || typeof m !== 'object' || !m.since || !m.avatars || !m.graves) return null;
        return m;
      } catch {
        return null;
      }
    })();
  }
  return pending;
}

export const photoUrl = (f: string) => `/photos/${f}`;
