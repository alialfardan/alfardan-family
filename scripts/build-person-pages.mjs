#!/usr/bin/env node
/**
 * يبني صفحة لكل شخص في dist/p/<المفتاح>/index.html (بعد vite build).
 * الصفحة نفسها هي الموقع كاملاً، لكن بعنوان ووصف وصورة خاصة بالشخص،
 * حتى تظهر معاينة الرابط في الواتساب باسمه وصورته.
 *
 * الخصوصية: النساء صفحتهن بمعاينة عامة للموقع (بلا اسم ولا صورة) ولا تُفهرس في محركات البحث.
 * المصدر: public/tree-snapshot.json + src/data/initialTreeData.json (لا قراءات من Firebase).
 *
 * الاستخدام: node scripts/build-person-pages.mjs [مجلد البناء، الافتراضي dist]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const ORIGIN = 'https://alfardanfamily.com';
const LOGO = `${ORIGIN}/logo.png`;

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function loadPeople() {
  const tree = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/initialTreeData.json'), 'utf8')).treeData;
  const snapPath = fs.existsSync(path.join(ROOT, 'public/tree-snapshot.json'))
    ? path.join(ROOT, 'public/tree-snapshot.json')
    : null;
  const snap = snapPath ? JSON.parse(fs.readFileSync(snapPath, 'utf8')).people : [];
  const people = new Map(); // key -> {name, parent, gender, deceased, photo, removed}
  (function walk(n, parent) {
    const key = 'o' + n.i;
    people.set(key, { name: n.n, parent, gender: 'm', deceased: false, photo: null, removed: false });
    for (const c of n.c || []) walk(c, key);
  })(tree, null);
  // الأفراد المضافون: مفتاحهم في الشجرة «a» + المعرّف (مثل am_xxx)
  for (const p of snap) {
    if (!p.m || !p.m.id) continue;
    const m = p.m;
    people.set('a' + m.id, {
      name: m.name,
      parent: m.parent || null,
      gender: m.gender || 'm',
      deceased: !!m.isDeceased,
      photo: null,
      removed: !!m.del
    });
  }
  // التعديلات والصور والإلغاء: مسجّلة بمفتاح الشجرة نفسه
  for (const p of snap) {
    const cur = people.get(p.k);
    if (!cur) continue;
    const ov = p.ov || {};
    if (ov.name) cur.name = ov.name;
    if (ov.parent) cur.parent = ov.parent;
    if (ov.gender) cur.gender = ov.gender;
    if (typeof ov.isDeceased === 'boolean') cur.deceased = ov.isDeceased;
    if (ov.del) cur.removed = true;
    if (p.rm) cur.removed = true;
    if (typeof p.ph === 'string' && p.ph) cur.photo = p.ph;
  }
  return people;
}

function lineage(people, key, depth = 4) {
  const names = [];
  let cur = people.get(key)?.parent;
  while (cur && names.length < depth) {
    const p = people.get(cur);
    if (!p) break;
    names.push(p.name);
    cur = p.parent;
  }
  return names;
}

function setMeta(html, { title, description, url, image, imageAlt, noindex }) {
  const rep = (re, value) => {
    if (!re.test(html)) throw new Error(`لم يُعثر على الوسم: ${re}`);
    html = html.replace(re, value);
  };
  rep(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  rep(/<meta\s+name="description"\s+content="[^"]*"\s*\/>/, `<meta name="description" content="${esc(description)}" />`);
  rep(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${esc(url)}" />`);
  rep(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(title)}" />`);
  rep(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/, `<meta property="og:description" content="${esc(description)}" />`);
  rep(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${esc(url)}" />`);
  rep(/<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${esc(image)}" />`);
  rep(/<meta property="og:image:alt" content="[^"]*" \/>/, `<meta property="og:image:alt" content="${esc(imageAlt)}" />`);
  rep(/<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${esc(title)}" />`);
  rep(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/, `<meta name="twitter:description" content="${esc(description)}" />`);
  rep(/<meta name="twitter:image" content="[^"]*" \/>/, `<meta name="twitter:image" content="${esc(image)}" />`);
  if (noindex) rep(/<meta name="robots" content="[^"]*" \/>/, '<meta name="robots" content="noindex, follow" />');
  return html;
}

function main() {
  const indexPath = path.join(DIST, 'index.html');
  if (!fs.existsSync(indexPath)) throw new Error(`لا يوجد ${indexPath}، شغّل vite build أولاً`);
  const base = fs.readFileSync(indexPath, 'utf8');
  const people = loadPeople();
  let men = 0;
  let women = 0;
  for (const [key, p] of people) {
    if (!p.name || p.removed) continue;
    if (!/^[\w-]{1,120}$/.test(key)) continue; // مفاتيح غير صالحة للمسار (بقايا قديمة)
    const url = `${ORIGIN}/p/${key}`;
    let meta;
    if (p.gender === 'f') {
      women++;
      meta = {
        title: 'شجرة عائلة الفردان التفاعلية | كرزكان - مملكة البحرين',
        description: 'بطاقة من شجرة عائلة الفردان التفاعلية.',
        url,
        image: LOGO,
        imageAlt: 'شعار شجرة عائلة الفردان',
        noindex: true
      };
    } else {
      men++;
      const chain = lineage(people, key, 3);
      const full = [p.name, ...chain].join(' بن ');
      const honor = p.deceased ? 'المرحوم ' : '';
      const photo = p.photo && p.photo.startsWith('/avatars/') ? `${ORIGIN}${p.photo.split('?')[0]}` : LOGO;
      meta = {
        title: `${honor}${full} | شجرة عائلة الفردان`,
        description: `بطاقة ${honor}${full}${chain.length >= 3 ? '...' : ''} في شجرة عائلة الفردان التفاعلية، كرزكان - مملكة البحرين.`,
        url,
        image: photo,
        imageAlt: p.name,
        noindex: false
      };
    }
    const dir = path.join(DIST, 'p', key);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), setMeta(base, meta), 'utf8');
  }
  console.log(`✓ صفحات الأشخاص: ${men} رجلاً + ${women} امرأة (معاينة عامة) في ${path.relative(ROOT, path.join(DIST, 'p'))}`);
}

main();
