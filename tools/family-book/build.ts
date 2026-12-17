/**
 * كتاب عائلة الفردان — عيّنة (≈10 صفحات). يقرأ فقط من public/tree-snapshot.json (لا Firebase)،
 * والصور من public/avatars وخدمة صور الموقع. لا يكتب أي بيانات.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildFamilyRegistry, getLineageChain } from '/home/user/alfardan-family/src/data/treeManager';
import { decodeState } from '/home/user/alfardan-family/src/firebase/peopleCodec';
import { createKinshipEngine } from '/home/user/alfardan-family/src/data/kinshipEngine';
import { formatGregorianAr, formatHijriAr, hijriYearRangeAr } from '/home/user/alfardan-family/src/utils/hijri';

const ROOT = '/home/user/alfardan-family';
const OUT = process.env.BOOK_OUT || '/tmp/family-book';
const snap = JSON.parse(fs.readFileSync(`${ROOT}/public/tree-snapshot.json`, 'utf8'));
const st: any = decodeState(snap.people, snap.meta);
const reg = buildFamilyRegistry({ members: [], photos: {}, over: {}, removed: [], ...st });
const people = reg.people;
const eng = createKinshipEngine(people as any, false);
const notable: any[] = st.notableFigures || [];
const archival: any[] = (st.archivalPhotos || []).filter((a: any) => !a.deleted);

const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const alive = (k: string) => { const p = people.get(k); return p && !p.deleted ? p : null; };
const isF = (p: any) => p?.gender === 'f';
const strip = (s: string) => s.replace(/[«»]/g, '');

// ── الصور: الرجال فقط (سياسة الموقع)، والنساء بظل
const remote = new Map<string, string>();
async function fetchImg(url: string, name: string): Promise<string | null> {
  if (remote.has(url)) return remote.get(url)!;
  try {
    const r = await fetch(url, { headers: { Referer: 'https://alfardanfamily.com/' } });
    if (!r.ok) return null;
    const f = path.join(OUT, 'img', name);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
    remote.set(url, 'img/' + name);
    return 'img/' + name;
  } catch { return null; }
}
const photo = (p: any): string | null => {
  if (!p || isF(p) || !p.photo) return null;
  const f = String(p.photo).split('?')[0];
  return f.startsWith('/avatars/') && fs.existsSync(`${ROOT}/public${f}`) ? `file://${ROOT}/public${f}` : null;
};
const avatar = (p: any, size = 'md') => {
  const src = photo(p);
  return src
    ? `<img class="av av-${size}" src="${src}">`
    : `<div class="av av-${size} av-${isF(p) ? 'f' : 'm'}"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4.2"/><path d="M3.5 21c.8-4.4 4.2-7 8.5-7s7.7 2.6 8.5 7"/></svg></div>`;
};

// ── الأسماء
const chainName = (p: any, n = 99) =>
  getLineageChain(p.key, people as any).slice(0, n).map((x: any, i: number, a: any[]) => (i < a.length - 1 ? `${x.name} ${isF(x) ? 'بنت' : 'بن'}` : x.name)).join(' ');
const fullNamePatri = (p: any) => `${chainName(p, 5)}${getLineageChain(p.key, people as any).length > 5 ? ' الفردان' : ''}`;
/** السبط: مسجّل تحت أمه في الشجرة، وأبوه (من خارج العائلة غالباً) في حقل الوالد الآخر */
const sibtParents = (p: any) => {
  const par = p.parentKey ? alive(p.parentKey) : null;
  return par && isF(par) ? { mother: par, fatherName: p.mother?.name ? String(p.mother.name).trim() : null } : null;
};
const fullName = (p: any): string => {
  const sb = sibtParents(p);
  if (sb) return `${p.name}${sb.fatherName ? ` ${isF(p) ? 'بنت' : 'بن'} ${sb.fatherName}` : ''}، ${isF(p) ? 'وأمها' : 'وأمه'} ${fullNamePatri(sb.mother)}`;
  return fullNamePatri(p);
};
const spouseFull = (s: any) => {
  const sp = s.personKey ? alive(s.personKey) : null;
  if (sp) return fullName(sp);
  return `${s.name}${s.familyOrigin ? ` (${s.familyOrigin})` : ''}`;
};
const relation = (a: string, b: string) => {
  const r: any = eng.analyze(a, b);
  const blood = (r?.relations || []).filter((x: any) => x.kind === 'blood' && !x.distant);
  return blood.length ? strip(blood[0].sentence) : null;
};
/** دور السلف بالنسبة للشخص: والدها، جدها لأبيها، جدتها لأمها... (d = عدد الخطوات) */
function roleOf(person: any, path: any[], d: number) {
  const anc = path[d], her = isF(person) ? 'ها' : 'ه';
  if (d === 1) return (isF(anc) ? 'والدت' : 'والد') + her;
  const via = isF(path[1]) ? 'لأم' + her : 'لأبي' + her;
  return d === 2 ? `${isF(anc) ? 'جدت' : 'جد'}${her} ${via}` : `${isF(anc) ? 'جدت' : 'جد'}${her} الأعلى`;
}
/**
 * صلة النسب بين زوجين من العائلة، من الطرفين، مع سببها:
 * «هي ابنة عمه، وهو ابن عمها؛ لأن والدها عبدالكريم بن حسين… أخو والده عبد المحسن بن حسين…»
 */
