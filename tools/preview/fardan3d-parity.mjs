// يثبت أن مشهد «الفردان 3D» لم يتغير بكسلاً واحداً عن نسخة سابقة (للاستعمال بعد أي إعادة تنظيم).
// يشغّل النسختين بساعة ثابتة وسجل اصطناعي صغير، دون Firebase، ويقارن اللوحة والأسماء والأحداث في كل خطوة.
// الاستعمال: node tools/preview/fardan3d-parity.mjs <مرجع git> [مجلد المخرجات] [سيناريو...]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
const ROOT = path.resolve(import.meta.dirname, '../..'); const require = createRequire(path.join(ROOT, 'package.json'));
const { chromium } = require('playwright'); const { build } = await import(require.resolve('vite'));
const [ref, out = fs.mkdtempSync(path.join(os.tmpdir(), 'f3d-')), ...only] = process.argv.slice(2);
if (!ref) throw new Error('حدّد نسخة المرجع، مثل: origin/main');
fs.mkdirSync(out, { recursive: true });
// نسخة المرجع كاملة في مجلد مؤقت (src فقط)
const old = fs.mkdtempSync(path.join(os.tmpdir(), 'f3d-ref-'));
execSync(`git archive ${ref} src | tar x -C ${old}`, { cwd: ROOT }); fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(old, 'node_modules'));
const entry = (src) => fs.existsSync(path.join(src, 'scenes/familyGarden.ts')) ? [`${src}/scenes/familyGarden.ts`, 'createFamilyGarden', `${src}/journeys/routes.ts`] : [`${src}/scene.ts`, 'createScene', `${src}/scene.ts`];
const PAGE = (src) => { const [scene, name, routes] = entry(src); return `
import { ${name} as create } from '${scene}'; import { between, descendants } from '${routes}';
const people = new Map(); let n = 0;
const add = (parent, depth) => { const key = 'p' + n++; const p = { key, name: 'اسم ' + key, gender: 'm', parentKey: parent, childrenKeys: [], deleted: false }; people.set(key, p); if (depth < 5) for (let i = 0; i < [2, 3, 2, 3, 1][depth]; i++) p.childrenKeys.push(add(key, depth + 1)); return key; };
const root = add(null, 0); window.people = people; const leafKey = [...people.keys()].at(-1), mid = people.get(root).childrenKeys[0];
const tags = new Map(); for (const k of [...people.keys()].slice(0, 12)) { const b = document.createElement('button'); tags.set(k, b); }
const log = []; const canvas = document.querySelector('canvas');
const s = create(canvas, people, root, tags, { visit: k => log.push('v' + k), step: (k, e) => log.push('s' + k + e), lost: () => log.push('lost') });
s.daylight(0);
window.api = { s, plan: { fam: descendants(people, mid, 2), pair: between(people, leafKey, mid), sib: people.get(leafKey).key }, leafKey,
  snap: () => ({ log: log.join(), css: canvas.parentElement.getAttribute('style'), tags: [...tags].filter(([, b]) => !b.hidden).map(([k, b]) => k + b.style.left + b.style.top).join() }) };
`; };
async function bundle(src, name) { const dir = path.join(out, name); fs.mkdirSync(dir + '-src', { recursive: true }); fs.writeFileSync(path.join(dir + '-src', 'm.ts'), PAGE(src)); fs.writeFileSync(path.join(dir + '-src', 'index.html'), '<div><canvas style="width:300px;height:300px;display:block"></canvas></div><script type="module" src="./m.ts"></script>');
  await build({ root: dir + '-src', logLevel: 'error', configFile: false, publicDir: false, resolve: { alias: { three: path.join(ROOT, 'node_modules/three') } }, build: { outDir: dir, emptyOutDir: true, minify: false } }); }
