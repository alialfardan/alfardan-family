/** تحميل خامات اللوحة وخطها، وقياس الأسماء، والرسم على الشاشة وفي الملفات. كله على جهاز المستخدم. */
import { toCanvas, toSvg, type Op } from './ink';
import { H, TEXT, W, type Layout } from './layout';
import { GRADS, scene, trail, type Look } from './scene';

const FILES = { frame: '/poster/frame.webp', root: '/poster/root.webp', bark: '/poster/bark.webp', leaf: '/poster/leaf.webp', sprig: '/poster/sprig.webp', logo: '/heritage/logo-family-sm.webp' };
const FONT_FILE = '/poster/majlis.ttf';
const FACE = '"Majlis Poster", "Noto Naskh Arabic", serif';
export type Art = { images: Record<string, HTMLImageElement> };

let art: Promise<Art> | null = null;
export function loadArt(): Promise<Art> {
  art ??= (async () => {
    const font = new FontFace('Majlis Poster', `url(${FONT_FILE})`, { weight: '700' });
    const [list] = await Promise.all([
      Promise.all(Object.entries(FILES).map(async ([id, src]) => {
        const i = new Image();
        i.src = src;
        await i.decode();
        return [id, i] as const;
      })),
      font.load().then((f) => document.fonts.add(f)),
    ]);
    return { images: Object.fromEntries(list) };
  })();
  art.catch(() => { art = null; });
  return art;
}

let ruler: CanvasRenderingContext2D | null = null;
/** عرض النص بحجم TEXT. يُستدعى بعد تحميل الخط */
export function measure(text: string) {
  ruler ??= document.createElement('canvas').getContext('2d')!;
  ruler.font = `700 100px ${FACE}`;
  return (ruler.measureText(text).width * TEXT) / 100;
}

export async function drawOps(canvas: HTMLCanvasElement, ops: Op[], scale: number, skip?: (text: string) => boolean) {
  const { images } = await loadArt();
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const g = canvas.getContext('2d')!;
  g.scale(scale, scale);
  g.imageSmoothingQuality = 'high';
  toCanvas(g, ops, GRADS, images, FACE, skip);
}
export const compose = (l: Layout, look: Look) => scene(l, look, measure(look.title));

/** مسار نسب شخص حتى أصل اللوحة، ليُرسم وحده فوق لوحة معتّمة */
export function path(l: Layout, look: Look, person: number) {
  const ids = new Set<number>();
  for (let i = person; i >= 0; i = l.spots[i].father) ids.add(i);
  return trail(l, look, ids);
}

/** يرسم بأعلى دقة يقبلها الجهاز. متصفحات الهاتف ترفض اللوحات الضخمة فتعيدها فارغة. */
export async function drawLarge(l: Layout, look: Look, scales: number[], skip?: (text: string) => boolean) {
  const ops = compose(l, look);
  for (const scale of scales) {
    const c = document.createElement('canvas');
    try {
      await drawOps(c, ops, scale, skip);
      if (c.getContext('2d')!.getImageData(Math.round(c.width / 2), c.height - Math.round(90 * scale), 1, 1).data[3] === 255) return c;
    } catch {
      /* الذاكرة لا تكفي لهذا المقاس: نجرّب الأصغر */
    }
    c.width = c.height = 1;
  }
  throw Error('ذاكرة الجهاز لا تكفي لإعداد الملف. جرّب ملف SVG أو جهازاً آخر.');
}

export async function fetchFile(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw Error('تعذّر تحميل خامات اللوحة. تحقق من الاتصال ثم أعد المحاولة.');
  return new Uint8Array(await r.arrayBuffer());
}
export function base64(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin);
}
export const fontBytes = () => fetchFile(FONT_FILE);

/** ملف SVG مستقل: الأسماء نص، والخط والخامات بداخله */
export async function svgFile(l: Layout, look: Look) {
  const { images } = await loadArt();
  const ids = Object.keys(FILES) as (keyof typeof FILES)[];
  const [font, ...raw] = await Promise.all([fontBytes(), ...ids.map((id) => fetchFile(FILES[id]))]);
  const files = Object.fromEntries(ids.map((id, i) => [id, 'data:image/webp;base64,' + base64(raw[i])]));
  const size = Object.fromEntries(ids.map((id) => [id, [images[id].naturalWidth, images[id].naturalHeight] as [number, number]]));
  const text = toSvg(compose(l, look), GRADS, files, size, 'data:font/ttf;base64,' + base64(font), W, H, look.title);
  return new Blob([text], { type: 'image/svg+xml;charset=utf-8' });
}