function coupleKinship(aKey: string, bKey: string): string | null {
  const ans: any = eng.analyze(aKey, bKey);
  const r = (ans?.relations || []).find((x: any) => x.kind === 'blood');
  if (!r || !Array.isArray(r.pathKeys)) return null;
  const path = r.pathKeys.map((k: string) => people.get(k));
  const A = path[0], B = path[path.length - 1];
  // موضع الجد المشترك: حيث ينقلب الاتجاه من الصعود إلى النزول
  let i = 0;
  while (i < path.length - 1 && (path[i].parentKey === path[i + 1].key || path[i].mother?.personKey === path[i + 1].key)) i++;
  const anc = path[i];
  const up = path.slice(0, i + 1), down = path.slice(i).reverse();
  const sibA = path[i - 1], sibB = path[i + 1];
  if (!sibA || !sibB) return null;
  const full = /أشقاء|شقيق/.test(r.how?.[r.how.length - 1] || '');
  const sibWord = (x: any, y: any) => (isF(x) ? (full ? 'شقيقة' : 'أخت') : full ? 'شقيق' : 'أخو');
  const meName = (p: any) => (isF(p) ? 'هي' : 'هو');
  if (!r.distant) {
    const rel1 = strip(r.sentence).replace(new RegExp(`^${A.name}\\s+`), '').replace(new RegExp(`\\s+${B.name}$`), '');
    const rel2 = r.reverse ? strip(r.reverse).replace(new RegExp(`^${B.name}\\s+`), '').replace(new RegExp(`\\s+${A.name}$`), '') : '';
    // إلحاق الضمير: «خالة» + ه = «خالته»
    const attach = (phrase: string, x: any) => phrase.replace(/ة$/, 'ت') + (isF(x) ? 'ها' : 'ه');
    const head = `${meName(A)} ${attach(rel1, B)}${rel2 ? `، و${meName(B)} ${attach(rel2, A)}` : ''}`;
    const why = i === 1 || i === path.length - 2
      ? '' // أحدهما من أصول الآخر مباشرة
      : `؛ لأن ${roleOf(A, up, i - 1)} ${fullName(sibA)} ${sibWord(sibA, sibB)} ${roleOf(B, down, path.length - 2 - i)} ${fullName(sibB)}`;
    return `${head}${why}.`;
  }
  const child = (x: any) => `${isF(x) ? 'ابنته' : 'ابنه'} ${x.name}`;
  const pair = isF(sibA) && isF(sibB) ? (full ? 'أختان شقيقتان' : 'أختان') : isF(sibA) !== isF(sibB) ? (full ? 'شقيقان' : isF(sibA) ? 'أخت وأخ' : 'أخ وأخت') : full ? 'أخوان شقيقان' : 'أخوان';
  return `يلتقي نسبهما في ${isF(anc) ? 'الجدة' : 'الجد'} ${fullName(anc)}: ${meName(A)} من ذرية ${child(sibA)}، و${meName(B)} من ذرية ${child(sibB)}، و${sibA.name} و${sibB.name} ${pair}.`;
}
const dateText = (iso?: string | null, year?: number | null) => {
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return `${formatHijriAr(iso)} — ${formatGregorianAr(iso)}`;
  if (year) return `${year}م${hijriYearRangeAr(year) ? ` (≈ ${hijriYearRangeAr(year)})` : ''}`;
  return null;
};

