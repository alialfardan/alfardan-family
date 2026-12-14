// مولّد الأصول الزخرفية لهوية Alfardan Heritage UI V3 (زخارف فقط، لا تمسّ أي عنصر تفاعلي).
// يُنتج في public/heritage/: أغصاناً ذهبية للزاويتين (نهاري/ليلي)، وملمساً تراثياً ناعماً، وموجة ذهبية سفلية.
// التشغيل: node scripts/gen-heritage-ornaments.mjs   (حتمي: نفس الناتج في كل مرة)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/heritage');
fs.mkdirSync(OUT, { recursive: true });

// مولّد أرقام شبه عشوائية حتمي
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const f = (n) => Math.round(n * 10) / 10;

// نقطة ومماس على منحنى بيزييه تكعيبي
function bez(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
  const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
  const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]);
  const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]);
  return { x, y, a: (Math.atan2(dy, dx) * 180) / Math.PI };
}

// ورقة رمحية (زيتون/غار) على المحور السيني بطول L وعرض W، مع عِرق أوسط
function leaf(L, W, bend) {
  return `M0 0C${f(L * 0.25)} ${f(-W * 1.05 + bend)} ${f(L * 0.7)} ${f(-W * 0.9 + bend)} ${f(L)} ${f(bend)}C${f(L * 0.72)} ${f(W * 0.8 + bend)} ${f(L * 0.28)} ${f(W * 0.95 + bend)} 0 0Z`;
}

function branch(r, stem, opts) {
  const { count, maxL, minL, gradIds, start = 0.06, width = 2.4 } = opts;
  const [p0, p1, p2, p3] = stem;
  let svg = `<path d="M${p0}C${p1} ${p2} ${p3}" fill="none" stroke="url(#stem)" stroke-width="${width}" stroke-linecap="round"/>`;
  for (let i = 0; i < count; i++) {
    const t = start + (i / count) * (0.98 - start);
    const { x, y, a } = bez(p0, p1, p2, p3, t);
    const side = i % 2 === 0 ? 1 : -1;
    const L = maxL - (maxL - minL) * t + r() * 8;
    const W = L * (0.22 + r() * 0.05);
    const ang = a + side * (32 + r() * 22);
    const g = gradIds[Math.floor(r() * gradIds.length)];
    const bend = side * (r() * 3);
    svg += `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})"><path d="${leaf(L, W, bend)}" fill="url(#${g})"/><path d="M2 0Q${f(L * 0.5)} ${f(bend * 0.6)} ${f(L * 0.94)} ${f(bend)}" fill="none" stroke="url(#vein)" stroke-width="0.9" stroke-linecap="round"/></g>`;
  }
  // ورقة طرفية
  const tip = bez(p0, p1, p2, p3, 1);
  svg += `<g transform="translate(${f(tip.x)} ${f(tip.y)}) rotate(${f(tip.a)})"><path d="${leaf(minL + 4, (minL + 4) * 0.24, 0)}" fill="url(#${gradIds[0]})"/></g>`;
  return svg;
}

const PALETTES = {
  light: {
    leaves: [
      ['#bf9a52', '#ddc38a', '#f4e6c2'],
      ['#c9a865', '#e6d2a0', '#faf1d8'],
      ['#ad8a45', '#d2b273', '#ecdbb0'],
    ],
    stem: ['#a9843b', '#d8bd7a'],
    vein: 'rgba(122,90,30,0.45)',
  },
  dark: {
    leaves: [
      ['#9a7425', '#d6ae52', '#f6dd94'],
      ['#b8892c', '#e8c46a', '#fff0b8'],
      ['#7d5c1b', '#c49a3e', '#ecd083'],
    ],
    stem: ['#a77d2a', '#f0cf7a'],
    vein: 'rgba(70,48,10,0.55)',
  },
};

function defs(p) {
  const lg = p.leaves
    .map((c, i) => `<linearGradient id="g${i}" x1="0" y1="0.5" x2="1" y2="0.5"><stop offset="0" stop-color="${c[0]}"/><stop offset=".55" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></linearGradient>`)
    .join('');
  return `<defs>${lg}<linearGradient id="stem" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.stem[0]}"/><stop offset="1" stop-color="${p.stem[1]}"/></linearGradient><linearGradient id="vein"><stop offset="0" stop-color="${p.vein}"/><stop offset="1" stop-color="${p.vein}" stop-opacity="0"/></linearGradient></defs>`;
}

