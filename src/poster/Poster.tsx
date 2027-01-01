import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { FamilyTreeProcessed } from '../types/family';
import { BackButton, HeritageAlert, HeritageButton as Button, HeritageCard, HeritageField, HeritageInput, HeritageSearch, HeritageSelect, HeritageTabs, PageHeader } from '../design-system';
import { ChevronDown, ChevronUp, Copy, Download, FileDown, Image as ImageIcon, Printer, RotateCcw, Undo2 } from '../icons';
import { useBackLayers } from '../fardan3d/useBackLayers';
import { buildTree, chosenIn, decodeChoice, descendants, encodeChoice, EVERY, fullName, ideas, indexMen, lineage, linkCode, MAX_SEATS, MIN_SEATS, MISMATCH, rootsOf, searchMen, spineOf, without, withPath, type Man, type Tree } from './model';
import { admit, begin, cleanTitle, count, deepest, depthName, retarget, SCOPES, titleOf, toggle, type Design, type Index, type Refusal } from './design';
import { PAPERS, smallest, suggest, type Order, type Paper } from './layout';
import { drawLarge, svgFile } from './art';
import type { Look } from './scene';
import { posterPdf } from './pdf';
import { face, type FaceMap } from './faces';
import { useLayout } from './useLayout';
import { FullScreen, Viewer } from './Viewer';

type Props = { registry: FamilyTreeProcessed; root: string; allowed: boolean; unlock: () => void; /** الصفحة التي جاء منها */ from: string; back: () => void };

const SITE = 'https://alfardanfamily.com/';
const num = (n: number) => n.toLocaleString('en-US');
const names = (n: number) => (n === 1 ? 'اسم واحد' : n === 2 ? 'اسمان' : n % 100 > 2 && n % 100 < 11 ? `${num(n)} أسماء` : `${num(n)} اسماً`);
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const arabic = (e: unknown, other: string) => (e instanceof Error && /[\u0600-\u06ff]/.test(e.message) ? e.message : other);

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const png = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(Error('تعذّر حفظ الصورة.'))), 'image/png'));

/** ملف أعدّه المالك للشجرة كاملة، يُنزَّل كما هو ولا يتغير باختيارات المصمّم */
const FullTree = () => (
  <HeritageCard className="p-4 md:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
    <div className="space-y-1">
      <h2 className="font-bold">شجرة عائلة الفردان كاملة</h2>
      <p className="text-sm">من الجد فردان، في ملف واحد جاهز للطباعة. PDF بحجم 20 ميغابايت.</p>
    </div>
    <a className="hds-btn hds-btn--gold flex-shrink-0" href={`${import.meta.env.BASE_URL}poster/fardan-full-tree.pdf`} download="شجرة-عائلة-الفردان-كاملة.pdf">
      <FileDown className="w-5 h-5" />
      تنزيل الشجرة كاملة
    </a>
  </HeritageCard>
);

export default function Poster(props: Props) {
  return (
    <section dir="rtl" className="max-w-7xl mx-auto p-3 md:p-6 space-y-4 pb-32">
      <BackButton label={props.from} onClick={props.back} />
      <PageHeader title="صمّم لوحة شجرة عائلتك" subtitle="اختر فرع عائلتك، ورتّب أغصانه، ثم نزّله لوحة جاهزة للطباعة." />
      {props.allowed ? (
        <>
          <FullTree />
          <Studio registry={props.registry} root={props.root} />
        </>
      ) : (
        <HeritageCard className="p-5 space-y-4">
          <p>هذه اللوحات لأفراد العائلة. افتح وضع العائلة لعرض اللوحة أو تصميمها.</p>
          <Button onClick={props.unlock}>أنا من العائلة</Button>
        </HeritageCard>
      )}
    </section>
  );
}

type Stage = '1' | '2' | '3';

function Studio({ registry, root }: Pick<Props, 'registry' | 'root'>) {
  const { index, problem } = useMemo(() => {
    try {
      return { index: indexMen(registry.people, root) as Index, problem: '' };
    } catch {
      return { index: null, problem: 'لم تكتمل مزامنة السجل بعد. انتظر لحظات ثم أعد المحاولة.' };
    }
  }, [registry, root]);
  if (!index) return <HeritageCard className="p-5"><p role="status">{problem}</p></HeritageCard>;
  return <Designer index={index} root={root} roots={rootsOf(registry.people, root)} photoOf={(id) => registry.people.get(id)?.photo || null} />;
}