/**
 * صلة الأبناء من الجهة الأخرى: إذا كانت الزوجتان (أو الزوجان) من العائلة وبينهما قرابة،
 * فأبناؤهما يتصلون أيضاً من جهة الأم (أو الأب). يعيد جملة واحدة أو null.
 * side = 'mother' للزوجات (والأبناء إخوة لأب)، و'father' للأزواج (والأبناء إخوة لأم).
 */
function otherSide(x: any, y: any, side: 'mother' | 'father'): string | null {
  const sideTxt = side === 'mother' ? 'من جهة الأم' : 'من جهة الأب';
  const parentsWord = side === 'mother' ? 'أمهاتهم' : 'آباءهم';
  if (x.parentKey && x.parentKey === y.parentKey) {
    const par: any = people.get(x.parentKey);
    const full = !!x.mother?.name && x.mother?.name === y.mother?.name;
    const both = isF(x) && isF(y) ? (full ? 'أختان شقيقتان' : 'أختان لأب') : !isF(x) && !isF(y) ? (full ? 'أخوان شقيقان' : 'أخوان لأب') : 'أخ وأخت';
    const kin = side === 'mother' ? (isF(x) && isF(y) ? 'أبناء خالة' : 'أبناء خال') : !isF(x) && !isF(y) ? 'أبناء عم' : 'أبناء عمة';
    return `و${sideTxt} هم أيضاً ${kin}؛ لأن ${parentsWord} ${x.name} و${y.name} ${both}، ${isF(x) && isF(y) ? 'ابنتا' : 'ابنا'} ${fullName(par)}.`;
  }
  const ans: any = eng.analyze(x.key, y.key);
  const r = (ans?.relations || []).find((z: any) => z.kind === 'blood');
  if (!r) return null;
  const why = (coupleKinship(x.key, y.key) || '').split('؛')[1];
  if (r.distant) {
    let n = 0;
    const t = (coupleKinship(x.key, y.key) || '').replace(/(هي|هو) من ذرية/g, () => `${n++ === 0 ? x.name : y.name} من ذرية`);
    return `و${sideTxt} يلتقي نسبهم أيضاً؛ لأن ${parentsWord} ${x.name} و${y.name} ${t}`;
  }
  return `و${sideTxt} يتصلون أيضاً؛ لأن ${strip(r.sentence)}${why ? `،${why}` : '.'}`;
}

// ── ترتيب الذرية (الأكبر فالأصغر، من الجد الأكبر إلى آخر حفيد)
const rootKey = [...people.values()].find((p: any) => !p.parentKey && !p.deleted)!.key;
const order = new Map<string, number>();
(function walk(k: string) { order.set(k, order.size); for (const c of people.get(k)!.childrenKeys) if (alive(c)) walk(c); })(rootKey);

// ── أبناء كل زوجة
const kidsOf = (p: any) => p.childrenKeys.map(alive).filter(Boolean);
const kidsOfSpouse = (p: any, s: any) =>
  kidsOf(p).filter((c: any) => (s.personKey && c.mother?.personKey === s.personKey) || (c.mother?.name && c.mother.name.trim() === s.name.trim()));
const kidsOfMother = (m: any) => [...people.values()].filter((c: any) => !c.deleted && c.mother?.personKey === m.key).sort((a: any, b: any) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));

