/**
 * ملف PDF للطباعة: الرسم صورة عالية الدقة، والأسماء والعنوان نص متجه حقيقي بخط أميري المضمّن
 * (رخصة OFL)، فتبقى حادّة مهما كُبّرت، ويمكن البحث عنها داخل الملف.
 */
import { H, W, type Layout } from './layout';
import { paint, texts } from './paint';

export const PAPERS = { a2: [420, 594], a1: [594, 841] } as const;
export type Paper = keyof typeof PAPERS;

const rgb = (c: string) => c.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];

/** يرسم بأعلى دقة يقبلها الجهاز. متصفحات الهاتف ترفض اللوحات الضخمة فتعيدها فارغة. */
export async function paintLarge(l: Layout, scales: number[], options: Omit<Parameters<typeof paint>[2], 'scale'>) {
  for (const scale of scales) {
    const c = document.createElement('canvas');
    try {
      await paint(c, l, { ...options, scale });
      if (c.getContext('2d')!.getImageData(Math.round(20 * scale), Math.round(900 * scale), 1, 1).data[3] === 255) return c;
    } catch {
      /* الذاكرة لا تكفي لهذا المقاس: نجرّب الأصغر */
    }
    c.width = c.height = 1;
  }
  throw Error('ذاكرة الجهاز لا تكفي لإعداد الملف. جرّب من جهاز آخر.');
}

export async function posterPdf(l: Layout, paper: Paper, branch: string, qr: HTMLCanvasElement | null, alive: () => boolean) {
  const [w, h] = PAPERS[paper];
  const canvas = await paintLarge(l, paper === 'a1' && !/iP(hone|ad|od)/.test(navigator.userAgent) ? [2.6, 2, 1.5] : [2, 1.5, 1], { branch, qr, names: false });
  if (!alive()) return null;
  const [{ jsPDF }, font] = await Promise.all([
    import('jspdf'),
    fetch('/poster/amiri-bold.ttf').then((r) => {
      if (!r.ok) throw Error('تعذّر تحميل خط الطباعة.');
      return r.arrayBuffer();
    }),
  ]);
  if (!alive()) return null;
  const doc = new jsPDF({ format: [w, h], unit: 'mm', compress: true, putOnlyUsedFonts: true });
  let bin = '';
  const bytes = new Uint8Array(font);
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  doc.addFileToVFS('Amiri-Bold.ttf', btoa(bin));
  doc.addFont('Amiri-Bold.ttf', 'Amiri', 'normal');
  doc.setProperties({ title: 'شجرة عائلة الفردان', creator: 'alfardanfamily.com' });
  doc.setLanguage('ar');
  doc.addImage(canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, w, h);
  canvas.width = canvas.height = 1;
  doc.setFont('Amiri', 'normal');
  const kx = w / W;
  const ky = h / H;
  for (const t of texts(l, branch)) {
    doc.setFontSize((t.size * kx * 72) / 25.4);
    doc.setTextColor(...rgb(t.color));
    doc.text(t.text, t.x * kx, t.y * ky, { align: 'center' });
  }
  // نربط كل شكل مرسوم بحرفه الأصلي (ﺣ ← ح) ليجد البحث الاسم كما يُكتب.
  // المكتبة تقبل حرفاً واحداً لكل شكل، فتبقى «لا» المركّبة على رمزها القياسي وبرامج القراءة تفكّها.
  const map = (doc.getFont() as unknown as { metadata: { toUnicode: Record<string, number> } }).metadata.toUnicode;
  for (const glyph in map) {
    const letter = String.fromCharCode(map[glyph]).normalize('NFKC');
    if (letter.length === 1) map[glyph] = letter.charCodeAt(0);
  }
  return doc;
}
