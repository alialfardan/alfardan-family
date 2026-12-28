import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import type { FamilyTreeProcessed } from '../types/family';
import { normalizeArabic } from '../data/treeManager';
import {
  BackButton,
  HeritageAlert,
  HeritageButton as Button,
  HeritageCard,
  HeritageField,
  HeritageModal,
  HeritageSearch,
  HeritageSelect,
  PageHeader,
} from '../design-system';
import { Copy, Download, Image as ImageIcon, MessageCircle, Printer, RotateCcw, Undo2, ZoomIn, ZoomOut, Maximize2 } from '../icons';
import { useBackLayers } from '../fardan3d/useBackLayers';
import { all, indexTree, limit, MISMATCH, portion, readPlan, select, share, start, type Branch, type Plan } from './model';
import { arrange, H, QR_BOX, W, type Layout } from './layout';
import { loadArt, measure, paint } from './paint';
import { PAPERS, paintLarge, posterPdf, type Paper } from './pdf';

type Props = {
  registry: FamilyTreeProcessed;
  root: string;
  allowed: boolean;
  /** هل يحق لهذا الزائر رؤية أسماء النساء الآن */
  women: boolean;
  unlock: () => void;
  back: () => void;
};

const modes = [0, 1, 2, 3, all];
const labels = ['دون ذرية', 'الأبناء فقط', 'الأبناء والأحفاد', 'حتى أبناء الأحفاد', 'إضافة الكل'];
const branchLabels = ['استبعاد الغصن', 'الاسم فقط', 'مع الأبناء', 'مع الأبناء والأحفاد', 'الفرع بالكامل'];
const num = (n: number) => n.toLocaleString('en-US');
const people = (n: number) => (n === 1 ? 'اسم واحد' : n === 2 ? 'اسمان' : n < 11 ? `${num(n)} أسماء` : `${num(n)} اسماً`);
const fromLink = () => location.hash.startsWith('#poster=');
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(Error('تعذّر حفظ الصورة.'))), 'image/png'));

export default function Poster(props: Props) {
  return (
    <section dir="rtl" className="max-w-6xl mx-auto p-3 md:p-6 space-y-4 pb-32">
      <BackButton label="الشجرة التفاعلية" onClick={props.back} />
      <PageHeader title="صمّم لوحة شجرة عائلتك" subtitle="ابدأ بفردان، ثم اختر سلسلة أجدادك وحدّد أجيال كل غصن." />
      {props.allowed ? (
        <Studio {...props} />
      ) : (
        <HeritageCard className="p-5 space-y-4">
          <p>هذه اللوحات لأفراد العائلة. افتح وضع العائلة لعرض اللوحة أو تصميمها.</p>
          <Button onClick={props.unlock}>أنا من العائلة</Button>
        </HeritageCard>
      )}
    </section>
  );
}

/** يميّز الإخوة المتشابهين في الاسم بترتيبهم وأبنائهم الظاهرين فقط. */
function hintFor(b: Branch, siblings: Branch[]) {
  const same = siblings.filter((s) => normalizeArabic(s.name) === normalizeArabic(b.name));
  if (same.length < 2) return '';
  const kids = b.children.slice(0, 2).map((c) => c.name).join(' و');
  return `الترتيب ${num(siblings.indexOf(b) + 1)} بين إخوته، ${kids ? `من أبنائه ${kids}` : 'بلا أبناء مسجلين'}`;
}

/** نقطة البداية: اختيارات الرابط إن وُجد وصحّ، وإلا فردان وحده بأربعة أسماء على الجذع. */
function opening(root: string): { plan: Plan; count: number; error: string } {
  try {
    if (!fromLink()) return { plan: start(root), count: 4, error: '' };
    const plan = readPlan(location.hash);
    return { plan, count: plan.path.length, error: '' };
  } catch (e) {
    return { plan: start(root), count: 4, error: (e as Error).message };
  }
}

type Sheet = { full: HTMLCanvasElement; blank: HTMLCanvasElement; layout: Layout };