const kidRow = (title: string, list: any[]) =>
  list.length ? `<div class="kids"><div class="kids-t">${title} (${list.length})</div><div class="kgrid">${list.map((c: any) => `<div class="kid ${isF(c) ? 'kf' : 'km'}">${avatar(c, 'sm')}<span>${esc(c.name)}</span></div>`).join('')}</div></div>` : '';

// ── الخريطة: بلاطات الأقمار الصناعية حول القبر ودبوس في المنتصف
function mapHtml(coord?: string | null) {
  const m = String(coord || '').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return '';
  const lat = +m[1], lon = +m[2], z = 18, n = 2 ** z;
  const fx = ((lon + 180) / 360) * n, fy = ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx), ty = Math.floor(fy), T = 256;
  let tiles = '';
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
    tiles += `<img src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty + dy}/${tx + dx}" style="left:${(dx + 1) * T}px;top:${(dy + 1) * T}px">`;
  const ox = (fx - tx + 1) * T, oy = (fy - ty + 1) * T;
  return `<div class="map"><div class="map-in" style="transform:translate(${-(ox - 130)}px,${-(oy - 95)}px)">${tiles}</div><div class="pin"></div><div class="map-c">${lat.toFixed(6)}، ${lon.toFixed(6)}</div></div>`;
}