// غصن الزاوية العليا: ينبع من الحافة العليا ويتدلّى قطرياً (مرسوم لزاوية يسار-أعلى)
function cornerTop(theme) {
  const r = rng(7);
  const ids = ['g0', 'g1', 'g2'];
  let body = '';
  body += branch(r, [[-10, 30], [120, 60], [230, 150], [330, 300]], { count: 16, maxL: 58, minL: 26, gradIds: ids, width: 2.6 });
  body += branch(r, [[40, -10], [90, 70], [110, 170], [175, 250]], { count: 11, maxL: 44, minL: 20, gradIds: ids, width: 2 });
  body += branch(r, [[-10, 150], [60, 175], [110, 230], [140, 320]], { count: 9, maxL: 40, minL: 18, gradIds: ids, width: 1.8 });
  body += branch(r, [[150, -10], [210, 40], [290, 60], [380, 70]], { count: 10, maxL: 40, minL: 18, gradIds: ids, width: 1.8 });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 400" aria-hidden="true">${defs(PALETTES[theme])}${body}</svg>`;
}

// غصن الزاوية السفلى: ينبت من الأسفل ويصعد (مرسوم لزاوية يمين-أسفل)
function cornerBottom(theme) {
  const r = rng(23);
  const ids = ['g0', 'g1', 'g2'];
  let body = '';
  body += branch(r, [[430, 410], [330, 380], [250, 290], [190, 120]], { count: 16, maxL: 58, minL: 24, gradIds: ids, width: 2.6 });
  body += branch(r, [[430, 330], [360, 300], [330, 220], [330, 110]], { count: 11, maxL: 46, minL: 20, gradIds: ids, width: 2 });
  body += branch(r, [[300, 410], [240, 380], [170, 350], [90, 330]], { count: 10, maxL: 42, minL: 18, gradIds: ids, width: 1.8 });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 400" aria-hidden="true">${defs(PALETTES[theme])}${body}</svg>`;
}

// ملمس تراثي ناعم (عروق رخامية/تشقّق خفيف) قابل للتكرار
function texture(theme) {
  const col = theme === 'light' ? '0.55 0.42 0.2' : '0.62 0.78 0.66';
  const alpha = theme === 'light' ? 0.075 : 0.045;
  const [r, g, b] = col.split(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="520" viewBox="0 0 520 520"><filter id="c" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves="4" seed="9" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 1 0 0 0 0"/><feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 0 0 ${alpha} 0 0 0 ${alpha * 0.6} 0 0 0 0 0"/></feComponentTransfer></filter><rect width="520" height="520" filter="url(#c)"/></svg>`;
}

// موجة ذهبية سفلية بخطين متوازيين، مع ظلّ نعناعي خفيف في النهاري
function wave(theme) {
  const gold = theme === 'light' ? ['#c99a3c', '#f0d48a'] : ['#b8892c', '#f6dc8f'];
  const fill = theme === 'light' ? '<path d="M0 70C220 20 420 120 720 96S1200 40 1440 80V160H0Z" fill="#b9cdb4" opacity=".18"/>' : '<path d="M0 70C220 20 420 120 720 96S1200 40 1440 80V160H0Z" fill="#000" opacity=".12"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 160" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="w" x1="0" x2="1"><stop offset="0" stop-color="${gold[0]}" stop-opacity="0"/><stop offset=".25" stop-color="${gold[1]}"/><stop offset=".7" stop-color="${gold[0]}"/><stop offset="1" stop-color="${gold[1]}" stop-opacity=".2"/></linearGradient></defs>${fill}<path d="M0 104C260 50 470 150 760 118S1220 60 1440 92" fill="none" stroke="url(#w)" stroke-width="2.2"/><path d="M0 122C300 80 520 162 820 134S1250 90 1440 112" fill="none" stroke="url(#w)" stroke-width="1.1" opacity=".7"/></svg>`;
}

// نسخة معكوسة أفقياً من غصن الزاوية العليا (لزاوية يمين-أعلى في الهاتف)
function mirror(svg) {
  return svg.replace(/(<\/defs>)([\s\S]*)(<\/svg>)$/, '$1<g transform="translate(420 0) scale(-1 1)">$2</g>$3');
}

const files = {
  'leaves-top-light.svg': cornerTop('light'),
  'leaves-top-dark.svg': cornerTop('dark'),
  'leaves-top-right-light.svg': mirror(cornerTop('light')),
  'leaves-top-right-dark.svg': mirror(cornerTop('dark')),
  'leaves-bottom-light.svg': cornerBottom('light'),
  'leaves-bottom-dark.svg': cornerBottom('dark'),
  'texture-light.svg': texture('light'),
  'texture-dark.svg': texture('dark'),
  'wave-light.svg': wave('light'),
  'wave-dark.svg': wave('dark'),
};
for (const [name, svg] of Object.entries(files)) {
  fs.writeFileSync(path.join(OUT, name), svg + '\n');
  console.log(name, Buffer.byteLength(svg), 'bytes');
}
