import { ProcessedPerson } from '../types/family';
import { normalizeArabic } from './treeManager';
import { formatPersonDisplayName } from './kinshipAnalyzer';

/**
 * محرك صلة القرابة (الإصدار الجديد)
 * ─────────────────────────────────
 * - يصعد من الطرفين عبر الأب والأم معاً (لا الأب فقط).
 * - يجد كل نقاط الالتقاء، ويعرض الأقرب أولاً ثم القرابات الأخرى.
 * - يفرّق بين: الشقيق، الأخ من الأب، الأخ من الأم.
 * - يضيف المصاهرة المباشرة (زوج، زوجة الأب، أخو الزوجة...).
 * - يقرأ الشجرة فقط ولا يغيّر أي بيانات.
 */

export interface KinRelation {
  kind: 'blood' | 'marriage';
  /** قرابة بعيدة تُذكر عبر الآباء/الأجداد (تُعرض مطوية) */
  distant?: boolean;
  /** الجملة الكاملة، مثل: «فاطمة» أخت «صادق» من الأم */
  sentence: string;
  /** نفس القرابة من جهة الطرف الثاني (إن كانت مختلفة) */
  reverse?: string;
  /** خطوات «كيف؟» */
  how: string[];
  /** سطر مبسّط: أين يلتقيان */
  meet?: string;
  /** للترتيب: الأقرب أولاً */
  rank: number;
  /** مفاتيح الأشخاص في الطريق (للانتقال إليهم) */
  pathKeys: string[];
}

export interface KinshipAnswer {
  same: boolean;
  relations: KinRelation[];
  notes: string[];
}

type P = ProcessedPerson;
type People = Map<string, P>;

// ───────────── فهارس تُبنى مرة واحدة لكل نسخة من الشجرة ─────────────
interface Index {
  spouses: Map<string, Set<string>>;
  children: Map<string, Set<string>>;
}
const indexCache = new WeakMap<People, Index>();

function getIndex(people: People): Index {
  const hit = indexCache.get(people);
  if (hit) return hit;
  const spouses = new Map<string, Set<string>>();
  const children = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, v: string) => {
    if (!m.has(k)) m.set(k, new Set());
    m.get(k)!.add(v);
  };
  people.forEach(p => {
    if (p.deleted) return;
    (p.spouses || []).forEach(s => {
      const o = s.personKey ? people.get(s.personKey) : undefined;
      if (o && !o.deleted && o.key !== p.key) {
        add(spouses, p.key, o.key);
        add(spouses, o.key, p.key);
      }
    });
    const { father, mother } = parentsOf(p, people);
    if (father) add(children, father.key, p.key);
    if (mother) add(children, mother.key, p.key);
  });
  const idx = { spouses, children };
  indexCache.set(people, idx);
  return idx;
}

/** الأب والأم المسجلان في الشجرة (أبناء البنات مسجلون تحت أمهاتهم) */
export function parentsOf(p: P, people: People): { father?: P; mother?: P } {
  const out: { father?: P; mother?: P } = {};
  const par = p.parentKey ? people.get(p.parentKey) : undefined;
  if (par && !par.deleted) {
    if (par.gender === 'f') out.mother = par;
    else out.father = par;
  }
  const mk = p.mother?.personKey;
  if (!out.mother && mk) {
    const m = people.get(mk);
    if (m && !m.deleted && m.key !== p.key) out.mother = m;
  }
  return out;
}

/** هوية الأم: الشخص المربوط، أو الاسم إن كانت من خارج العائلة */
function motherId(p: P, people: People): string | null {
  const { mother } = parentsOf(p, people);
  if (mother) return mother.key;
  const n = p.mother?.name?.trim();
  return n ? `n:${normalizeArabic(n)}` : null;
}
function fatherId(p: P, people: People): string | null {
  return parentsOf(p, people).father?.key || null;
}

// ───────────── الصعود عبر الأب والأم ─────────────
const MAX_DEPTH = 16;
const MAX_PATHS_PER_ANCESTOR = 6;