// ── صفحة الشخص
async function personPage(k: string) {
  const p: any = people.get(k)!;
  const sb = sibtParents(p);
  const father = sb ? null : p.parentKey ? alive(p.parentKey) : null;
  const fatherText = sb ? sb.fatherName : father ? fullName(father) : null;
  const motherP = sb ? sb.mother : p.mother?.personKey ? alive(p.mother.personKey) : null;
  const motherName = motherP ? fullNamePatri(motherP) : p.mother?.name || null;
  const nf = notable.find((n) => n.personKey === k);
  const docs = archival.filter((a) => (a.taggedPersonKeys || []).includes(k)).slice(0, 4);
  const born = dateText(p.birthDate, p.year);
  const died = p.isDeceased ? dateText(p.deathDate, p.deathYear) : null;
  const he = !isF(p);

  // القصة (من البيانات فقط، بلا اختلاق)
  const story: string[] = [];
  story.push(`${he ? 'هو' : 'هي'} <b>${esc(p.name)}</b>${father ? ` ${he ? 'بن' : 'بنت'} ${esc(chainName(father, 4))}` : sb?.fatherName ? ` ${he ? 'بن' : 'بنت'} ${esc(sb.fatherName)}` : ''}، من ${esc(p.branchName || 'سلسلة الأجداد')}${sb ? `، ${he ? 'سبط' : 'سبطة'} العائلة من جهة ${he ? 'أمه' : 'أمها'}` : ''}.`);
  if (motherName) story.push(`${he ? 'أمه' : 'أمها'} ${esc(motherName)}.`);
  const parentsKin = motherP && father ? coupleKinship(motherP.key, father.key) : null;
  if (born) story.push(`${he ? 'وُلد' : 'وُلدت'} ${esc(born)}.`);
  const spouses = (p.spouses || []) as any[];
  const nW = spouses.length, nK = (he ? kidsOf(p) : kidsOfMother(p)).length;
  const wives = nW === 1 ? (he ? 'بزوجة واحدة' : 'بزوج واحد') : nW === 2 ? (he ? 'بزوجتين' : 'بزوجين') : `بـ${nW} ${he ? 'زوجات' : 'أزواج'}`;
  const kidsTxt = nK === 0 ? '' : nK === 1 ? '، ورُزق بولد واحد' : nK === 2 ? '، ورُزق بولدين' : `، ورُزق ${nK <= 10 ? `${nK} من الأبناء والبنات` : `${nK} من الأبناء والبنات`}`;
  if (nW) story.push(`${he ? 'تزوّج' : 'تزوّجت'} ${wives}${kidsTxt}.`);
  if (died) story.push(`${he ? 'توفي رحمه الله' : 'توفيت رحمها الله'} ${esc(died)}${p.burialPlace ? `، ودُفن${he ? '' : 'ت'} في ${esc(p.burialPlace)}` : ''}.`);

  // الأزواج والأبناء تحت كل زوجة/زوج
  let fam = '';
  if (he) {
    const famWives = spouses.filter((s) => s.personKey && alive(s.personKey));
    fam = spouses.map((s, i) => {
      const sp = s.personKey ? alive(s.personKey) : null;
      const rel = sp ? coupleKinship(sp.key, p.key) : null;
      const kids = kidsOfSpouse(p, s);
      return `<div class="wife"><div class="wife-h"><span class="ord">${s.spouseOrder ? ['الأولى', 'الثانية', 'الثالثة', 'الرابعة'][s.spouseOrder - 1] || s.spouseOrder : i + 1}</span><b>${esc(spouseFull(s))}</b></div>${rel ? `<div class="rel">${esc(rel)}</div>` : `<div class="rel">${sp ? 'من عائلة الفردان' : 'من خارج العائلة'}</div>`}${kidRow('أبناؤه منها', kids.filter((c: any) => !isF(c)))}${kidRow('بناته منها', kids.filter((c: any) => isF(c)))}</div>`;
    }).join('');
    const wivesWithKids = spouses.filter((s) => kidsOfSpouse(p, s).length);
    if (wivesWithKids.length >= 2) {
      const lines = [`أبناء ${wivesWithKids.map((s) => esc(s.name)).join(' وأبناء ')} <b>إخوة لأب</b>، أبوهم واحد هو ${esc(p.name)}.`];
      const fw = wivesWithKids.map((s) => (s.personKey ? alive(s.personKey) : null)).filter(Boolean);
      for (let i = 0; i < fw.length; i++) for (let j = i + 1; j < fw.length; j++) { const t = otherSide(fw[i], fw[j], 'mother'); if (t) lines.push(esc(t).replace(/أبناء خالة|أبناء خال|أبناء عم|أبناء عمة/, (m) => `<b>${m}</b>`)); }
      fam += `<p class="note">${lines.join(' ')}</p>`;
    }
    const unassigned = kidsOf(p).filter((c: any) => !spouses.some((s) => kidsOfSpouse(p, s).includes(c)));
    if (unassigned.length) fam += `<div class="wife"><div class="wife-h"><b>أبناء لم تُسجّل أمهم</b></div>${kidRow('الأبناء', unassigned.filter((c: any) => !isF(c)))}${kidRow('البنات', unassigned.filter((c: any) => isF(c)))}</div>`;
  } else {
    // السبط: الأم أولاً ثم زوجها، وأبناؤها من كل زوج
    const all = kidsOfMother(p);
    const groups = spouses.map((s) => ({ s, h: s.personKey ? alive(s.personKey) : null, kids: all.filter((c: any) => (s.personKey && c.parentKey === s.personKey)) }));
    fam = groups.map((g, i) => `<div class="wife"><div class="wife-h"><span class="ord">${i + 1}</span><b>${esc(g.h ? fullName(g.h) : g.s.name)}</b>${g.h ? avatar(g.h, 'xs') : ''}</div>${g.h ? (() => { const r = coupleKinship(g.h.key, p.key); return r ? `<div class="rel">${esc(r)}</div>` : ''; })() : ''}${kidRow('أبناؤها منه', g.kids.filter((c: any) => !isF(c)))}${kidRow('بناتها منه', g.kids.filter((c: any) => isF(c)))}</div>`).join('');
    const withKids = groups.filter((g) => g.kids.length);
    if (withKids.length >= 2) {
      const lines = [`أبناؤها من ${withKids.map((g) => esc(g.s.name)).join(' ومن ')} <b>إخوة لأم</b>، أمهم واحدة هي ${esc(p.name)}.`];
      const fh = withKids.map((g) => g.h).filter(Boolean);
      for (let i = 0; i < fh.length; i++) for (let j = i + 1; j < fh.length; j++) { const t = otherSide(fh[i], fh[j], 'father'); if (t) lines.push(esc(t).replace(/أبناء خالة|أبناء خال|أبناء عم|أبناء عمة/, (m) => `<b>${m}</b>`)); }
      fam += `<p class="note">${lines.join(' ')}</p>`;
    }
  }

  // الوفاة والقبر
  let death = '';
  if (p.isDeceased) {
    const g = p.graveImageUrl ? await fetchImg(p.graveImageUrl, `grave-${k}.jpg`) : null;
    death = `<section class="sec death"><h3>${he ? 'وفاته' : 'وفاتها'}</h3><div class="death-row"><div class="death-t">${died ? `<div><span>التاريخ:</span> ${esc(died)}</div>` : '<div>التاريخ غير مسجّل</div>'}${p.burialPlace ? `<div><span>المقبرة:</span> ${esc(p.burialPlace)}</div>` : ''}${p.ageAtDeath ? `<div><span>العمر:</span> ${p.ageAtDeath} سنة</div>` : ''}</div>${g ? `<img class="grave" src="${g}">` : ''}${mapHtml(p.graveMapUrl)}</div></section>`;
  }
  // الوثائق
  let docsHtml = '';
  if (docs.length) {
    const items = [];
    for (const [i, d] of docs.entries()) { const f = await fetchImg(d.url, `doc-${k}-${i}.jpg`); if (f) items.push(`<figure><img src="${f}"><figcaption>${esc(d.title)}</figcaption></figure>`); }
    if (items.length) docsHtml = `<section class="sec"><h3>من الوثائق والصور</h3><div class="docs">${items.join('')}</div></section>`;
  }
  const crest = nf ? `<section class="sec notable"><h3>من أعلام العائلة</h3><p>${esc(nf.title || '')}${nf.bio ? ` — ${esc(String(nf.bio).slice(0, 600))}` : ''}</p></section>` : '';

  return `<div class="page"><div class="frame">
    <div class="runhead"><span><img src="file://${ROOT}/public/notification-icon.png">أنساب عائلة الفردان</span><span>${esc(p.branchName || 'سلسلة الأجداد')}</span></div>
    <header class="ph">${avatar(p, 'lg')}<div><div class="nm">${esc(p.name)}</div><div class="chips"><span>${esc(p.branchName || 'سلسلة الأجداد')}</span>${p.isDeceased ? `<span>${he ? 'رحمه الله' : 'رحمها الله'}</span>` : ''}</div></div></header>
    <section class="sec lineage"><div class="lin-row">${father ? avatar(father, 'sm') : ''}<div><div class="lbl">${he ? 'أبوه' : 'أبوها'}</div><div class="val">${esc(fatherText || '—')}</div></div></div>${motherName ? `<div class="lin-row">${avatar({ gender: 'f' }, 'sm')}<div><div class="lbl">${he ? 'أمه' : 'أمها'}</div><div class="val">${esc(motherName)}</div></div></div>` : ''}${parentsKin ? `<div class="rel par">صلة النسب بين ${he ? 'والديه' : 'والديها'}: ${esc(parentsKin)}</div>` : ''}</section>
    <section class="sec story"><p>${story.join(' ')}</p></section>
    ${crest}
    ${fam ? `<section class="sec"><h3>${he ? 'زوجاته وأبناؤه' : 'أزواجها وأبناؤها'}</h3>${fam}</section>` : ''}
    ${death}${docsHtml}
    <footer class="pf"><span>كتاب عائلة الفردان</span><span class="pn"></span></footer>
  </div></div>`;
}