await Promise.all([bundle(path.join(old, 'src/fardan3d'), 'a'), bundle(path.join(ROOT, 'src/fardan3d'), 'b')]);
const TY = { js: 'text/javascript', html: 'text/html', jpg: 'image/jpeg', webp: 'image/webp' };
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const f = [path.join(out, u), path.join(out, u, 'index.html'), path.join(ROOT, 'public', u), path.join(out, u.startsWith('/assets') ? new URL(q.headers.referer).pathname : '', u)].find(f => fs.existsSync(f) && fs.statSync(f).isFile()); if (!f) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[f.split('.').pop()] || '' }); fs.createReadStream(f).pipe(r); }).listen(0);
await new Promise(r => srv.on('listening', r)); const url = `http://127.0.0.1:${srv.address().port}`;
// [اسم، دالة] ثم عدد الإطارات: كل سيناريو يبدأ من صفحة جديدة
const C = {
  views: [['كاملة', () => {}, 3], ...[1, 2, 3, 4, 5].map(i => ['زاوية' + i, i, 2]), ['دوران', () => api.s.rotate(120, 30), 2], ['تموج', () => { api.s.inspect(5); }, 2], ['لمس', () => api.s.splash(150, 200), 3]],
  hours: [['غروب', () => api.s.daylight(1), 3], ['ليل', () => api.s.daylight(2), 4], ['مؤثرات مطفأة', () => api.s.effects(false, false, false), 2], ['كائنات متوقفة', () => api.s.animate(false), 2], ['تقريب', () => api.s.magnify(.6), 2]],
  // سرعة عالية: الرحلة كاملة بعدد إطارات أقل
  ancestors: [['بداية', () => { api.s.speed(5); api.s.travel(api.leafKey); }, 4], ['المقدمة', () => {}, 6], ['الصعود', () => api.s.skipOpening(), 6], ['منتصف', () => {}, 8], ['إيقاف', () => api.s.pause(true), 2], ['متابعة', () => api.s.pause(false), 8], ['قرب الورقة', () => {}, 8], ['تفتّح', () => {}, 8], ['وصول', () => api.s.travel(api.leafKey, true), 2], ['رجوع', () => api.s.reset(), 2]],
  brothers: [['قبل الإخوة', () => { api.s.speed(5); api.s.travel([...people.values()].find(q => q.childrenKeys.length === 3 && q.parentKey).childrenKeys[2]); api.s.skipOpening(); }, 8], ['أخ أول', () => {}, 4], ['أخ ثانٍ', () => {}, 4], ['بعدهم', () => {}, 6], ['غروب ووصول', () => api.s.daylight(1), 8]],
  family: [['ذرية', () => { api.s.speed(4); api.s.journey(api.plan.fam); }, 6], ['وسط', () => {}, 12], ['وصول', () => api.s.journey(api.plan.fam, true), 4]],
  pair: [['قرابة', () => { api.s.speed(4); api.s.journey(api.plan.pair); }, 6], ['لقاء', () => {}, 8], ['نزول', () => {}, 8], ['نهاية', () => api.s.journey(api.plan.pair, true), 3]]
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function run(side, name) {
  const p = await browser.newPage({ viewport: { width: 320, height: 320 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 300)));
  await p.addInitScript(() => { let q = []; window.now = 1000; window.requestAnimationFrame = f => { q.push(f); return q.length; }; window.cancelAnimationFrame = () => { q = []; }; window.IntersectionObserver = class { observe() {} disconnect() {} }; window.step = (n, draw = true) => { for (let i = 0; i < n; i++) { window.now += 100; const c = q; q = []; c.forEach(f => f(window.now)); } };
    const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return g.call(this, t, { ...o, preserveDrawingBuffer: true }); }; });
  await p.goto(`${url}/${side}/`, { waitUntil: 'networkidle' }); const rows = [];
  for (const [label, act, frames] of C[name]) { await p.evaluate(typeof act === 'number' ? `api.s.inspect(${act})` : `(${act})()`); const r = await p.evaluate((n) => { step(n); return { ...api.snap(), png: document.querySelector('canvas').toDataURL() }; }, frames); rows.push([label, r]); }
  await p.close(); return { rows, errs };
}
let bad = 0, total = 0; const names = only.length ? only : Object.keys(C);
for (const name of names) { const [a, b] = await Promise.all([run('a', name), run('b', name)]);
  a.rows.forEach(([label, x], i) => { const y = b.rows[i][1]; total++; const diff = ['png', 'log', 'css', 'tags'].filter(k => x[k] !== y[k]); if (diff.length) { bad++; for (const [s, v] of [['a', x], ['b', y]]) fs.writeFileSync(path.join(out, `${name}-${i}-${s}.png`), Buffer.from(v.png.split(',')[1], 'base64')); } console.log(diff.length ? '✗' : '✓', name, label, diff.join(' ')); });
  if (a.errs.length || b.errs.length) { bad++; console.log('أخطاء', name, a.errs[0], '|', b.errs[0]); }
  fs.writeFileSync(path.join(out, `${name}-last.png`), Buffer.from(b.rows.at(-1)[1].png.split(',')[1], 'base64')); }
console.log(bad ? `✗ اختلاف في ${bad} من ${total}` : `✓ مطابقة كاملة: ${total} من ${total}`); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