/** لوحة الرابط إن وُجد وصحّ */
function fromLink(index: Index): { design: Design | null; error: string } {
  const code = linkCode(location.hash);
  if (!code) return { design: null, error: '' };
  try {
    const { stale, seats, base, tip, chosen, hidden } = decodeChoice(index, code);
    const design: Design = { me: tip, base, tip, chosen, hidden, seats, title: '', order: 'balance' };
    if (!stale) return { design, error: '' };
    return { design, error: 'تغيّر سجل هذا الفرع بعد إعداد الرابط. فتحنا الفرع نفسه، فاختر الأسماء من جديد.' };
  } catch (e) {
    return { design: null, error: arabic(e, 'الرابط غير صالح') + '. ابدأ لوحة جديدة.' };
  }
}

function Designer({ index, root, roots, photoOf }: { index: Index; root: string; roots: string[]; photoOf: (id: string) => string | null }) {
  const [withFaces, setWithFaces] = useState(false);
  const [faces, setFaces] = useState<FaceMap>(new Map());
  const [loading, setLoading] = useState(false);
  const [opened] = useState(() => fromLink(index));
  const [design, setDesign] = useState<Design | null>(opened.design);
  const [past, setPast] = useState<(Design | null)[]>([]);
  const [stage, setStage] = useState<Stage>(opened.design ? (opened.error ? '2' : '3') : '1');
  const [linkError, setLinkError] = useState(opened.error);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [full, setFull] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [seed, setSeed] = useState(0);
  const [mark, setMark] = useState<'poster' | 'site'>('poster');
  const [onSheet, setOnSheet] = useState(false);
  const desk = useDesk();
  const head = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const go = useCallback((s: Stage) => { moved.current = true; setStage(s); setRefusal(null); }, []);
  // زر الرجوع في الهاتف: يغلق ملء الشاشة، ثم يعود مرحلة، ثم يخرج إلى الشجرة
  useBackLayers(Number(stage) - 1 + (full ? 1 : 0), () => (full ? setFull(false) : go(stage === '3' ? '2' : '1')));
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    head.current?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  }, [stage]);

  // رابط آخر يُفتح في الصفحة نفسها
  const current = useRef(index);
  current.current = index;
  useEffect(() => {
    const next = () => {
      if (!linkCode(location.hash)) return;
      const o = fromLink(current.current);
      setLinkError(o.error);
      setPast([]);
      setRefusal(null);
      setFocus(null);
      setSeed(0);
      setDesign(o.design);
      setStage(o.design ? (o.error ? '2' : '3') : '1');
    };
    window.addEventListener('hashchange', next);
    return () => window.removeEventListener('hashchange', next);
  }, []);

  /** كل تغيير يمر من هنا: يُرفض ما يتجاوز السعة، ويُحفظ ما قبله للتراجع */
  function change(next: Design, merge = false) {
    const no = admit(index, next);
    if (no) return setRefusal(no);
    if (!merge) setPast((p) => [...p.slice(-39), design]);
    setDesign(next);
    setRefusal(null);
    setFocus(null);
    setSeed(0);
    setLinkError('');
    if (linkCode(location.hash)) history.replaceState(history.state, '', location.pathname + location.search);
  }
  function undo() {
    if (!past.length) return;
    const before = past[past.length - 1];
    setPast(past.slice(0, -1));
    setDesign(before);
    setRefusal(null);
    setFocus(null);
    if (!before) go('1');
  }

  // نسخة ثابتة: تحديث في مكان آخر من السجل لا يعيد ترتيب اللوحة
  const { tree: raw, problem } = useMemo<{ tree: Tree | null; problem: string }>(() => {
    if (!design) return { tree: null, problem: '' };
    try {
      return { tree: buildTree(index, design), problem: '' };
    } catch (e) {
      const text = arabic(e, '');
      return { tree: null, problem: text === MISMATCH ? text : 'تغيّر السجل منذ إعداد هذه اللوحة. ابدأ الاختيار من جديد.' };
    }
  }, [index, design?.base, design?.tip, design?.chosen, design?.hidden]);
  const held = useRef<{ key: string; tree: Tree | null }>({ key: '', tree: null });
  const key = raw ? JSON.stringify(raw) : '';
  if (held.current.key !== key) held.current = { key, tree: raw };
  const tree = held.current.tree;
  const order = design?.order ?? 'balance';
  const { sheet, last, tries, error } = useLayout(tree, order, seed);

  const tip = design ? index.get(design.tip) : undefined;
  const title = design && tip ? design.title.trim() || titleOf(tip) : '';
  const link = useMemo(() => {
    if (!design || !raw) return '';
    return SITE + '#poster=' + encodeChoice(index, design, design.seats);
  }, [index, design, raw]);
  const [qr, setQr] = useState<Look['qr']>(null);
  const readQr = useCallback((el: SVGSVGElement | null) => {
    const d = el?.querySelectorAll('path')[1]?.getAttribute('d');
    if (el && d) setQr({ d, n: Number(el.getAttribute('viewBox')!.split(' ')[2]) });
  }, []);
  const target = mark === 'poster' ? link : SITE;

  const shown = sheet ?? last;
  const look = useMemo<Look | null>(() => shown && {
    title,
    // ما فوق أسفل الجذع مباشرة، فلا يتكرر اسم ولا يسقط من السلسلة أحد
    roots: [...lineage(index.get(shown.tree.nodes[0].id) ?? null).slice(1).map((m) => m.name), ...roots].join(' بن '),
    names: shown.tree.nodes.map((n) => n.name),
    dead: shown.tree.nodes.map((n) => n.dead),
    faces: shown.tree.nodes.map((n) => (withFaces && faces.get(n.id)) || null),
    qr: onSheet ? qr : null,
  }, [shown, index, title, roots, withFaces, faces, onSheet, qr]);
  const clean = !!sheet && !sheet.layout.faults.length;

  // أصحاب الميداليات: كل أب فوق الجذع له ابن في اللوحة
  const fathers = useMemo(() => {
    if (!tree) return [];
    const has = new Set(tree.nodes.map((n) => n.father));
    return tree.nodes.flatMap((n, i) => (i >= tree.trunk && has.has(i) && index.get(n.id)) || []);
  }, [tree, index]);

  // «الصور بدون أسماء»: صور الشجرة نفسها. من لا صورة له، أو تعذّر فتحها، يبقى اسمه
  const pictured = fathers.filter((m) => photoOf(m.id));
  const missing = withFaces ? pictured.filter((m) => !faces.has(m.id)).map((m) => m.id).join(' ') : '';
  const tried = useRef(new Set<string>());
  useEffect(() => {
    const list = missing.split(' ').filter((id) => id && !tried.current.has(id));
    if (!list.length) return;
    list.forEach((id) => tried.current.add(id));
    setLoading(true);
    Promise.all(list.map((id) => face(photoOf(id)!).then((i) => [id, i] as const, () => null))).then((done) => {
      setFaces((f) => new Map([...f, ...done.flatMap((d) => (d ? [d] : []))]));
      setLoading(false);
    });
  }, [missing]);
  const choice = (
    <HeritageField label="في دوائر الآباء" htmlFor="poster-faces" hint={!withFaces ? 'الجذع والأوراق تبقى بالأسماء.' : loading ? 'نجهّز الصور…' : `ظهرت ${num(pictured.filter((m) => faces.has(m.id)).length)} من ${num(fathers.length)}. من لا صورة له في الشجرة يبقى اسمه.`}>
      <HeritageSelect id="poster-faces" value={withFaces ? '1' : '0'} onChange={(e) => { tried.current.clear(); setWithFaces(e.target.value === '1'); }}>
        <option value="0">الأسماء فقط</option>
        <option value="1">الصور بدون أسماء</option>
      </HeritageSelect>
    </HeritageField>
  );

  const total = design && !problem ? count(index, design) : 0;
  const viewer = shown && look && (
    <Viewer layout={shown.layout} look={look} focus={sheet ? focus : null} onFocus={setFocus} busy={!sheet} onFull={() => setFull(true)} />
  );
  const state = loading ? <p role="status" className="text-sm text-center py-2">نجهّز الصور…</p> : error ? <HeritageAlert tone="gold">{error}</HeritageAlert>
    : tree && !sheet ? <p role="status" className="text-sm text-center py-2">{tries ? 'نجرّب ترتيباً آخر حتى لا يتلامس اسمان…' : 'نرتّب الأسماء على الأغصان…'}{total > 300 && ' لوحة كبيرة، وقد تحتاج دقيقة أو أكثر على الهاتف.'}</p>
    : sheet && !clean ? (
      <HeritageAlert tone="gold">
        <p>لم نجد لهذا العدد ترتيباً خالياً من التلامس، فأوقفنا التنزيل.</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => setSeed(seed + 1)}>جرّب ترتيباً آخر</Button>
        {design && design.order !== 'balance' && <Button size="sm" className="mt-2 ms-2" onClick={() => change({ ...design, order: 'balance' })}>استخدم التوازن التلقائي</Button>}
      </HeritageAlert>
    ) : null;
  const focused = sheet && focus !== null ? index.get(sheet.tree.nodes[focus]?.id) : undefined;
  const line = focused && (
    <p role="status" className="text-sm text-center"><b>{fullName(focused)}</b></p>
  );
  const counter = design && !problem && <Counter total={total} seats={design.seats} />;
  const notice = refusal && (
    <HeritageAlert tone="gold">
      <p><b>هذا الاختيار يحتاج {names(refusal.need)}، ويزيد {num(refusal.over)} عن السعة.</b> لم نغيّر شيئاً من اختياراتك.</p>
      <div className="flex flex-wrap gap-2 mt-3">
        {refusal.seats && <Button size="sm" onClick={() => change({ ...refusal.wanted, seats: Math.max(MIN_SEATS, refusal.seats!) })}>ارفع السعة إلى {num(Math.max(MIN_SEATS, refusal.seats))}</Button>}
        {refusal.depth && <Button size="sm" variant="secondary" onClick={() => change({ ...refusal.wanted, chosen: new Set(descendants(index.get(refusal.wanted.tip)!, refusal.depth!).map((m) => m.id)) })}>خذ {depthName(refusal.depth)} فقط</Button>}
        <Button size="sm" variant="secondary" onClick={() => go('1')}>اختر فرعاً أصغر</Button>
        <Button size="sm" variant="ghost" onClick={() => setRefusal(null)}>أبقِ اختياري كما هو</Button>
      </div>
    </HeritageAlert>
  );

  return (
    <div ref={head} className="space-y-4 scroll-mt-2">
      <HeritageTabs<Stage>
        label="مراحل التصميم"
        value={stage}
        onChange={(s) => (design || s === '1') && go(s)}
        tabs={[{ id: '1', label: '١. العائلة' }, { id: '2', label: '٢. التخصيص' }, { id: '3', label: '٣. التنزيل' }]}
      />
      {linkError && <HeritageAlert tone="gold">{linkError}</HeritageAlert>}
      {problem && (
        <HeritageAlert tone="gold">
          <p>{problem}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => { setDesign(null); setPast([]); go('1'); }}>ابدأ من جديد</Button>
        </HeritageAlert>
      )}
      {design && !desk && stage !== '3' && (
        <div className="sticky top-0 z-20">
          <HeritageCard className="p-3 flex items-center gap-3">
            {counter}
            <Button size="sm" variant="gold" disabled={!shown} onClick={() => setFull(true)}>معاينة</Button>
          </HeritageCard>
        </div>
      )}
      {stage === '3' ? (
        design && !problem && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
            <HeritageCard className="p-3 md:p-4 space-y-3 min-w-0">{state}{line}{viewer}{sheet && <p className="text-sm text-center opacity-80">اضغط أي اسم لإبراز نسبه حتى أصل اللوحة. الإبراز لا يظهر في الملفات.</p>}</HeritageCard>
            <Exports sheet={clean && !loading ? sheet : null} look={look} link={link} qr={qr} mark={mark} setMark={setMark} onSheet={onSheet} setOnSheet={setOnSheet} back={() => go('2')} />
          </div>
        )
      ) : (
        <div className={design ? 'grid gap-5 lg:grid-cols-2 items-start' : 'max-w-2xl mx-auto'}>
          <HeritageCard className="p-4 md:p-6 space-y-5 min-w-0">
            {stage === '1'
              ? <Family index={index} root={root} design={design} pick={(m) => change(begin(m, order))} change={change} notice={notice} next={() => go('2')} />
              : design && !problem && <Shape index={index} design={design} change={change} notice={notice} undo={undo} canUndo={past.length > 0} reset={() => change(begin(index.get(design.me) ?? index.get(design.tip)!, 'balance'))} next={() => go('3')} picker={choice} />}
          </HeritageCard>
          {design && !problem && desk && (
            <HeritageCard className="p-4 space-y-3 min-w-0 lg:sticky lg:top-2">{counter}{state}{line}{viewer}</HeritageCard>
          )}
        </div>
      )}
      {target && <div hidden><QRCodeSVG key={target} ref={readQr} value={target} size={200} marginSize={4} level="M" /></div>}
      {full && shown && look && <FullScreen layout={shown.layout} look={look} focus={sheet ? focus : null} onFocus={setFocus} busy={!sheet} onClose={() => setFull(false)} />}
    </div>
  );
}

