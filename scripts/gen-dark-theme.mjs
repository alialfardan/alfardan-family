#!/usr/bin/env node
/**
 * يولّد src/dark-theme.css: الوضع الليلي بألوان الموقع (أخضر داكن + ذهبي).
 *
 * الموقع مبني بفئات Tailwind الفاتحة مباشرة (bg-white، text-slate-900 ...)، فبدل تعديل
 * مئات العناصر يدوياً، يقرأ هذا السكربت الفئات المستخدمة فعلاً في src/ ويولّد لكل فئة
 * فاتحة بديلها الداكن تحت html.dark (مع الشفافية والحالات hover/focus والمقاسات sm/md/lg).
 * الألوان الداكنة أصلاً (emerald-800، slate-900 ...) والذهبي تبقى كما هي.
 *
 * التشغيل بعد إضافة فئات ألوان جديدة: node scripts/gen-dark-theme.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src', 'dark-theme.css');

// ===== لوحة الألوان الداكنة (مشتقة من الأخضر الزمردي) =====
const BG = {
  white: '#0f1f19',
  'slate-50': '#132620', 'stone-50': '#132620', 'gray-50': '#132620', 'zinc-50': '#132620', 'neutral-50': '#132620',
  'slate-100': '#183028', 'stone-100': '#183028', 'gray-100': '#183028', 'zinc-100': '#183028',
  'slate-200': '#1f3a30', 'stone-200': '#1f3a30', 'gray-200': '#1f3a30', 'zinc-200': '#1f3a30',
  'slate-300': '#2a4a3e', 'gray-300': '#2a4a3e',
  'emerald-50': '#0f2e22', 'emerald-100': '#134034', 'green-50': '#0f2e22', 'green-100': '#134034',
  'teal-50': '#0f2c2a', 'teal-100': '#123a37',
  'amber-50': '#2a2210', 'amber-100': '#3a2e12', 'yellow-50': '#2a2610', 'yellow-100': '#3a3412',
  'orange-50': '#2e1c10', 'orange-100': '#3e2614',
  'rose-50': '#2c1519', 'rose-100': '#3b1a20', 'red-50': '#2c1515', 'red-100': '#3b1a1a', 'pink-50': '#2c1524',
  'blue-50': '#12233a', 'blue-100': '#16304f', 'sky-50': '#0f2636', 'indigo-50': '#181c3a',
  'purple-50': '#24193a', 'purple-100': '#2f2050', 'violet-50': '#22193a'
};
// الخلفيات الثابتة المكتوبة بالسداسي
const BG_ARBITRARY = {
  '#f4f6f1': '#0b1813', '#fffdf9': '#132620', '#fcfdfa': '#132620', '#f8f9f6': '#0b1813', '#e5e7eb': '#1f3a30'
};
const TEXT = {
  'slate-950': '#eef5f0', 'slate-900': '#eef5f0', 'stone-900': '#eef5f0', 'zinc-900': '#eef5f0', 'gray-900': '#eef5f0', 'neutral-900': '#eef5f0', black: '#eef5f0',
  'slate-800': '#e1ebe5', 'stone-800': '#e1ebe5', 'zinc-800': '#e1ebe5', 'gray-800': '#e1ebe5',
  'slate-700': '#c9d8cf', 'stone-700': '#c9d8cf', 'gray-700': '#c9d8cf', 'zinc-700': '#c9d8cf',
  'slate-600': '#adc0b5', 'stone-600': '#adc0b5', 'gray-600': '#adc0b5', 'zinc-600': '#adc0b5',
  'slate-500': '#91a69a', 'stone-500': '#91a69a', 'gray-500': '#91a69a', 'zinc-500': '#91a69a',
  'slate-400': '#7a8f83', 'stone-400': '#7a8f83', 'gray-400': '#7a8f83',
  'emerald-950': '#a7f3d0', 'emerald-900': '#a7f3d0', 'emerald-800': '#6ee7b7', 'emerald-700': '#34d399',
  'green-900': '#a7f3d0', 'green-800': '#86efac', 'green-700': '#4ade80', 'teal-900': '#99f6e4', 'teal-800': '#5eead4', 'teal-700': '#2dd4bf',
  'amber-950': '#fde68a', 'amber-900': '#fde68a', 'amber-800': '#fcd34d', 'amber-700': '#fbbf24',
  'yellow-900': '#fde68a', 'yellow-800': '#fde047', 'orange-900': '#fed7aa', 'orange-800': '#fdba74', 'orange-700': '#fb923c',
  'rose-950': '#fecdd3', 'rose-900': '#fecdd3', 'rose-800': '#fda4af', 'rose-700': '#fb7185',
  'red-900': '#fecaca', 'red-800': '#fca5a5', 'red-700': '#f87171', 'pink-900': '#fbcfe8', 'pink-800': '#f9a8d4',
  'blue-900': '#bfdbfe', 'blue-800': '#93c5fd', 'blue-700': '#60a5fa', 'indigo-900': '#c7d2fe', 'indigo-800': '#a5b4fc',
  'purple-900': '#e9d5ff', 'purple-800': '#d8b4fe', 'purple-700': '#c084fc', 'violet-900': '#ddd6fe', 'violet-800': '#c4b5fd'
};
const TEXT_ARBITRARY = { '#121714': '#e6efe9' };
const BORDER = {
  'slate-50': '#17302a', 'slate-100': '#1a3229', 'stone-100': '#1a3229', 'gray-100': '#1a3229',
  'slate-200': '#234237', 'stone-200': '#234237', 'gray-200': '#234237', 'zinc-200': '#234237',
  'slate-300': '#2d5144', 'stone-300': '#2d5144', 'gray-300': '#2d5144',
  'emerald-50': '#123b2e', 'emerald-100': '#14533f', 'emerald-200': '#1d6b52', 'green-200': '#1d6b52', 'teal-200': '#1b5f58',
  'amber-100': '#4d3d14', 'amber-200': '#6b5317', 'yellow-200': '#6b5d17', 'orange-200': '#6b3f17',
  'rose-100': '#4d1f28', 'rose-200': '#6b2633', 'red-100': '#4d1f1f', 'red-200': '#6b2626', 'pink-200': '#6b2650',
  'blue-100': '#1a3050', 'blue-200': '#1e3a5f', 'indigo-200': '#2e3466', 'purple-200': '#4c2a6b', 'violet-200': '#432a6b',
  white: '#234237'
};

const PROPS = {
  bg: { map: BG, css: (c) => `background-color:${c}` },
  text: { map: TEXT, css: (c) => `color:${c}` },
  border: { map: BORDER, css: (c) => `border-color:${c}` },
  divide: { map: BORDER, css: (c) => `border-color:${c}`, child: true },
  ring: { map: BORDER, css: (c) => `--tw-ring-color:${c}` },
  from: { map: BG, css: (c) => `--tw-gradient-from:${c}` },
  via: { map: BG, css: (c) => `--tw-gradient-via:${c}` },
  to: { map: BG, css: (c) => `--tw-gradient-to:${c}` }
};
const STATES = { hover: ':hover', focus: ':focus', active: ':active', 'focus-within': ':focus-within', disabled: ':disabled' };
const MEDIA = { sm: '40rem', md: '48rem', lg: '64rem', xl: '80rem' };

function withAlpha(hex, alphaPct) {
  if (alphaPct == null) return hex;
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r},${g},${b},${(alphaPct / 100).toFixed(2)})`;
}
const esc = (s) => s.replace(/([:/\[\]#.%])/g, '\\$1');

// ===== اجمع الفئات المستخدمة =====
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(tsx?|html)$/.test(e.name)) out.push(p);
  }
  return out;
}
const files = [...walk(path.join(ROOT, 'src')), path.join(ROOT, 'index.html')];
const tokenRe = /(?<![\w-])((?:(?:sm|md|lg|xl|hover|focus|active|focus-within|disabled|group-hover):)*)(bg|text|border|divide|ring|from|via|to)-((?:[a-z]+-\d{2,3})|white|black|\[#[0-9a-fA-F]{3,6}\])(?:\/(\d{1,3}))?(?![\w-])/g;
const found = new Set();
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(tokenRe)) found.add(m[0]);
}

const rules = [];
const mediaRules = { sm: [], md: [], lg: [], xl: [] };
let count = 0;
for (const token of [...found].sort()) {
  const m = token.match(/^((?:[a-z-]+:)*)(bg|text|border|divide|ring|from|via|to)-(.+?)(?:\/(\d{1,3}))?$/);
  if (!m) continue;
  const [, prefixStr, prop, colorRaw, alpha] = m;
  const spec = PROPS[prop];
  let dark;
  // اسم متغير الهوية: --dk-<نوع>-<لون> (مثل --dk-bg-white). نظام الهوية (src/design-system/skin.css)
  // يضبطه داخل الصفحات الداخلية؛ وإن لم يُضبط تبقى القيمة الافتراضية نفسها حرفياً.
  const kind = ['from', 'via', 'to'].includes(prop) ? 'bg' : ['divide', 'ring'].includes(prop) ? 'border' : prop;
  const varName = `--dk-${kind}-${colorRaw.startsWith('[#') ? colorRaw.slice(2, -1).toLowerCase() : colorRaw}`;
  if (colorRaw.startsWith('[#')) {
    const hex = colorRaw.slice(1, -1).toLowerCase();
    dark = (prop === 'text' ? TEXT_ARBITRARY : prop === 'bg' || ['from', 'via', 'to'].includes(prop) ? BG_ARBITRARY : {})[hex];
  } else {
    dark = spec.map[colorRaw];
  }
  if (!dark) continue;
  const prefixes = prefixStr ? prefixStr.split(':').filter(Boolean) : [];
  let media = null;
  let pseudo = '';
  let groupHover = false;
  let ok = true;
  for (const p of prefixes) {
    if (MEDIA[p]) media = p;
    else if (STATES[p]) pseudo += STATES[p];
    else if (p === 'group-hover') groupHover = true;
    else ok = false;
  }
  if (!ok) continue;
  const cls = `.${esc(token)}`;
  // :where() يجعل التحديد مثل فئة Tailwind نفسها، فتبقى حالات hover/focus الأخرى فعّالة
  let sel = groupHover ? `:where(html.dark) .group:hover ${cls}` : `:where(html.dark) ${cls}${pseudo}`;
  if (spec.child) sel += ' > :not(:last-child)';
  // بلا شفافية: var(--dk-…, القيمة الأصلية) — مطابق حرفياً خارج نطاق الهوية.
  // مع الشفافية: القاعدة الأصلية rgba كما هي، وقاعدة إضافية داخل نطاق الهوية فقط (.hds-skin/.hds-overlay)
  // تخلط متغير الهوية بالشفافية؛ حتى لا يتغير بكسل واحد في الرئيسية المحمية.
  let rule;
  if (alpha) {
    const scoped = sel.replace(':where(html.dark) ', ':where(html.dark) :where(.hds-skin, .hds-overlay) ');
    rule = `${sel}{${spec.css(withAlpha(dark, +alpha))}}\n${scoped}{${spec.css(`color-mix(in srgb, var(${varName}, ${dark}) ${+alpha}%, transparent)`)}}`;
  } else {
    rule = `${sel}{${spec.css(`var(${varName}, ${dark})`)}}`;
  }
  if (media) mediaRules[media].push(rule);
  else rules.push(rule);
  count++;
}

const header = `/* ملف مولَّد تلقائياً من scripts/gen-dark-theme.mjs — لا تعدّله يدوياً. */
/* الوضع الليلي بألوان الموقع: أخضر داكن + ذهبي. يُفعَّل بالفئة html.dark */
html.dark { color-scheme: dark; }
html.dark body { background-color: #0b1813 !important; color: #e6efe9 !important; }
html.dark ::placeholder { color: #6f8578; }
html.dark input, html.dark textarea, html.dark select { color: #e6efe9; }
`;
let css = header + '\n@layer utilities {\n' + rules.join('\n') + '\n';
for (const [k, list] of Object.entries(mediaRules)) {
  if (list.length) css += `@media (width >= ${MEDIA[k]}) {\n${list.join('\n')}\n}\n`;
}
css += '}\n';
fs.writeFileSync(OUT, css, 'utf8');
console.log(`✓ ${path.relative(ROOT, OUT)}: ${count} قاعدة من ${found.size} فئة لون مستخدمة`);
