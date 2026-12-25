/**
 * منشور ذكرى الوفاة للمشاركة في واتساب:
 *  1) سورة الفاتحة  2) الاسم الكامل بالنسب  3) تاريخ الوفاة بالميلادي ثم الهجري
 *  4) بطاقة مصوّرة فيها صورة المرحوم وصورة قبره، ورابط موقع القبر  5) رابط مباشر إلى سجل الراحلين
 */
import { SITE_ORIGIN } from './personLink';
import { formatGregorianAr, formatHijriAr } from './hijri';

export const FATIHA = [
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
  'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ',
  'الرَّحْمَٰنِ الرَّحِيمِ',
  'مَالِكِ يَوْمِ الدِّينِ',
  'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ',
  'اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ',
  'صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ'
];

/** رابط مباشر يفتح سجل الراحلين على بطاقة الشخص */
export function buildGraveUrl(key: string): string {
  return `${SITE_ORIGIN}/r/${encodeURIComponent(key)}`;
}

/** يستخرج مفتاح الشخص من مسار مثل /r/o70 */
export function parseGravePath(pathname: string): string | null {
  const m = pathname.match(/^\/r\/([^/?#]+)\/?$/);
  if (!m) return null;
  try {
    const key = decodeURIComponent(m[1]).trim();
    return key && key.length <= 200 ? key : null;
  } catch {
    return null;
  }
}

export interface MemorialInfo {
  key: string;
  fullName: string; // الاسم بالنسب كاملاً
  female: boolean;
  deathDate?: string | null;
  deathYear?: number | null;
  yearsSince?: string | null; // مثل «53 سنة على وفاته» (للبطاقة والنص)
  anniversaryTitle?: string | null; // مثل «الذكرى الأولى لوفاة»
  anniversaryWhen?: string | null; // مثل «تحلّ غداً، 26 ديسمبر 2026»
  shortName?: string | null; // مثل «محمد بن جعفر الفردان»
  burialPlace?: string | null;
  mapUrl?: string | null;
  photoUrl?: string | null;
  defaultPhotoUrl?: string | null; // الصورة الافتراضية حين لا توجد صورة
  graveUrl?: string | null;
}

export function memorialDates(info: MemorialInfo): { hijri: string | null; gregorian: string | null } {
  const iso = info.deathDate || null;
  return {
    hijri: formatHijriAr(iso),
    gregorian: formatGregorianAr(iso) || (info.deathYear ? `${info.deathYear}م` : null)
  };
}

/** «توفي 26 ديسمبر 1973 (الموافق 1 ذو الحجة 1393 هـ)»: الميلادي هو الرسمي */
function deathLine(info: MemorialInfo): string | null {
  const { hijri, gregorian } = memorialDates(info);
  if (!gregorian) return null;
  return `${info.female ? 'توفيت' : 'توفي'} ${hijri ? `${gregorian} (الموافق ${hijri})` : `سنة ${gregorian}`}`;
}

/** إشعار العائلة بموعد الذكرى (عنوان ونص قصيران لشاشة الهاتف، بالتاريخ الميلادي وحده) */
export function buildMemorialPush(info: MemorialInfo): { title: string; body: string } {
  const { hijri, gregorian } = memorialDates(info);
  const title = `🕯️ ${info.anniversaryTitle || 'ذكرى وفاة'} ${info.female ? 'المرحومة' : 'المرحوم'} ${info.shortName || info.fullName}`.slice(0, 120);
  const parts = [
    info.anniversaryWhen,
    gregorian && `${info.female ? 'توفيت' : 'توفي'} ${hijri ? '' : 'سنة '}${gregorian}`,
    `رحم الله من قرأ سورة الفاتحة وأهدى ثوابها إلى ${info.female ? 'روحها' : 'روحه'}`
  ];
  return { title, body: `${parts.filter(Boolean).join('. ')}.` };
}

/**
 * نص الرسالة المختصر (البطاقة المصوّرة تحمل الاسم والتاريخين والصورتين):
 * رقم الذكرى، وعدد السنوات على الوفاة، وموقع القبر، ورابط سجل الراحلين، ودعاء الختام.
 */
export function buildMemorialText(info: MemorialInfo): string {
  const honor = info.female ? 'المرحومة' : 'المرحوم';
  const lines: string[] = [];
  const title = info.anniversaryTitle || 'ذكرى وفاة';
  lines.push(`🕯️ *${title} ${honor} ${info.shortName || info.fullName}*`);
  if (info.anniversaryWhen) lines.push(info.anniversaryWhen);
  const died = deathLine(info);
  if (died) lines.push(`🗓️ ${died}`);
  if (info.yearsSince) lines.push(`⏳ ${info.yearsSince}`);
  lines.push('');
  if (info.mapUrl) lines.push(`📍 موقع القبر: ${info.mapUrl}`, ""); // سطر فارغ يفصل الرابطين
  lines.push(`🌿 سجل الراحلين: ${buildGraveUrl(info.key)}`);
  lines.push('');
  lines.push(`رحم الله من قرأ سورة الفاتحة وأهدى ثوابها إلى ${info.female ? 'روح المتوفاة' : 'روح المتوفى'}.`);
  return lines.join('\n');
}

// ===== البطاقة المصوّرة =====
function loadImage(src?: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:/.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
      // نسخة مستقلة عن ذاكرة المتصفح (المحفوظة بلا إذن CORS) حتى يمكن رسمها في البطاقة
      src = `${src}${src.includes('?') ? '&' : '?'}c=1`;
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    setTimeout(() => resolve(null), 12000);
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** نصوص بديلة لاستعمال البطاقة نفسها في غير الذكرى (مثل ختمة القرآن) */
export interface MemorialCardText {
  title?: string; // بدل «ذكرى وفاة»
  subtitle?: string | null; // بدل سطر عدد السنوات
  closing?: string; // بدل «الفاتحة إلى روحه الطاهرة»
}

/** يرسم بطاقة الذكرى (1080×1350) ويعيدها صورة PNG. */
export async function renderMemorialCard(info: MemorialInfo, custom: MemorialCardText = {}): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  try {
    // تحميل خطوط البطاقة بحروفها العربية قبل الرسم (وإلا يُرسم بخط بديل)
    const fonts = (document as any).fonts;
    const sample = `ذكرى وفاة الفاتحة إلى روحه الفردان ١٢٣ 123 ${custom.title || ''} ${custom.subtitle || info.yearsSince || ''} ${custom.closing || ''}`;
    await Promise.all(
      ['700 58px Amiri', '700 44px Alexandria', '600 34px Alexandria', '600 36px Alexandria', '500 28px "Readex Pro"', '600 30px "Readex Pro"', '700 34px "Readex Pro"'].map((f) =>
        fonts?.load(f, sample).catch(() => null)
      )
    );
    await fonts?.ready;
  } catch {
    /* تجاهل */
  }
  const [loadedPhoto, grave, logo] = await Promise.all([loadImage(info.photoUrl), loadImage(info.graveUrl), loadImage('/heritage/logo-family.webp')]);
  const photo = loadedPhoto || (await loadImage(info.defaultPhotoUrl));

  // الخلفية: أخضر زمردي داكن متدرج + نقاط خفيفة
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#064e3b');
  bg.addColorStop(0.55, '#065f46');
  bg.addColorStop(1, '#0f172a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 20; y < H; y += 36) for (let x = 20; x < W; x += 36) ctx.fillRect(x, y, 3, 3);

  // إطار ذهبي
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 6;
  roundRect(ctx, 30, 30, W - 60, H - 60, 48);
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';

  // الشعار والعنوان
  // الشعار المعتمد (الشجرة بالطوق الذهبي) على قرص فاتح حتى يظهر كما في الموقع
  if (logo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, 128, 60, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fill();
    ctx.restore();
    ctx.drawImage(logo, W / 2 - 78, 50, 156, 156);
  }
  ctx.fillStyle = '#fcd34d';
  ctx.font = '700 58px Amiri, "Noto Naskh Arabic", serif';
  ctx.fillText(custom.title || 'ذكرى وفاة', W / 2, 270);
  const sub = custom.subtitle !== undefined ? custom.subtitle : info.yearsSince;
  if (sub) {
    ctx.fillStyle = '#d1fae5';
    ctx.font = '600 36px Alexandria, "Readex Pro", sans-serif';
    ctx.fillText(sub, W / 2, 326);
  }

  // الصورتان: المرحوم (يمين) والقبر (يسار)
  const boxW = 400;
  const boxH = 430;
  const top = 360;
  const gap = 40;
  const rightX = W / 2 + gap / 2;
  const leftX = W / 2 - gap / 2 - boxW;
  const drawBox = (img: HTMLImageElement | null, x: number, label: string) => {
    ctx.save();
    roundRect(ctx, x, top, boxW, boxH, 36);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.clip();
    if (img) drawCover(ctx, img, x, top, boxW, boxH);
    else {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = '600 30px "Readex Pro", sans-serif';
      ctx.fillText('لا توجد صورة', x + boxW / 2, top + boxH / 2);
    }
    ctx.restore();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    roundRect(ctx, x, top, boxW, boxH, 36);
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.font = '600 28px "Readex Pro", sans-serif';
    ctx.fillText(label, x + boxW / 2, top + boxH + 42);
  };
  drawBox(photo, rightX, info.female ? 'المرحومة' : 'المرحوم');
  drawBox(grave, leftX, 'القبر');

  // الاسم الكامل
  let y = top + boxH + 118;
  ctx.fillStyle = '#ffffff';
  // الاسم في سطر واحد ما أمكن: يصغر الخط قليلاً للأسماء الطويلة
  let nameSize = 44;
  ctx.font = `700 ${nameSize}px Alexandria, "Readex Pro", sans-serif`;
  while (nameSize > 34 && ctx.measureText(info.fullName).width > W - 160) {
    nameSize -= 2;
    ctx.font = `700 ${nameSize}px Alexandria, "Readex Pro", sans-serif`;
  }
  for (const line of wrapLines(ctx, info.fullName, W - 160).slice(0, 3)) {
    ctx.fillText(line, W / 2, y);
    y += Math.round(nameSize * 1.32);
  }

  // التاريخان: الميلادي (الرسمي) أولاً، ثم الهجري الموافق
  const { hijri, gregorian } = memorialDates(info);
  y += 8;
  ctx.font = '600 34px "Readex Pro", sans-serif';
  ctx.fillStyle = '#fcd34d';
  if (gregorian) {
    ctx.fillText(`${info.female ? 'توفيت' : 'توفي'} ${hijri ? '' : 'سنة '}${gregorian}`, W / 2, y);
    y += 48;
  }
  if (hijri) {
    ctx.fillStyle = '#d1fae5';
    ctx.font = '600 30px "Readex Pro", sans-serif';
    ctx.fillText(`الموافق ${hijri}`, W / 2, y);
    y += 48;
  }
  if (info.burialPlace) {
    ctx.fillStyle = '#a7f3d0';
    ctx.font = '500 28px "Readex Pro", sans-serif';
    ctx.fillText(`🕌 ${info.burialPlace}`, W / 2, y);
    y += 44;
  }

  // الفاتحة
  ctx.fillStyle = '#fef3c7';
  ctx.font = '700 40px Amiri, "Noto Naskh Arabic", serif';
  ctx.fillText(custom.closing || `الفاتحة إلى ${info.female ? 'روحها' : 'روحه'} الطاهرة`, W / 2, Math.min(Math.max(y + 24, H - 205), H - 175));

  // أسفل البطاقة: دعوة لزيارة الموقع الرسمي
  ctx.strokeStyle = 'rgba(251,191,36,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 220, H - 148);
  ctx.lineTo(W / 2 + 220, H - 148);
  ctx.stroke();
  ctx.fillStyle = '#ecfdf5';
  ctx.font = '600 30px "Readex Pro", sans-serif';
  ctx.fillText('لمعرفة المزيد .. زوروا موقع الفردان الرسمي', W / 2, H - 105);
  ctx.fillStyle = '#fcd34d';
  ctx.font = '700 34px "Readex Pro", sans-serif';
  ctx.direction = 'ltr';
  ctx.fillText('alfardanfamily.com', W / 2, H - 60);

  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null); // صورة من مصدر آخر بلا إذن: نشارك النص وحده
    }
  });
}

/** المشاركة: من الجوال صورة + نص عبر قائمة المشاركة؛ وإلا يفتح واتساب بالنص. */
export async function shareMemorial(info: MemorialInfo, card: Blob | null, textOverride?: string, fileName?: string): Promise<'shared' | 'whatsapp' | 'cancelled'> {
  const text = (textOverride ?? '').trim() || buildMemorialText(info);
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (card && nav.share && nav.canShare) {
    const file = new File([card], fileName || `ذكرى-${info.key}.png`, { type: 'image/png' });
    const data: ShareData = { files: [file], text };
    if (nav.canShare(data)) {
      try {
        await nav.share(data);
        return 'shared';
      } catch (e: any) {
        if (e?.name === 'AbortError') return 'cancelled';
      }
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  return 'whatsapp';
}
