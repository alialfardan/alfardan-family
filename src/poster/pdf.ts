/**
 * ملف PDF للطباعة: الرسم صورة عالية الدقة، والأسماء والعنوان نص متجه حقيقي بخط اللوحة
 * المضمّن (رخصة OFL)، فتبقى حادّة مهما كُبّرت، ويمكن البحث عنها داخل الملف.
 */
import { base64, compose, drawLarge, fontBytes, measure } from './art';
import { words } from './ink';
import { H, PAPERS, TEXT, W, type Layout, type Paper } from './layout';
import type { Look } from './scene';

/** نص عربي خالص يقبله الخط المضمّن. ما سواه يبقى مرسوماً في الصورة. */
const vector = (t: string) => /^[\u0621-\u064a ]+$/.test(t);
const phone = () => /iP(hone|ad|od)|Android/.test(navigator.userAgent);

export async function posterPdf(l: Layout, look: Look, paper: Paper, alive: () => boolean) {
  const [w, h] = PAPERS[paper];
  const canvas = await drawLarge(l, look, phone() ? [2.6, 2, 1.5, 1] : paper === 'a2' ? [3.6, 3, 2, 1.5] : [4.6, 3.6, 2.6, 2, 1.5], vector);
  if (!alive()) return null;
  const [{ jsPDF }, font] = await Promise.all([import('jspdf'), fontBytes()]);
  if (!alive()) return null;
  const doc = new jsPDF({ format: [w, h], unit: 'mm', compress: true, putOnlyUsedFonts: true });
  doc.addFileToVFS('Majlis.ttf', base64(font));
  doc.addFont('Majlis.ttf', 'Majlis', 'normal');
  doc.setProperties({ title: look.title, creator: 'alfardanfamily.com' });
  doc.setLanguage('ar');
  doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
  canvas.width = canvas.height = 1;
  doc.setFont('Majlis', 'normal');
  const kx = w / W, ky = h / H;
  for (const t of words(compose(l, look))) {
    if (!vector(t.text)) continue;
    const half = (measure(t.text) * t.size) / TEXT / 2;
    const color = t.fill[0] === '@' ? [15, 60, 45] : t.fill.match(/\d+/g)!.map(Number);
    doc.setFontSize((t.size * kx * 72) / 25.4);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(t.text, (t.x - Math.cos(t.angle) * half) * kx, (t.y - Math.sin(t.angle) * half) * ky, { angle: (-t.angle * 180) / Math.PI });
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