/** كل الطرق من الشخص إلى كل جد/جدة: [الشخص، والده/والدته، ...، الجد] */
function ancestorPaths(start: P, people: People): Map<string, P[][]> {
  const map = new Map<string, P[][]>();
  map.set(start.key, [[start]]);
  let frontier: P[][] = [[start]];
  for (let depth = 0; depth < MAX_DEPTH && frontier.length; depth++) {
    const next: P[][] = [];
    for (const path of frontier) {
      const cur = path[path.length - 1];
      const { father, mother } = parentsOf(cur, people);
      for (const par of [father, mother]) {
        if (!par || path.some(x => x.key === par.key)) continue;
        const list = map.get(par.key) || [];
        if (list.length >= MAX_PATHS_PER_ANCESTOR) continue;
        const np = [...path, par];
        list.push(np);
        map.set(par.key, list);
        next.push(np);
      }
    }
    frontier = next;
  }
  return map;
}

// ───────────── أدوات اللغة ─────────────
const isF = (p?: P | null) => p?.gender === 'f';

export function createKinshipEngine(people: People, isPrivacyRestricted: boolean) {
  const dn = (p: P) => formatPersonDisplayName(p, people, isPrivacyRestricted);
  const q = (p: P) => `«${dn(p)}»`;

  /** «rel» أخ/أخت لـ «via»: عم/عمة إن كان via رجلاً، وخال/خالة إن كانت امرأة */
  const uncleWord = (rel: P, via: P) => (isF(rel) ? (isF(via) ? 'خالة' : 'عمة') : isF(via) ? 'خال' : 'عم');
  /** دور الأب/الأم بالنسبة للابن: أبوه، أمها... */
  const roleUp = (child: P, parent: P) => (isF(parent) ? 'أم' : 'أبو') + (isF(child) ? 'ها' : 'ه');
  /** وصف جد على بُعد k أجيال: والد، جدة، جد أعلى... */
  const elderNoun = (k: number, elder: P) =>
    k === 1 ? (isF(elder) ? 'والدة' : 'والد') : isF(elder) ? 'جدة' : 'جد';

  // نوع الأخوّة بين شخصين يلتقيان في «anc»
  const siblingKind = (x: P, y: P, full: boolean, anc: P): 'full' | 'father' | 'mother' | '' => {
    if (full) return 'full';
    if (!isF(anc)) {
      const mx = motherId(x, people);
      const my = motherId(y, people);
      if (mx && my) return mx === my ? 'full' : 'father';
      return '';
    }
    const fx = fatherId(x, people);
    const fy = fatherId(y, people);
    if (fx && fy) return fx === fy ? 'full' : 'mother';
    return '';
  };

  const COVERED = new Set(['1,1', '1,2', '1,3', '2,1', '3,1', '2,2', '2,3', '3,2', '2,4', '4,2']);

  /**
   * اسم القرابة لطريقين متباعدين يلتقيان في الجد.
   * pa: [A ... الجد]  و pb: [B ... الجد]
   */
  const namePhrase = (pa: P[], pb: P[], kind: ReturnType<typeof siblingKind>, subj?: string, obj?: string): string => {
    const A = pa[0];
    const B = pb[0];
    const S = subj || q(A);
    const O = obj || q(B);
    const vb = (m: string, f: string) => (isF(A) ? f : m);
    const sufB = isF(B) ? 'ها' : 'ه';
    const a = pa.length - 1;
    const b = pb.length - 1;

    // A جدٌّ لـ B
    if (a === 0) {
      if (b === 1) return `${S} ${vb('والد', 'والدة')} ${O}`;
      const side = isF(pb[1]) ? ` من جهة ${'أم' + sufB}` : '';
      if (b === 2) return `${S} ${vb('جد', 'جدة')} ${O}${side}`;
      if (b === 3) return `${S} ${vb('والد', 'والدة')} ${isF(pb[2]) ? 'جدة' : 'جد'} ${O}${side}`;
      return `${S} ${vb('جد', 'جدة')} ${O} الأعلى (قبل ${b} أجيال)${side}`;
    }
    // A من أحفاد B
    if (b === 0) {
      if (a === 1) return `${S} ${vb('ابن', 'ابنة')} ${O}`;
      if (a === 2) return `${S} ${vb('حفيد', 'حفيدة')} ${O} (${vb('ابن', 'ابنة')} ${isF(pa[1]) ? 'ابنت' : 'ابن'}${sufB})`;
      if (a === 3) return `${S} ${vb('ابن', 'ابنة')} ${isF(pa[1]) ? 'حفيدة' : 'حفيد'} ${O}`;
      return `${S} من أحفاد ${O} (بعد ${a} أجيال)`;
    }

    const key = `${a},${b}`;
    if (!COVERED.has(key)) {
      // نصعد بالطرف الأطول حتى نصل إلى قرابة معروفة الاسم، ونذكر من نقصد
      let kA = 0;
      let kB = 0;
      if (Math.min(a, b) >= 2) {
        kA = kB = Math.min(a, b) - 2;
      }
      let ra = a - kA;
      let rb = b - kB;
      if (!COVERED.has(`${ra},${rb}`)) {
        if (rb > ra) kB += rb - (ra === 1 ? 2 : ra === 2 ? 2 : ra);
        else kA += ra - (rb === 1 ? 2 : rb === 2 ? 2 : rb);
        ra = a - kA;
        rb = b - kB;
      }
      const X = pa[kA];
      const Y = pb[kB];
      const subjL = kA > 0 ? `${q(X)} (${elderNoun(kA, X)} ${S}${kA >= 3 ? ' الأعلى' : ''})` : S;
      const objL = kB > 0 ? `${q(Y)} (${elderNoun(kB, Y)} ${O}${kB >= 3 ? ' الأعلى' : ''})` : O;
      return namePhrase(pa.slice(kA), pb.slice(kB), kind, subjL, objL);
    }

    if (a === 1 && b === 1) {
      if (kind === 'full') return `${S} ${vb('شقيق', 'شقيقة')} ${O}`;
      if (kind === 'father') return `${S} ${vb('أخو', 'أخت')} ${O} من الأب`;
      if (kind === 'mother') return `${S} ${vb('أخو', 'أخت')} ${O} من الأم`;
      return `${S} ${vb('أخو', 'أخت')} ${O}`;
    }
    if (a === 1 && b === 2) return `${S} ${uncleWord(A, pb[1])} ${O}`;
    if (a === 1 && b === 3) return `${S} ${uncleWord(A, pb[2])} ${isF(pb[1]) ? 'والدة' : 'والد'} ${O}`;
    if (a === 2 && b === 1) return `${S} ${vb('ابن', 'ابنة')} ${isF(pa[1]) ? 'أخت' : 'أخ'} ${O}`;
    if (a === 3 && b === 1) return `${S} ${vb('حفيد', 'حفيدة')} ${isF(pa[2]) ? 'أخت' : 'أخ'} ${O}`;
    if (a === 2 && b === 2) return `${S} ${vb('ابن', 'ابنة')} ${uncleWord(pa[1], pb[1])} ${O}`;
    if (a === 2 && b === 3)
      return `${S} ${vb('ابن', 'ابنة')} ${uncleWord(pa[1], pb[2])} ${isF(pb[1]) ? 'والدة' : 'والد'} ${O}`;
    if (a === 3 && b === 2)
      return `${S} ${vb('ابن', 'ابنة')} ${isF(pa[1]) ? 'ابنة' : 'ابن'} ${uncleWord(pa[2], pb[1])} ${O}`;
    if (a === 2 && b === 4)
      return `${S} ${vb('ابن', 'ابنة')} ${uncleWord(pa[1], pb[3])} ${isF(pb[2]) ? 'جدة' : 'جد'} ${O}`;
    // (4,2)
    return `${S} ${vb('حفيد', 'حفيدة')} ${isF(pa[2]) ? 'ابنة' : 'ابن'} ${uncleWord(pa[3], pb[1])} ${O}`;
  };

  /** خطوات «كيف؟»: سلسلة من الشخص صعوداً */
  const chainUp = (path: P[], topLabel?: string) =>
    path
      .map((p, i) => (i === 0 ? q(p) : `${roleUp(path[i - 1], p)} ${i === path.length - 1 && topLabel ? topLabel : q(p)}`))
      .join(' ← ');

  const siblingLine = (x: P, y: P, kind: ReturnType<typeof siblingKind>, anc: P, anc2?: P) => {
    const both = isF(x) && isF(y) ? 'أختان' : 'إخوة';
    if (kind === 'full') {
      const parents = anc2 ? `، ${isF(x) && isF(y) ? 'ابنتا' : 'أبناء'} ${q(isF(anc) ? anc2 : anc)} و${q(isF(anc) ? anc : anc2)}` : '';
      return `${q(x)} و${q(y)} ${both} أشقاء${parents}.`;
    }
    if (kind === 'father') return `${q(x)} و${q(y)} ${both} من الأب، أبوهما ${q(anc)}، والأم مختلفة.`;
    if (kind === 'mother') return `${q(x)} و${q(y)} ${both} من الأم، أمهما ${q(anc)}، والأب مختلف.`;
    return `${q(x)} و${q(y)} ${both}، ${isF(anc) ? 'أمهما' : 'أبوهما'} ${q(anc)}.`;
  };

  // ───────────── التحليل ─────────────
  const analyze = (keyA: string, keyB: string): KinshipAnswer | null => {
    const A = people.get(keyA);
    const B = people.get(keyB);
    if (!A || !B) return null;
    if (A.key === B.key) return { same: true, relations: [], notes: [] };

    const PA = ancestorPaths(A, people);
    const PB = ancestorPaths(B, people);

    interface Raw { pa: P[]; pb: P[]; anc2?: P }
    const raws: Raw[] = [];
    PA.forEach((pathsA, ancKey) => {
      const pathsB = PB.get(ancKey);
      if (!pathsB) return;
      for (const pa of pathsA) {
        const below = new Set(pa.slice(0, -1).map(x => x.key));
        for (const pb of pathsB) {
          // طريقان يتفرعان من هذا الجد بالضبط (لا يلتقيان قبله)
          if (pb.slice(0, -1).some(x => below.has(x.key))) continue;
          raws.push({ pa, pb });
        }
      }
    });

    // دمج الأب والأم: نفس الطريق تحتهما = إخوة أشقاء في نقطة التفرع
    const merged = new Map<string, Raw>();
    for (const r of raws) {
      const lowKey =
        r.pa.length > 1 && r.pb.length > 1
          ? `${r.pa.slice(0, -1).map(x => x.key).join('>')}|${r.pb.slice(0, -1).map(x => x.key).join('>')}`
          : `${r.pa.map(x => x.key).join('>')}|${r.pb.map(x => x.key).join('>')}`;
      const prev = merged.get(lowKey);
      if (!prev) merged.set(lowKey, r);
      else if (!prev.anc2 && prev.pa[prev.pa.length - 1].key !== r.pa[r.pa.length - 1].key) {
        // نجعل الأب هو الممثل، والأم ثانياً
        const top = r.pa[r.pa.length - 1];
        if (isF(prev.pa[prev.pa.length - 1]) && !isF(top)) merged.set(lowKey, { ...r, anc2: prev.pa[prev.pa.length - 1] });
        else prev.anc2 = top;
      }
    }

    const relations: KinRelation[] = [];
    const seen = new Set<string>();
    merged.forEach(r => {
      const a = r.pa.length - 1;
      const b = r.pb.length - 1;
      const anc = r.pa[a];
      const how: string[] = [];
      let kind: ReturnType<typeof siblingKind> = '';
      if (a >= 1 && b >= 1) {
        const sA = r.pa[a - 1];
        const sB = r.pb[b - 1];
        kind = siblingKind(sA, sB, !!r.anc2, anc);
        const topLabel = r.anc2 ? `${q(anc)} (و${q(r.anc2)})` : undefined;
        how.push(chainUp(r.pa, topLabel));
        how.push(chainUp(r.pb, topLabel));
        if (!(a === 1 && b === 1)) how.push(siblingLine(sA, sB, kind, anc, r.anc2));
        else how.push(siblingLine(A, B, kind, anc, r.anc2));
      } else {
        how.push(a === 0 ? chainUp(r.pb) : chainUp(r.pa));
      }
      const sentence = namePhrase(r.pa, r.pb, kind);
      if (seen.has(sentence)) return;
      seen.add(sentence);
      const reverse = a !== b || A.gender !== B.gender ? namePhrase(r.pb, r.pa, kind) : undefined;
      const distant = a >= 1 && b >= 1 && !COVERED.has(`${a},${b}`);
      const gen = (n: number) => (n === 1 ? 'جيل واحد' : n === 2 ? 'جيلان' : n <= 10 ? `${n} أجيال` : `${n} جيلاً`);
      const top = r.anc2 ? `${q(anc)} و${q(r.anc2)}` : q(anc);
      const meet =
        a >= 1 && b >= 1
          ? `يلتقيان في ${top}: ${a === b ? `على بُعد ${gen(a)} من كل منهما` : `على بُعد ${gen(a)} من ${q(A)} و${gen(b)} من ${q(B)}`}.`
          : undefined;
      relations.push({
        kind: 'blood',
        distant,
        meet,
        sentence,
        reverse,
        how,
        rank: (distant ? 20000 : 0) + (a + b) * 100 + Math.max(a, b) * 10 + (kind === 'full' ? 0 : 1),
        pathKeys: [...r.pa.map(x => x.key), ...r.pb.slice(0, -1).reverse().map(x => x.key)]
      });
    });

    // ───────────── المصاهرة المباشرة ─────────────
    const idx = getIndex(people);
    const sp = (p: P) => [...(idx.spouses.get(p.key) || [])].map(k => people.get(k)!).filter(Boolean);
    const kids = (p: P) => [...(idx.children.get(p.key) || [])].map(k => people.get(k)!).filter(Boolean);
    const par = (p: P) => {
      const { father, mother } = parentsOf(p, people);
      return [father, mother].filter(Boolean) as P[];
    };
    const sibs = (p: P) => {
      const out = new Map<string, P>();
      par(p).forEach(pp => kids(pp).forEach(c => c.key !== p.key && out.set(c.key, c)));
      return [...out.values()];
    };
    const vbA = (m: string, f: string) => (isF(A) ? f : m);
    const addM = (sentence: string, how: string, rank: number, keys: string[]) => {
      if (seen.has(sentence)) return;
      seen.add(sentence);
      relations.push({ kind: 'marriage', sentence, how: [how], rank: 10000 + rank, pathKeys: keys });
    };
    const parB = par(B);
    const parA = par(A);

    if (sp(A).some(s => s.key === B.key)) addM(`${q(A)} ${vbA('زوج', 'زوجة')} ${q(B)}`, `${q(A)} و${q(B)} زوجان.`, 1, [A.key, B.key]);
    parB.forEach(pp => {
      if (sp(pp).some(s => s.key === A.key) && !parB.some(x => x.key === A.key))
        addM(
          `${q(A)} ${vbA('زوج', 'زوجة')} ${isF(pp) ? 'والدة' : 'والد'} ${q(B)}`,
          `${q(pp)} ${roleUp(B, pp)} ${q(B)}، و${q(A)} ${vbA('زوجها', 'زوجته')}.`,
          2,
          [A.key, pp.key, B.key]
        );
    });
    parA.forEach(pp => {
      if (sp(pp).some(s => s.key === B.key) && !parA.some(x => x.key === B.key))
        addM(
          `${q(A)} ${vbA('ابن', 'ابنة')} ${isF(pp) ? 'زوجة' : 'زوج'} ${q(B)}`,
          `${q(pp)} ${roleUp(A, pp)} ${q(A)}، و${q(B)} ${isF(pp) ? 'زوجها' : 'زوجته'}.`,
          2,
          [A.key, pp.key, B.key]
        );
    });
    sp(B).forEach(s => {
      if (par(s).some(x => x.key === A.key))
        addM(
          `${q(A)} ${vbA('والد', 'والدة')} ${isF(s) ? 'زوجة' : 'زوج'} ${q(B)}`,
          `${q(s)} ${isF(s) ? 'زوجة' : 'زوج'} ${q(B)}، و${q(A)} ${roleUp(s, A)}.`,
          3,
          [A.key, s.key, B.key]
        );
      if (sibs(s).some(x => x.key === A.key))
        addM(
          `${q(A)} ${vbA('أخو', 'أخت')} ${isF(s) ? 'زوجة' : 'زوج'} ${q(B)}`,
          `${q(s)} ${isF(s) ? 'زوجة' : 'زوج'} ${q(B)}، و${q(A)} ${isF(A) ? 'أخت' : 'أخو'}${isF(s) ? 'ها' : 'ه'}.`,
          4,
          [A.key, s.key, B.key]
        );
    });
    // أبناء الزوجين من زواج آخر: «فاطمة» ابنة «شيخة» زوجة والد «حسين»
    parA.forEach(pa => {
      parB.forEach(pb => {
        if (pa.key === pb.key || parA.some(x => x.key === pb.key) || parB.some(x => x.key === pa.key)) return;
        if (!sp(pa).some(s => s.key === pb.key)) return;
        addM(
          `${q(A)} ${vbA('ابن', 'ابنة')} ${q(pa)} ${isF(pa) ? 'زوجة' : 'زوج'} ${isF(pb) ? 'والدة' : 'والد'} ${q(B)}`,
          `${q(pa)} ${roleUp(A, pa)} ${q(A)}، و${q(pb)} ${roleUp(B, pb)} ${q(B)}، وهما زوجان.`,
          5,
          [A.key, pa.key, pb.key, B.key]
        );
      });
    });
    kids(B).forEach(c => {
      if (sp(c).some(s => s.key === A.key))
        addM(
          `${q(A)} ${vbA('زوج', 'زوجة')} ${isF(c) ? 'ابنة' : 'ابن'} ${q(B)}`,
          `${q(c)} ${isF(c) ? 'ابنة' : 'ابن'} ${q(B)}، و${q(A)} ${isF(A) ? 'زوجته' : 'زوجها'}.`,
          3,
          [A.key, c.key, B.key]
        );
    });
    sibs(B).forEach(s => {
      if (sp(s).some(x => x.key === A.key))
        addM(
          `${q(A)} ${vbA('زوج', 'زوجة')} ${isF(s) ? 'أخت' : 'أخ'} ${q(B)}`,
          `${q(s)} ${isF(s) ? 'أخت' : 'أخو'} ${q(B)}، و${q(A)} ${isF(A) ? 'زوجته' : 'زوجها'}.`,
          4,
          [A.key, s.key, B.key]
        );
    });

    relations.sort((x, y) => x.rank - y.rank);

    // ───────────── ملاحظات نقص البيانات ─────────────
    const notes: string[] = [];
    for (const p of [A, B]) {
      if (!motherId(p, people) && p.generation >= 9) {
        notes.push(`والدة ${q(p)} غير مسجلة في الشجرة، فقد توجد قرابة من جهتها لا تظهر هنا.`);
      }
    }
    return { same: false, relations: relations.slice(0, 8), notes };
  };

  return { analyze };
}

/** نص قصير للنسخ والقراءة بالصوت */
export function kinshipAnswerToText(ans: KinshipAnswer): string {
  if (ans.same) return 'نفس الشخص.';
  if (!ans.relations.length) return 'لم نجد قرابة دم أو مصاهرة مباشرة مسجلة في الشجرة.';
  const [first, ...rest] = ans.relations;
  const strip = (s: string) => s.replace(/[«»]/g, '');
  let t = `${strip(first.sentence)}.`;
  if (first.reverse) t += ` و${strip(first.reverse)}.`;
  const close = rest.filter(r => !r.distant).slice(0, 4);
  if (close.length) t += ` وأيضاً: ${close.map(r => strip(r.sentence)).join('، و')}.`;
  return t;
}