function Studio({ registry, root, women }: Props) {
  const [first] = useState(() => opening(root));
  const [linkError, setLinkError] = useState(first.error);
  const [plan, setPlan] = useState<Plan>(first.plan);
  const [count, setCount] = useState(first.count);
  const [withWomen, setWithWomen] = useState(false);
  const [query, search] = useState('');
  const [qr, setQr] = useState(false);
  const [paper, setPaper] = useState<Paper>('a2');
  const [busy, setBusy] = useState('');
  const [warning, warn] = useState('');
  const [feedback, report] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const code = useRef<HTMLCanvasElement>(null);
  const main = useRef<HTMLCanvasElement>(null);
  const thumb = useRef<HTMLCanvasElement>(null);
  useBackLayers(zoomed ? 1 : 0, () => setZoomed(false));

  // رابط آخر يُفتح في الصفحة نفسها
  useEffect(() => {
    const next = () => {
      if (!fromLink()) return;
      const p = opening(root);
      setLinkError(p.error);
      setPlan(p.plan);
      setCount(p.count);
      setWithWomen(false);
      setQr(false);
      search('');
    };
    window.addEventListener('hashchange', next);
    return () => window.removeEventListener('hashchange', next);
  }, [root]);

  // الأسماء المحجوبة تُستبعد قبل بناء الفهرس، والرابط المشارك يبدأ دائماً بأسماء الرجال
  const showWomen = women && withWomen;
  const index = useMemo(() => {
    try {
      return indexTree(registry.people, root, showWomen);
    } catch {
      return null;
    }
  }, [registry, root, showWomen]);
  const { s, problem } = useMemo(() => {
    if (!index) return { s: null, problem: 'لم تكتمل مزامنة السجل بعد. انتظر لحظات ثم أعد المحاولة.' };
    try {
      return { s: select(index, root, plan), problem: '' };
    } catch (e) {
      const text = (e as Error).message;
      return { s: null, problem: text === MISMATCH ? text : 'تغيّر السجل أو تغيّرت صلاحيات العرض منذ إعداد هذه اللوحة، فلم نعد نستطيع مطابقتها.' };
    }
  }, [index, root, plan]);

  const complete = !!s && s.trunk.length >= count;
  const valid = complete && !!s && s.total <= limit;
  const link = valid && !showWomen ? share(plan) : '';
  const canQR = link.length > 0 && link.length <= 1200;
  const branch = !s ? '' : s.trunk.length === 1 ? 'ذرية ' + s.tip.name : 'فرع ' + s.tip.name;

  // رقم النسخة: أي تغيير في الاختيار أو الصلاحية أو الخروج من الصفحة يُبطل ما يُعدّ في الخلفية
  const version = useRef(0);
  const grown = useRef('');
  useEffect(() => {
    let alive = true;
    const v = ++version.current;
    setSheet(null);
    warn('');
    if (s && s.total <= limit) {
      (async () => {
        await loadArt();
        const layout = await arrange(s, measure, () => new Promise((r) => setTimeout(r)));
        if (!alive) return;
        const full = document.createElement('canvas');
        const blank = document.createElement('canvas');
        await paint(blank, layout, { branch, tree: false });
        await paint(full, layout, { branch });
        if (alive && v === version.current) setSheet({ full, blank, layout });
      })().catch((e) => alive && warn(e instanceof Error && /[\u0600-\u06ff]/.test(e.message) ? e.message : 'تعذّر تحميل رسوم اللوحة. تحقق من الاتصال ثم أعد المحاولة.'));
    }
    return () => {
      alive = false;
      version.current++;
    };
  }, [s, branch]);

  // نموّ الشجرة: الجذع من الأرض صاعداً، ثم الأغصان من موضع التفرّع إلى الخارج
  useEffect(() => {
    const c = main.current;
    if (!c || !sheet) return;
    const g = c.getContext('2d')!;
    const { full, blank, layout } = sheet;
    c.width = W;
    c.height = H;
    const mark = () => {
      if (qr && canQR && code.current) {
        g.imageSmoothingEnabled = false;
        g.drawImage(code.current, QR_BOX[0], QR_BOX[1], QR_BOX[2], QR_BOX[2]);
      }
      const t = thumb.current;
      if (t) {
        t.width = 132;
        t.height = 187;
        t.getContext('2d')!.drawImage(c, 0, 0, 132, 187);
      }
    };
    const id = layout.medals.map((m) => m.person.id).join();
    if (calm() || grown.current === id) {
      g.drawImage(full, 0, 0);
      mark();
      return;
    }
    grown.current = id;
    const mask = document.createElement('canvas');
    mask.width = W;
    mask.height = H;
    const m = mask.getContext('2d')!;
    let frame = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      const t = Math.min(1, (now - t0) / 1150);
      const a = Math.min(1, t / 0.38);
      const b = Math.max(0, (t - 0.3) / 0.7);
      // قناع متدرّج الحافة: الجذع يصعد من الأرض، ثم تنفتح الأغصان من موضع التفرّع
      m.globalCompositeOperation = 'source-over';
      m.clearRect(0, 0, W, H);
      const top = 2090 - (2300 - layout.fork.y) * (1 - (1 - a) ** 2);
      const rise = m.createLinearGradient(0, top, 0, top + 200);
      rise.addColorStop(0, 'transparent');
      rise.addColorStop(1, 'black');
      m.fillStyle = rise;
      m.fillRect(W / 2 - 165, top, 330, 2090 - top);
      m.fillRect(320, Math.max(top, 1850), 960, 240);
      if (b > 0) {
        const r = 1700 * (1 - (1 - b) ** 1.8);
        const bloom = m.createRadialGradient(W / 2, layout.fork.y, Math.max(0, r - 420), W / 2, layout.fork.y, r);
        bloom.addColorStop(0, 'black');
        bloom.addColorStop(1, 'transparent');
        m.fillStyle = bloom;
        m.fillRect(0, 0, W, H);
      }
      m.globalCompositeOperation = 'source-in';
      m.drawImage(full, 0, 0);
      g.drawImage(blank, 0, 0);
      g.drawImage(mask, 0, 0);
      if (t < 1) frame = requestAnimationFrame(draw);
      else {
        g.drawImage(full, 0, 0);
        mark();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      mask.width = mask.height = 1;
    };
  }, [sheet, qr, canQR, link]);

  function change(p: Plan) {
    setPlan(p);
    setLinkError('');
    search('');
    report('');
    if (fromLink()) history.replaceState(history.state, '', location.pathname + location.search);
  }
  function reset() {
    setCount(4);
    setQr(false);
    setWithWomen(false);
    change(start(root));
  }
  if (!s)
    return (
      <HeritageCard className="p-5 space-y-4">
        <p>{problem}</p>
        <Button onClick={reset}>ابدأ من فردان</Button>
      </HeritageCard>
    );

  const { tip, trunk, total } = s;
  const full = tip.total + trunk.length - 1;
  const over = total - limit;
  const options = tip.children.filter((b) => normalizeArabic(b.name).includes(normalizeArabic(query)));
  const custom = new Map(plan.custom);
  const path = (ids: string[]) => change({ path: ids, depth: 0, custom: [] });
  function edit(id: string, depth: number) {
    if (depth === plan.depth) custom.delete(id);
    else custom.set(id, depth);
    change({ ...plan, custom: [...custom] });
  }
  function toggleWomen(on: boolean) {
    const man = (id: string) => registry.people.get(id)?.gender !== 'f';
    const cut = plan.path.findIndex((id) => !man(id));
    setWithWomen(on);
    setQr(false);
    // عند الإخفاء تزول إعدادات من لم تعد ظاهرة، ويعود الجذع إلى آخر رجل قبلها
    if (on || cut < 0) setPlan({ ...plan, custom: on ? plan.custom : plan.custom.filter(([id]) => man(id)) });
    else path(plan.path.slice(0, cut));
  }
  const chosen: Paper = sheet?.layout.paper === 'a1' ? 'a1' : paper;
  async function download(pdf: boolean) {
    if (!sheet || !valid || busy) return;
    const v = version.current;
    const alive = () => v === version.current;
    const stamp = qr && canQR ? code.current : null;
    setBusy(pdf ? 'pdf' : 'png');
    report('');
    try {
      if (pdf) {
        const doc = await posterPdf(sheet.layout, chosen, branch, stamp, alive);
        if (doc && alive()) doc.save(`Alfardan-${chosen.toUpperCase()}.pdf`);
      } else {
        const c = await paintLarge(sheet.layout, [2, 1.5, 1], { branch, qr: stamp });
        const blob = await toBlob(c);
        c.width = c.height = 1;
        if (alive()) saveBlob(blob, 'Alfardan.png');
      }
      if (!alive()) report('تغيّرت اللوحة أثناء الإعداد فأوقفنا التنزيل. اضغط مرة أخرى.');
    } catch (e) {
      report(e instanceof Error && /[\u0600-\u06ff]/.test(e.message) ? e.message : 'تعذّر التنزيل. تحقق من الاتصال ثم أعد المحاولة.');
    } finally {
      setBusy('');
    }
  }
  function pick(id: string) {
    setZoomed(false);
    setTimeout(() => {
      const el = document.getElementById('branch-' + id) as HTMLSelectElement | null;
      el?.closest('details')?.setAttribute('open', '');
      el?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
      el?.focus({ preventScroll: true });
    }, 60);
  }
  const counter = (
    <div aria-live="polite" className="flex-1 min-w-0">
      <p className="flex justify-between gap-2 flex-wrap">
        <b>{num(total)} من {num(limit)}</b>
        <span className={over > 0 ? 'font-bold' : ''}>{over > 0 ? `زيادة ${num(over)}` : `المتبقي ${num(-over)}`}</span>
      </p>
      <div role="progressbar" aria-label="عدد الأسماء" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(limit, total)} className="mt-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--hds-gold-soft)' }}>
        <div className="h-full rounded-full motion-safe:transition-[width]" style={{ width: `${Math.min(100, (total / limit) * 100)}%`, background: over > 0 ? 'var(--hds-danger)' : 'var(--hds-gold)' }} />
      </div>
    </div>
  );

  return (
    <>
      {linkError && <HeritageAlert tone="gold">{linkError}. بدأنا لوحة جديدة من فردان.</HeritageAlert>}
      {/* الهاتف: العدّاد والمعاينة في متناول اليد طوال الاختيار */}
      <div className="lg:hidden sticky top-0 z-20">
        <HeritageCard className="p-2 pe-3 flex items-center gap-3">
          <button type="button" className="shrink-0 cursor-pointer disabled:opacity-50" disabled={!sheet} onClick={() => setZoomed(true)} aria-label="تكبير اللوحة">
            <canvas ref={thumb} className="block rounded" style={{ width: 44, height: 62 }} />
          </button>
          {counter}
          <Button size="sm" variant="gold" disabled={!sheet} onClick={() => setZoomed(true)}>تكبير</Button>
        </HeritageCard>
      </div>
      <div className="grid gap-5 lg:grid-cols-2 items-start">
        <HeritageCard className="p-4 md:p-6 space-y-5 min-w-0">
          <div className="space-y-3">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h2 className="font-bold">١. سلسلة الأجداد</h2>
              <Button size="sm" variant="ghost" onClick={reset}><RotateCcw className="w-4 h-4" />ابدأ من جديد</Button>
            </div>
            <HeritageField label="عدد الأسماء على الجذع، مع فردان" htmlFor="poster-count">
              <HeritageSelect
                id="poster-count"
                value={count}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setCount(n);
                  if (n < plan.path.length) path(plan.path.slice(0, n));
                  else path(plan.path);
                }}
              >
                {Array.from({ length: Math.max(6, count) }, (_, i) => <option key={i} value={i + 1}>{num(i + 1)}</option>)}
              </HeritageSelect>
            </HeritageField>
            <div className="flex gap-2 flex-wrap" aria-label="أسماء الجذع">
              {trunk.map((b, i) => (
                <Button key={b.id} size="sm" variant={b === tip ? 'primary' : 'secondary'} aria-current={b === tip || undefined} onClick={() => b !== tip && path(plan.path.slice(0, i + 1))}>
                  {num(i + 1)}. {b.name}
                </Button>
              ))}
            </div>
            {trunk.length > 1 && (
              <Button size="sm" variant="ghost" onClick={() => path(plan.path.slice(0, -1))}><Undo2 className="w-4 h-4" />تراجع خطوة</Button>
            )}
          </div>
          <div className="hidden lg:block">{counter}</div>
          {!complete ? (
            <div className="space-y-3">
              <h2 className="font-bold">اختر من أبناء {tip.name}</h2>
              {tip.bad && <HeritageAlert tone="gold">{MISMATCH}</HeritageAlert>}
              {tip.children.length > 5 && <HeritageSearch placeholder="ابحث في هؤلاء الأبناء" aria-label="البحث عن ابن" value={query} onChange={(e) => search(e.target.value)} />}
              {options.map((b) => {
                const hint = hintFor(b, tip.children);
                const fits = trunk.length + b.total <= limit;
                return (
                  <Button block variant="secondary" key={b.id} onClick={() => path([...plan.path, b.id])}>
                    <span className="flex-1 min-w-0 text-right">
                      <span className="block font-bold">{b.name}</span>
                      {hint && <span className="block text-xs font-normal opacity-80">{hint}</span>}
                      <span className="block text-xs font-normal opacity-80">
                        {b.total === 1 ? 'بلا ذرية مسجلة' : `ذريته ${num(b.total - 1)}، ${fits ? 'تتسع لهم اللوحة كلهم' : 'لا تتسع لهم كلهم، وستختار الأجيال'}`}
                      </span>
                    </span>
                  </Button>
                );
              })}
              {!options.length && <p>{query ? 'لا يوجد ابن بهذا الاسم هنا.' : `لا يوجد أبناء مسجلون لـ${tip.name}.`}</p>}
              <Button block onClick={() => setCount(trunk.length)}>ابدأ الأغصان من {tip.name}</Button>
            </div>
          ) : (
            <div className="space-y-3">
              <h2 className="font-bold">٢. ذرية {tip.name}</h2>
              <p>{tip.total === 1 ? 'لا ذرية مسجلة له، وتقتصر اللوحة على الجذع.' : `الجذع مع كل الذرية: ${people(full)}.`}</p>
              {tip.children.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {modes.map((d, i) => {
                    const n = trunk.length - 1 + portion(tip, d).total;
                    return (
                      <Button size="sm" key={d} disabled={n > limit} variant={!custom.size && plan.depth === d ? 'primary' : 'secondary'} aria-pressed={!custom.size && plan.depth === d} onClick={() => change({ ...plan, depth: d, custom: [] })}>
                        {labels[i]} ({num(n)})
                      </Button>
                    );
                  })}
                </div>
              )}
              {full > limit && (
                <HeritageAlert tone="gold">
                  الذرية كلها تزيد {num(full - limit)} عن سعة اللوحة. قلّل الأجيال، أو خصّص كل غصن، أو انتقل إلى فرع أصغر. لا نحذف أحداً من تلقاء أنفسنا.
                </HeritageAlert>
              )}
              {trunk.length < limit && tip.children.length > 0 && (
                <Button variant="secondary" onClick={() => { setCount(trunk.length + 1); path(plan.path); }}>أكمل الجذع إلى فرع أصغر</Button>
              )}
              {tip.children.length > 0 && (
                <details open={full > limit || custom.size > 0 || undefined}>
                  <summary className="cursor-pointer py-3 font-bold">تخصيص كل غصن</summary>
                  <div className="space-y-3">
                    {tip.children.map((b) => {
                      const hint = hintFor(b, tip.children);
                      return (
                        <HeritageField key={b.id} htmlFor={'branch-' + b.id} label={`${b.name}، ذريته ${num(b.total - 1)}`} hint={hint || undefined}>
                          <HeritageSelect id={'branch-' + b.id} value={custom.get(b.id) ?? plan.depth} onChange={(e) => edit(b.id, Number(e.target.value))}>
                            {modes.map((d, i) => <option value={d} key={d}>{branchLabels[i]} ({num(!d ? 0 : portion(b, d === all ? all : d - 1).total)})</option>)}
                          </HeritageSelect>
                        </HeritageField>
                      );
                    })}
                  </div>
                </details>
              )}
            </div>
          )}
          {women && (
            <label className="flex items-start gap-3 min-h-11 cursor-pointer">
              <input type="checkbox" className="mt-1 w-5 h-5" checked={withWomen} onChange={(e) => toggleWomen(e.target.checked)} />
              <span>
                إضافة أسماء النساء
                <span className="block text-xs opacity-80">عندها يتوقف الرابط والرمز، ويبقى التنزيل على جهازك فقط.</span>
              </span>
            </label>
          )}
          {over > 0 && <HeritageAlert tone="danger">تجاوزت {num(limit)} اسماً بمقدار {num(over)}. قلّل أحد الأغصان ليعود التنزيل.</HeritageAlert>}
        </HeritageCard>

        <HeritageCard className="p-3 md:p-4 space-y-4 min-w-0 lg:sticky lg:top-2">
          {warning && <HeritageAlert tone="gold">{warning}</HeritageAlert>}
          <div className="relative mx-auto" style={{ maxWidth: 'min(100%, 58vh)' }}>
            <canvas
              ref={main}
              width={W}
              height={H}
              role="img"
              aria-label={`معاينة ${branch}، ${people(total)}`}
              className={`block w-full h-auto rounded-lg motion-safe:transition-opacity ${sheet ? 'cursor-pointer' : 'opacity-40'}`}
              onClick={(e) => { const id = hitAt(e, sheet); if (id) pick(id); }}
            />
            {!sheet && !warning && over <= 0 && <p className="absolute inset-0 flex items-center justify-center" role="status">نرتّب الأسماء…</p>}
          </div>
          {!complete && <p>أكمل الجذع لتختار الأجيال وتنزّل اللوحة.</p>}
          {canQR && (
            <div hidden>
              <QRCodeCanvas value={link} size={1040} marginSize={4} level="M" ref={code} />
            </div>
          )}
          {valid && sheet && (
            <>
              <div className="flex gap-2 flex-wrap items-center">
                <Button size="sm" variant="secondary" onClick={() => setZoomed(true)}><Maximize2 className="w-4 h-4" />تكبير اللوحة</Button>
                {total > trunk.length && <span className="text-sm">اضغط اسماً في الأغصان لتعديل غصنه.</span>}
              </div>
              <HeritageField label="مقاس الطباعة" htmlFor="poster-paper" hint={sheet.layout.paper === 'a1' ? 'اخترنا A1 لأن عدد الأسماء يحتاج ورقة أكبر ليبقى الخط واضحاً.' : undefined}>
                <HeritageSelect id="poster-paper" value={chosen} disabled={sheet.layout.paper === 'a1'} onChange={(e) => setPaper(e.target.value as Paper)}>
                  {(Object.keys(PAPERS) as Paper[]).map((p) => <option key={p} value={p}>{p.toUpperCase()}، {PAPERS[p][0] / 10} × {PAPERS[p][1] / 10} سم</option>)}
                </HeritageSelect>
              </HeritageField>
              {canQR && (
                <label className="flex items-center gap-3 min-h-11 cursor-pointer">
                  <input type="checkbox" className="w-5 h-5" checked={qr} onChange={(e) => setQr(e.target.checked)} />
                  إظهار رمز اللوحة على الورقة
                </label>
              )}
              <div className="flex gap-2 flex-wrap">
                <Button disabled={!!busy} onClick={() => download(true)}><Printer className="w-4 h-4" />{busy === 'pdf' ? 'نُعدّ الملف…' : 'تنزيل PDF'}</Button>
                <Button disabled={!!busy} variant="secondary" onClick={() => download(false)}><ImageIcon className="w-4 h-4" />{busy === 'png' ? 'نُعدّ الصورة…' : 'صورة PNG'}</Button>
                {canQR && (
                  <Button variant="gold" onClick={async () => code.current && saveBlob(await toBlob(code.current), 'QR-Alfardan.png')}><Download className="w-4 h-4" />تنزيل الرمز</Button>
                )}
                {link && (
                  <>
                    <Button variant="secondary" onClick={async () => {
                      try { await navigator.clipboard.writeText(link); report('نُسخ الرابط.'); } catch { report(link); }
                    }}><Copy className="w-4 h-4" />نسخ الرابط</Button>
                    <Button variant="secondary" onClick={() => window.open('https://wa.me/?text=' + encodeURIComponent('لوحة شجرة عائلة الفردان\n' + link), '_blank', 'noopener,noreferrer')}><MessageCircle className="w-4 h-4" />واتساب</Button>
                  </>
                )}
              </div>
              <p className="break-all" role="status">{feedback}</p>
              <p className="text-sm opacity-80">
                {link
                  ? 'الرابط يعيد بناء اللوحة من السجل الحالي لمن فتح وضع العائلة، ولا يمكن إلغاؤه بعد إرساله. أما الملف الذي تنزّله فيبقى كما هو.'
                  : 'اللوحة تضم أسماء النساء، فلا رابط لها ولا رمز. الملف يبقى على جهازك، فانتبه لمن ترسله.'}
              </p>
              {link && !canQR && <p>الرابط أطول من سعة الرمز. استعمل نسخ الرابط.</p>}
            </>
          )}
        </HeritageCard>
      </div>
      {sheet && <Zoom open={zoomed} close={() => setZoomed(false)} sheet={sheet} pick={pick} branch={branch} qr={qr && canQR ? code.current : null} />}
    </>
  );
}