// ── العيّنة
const sample = ['o152', 'o110', 'o485', 'o238', 'adau_o3_fidha', 'amvocknthle0mou'].filter((k) => alive(k));
const firstKid = kidsOf(people.get('o110')).find((c: any) => !isF(c) && kidsOf(c).length);
if (firstKid && !sample.includes(firstKid.key)) sample.push(firstKid.key);
const extra = kidsOf(people.get('o238')).find((c: any) => !isF(c) && !kidsOf(c).length);
if (extra) sample.push(extra.key);
sample.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));

const lineage: any[] = [];
for (let c: any = people.get('am_mvzm8u6pyafp'); c; c = c.parentKey ? people.get(c.parentKey) : null) lineage.unshift(c);
const cover = `<div class="page cover"><div class="frame"><img class="logo" src="file://${ROOT}/public/notification-icon.png"><img class="title" src="file://${ROOT}/public/family-title.webp"><div class="sub">ذرية الفردان الكرزكاني — كرزكان، البحرين</div><div class="sub2">من الجد الأكبر الشيخ علي إلى آخر حفيد<br>${[...people.values()].filter((p: any) => !p.deleted).length} فرداً</div><div class="sample">نسخة تجريبية — صفحات مختارة</div></div></div>`;
const intro = `<div class="page"><div class="frame"><h2>المقدمة: الجذور</h2><p class="story">يبدأ نسب عائلة الفردان من الجد الأكبر <b>الشيخ علي الكرزكاني</b>، ويتسلسل إلى الجد الجامع <b>الفردان</b> الذي تفرّعت منه الذريات. وفي هذا الكتاب يُذكر كل فرد في موضعه من الذرية، من الأكبر إلى الأصغر، مع أبيه وأمه وزوجاته وأبنائه وبناته، وما وُثّق من تواريخ وقبور ووثائق.</p>
<div class="chain">${lineage.map((x: any, i: number) => `<div class="ch"><span class="g">${i + 1}</span>${esc(x.name)}</div>`).join('<div class="arr">↓</div>')}</div>
<h3>الذريات</h3><div class="branches">${[...people.get('am_mvzm8u6pyafp')!.childrenKeys.map(alive), alive('oF')].filter(Boolean).map((b: any) => `<div class="br"><b>ذرية ${esc(b.name)}</b><span>${b.childrenKeys.filter(alive).length} أبناء مباشرون</span></div>`).join('')}</div>
<footer class="pf"><span>كتاب عائلة الفردان</span><span class="pn"></span></footer></div></div>`;

