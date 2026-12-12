#!/usr/bin/env node
/**
 * مولّد نقوش إسلامية هندسية بصيغة SVG صغيرة (بلا مكتبات).
 * الاستخدام: node pattern.mjs <star8|star12|girih|border|divider|arch> [--color "#fbbf24"] [--size 56] [--stroke 1] [--css] [--out file.svg]
 */
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const type = args[0];
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const flag = (name) => args.includes(`--${name}`);
const color = opt('color', '#fbbf24');
const size = Number(opt('size', 56));
const sw = Number(opt('stroke', 1));
const r = (n) => Math.round(n * 100) / 100;

/** نجمة منتظمة بعدد رؤوس n حول (cx,cy) */
function star(cx, cy, n, outer, inner) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / n - Math.PI / 2;
    pts.push(`${r(cx + rad * Math.cos(a))},${r(cy + rad * Math.sin(a))}`);
  }
  return `<polygon points='${pts.join(' ')}'/>`;
}

function build() {
  const s = size;
  const c = s / 2;
  const g = (body, w = s, h = s) =>
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'><g fill='none' stroke='${color}' stroke-width='${sw}' stroke-linejoin='round'>${body}</g></svg>`;
  switch (type) {
    case 'star8': {
      const q = s * 0.214; // مربعان متداخلان = نجمة ثمانية
      return g(
        `<rect x='${r(c - q)}' y='${r(c - q)}' width='${r(q * 2)}' height='${r(q * 2)}'/>` +
          `<rect x='${r(c - q)}' y='${r(c - q)}' width='${r(q * 2)}' height='${r(q * 2)}' transform='rotate(45 ${c} ${c})'/>` +
          star(c, c, 8, s * 0.39, s * 0.2)
      );
    }
    case 'star12':
      return g(star(c, c, 12, s * 0.45, s * 0.3) + star(c, c, 6, s * 0.28, s * 0.16) + `<circle cx='${c}' cy='${c}' r='${r(s * 0.08)}'/>`);
    case 'girih': {
      // نجوم ثمانية في الزوايا والوسط تتصل بخطوط فتصنع شبكة متصلة عند التكرار
      const body =
        star(c, c, 8, s * 0.3, s * 0.16) +
        [0, s].flatMap((x) => [0, s].map((y) => star(x, y, 8, s * 0.3, s * 0.16))).join('') +
        `<path d='M0 ${c} H${s} M${c} 0 V${s}' stroke-opacity='0.5'/>`;
      return g(body);
    }
    case 'border': {
      const h = s / 2;
      const body =
        `<path d='M0 ${r(h * 0.1)} H${s} M0 ${r(h * 0.9)} H${s}'/>` +
        `<path d='M0 ${h / 2} L${s / 4} ${r(h * 0.15)} L${s / 2} ${h / 2} L${(3 * s) / 4} ${r(h * 0.85)} L${s} ${h / 2}'/>` +
        star(s / 2, h / 2, 4, h * 0.28, h * 0.12);
      return g(body, s, h);
    }
    case 'divider': {
      const w = s * 4;
      const h = s / 2;
      const m = w / 2;
      const body =
        `<path d='M0 ${h / 2} H${m - h * 0.7} M${m + h * 0.7} ${h / 2} H${w}' stroke-linecap='round'/>` +
        `<path d='M${m} ${r(h * 0.1)} L${r(m + h * 0.4)} ${h / 2} L${m} ${r(h * 0.9)} L${r(m - h * 0.4)} ${h / 2} Z' fill='${color}' fill-opacity='0.25'/>` +
        `<circle cx='${r(m - h * 1.1)}' cy='${h / 2}' r='${r(h * 0.08)}' fill='${color}'/><circle cx='${r(m + h * 1.1)}' cy='${h / 2}' r='${r(h * 0.08)}' fill='${color}'/>`;
      return g(body, w, h);
    }
    case 'arch': {
      const w = s * 2;
      const h = s * 2.6;
      const body =
        `<path d='M${r(w * 0.08)} ${h} V${r(h * 0.42)} Q${r(w * 0.08)} ${r(h * 0.08)} ${w / 2} ${r(h * 0.03)} Q${r(w * 0.92)} ${r(h * 0.08)} ${r(w * 0.92)} ${r(h * 0.42)} V${h}'/>` +
        `<path d='M${r(w * 0.16)} ${h} V${r(h * 0.44)} Q${r(w * 0.16)} ${r(h * 0.15)} ${w / 2} ${r(h * 0.1)} Q${r(w * 0.84)} ${r(h * 0.15)} ${r(w * 0.84)} ${r(h * 0.44)} V${h}' stroke-opacity='0.6'/>` +
        star(w / 2, r(h * 0.25), 8, w * 0.09, w * 0.045);
      return g(body, w, h);
    }
    default:
      console.error('الأنواع: star8 | star12 | girih | border | divider | arch');
      process.exit(1);
  }
}

const svg = build();
if (flag('css')) {
  console.log(`background-image: url("data:image/svg+xml,${encodeURIComponent(svg)}");`);
} else {
  console.log(svg);
}
const out = opt('out', '');
if (out) writeFileSync(out, svg);
console.error(`(${type}: ${svg.length} بايت)`);