/** لا نرسم معاينة جانبية مخفية على الهاتف: تستهلك ذاكرته بلا فائدة */
function useDesk() {
  const [desk, set] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const q = window.matchMedia('(min-width: 1024px)');
    const on = () => set(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return desk;
}

function Counter({ total, seats }: { total: number; seats: number }) {
  const left = seats - total;
  return (
    <div aria-live="polite" className="flex-1 min-w-0">
      <p className="flex justify-between gap-x-3 flex-wrap text-sm">
        <span>السعة <b>{num(seats)}</b></span>
        <span>المضاف <b data-total>{num(total)}</b></span>
        <span>المتبقي <b>{num(left)}</b></span>
      </p>
      <div role="progressbar" aria-label="امتلاء اللوحة" aria-valuemin={0} aria-valuemax={seats} aria-valuenow={total} className="mt-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--hds-gold-soft)' }}>
        <div className="h-full w-full rounded-full motion-safe:transition-transform duration-300" style={{ transform: `translateX(${100 - (total / seats) * 100}%)`, background: 'var(--hds-gold)' }} />
      </div>
    </div>
  );
}

type Edit = (d: Design, merge?: boolean) => void;

/** المرحلة الأولى: من أنت، ثم الفرع والجذع */
function Family({ index, root, design, pick, change, notice, next }: { index: Index; root: string; design: Design | null; pick: (m: Man) => void; change: Edit; notice: React.ReactNode; next: () => void }) {
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(8);
  const found = useMemo(() => (query.trim() ? searchMen(index, query) : []), [index, query]);
  const me = design ? index.get(design.me) : undefined;
  const tip = design ? index.get(design.tip) : undefined;
  const choose = (m: Man) => { pick(m); setQuery(''); setMore(8); };
  return (
    <>
      <div className="space-y-3">
        <div>
          <h2 className="font-bold text-lg">من أنت؟</h2>
          <p className="text-sm opacity-80">اكتب اسمك الكامل لنساعدك في تصميم شجرة عائلتك</p>
        </div>
        <HeritageSearch aria-label="من أنت؟" placeholder="مثال: محمد بن علي بن حسين" value={query} autoComplete="off" onChange={(e) => { setQuery(e.target.value); setMore(8); }} />
        {query.trim() && (
          <div className="space-y-2" aria-label="نتائج البحث">
            {found.length > 1 && <p className="text-sm" role="status">وجدنا {names(found.length)}. اختر اسمك بحسب سلسلة آبائك.</p>}
            {found.slice(0, more).map((m) => (
              <Button key={m.id} block variant="secondary" onClick={() => choose(m)}>
                <span className="flex-1 min-w-0 text-right">
                  <span className="block font-bold">{m.name}</span>
                  {m.father && <span className="block text-sm font-normal opacity-80">بن {fullName(m.father)}</span>}
                </span>
              </Button>
            ))}
            {found.length > more && <Button block variant="ghost" onClick={() => setMore(more + 12)}>أظهر المزيد</Button>}
            {!found.length && <p role="status">لم نجد هذا الاسم. جرّب الاسم الأول مع اسم الأب فقط.</p>}
          </div>
        )}
        {!design && !query.trim() && <Button variant="ghost" onClick={() => choose(index.get(root)!)}>شجرة الجد {index.get(root)!.name}، ومنه لقب العائلة</Button>}
      </div>
      {design && me && tip && (
        <>
          <div className="space-y-1">
            <h2 className="font-bold">نسبك</h2>
            <p className="leading-relaxed">{fullName(me)}</p>
          </div>
          <div className="space-y-3">
            <h2 className="font-bold">فروع تناسبك</h2>
            {ideas(me).map((o) => {
              const on = o.tip === tip;
              return (
                <Button key={o.tip.id} block variant={on ? 'primary' : 'secondary'} aria-pressed={on} onClick={() => change({ ...design, tip: o.tip.id, base: o.base.id, hidden: undefined, seats: Math.max(design.seats, o.seats), chosen: new Set(descendants(o.tip).map((m) => m.id)) })}>
                  <span className="flex-1 min-w-0 text-right">
                    <span className="block font-bold">{fullName(o.tip, 3)}</span>
                    <span className="block text-sm font-normal opacity-80">كل ذريته في لوحة من {names(o.tip.total + lineage(o.tip).findIndex((m) => m === o.base))}</span>
                  </span>
                </Button>
              );
            })}
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Fork index={index} design={design} change={change} />
            <Generations design={design} tip={tip} change={change} />
            <Seats design={design} change={change} />
          </div>
          {notice}
          <Button block onClick={next}>التالي: تخصيص الشجرة</Button>
        </>
      )}
    </>
  );
}

/** آخر اسم في الجذع: منه تبدأ الأغصان */
function Fork({ index, design, change }: { index: Index; design: Design; change: Edit }) {
  const tip = index.get(design.tip)!, up = lineage(index.get(design.me) ?? tip);
  const forks = (up.includes(tip) ? up : [tip, ...up]).filter((m) => m.sons.length || m === tip);
  return (
    <HeritageField label="تتفرّع الأغصان من" htmlFor="poster-tip" hint="هو آخر اسم في الجذع، وأبناؤه أول الأغصان.">
      <HeritageSelect id="poster-tip" value={design.tip} onChange={(e) => change(retarget(index, design, index.get(e.target.value)!))}>
        {forks.map((m) => <option key={m.id} value={m.id}>{fullName(m, 3)} ({num(m.total)})</option>)}
      </HeritageSelect>
    </HeritageField>
  );
}
/** أسماء الجذع كما تظهر في اللوحة: فردان في الأسفل ثابت، ومن فوقه بالاختيار */
function Trunk({ index, design, change }: { index: Index; design: Design; change: Edit }) {
  const spine = spineOf(index, design), last = spine.length - 1;
  return (
    <fieldset className="rounded-2xl p-3 space-y-3 min-w-0" style={{ border: '1px solid var(--hds-gold-border)' }}>
      <legend className="font-bold px-2">أسماء الجذع</legend>
      <Fork index={index} design={design} change={change} />
      <ul className="flex flex-col-reverse">
        {spine.map((m, i) => {
          const fixed = i === 0 || i === last, on = fixed || !design.hidden?.has(m.id);
          const next = fixed ? null : toggle(index, design, m);
          return (
            <li key={m.id}>
              <label className={`flex items-center gap-3 min-h-11 ${next ? 'cursor-pointer' : ''}`}>
                <input type="checkbox" className="w-5 h-5 shrink-0" checked={on} disabled={!next} onChange={() => next && change(next)} />
                <span className="font-bold">{m.name}</span>
                {!next && <span className="text-sm opacity-80">{i === 0 ? 'ثابت، لقب العائلة' : fixed ? 'منه تبدأ الأغصان' : 'أظهر اسماً مجاوراً لتتمكن من إخفائه'}</span>}
              </label>
            </li>
          );
        })}
      </ul>
      {last > 1 && <p className="text-sm opacity-90">من تخفيه يُكتب مع اسم ابنه، مثل «{spine[2].name} بن {spine[1].name}»، فيبقى النسب متصلاً.</p>}
    </fieldset>
  );
}

function Generations({ design, tip, change }: { design: Design; tip: Man; change: Edit }) {
  const levels = deepest(tip);
  const now = Array.from({ length: levels }, (_, i) => i + 1).find((d) => {
    const all = descendants(tip, d);
    return all.length === design.chosen.size && all.every((m) => design.chosen.has(m.id));
  });
  return (
    <HeritageField label="الأجيال بعد الجذع" htmlFor="poster-depth">
      <HeritageSelect id="poster-depth" value={now ?? 0} disabled={!levels} onChange={(e) => change({ ...design, chosen: new Set(descendants(tip, Number(e.target.value)).map((m) => m.id)) })}>
        {!now && <option value={0}>{levels ? 'تخصيص يدوي' : 'لا أبناء مسجلون'}</option>}
        {Array.from({ length: levels }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d === levels ? 'كل الأجيال' : depthName(d)} ({num(descendants(tip, d).length)})</option>)}
      </HeritageSelect>
    </HeritageField>
  );
}
function Seats({ design, change }: { design: Design; change: Edit }) {
  const list = [...new Set([50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400, design.seats])].sort((a, b) => a - b);
  return (
    <HeritageField label="سعة اللوحة" htmlFor="poster-seats" hint={`من ${MIN_SEATS} إلى ${MAX_SEATS} اسماً مع الجذع.`}>
      <HeritageSelect id="poster-seats" value={design.seats} onChange={(e) => change({ ...design, seats: Number(e.target.value) })}>
        {list.map((n) => <option key={n} value={n}>{names(n)}</option>)}
      </HeritageSelect>
    </HeritageField>
  );
}