(async () => {
  const only = (process.env.BOOK_ONLY || '').split(',').filter(Boolean);
  if (only.length) {
    const pg: string[] = [];
    for (const k of only) pg.push(await personPage(k));
    const css1 = fs.readFileSync(`${OUT}/book.css`, 'utf8');
    fs.writeFileSync(`${OUT}/book.html`, `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Alexandria:wght@600;800&family=Amiri:wght@400;700&family=Readex+Pro:wght@400;600&display=swap" rel="stylesheet"><style>${css1}</style></head><body>${pg.join('\n')}<script>document.querySelectorAll('.pn').forEach((e)=>e.textContent='');</script></body></html>`);
    console.log('only', only.map((k) => people.get(k)?.name).join('، '));
    return;
  }
  const pages: string[] = [cover, intro];
  for (const k of sample) pages.push(await personPage(k));
  const idx = `<div class="page"><div class="frame"><h2>فهرس الأفراد بترتيب الذرية</h2><p class="hint">من الأكبر إلى الأصغر، كما وردوا في الكتاب (العيّنة فقط)</p><ol class="index">${sample.map((k, i) => { const p: any = people.get(k); return `<li><span>${esc(fullName(p))}</span><i></i><b>${i + 3}</b></li>`; }).join('')}</ol><footer class="pf"><span>كتاب عائلة الفردان</span><span class="pn"></span></footer></div></div>`;
  pages.push(idx);
  const css = fs.readFileSync(`${OUT}/book.css`, 'utf8');
  fs.writeFileSync(`${OUT}/book.html`, `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Alexandria:wght@600;800&family=Amiri:wght@400;700&family=Readex+Pro:wght@400;600&display=swap" rel="stylesheet"><style>${css}</style></head><body>${pages.join('\n')}<script>document.querySelectorAll('.page').forEach((pg,i)=>{const e=pg.querySelector('.pn'); if(e) e.textContent=i+1;});</script></body></html>`);
  console.log('pages', pages.length, 'persons', sample.map((k) => people.get(k)!.name).join('، '));
})();