function hitAt(e: React.MouseEvent<HTMLCanvasElement>, sheet: Sheet | null) {
  const r = e.currentTarget.getBoundingClientRect();
  const x = ((e.clientX - r.left) * W) / r.width;
  const y = ((e.clientY - r.top) * H) / r.height;
  return sheet?.layout.medals.find((m) => ((x - m.x) / m.w) ** 2 + ((y - m.y) / m.h) ** 2 <= 1)?.owner || '';
}

function Zoom({ open, close, sheet, pick, branch, qr }: { open: boolean; close: () => void; sheet: Sheet; pick: (id: string) => void; branch: string; qr: HTMLCanvasElement | null }) {
  const [zoom, setZoom] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pinch = useRef<{ d: number; z: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    setZoom(1);
    const c = canvas.current;
    if (c) paint(c, sheet.layout, { branch, qr, scale: 1.5 }).catch(() => {});
  }, [open, sheet, branch, qr]);
  const to = (z: number) => {
    const el = box.current;
    const next = Math.max(1, Math.min(4, z));
    if (!el) return setZoom(next);
    // نحافظ على ما في وسط الشاشة عند التكبير
    const cx = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth;
    const cy = (el.scrollTop + el.clientHeight / 2) / el.scrollHeight;
    setZoom(next);
    requestAnimationFrame(() => {
      el.scrollLeft = cx * el.scrollWidth - el.clientWidth / 2;
      el.scrollTop = cy * el.scrollHeight - el.clientHeight / 2;
    });
  };
  const span = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  return (
    <HeritageModal
      open={open}
      onClose={close}
      size="lg"
      title="اللوحة"
      footer={
        <>
          <Button size="sm" variant="secondary" disabled={zoom <= 1} onClick={() => to(zoom / 1.5)}><ZoomOut className="w-4 h-4" />تصغير</Button>
          <Button size="sm" variant="secondary" disabled={zoom >= 4} onClick={() => to(zoom * 1.5)}><ZoomIn className="w-4 h-4" />تكبير</Button>
        </>
      }
    >
      <div
        ref={box}
        dir="ltr"
        className="overflow-auto overscroll-contain rounded-lg -m-3 sm:m-0"
        style={{ height: '66dvh', touchAction: 'pan-x pan-y' }}
        onTouchStart={(e) => { if (e.touches.length === 2) pinch.current = { d: span(e.touches), z: zoom }; }}
        onTouchMove={(e) => { if (e.touches.length === 2 && pinch.current) to((pinch.current.z * span(e.touches)) / pinch.current.d); }}
        onTouchEnd={() => { pinch.current = null; }}
      >
        <canvas
          ref={canvas}
          role="img"
          aria-label={'معاينة مكبّرة، ' + branch}
          className="block h-auto mx-auto cursor-pointer"
          style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
          onClick={(e) => { const id = hitAt(e, sheet); if (id) pick(id); }}
        />
      </div>
    </HeritageModal>
  );
}