const ORDERS: [Order, string][] = [['balance', 'توازن تلقائي'], ['rtl', 'البداية من اليمين'], ['ltr', 'البداية من اليسار']];

/** المرحلة الثانية: اختيار كل غصن، والعنوان والترتيب */
function Shape({ index, design, change, notice, undo, canUndo, reset, next, picker }: { index: Index; design: Design; change: Edit; notice: React.ReactNode; undo: () => void; canUndo: boolean; reset: () => void; next: () => void; picker: React.ReactNode }) {
  const tip = index.get(design.tip)!;
  const typing = useRef(false);
  return (
    <>
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 className="font-bold text-lg">أغصان {tip.name}</h2>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!canUndo} onClick={undo}><Undo2 className="w-4 h-4" />تراجع</Button>
          <Button size="sm" variant="ghost" onClick={reset}><RotateCcw className="w-4 h-4" />إعادة ضبط</Button>
        </div>
      </div>
      {notice}
      <Trunk index={index} design={design} change={change} />
      {tip.bad && <HeritageAlert tone="gold">{MISMATCH}</HeritageAlert>}
      <ul className="space-y-3">
        {tip.sons.map((m) => <Branch key={m.id} m={m} tip={tip} design={design} change={change} level={0} />)}
        {!tip.sons.length && <li>لا أبناء مسجلون له، وتقتصر اللوحة على الجذع.</li>}
      </ul>
      <div className="grid sm:grid-cols-2 gap-4">
        <Generations design={design} tip={tip} change={change} />
        <Seats design={design} change={change} />
        <HeritageField label="ترتيب الأغصان" htmlFor="poster-order">
          <HeritageSelect id="poster-order" value={design.order} onChange={(e) => change({ ...design, order: e.target.value as Order })}>
            {ORDERS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </HeritageSelect>
        </HeritageField>
        {picker}
        <HeritageField className="sm:col-span-2" label="عنوان اللوحة" htmlFor="poster-title">
          <HeritageInput id="poster-title" value={design.title} placeholder={titleOf(tip)} maxLength={60} onFocus={() => { typing.current = false; }} onChange={(e) => { change({ ...design, title: cleanTitle(e.target.value) }, typing.current); typing.current = true; }} />
        </HeritageField>
      </div>
      <Button block onClick={next}>التالي: المعاينة والتنزيل</Button>
    </>
  );
}

function Branch({ m, tip, design, change, level }: { m: Man; tip: Man; design: Design; change: Edit; level: number }) {
  const [open, setOpen] = useState(false);
  const on = design.chosen.has(m.id);
  const inside = chosenIn(m, design.chosen);
  const scope = (d: number) => new Set([m, ...descendants(m, d)].map((x) => x.id));
  const now = on ? SCOPES.find((s) => { const w = scope(s.depth); return w.size === inside && [...w].every((id) => design.chosen.has(id)); }) : undefined;
  const set = (d: number) => change({ ...design, chosen: withPath(tip, without(design.chosen, m), [m, ...descendants(m, d)]) });
  const levels = deepest(m);
  const scopes = SCOPES.filter((s) => s.depth === EVERY ? levels > 2 : s.depth <= levels);
  return (
    <li className="rounded-2xl p-3 space-y-2" style={{ border: '1px solid var(--hds-gold-border)', background: on ? 'var(--hds-gold-soft)' : 'transparent' }}>
      <div className="flex justify-between gap-2 items-start">
        <div className="min-w-0">
          <p className="font-bold">{m.name}</p>
          <p className="text-sm opacity-90">
            {m.sons.length ? `الأبناء ${num(m.sons.length)}، كل الذرية ${num(m.total - 1)}. ` : 'بلا أبناء مسجلين. '}
            {on ? `في اللوحة ${num(inside)}، والمتبقي ${num(m.total - inside)}` : 'خارج اللوحة'}
          </p>
        </div>
        {m.sons.length > 0 && level < 12 && (
          <Button size="sm" variant="ghost" aria-expanded={open} aria-label={`تخصيص يدوي لأبناء ${m.name}`} onClick={() => setOpen(!open)}>
            تخصيص{open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {scopes.map((s) => (
          <Button key={s.depth} size="sm" variant={now === s ? 'primary' : 'secondary'} aria-pressed={now === s} onClick={() => set(s.depth)}>{m.sons.length ? s.label : 'إضافة'}</Button>
        ))}
        {on && <Button size="sm" variant="ghost" onClick={() => change({ ...design, chosen: without(design.chosen, m) })}>استبعاد</Button>}
      </div>
      {open && <ul className="space-y-2 pt-1">{m.sons.map((s) => <Branch key={s.id} m={s} tip={tip} design={design} change={change} level={level + 1} />)}</ul>}
    </li>
  );
}

/** المرحلة الثالثة: الملفات. كلها تُعدّ على جهاز المستخدم ولا يُرفع شيء. */
function Exports({ sheet, look, link, qr, mark, setMark, onSheet, setOnSheet, back }: {
  sheet: { tree: Tree; layout: Parameters<typeof suggest>[0] } | null; look: Look | null; link: string; qr: Look['qr'];
  mark: 'poster' | 'site'; setMark: (m: 'poster' | 'site') => void; onSheet: boolean; setOnSheet: (v: boolean) => void; back: () => void;
}) {
  const best = sheet ? suggest(sheet.layout) : 'a2';
  const [paper, setPaper] = useState<Paper | null>(null);
  const [busy, setBusy] = useState('');
  const [feedback, report] = useState('');
  const size = paper ?? best;
  // أي تغيير في اللوحة أو سحب الصلاحية أو الخروج يُبطل ما يُعدّ في الخلفية
  const version = useRef(0);
  useEffect(() => () => { version.current++; }, [sheet, look]);
  async function make(kind: 'pdf' | 'png' | 'svg' | 'qr') {
    if (!look || busy || (kind !== 'qr' && !sheet)) return;
    const v = version.current;
    const alive = () => v === version.current;
    setBusy(kind);
    report('');
    try {
      let blob: Blob | null = null;
      if (kind === 'pdf') blob = (await posterPdf(sheet!.layout, look, size, alive))?.output('blob') ?? null;
      else if (kind === 'svg') blob = await svgFile(sheet!.layout, look);
      else {
        let c: HTMLCanvasElement;
        if (kind === 'png') c = await drawLarge(sheet!.layout, look, [3, 2.4, 2, 1.5, 1]);
        else {
          if (!qr) return;
          c = document.createElement('canvas');
          c.width = c.height = Math.ceil(1200 / qr.n) * qr.n;
          const g = c.getContext('2d')!;
          g.fillStyle = 'white';
          g.fillRect(0, 0, c.width, c.height);
          g.scale(c.width / qr.n, c.width / qr.n);
          g.fillStyle = 'rgb(6,62,44)';
          g.fill(new Path2D(qr.d));
        }
        blob = await png(c);
        c.width = c.height = 1;
      }
      if (blob && alive()) {
        save(blob, kind === 'qr' ? 'Alfardan-QR.png' : `Alfardan-Tree${kind === 'pdf' ? '-' + size.toUpperCase() : ''}.${kind}`);
        report('اكتمل الملف، وتجده في تنزيلات جهازك.');
      } else if (!alive()) report('تغيّرت اللوحة أثناء الإعداد فأوقفنا التنزيل. اضغط مرة أخرى.');
    } catch (e) {
      report(arabic(e, 'تعذّر التنزيل. تحقق من الاتصال ثم أعد المحاولة.'));
    } finally {
      setBusy('');
    }
  }
  const point = sheet ? Math.floor(smallest(sheet.layout, size)) : 0;
  return (
    <HeritageCard className="p-4 md:p-6 space-y-5 min-w-0 lg:sticky lg:top-2">
      <HeritageField label="مقاس الطباعة" htmlFor="poster-paper" hint={sheet ? (point < 13 ? `أصغر اسم على هذا المقاس ${point} نقطة. الأنسب لهذا العدد ${best.toUpperCase()}.` : `أصغر اسم على هذا المقاس ${point} نقطة، ويُقرأ بوضوح.`) : undefined}>
        <HeritageSelect id="poster-paper" value={size} onChange={(e) => setPaper(e.target.value as Paper)}>
          {(Object.keys(PAPERS) as Paper[]).map((p) => <option key={p} value={p}>{p.toUpperCase()}، {num(PAPERS[p][0] / 10)} × {num(PAPERS[p][1] / 10)} سم{p === best ? ' (الأنسب)' : ''}</option>)}
        </HeritageSelect>
      </HeritageField>
      <div className="space-y-2">
        <Button block disabled={!sheet || !!busy} onClick={() => make('pdf')}><Printer className="w-4 h-4" />{busy === 'pdf' ? 'نُعدّ الملف…' : 'تنزيل PDF للطباعة'}</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={!sheet || !!busy} variant="secondary" onClick={() => make('png')}><ImageIcon className="w-4 h-4" />{busy === 'png' ? 'نُعدّها…' : 'صورة PNG'}</Button>
          <Button disabled={!sheet || !!busy} variant="secondary" onClick={() => make('svg')}><FileDown className="w-4 h-4" />{busy === 'svg' ? 'نُعدّه…' : 'ملف SVG'}</Button>
        </div>
      </div>
      <div className="space-y-3">
        <HeritageField label="رمز QR يفتح" htmlFor="poster-mark" hint={mark === 'poster' ? 'يعيد بناء اللوحة من السجل الحالي لمن فتح وضع العائلة، ولا أسماء في الرابط.' : undefined}>
          <HeritageSelect id="poster-mark" value={mark} onChange={(e) => setMark(e.target.value as 'poster' | 'site')}>
            <option value="poster">هذه اللوحة في الموقع</option>
            <option value="site">موقع العائلة</option>
          </HeritageSelect>
        </HeritageField>
        <label className="flex items-center gap-3 min-h-11 cursor-pointer">
          <input type="checkbox" className="w-5 h-5" checked={onSheet} onChange={(e) => setOnSheet(e.target.checked)} />
          إظهار الرمز على اللوحة
        </label>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="gold" disabled={!!busy || !qr} onClick={() => make('qr')}><Download className="w-4 h-4" />تنزيل الرمز</Button>
          <Button size="sm" variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); report('نُسخ الرابط.'); } catch { report(link); } }}><Copy className="w-4 h-4" />نسخ رابط اللوحة</Button>
        </div>
      </div>
      <p className="break-all text-sm" role="status">{feedback}</p>
      <p className="text-sm opacity-80">تُعدّ الملفات على جهازك، ولا يُرفع منها شيء.</p>
      <Button block variant="ghost" onClick={back}>رجوع إلى التخصيص</Button>
    </HeritageCard>
  );
}
