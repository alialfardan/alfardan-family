/**
 * صفحة «الختمات القرآنية» العامة: /k
 * - متاحة للجميع بلا كلمة مرور ولا دخول.
 * - يظهر المتوفى تلقائياً بعد أول قراءة مؤكدة في ختمته (listed)، لا بمجرد إنشاء الرابط أو فتحه أو الحجز.
 * - بطاقة واحدة لكل متوفى (معرّفه الثابت personKey) مهما تعددت ختماته.
 * - إحصاءات من البيانات الفعلية، وبحث عربي متسامح، وتصفية وترتيب.
 * - للمشرفين: لوحة الإدارة (كل الختمات، الحجوزات النشطة والمنتهية، ما يحتاج ترقية أو مطابقة، سجل العمليات).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { ChevronDown, ExternalLink, Share2, ShieldCheck } from 'lucide-react';
import type { FamilyTreeProcessed } from '../types/family';
import { buildMemorialInfo } from '../utils/memorialInfo';
import { formatHijriAr, formatGregorianAr } from '../utils/hijri';
import { getSilhouetteDataUri } from '../components/MemberAvatar';
import MemorialShareModal from '../components/MemorialShareModal';
import type { MemorialInfo } from '../utils/memorialShare';
import { db } from '../firebase/config';
import { isLazyGraveUrl, loadGravePhoto } from '../firebase/gravePhotoStore';
import { BackButton, HeritageAlert, HeritageButton, HeritageCard, HeritageSearch, HeritageSelect, HeritageTabs, OVERLAY_CLASS, PAGE_CLASS, PageHeader, StatCard } from '../design-system';
import { RESERVE_MS, activeReservations, adminVerifyKhatma, listAllKhatmas, segsOfReservation, subscribeListedKhatmas, upgradeKhatmaV1, type Khatma } from './khatmaService';
import { countSegs, donePages, doneJuz, groupState, pagesOfSegs, segsOfJuz } from './segments';
import { buildKhatmaShareText, khatmaPercent } from './share';
import { matchesName } from './search';
import { openKhatmaPage } from './nav';
import { MushafIcon } from './ui/MushafIcon';
import { STATE_SHORT, TILE_TONE } from './ui/StatusBadge';
import { pagesWord } from './describe';
import { TOTAL_PAGES } from './quranData';

type Filter = 'all' | 'open' | 'done';
type Sort = 'recent' | 'closest' | 'alpha';

interface Row {
  k: Khatma;
  name: string;
  female: boolean;
  photo: string | null;
  deathDate: string | null;
  deathYear: number | null;
  graveUrl: string | null;
  burialPlace: string | null;
  pct: number;
  pages: number;
  reserved: number;
  juz: number;
  participations: number;
}

const fmtHijri = (ms?: number | null) => (ms ? formatHijriAr(new Date(ms).toISOString().slice(0, 10)) || '' : '');

function reservedPagesOf(k: Khatma, now: number): number {
  const set = new Set<number>();
  for (const [, r] of activeReservations(k, now)) for (const p of pagesOfSegs(segsOfReservation(r))) set.add(p);
  return set.size;
}

/** مشاركة بطاقة ختمة من القائمة: تُجهَّز صورة القبر ثم تُفتح نافذة المشاركة (الإرسال بضغطة جديدة) */
const ShareRow: React.FC<{ row: Row; onClose: () => void }> = ({ row, onClose }) => {
  const [grave, setGrave] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const u = row.graveUrl;
    if (!u) setGrave(null);
    else if (isLazyGraveUrl(u)) loadGravePhoto(u).then((s) => alive && setGrave(s)).catch(() => alive && setGrave(null));
    else setGrave(/^https?:\/\/|^\//.test(u) ? u : null);
    return () => {
      alive = false;
    };
  }, [row.graveUrl]);
  const info = useMemo<MemorialInfo>(
    () => ({ key: row.k.personKey, fullName: row.name, female: row.female, deathDate: row.deathDate, deathYear: row.deathYear, burialPlace: row.burialPlace, photoUrl: row.photo, defaultPhotoUrl: getSilhouetteDataUri(row.female ? 'f' : 'm'), graveUrl: grave || null }),
    [row, grave]
  );
  const cardText = useMemo(
    () => ({
      title: 'ختمة القرآن الكريم',
      subtitle: row.k.status === 'done' ? 'اكتملت الختمة بحمد الله' : row.pages ? `قُرئ ${row.pages} من ${TOTAL_PAGES} صفحة` : `${TOTAL_PAGES} صفحة متاحة للقراءة`,
      closing: `شاركونا قراءة القرآن ${row.female ? 'لروحها' : 'لروحه'} الطاهرة`
    }),
    [row]
  );
  if (grave === undefined) return null;
  return (
    <MemorialShareModal
      info={info}
      cardText={cardText}
      initialText={buildKhatmaShareText({ ...row.k, name: row.name, female: row.female })}
      fileName={`ختمة-${row.k.id}.png`}
      title="مشاركة الختمة في واتساب"
      onClose={onClose}
    />
  );
};

const KhatmaCard: React.FC<{ row: Row; onShare: () => void }> = ({ row, onShare }) => {
  const [open, setOpen] = useState(false);
  const { k } = row;
  const status = k.status === 'done' ? 'مكتملة' : k.status === 'closed' ? 'موقوفة مؤقتاً' : 'جارية';
  const marks = useMemo(() => Array.from({ length: k.sg.length }, (_, i) => (k.sg[i] === '1' ? 'read' : 'free') as 'read' | 'free'), [k.sg]);
  return (
    <HeritageCard className="p-4 sm:p-5 space-y-3">
      <div className="flex items-start gap-3">
        <img src={row.photo || getSilhouetteDataUri(row.female ? 'f' : 'm')} alt={row.photo ? row.name : ''} className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-amber-300 bg-emerald-50 shrink-0" loading="lazy" />
        <div className="flex-1 min-w-0">
          <h3 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-base sm:text-lg leading-snug break-words">
            {row.female ? 'المرحومة' : 'المرحوم'} {row.name}
          </h3>
          {(row.deathDate || row.deathYear) && (
            <p className="text-sm text-slate-600 mt-0.5">{formatHijriAr(row.deathDate) || ''}{row.deathDate ? ` · ${formatGregorianAr(row.deathDate)}` : row.deathYear ? `${row.deathYear}م` : ''}</p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-sm font-bold ${k.status === 'done' ? 'bg-emerald-700 border-emerald-700 text-white' : k.status === 'closed' ? 'bg-slate-100 border-slate-300 text-slate-700' : 'bg-[var(--hds-gold-soft)] border-[var(--hds-gold)] text-[var(--hds-gold-soft-text)]'}`}>{status}</span>
            <span className="text-sm text-slate-700 font-bold">الختمة رقم {k.round}</span>
            {k.doneCount > 0 && <span className="text-sm text-slate-600">· مكتملة سابقاً: {k.doneCount}</span>}
          </div>
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between text-sm font-bold text-slate-700">
          <span>قُرئ {row.pages} من {TOTAL_PAGES} صفحة</span>
          <span className="text-amber-700 text-lg">{row.pct}%</span>
        </div>
        <div className="h-3 mt-1 rounded-full bg-slate-100 overflow-hidden flex" role="progressbar" aria-label={`تقدّم ختمة ${row.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.pct}>
          <div className="h-full bg-emerald-700" style={{ width: `${row.pct}%` }} />
          <div className="h-full bg-amber-300" style={{ width: `${Math.min(100 - row.pct, (row.reserved / TOTAL_PAGES) * 100)}%` }} />
        </div>
      </div>

      <dl className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center">
        {[
          ['أجزاء مكتملة', `${row.juz}/30`],
          ['صفحات مقروءة', row.pages],
          ['متبقية', TOTAL_PAGES - row.pages],
          ['محجوزة', row.reserved],
          ['مشاركات', row.participations]
        ].map(([label, val]) => (
          <div key={String(label)} className="rounded-xl bg-slate-50 border border-slate-200 py-1.5">
            <dd className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-base">{val}</dd>
            <dt className="text-xs text-slate-600">{label}</dt>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <HeritageButton size="lg" onClick={() => openKhatmaPage(k.id)}>
          <MushafIcon className="w-5 h-5" />
          {k.status === 'done' ? 'عرض الختمة' : 'شارك في الختمة'}
        </HeritageButton>
        <HeritageButton variant="secondary" size="lg" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          عرض التفاصيل
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </HeritageButton>
        <HeritageButton variant="gold" size="lg" onClick={onShare}>
          <Share2 className="w-4 h-4" />
          مشاركة عبر واتساب
        </HeritageButton>
      </div>

      {open && (
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <p className="text-sm font-bold text-slate-700">الأجزاء (اضغط «شارك في الختمة» لاختيار ما تقرؤه):</p>
          <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5" aria-label="حالة الأجزاء">
            {Array.from({ length: 30 }, (_, x) => {
              const st = groupState(countSegs(marks, segsOfJuz(x + 1)));
              return (
                <span key={x} className={`min-h-[40px] rounded-lg border-2 text-sm font-bold flex flex-col items-center justify-center ${TILE_TONE[st]}`} aria-label={`الجزء ${x + 1}: ${STATE_SHORT[st]}`}>
                  {x + 1}
                </span>
              );
            })}
          </div>
          <p className="text-sm text-slate-700">
            المتبقي {pagesWord(TOTAL_PAGES - row.pages)}، منها {pagesWord(row.reserved)} محجوزة الآن.
            {k.lastReadAt ? ` آخر مشاركة ${fmtHijri(k.lastReadAt)}.` : ''}
          </p>
          {k.hist.length > 0 && (
            <div>
              <p className="text-sm font-bold text-slate-700">سجل الختمات السابقة:</p>
              <ul className="text-sm text-slate-700 list-disc pr-5">
                {k.hist.map((h) => (
                  <li key={h.round}>
                    الختمة رقم {h.round}: {h.at ? `اكتملت ${fmtHijri(h.at)}` : 'أُعيد بدؤها'} · {h.readers} مشاركة
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </HeritageCard>
  );
};

// ===== لوحة الإدارة =====
const AdminPanel: React.FC<{ nameOf: (k: Khatma) => string }> = ({ nameOf }) => {
  const [all, setAll] = useState<Khatma[] | null>(null);
  const [logs, setLogs] = useState<Array<{ action: string; khatma: string; at: number | null }>>([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      setAll(await listAllKhatmas());
      const ls = await getDocs(query(collection(db, 'khatma_logs'), orderBy('at', 'desc'), limit(20)));
      setLogs(ls.docs.map((d) => ({ action: String(d.data().action || ''), khatma: String(d.data().khatma || ''), at: d.data().at?.toMillis?.() ?? null })));
    } catch {
      setMsg('تعذّر تحميل لوحة الإدارة. تأكد من الدخول كمشرف.');
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const now = Date.now();
  const ACTION: Record<string, string> = { create: 'إنشاء', 'new-round': 'ختمة جديدة', reset: 'إعادة بدء', close: 'إيقاف', open: 'فتح', release: 'إلغاء حجز', verify: 'مطابقة', 'upgrade-v1': 'ترقية' };
  const run = async (fn: () => Promise<unknown>, ok: string, confirmText: string) => {
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch {
      setMsg('تعذّر التنفيذ.');
    } finally {
      setBusy(false);
    }
  };
  const list = (all || []).filter((k) => matchesName(nameOf(k), q));
  return (
    <HeritageCard framed className="p-4 sm:p-5 space-y-3">
      <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-emerald-800" />
        لوحة إدارة الختمات (للمشرفين)
      </h2>
      {msg && <HeritageAlert tone="info">{msg}</HeritageAlert>}
      {!all ? (
        <p className="text-base text-slate-600 animate-pulse">جارٍ التحميل…</p>
      ) : (
        <>
          <p className="text-sm text-slate-700">
            {all.length} ختمة · جارية {all.filter((k) => k.status === 'open').length} · مكتملة {all.filter((k) => k.status === 'done').length} · موقوفة {all.filter((k) => k.status === 'closed').length} · تحتاج ترقية {all.filter((k) => k.v !== 2).length}
          </p>
          <HeritageSearch value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن متوفى" aria-label="البحث في لوحة الإدارة" />
          <div className="space-y-2 max-h-[60vh] overflow-y-auto overscroll-contain">
            {list.map((k) => {
              const active = activeReservations(k, now).length;
              const expired = Object.values(k.rs).filter((r) => now - r.t >= RESERVE_MS).length;
              const issues: string[] = [];
              if (k.v !== 2) issues.push('تحتاج ترقية');
              if (expired) issues.push(`${expired} حجز منتهٍ لم يُنظَّف`);
              if (k.status === 'done' && k.sg.includes('0')) issues.push('اكتمال غير مطابق');
              if (!k.listed && k.sg.includes('1')) issues.push('لا تظهر في المتابعة');
              return (
                <div key={k.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex-1 min-w-0 font-bold text-slate-900 text-sm">{nameOf(k)}</span>
                    <span className="text-sm text-slate-700">{k.status === 'done' ? 'مكتملة' : k.status === 'closed' ? 'موقوفة' : 'جارية'} · {khatmaPercent(k.sg)}% · ختمة {k.round} · حجوزات نشطة {active}</span>
                  </div>
                  {issues.length > 0 && <p className="text-sm font-bold text-[var(--hds-gold-soft-text)]">تنبيه: {issues.join('، ')}</p>}
                  <div className="flex flex-wrap gap-2">
                    <HeritageButton size="sm" variant="secondary" onClick={() => openKhatmaPage(k.id)}>
                      <ExternalLink className="w-4 h-4" />
                      فتح وإدارة
                    </HeritageButton>
                    {k.v !== 2 ? (
                      <HeritageButton size="sm" variant="gold" disabled={busy} onClick={() => run(() => upgradeKhatmaV1(k.id), 'رُقّيت الختمة مع حفظ قراءاتها.', 'ترقية هذه الختمة إلى النظام الجديد؟ لا تُحذف أي بيانات.')}>
                        ترقية
                      </HeritageButton>
                    ) : (
                      <HeritageButton size="sm" variant="secondary" disabled={busy} onClick={() => run(() => adminVerifyKhatma(k.id), 'تمت المطابقة وتنظيف الحجوزات المنتهية.', 'مطابقة التقدّم مع القراءات المسجلة وتنظيف الحجوزات المنتهية؟')}>
                        مطابقة وتنظيف
                      </HeritageButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {logs.length > 0 && (
            <details className="text-sm text-slate-700">
              <summary className="cursor-pointer font-bold min-h-[44px] flex items-center">سجل العمليات الإدارية (آخر 20)</summary>
              <ul className="space-y-1 pt-1">
                {logs.map((l, i) => (
                  <li key={i}>
                    {ACTION[l.action] || l.action} · {nameOf((all || []).find((x) => x.id === l.khatma) || ({ name: l.khatma } as Khatma))} · {fmtHijri(l.at)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </HeritageCard>
  );
};

// ===== الصفحة =====
const KhatmaListView: React.FC<{ registry: FamilyTreeProcessed; canManage: boolean; isPrivacyRestricted: boolean; onClose: () => void }> = ({ registry, canManage, isPrivacyRestricted, onClose }) => {
  const [list, setList] = useState<Khatma[] | null>(null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('recent');
  const [share, setShare] = useState<Row | null>(null);
  useEffect(() => subscribeListedKhatmas((x) => setList(x), () => setErr(true)), []);

  const nameOf = (k: Khatma) => {
    const p = registry.people.get(k.personKey);
    return p ? buildMemorialInfo(p, registry).fullName : k.name;
  };

  const rows: Row[] = useMemo(() => {
    if (!list) return [];
    const now = Date.now();
    // بطاقة واحدة لكل متوفى: الأحدث نشاطاً إن تعددت مستنداته
    const byPerson = new Map<string, Khatma>();
    for (const k of list) {
      const prev = byPerson.get(k.personKey);
      if (!prev || (k.lastReadAt || 0) > (prev.lastReadAt || 0)) byPerson.set(k.personKey, k);
    }
    return Array.from(byPerson.values()).map((k) => {
      const p = registry.people.get(k.personKey);
      const info = p ? buildMemorialInfo(p, registry) : null;
      const female = info ? info.female : k.female;
      const photo = isPrivacyRestricted && female ? null : info?.photoUrl ?? k.info.photoUrl ?? null;
      const doneNow = k.status === 'done';
      return {
        k,
        name: info?.fullName || k.name,
        female,
        photo,
        deathDate: info?.deathDate ?? k.info.deathDate ?? null,
        deathYear: info?.deathYear ?? k.info.deathYear ?? null,
        graveUrl: p?.graveImageUrl ?? k.info.graveUrl ?? null,
        burialPlace: info?.burialPlace ?? k.info.burialPlace ?? null,
        pct: khatmaPercent(k.sg),
        pages: donePages(k.sg),
        reserved: doneNow ? 0 : reservedPagesOf(k, now),
        juz: doneJuz(k.sg),
        participations: k.readers + k.hist.filter((h) => h.round !== k.round).reduce((a, h) => a + h.readers, 0)
      };
    });
  }, [list, registry, isPrivacyRestricted]);

  const stats = useMemo(() => {
    const open = rows.filter((r) => r.k.status !== 'done').length;
    const done = rows.reduce((a, r) => a + r.k.doneCount, 0);
    const parts = rows.reduce((a, r) => a + r.participations, 0);
    // الصفحات المكتملة: صفحات الختمات المكتملة (604 لكل ختمة) + صفحات الختمة الجارية المكتملة
    const pages = rows.reduce((a, r) => a + r.k.doneCount * TOTAL_PAGES + (r.k.status === 'done' ? 0 : r.pages), 0);
    return { people: rows.length, open, done, parts, pages };
  }, [rows]);

  const shown = useMemo(() => {
    let r = rows.filter((x) => matchesName(x.name, q));
    if (filter === 'open') r = r.filter((x) => x.k.status !== 'done');
    if (filter === 'done') r = r.filter((x) => x.k.status === 'done' || x.k.doneCount > 0);
    const sorted = [...r];
    if (sort === 'recent') sorted.sort((a, b) => (b.k.lastReadAt || 0) - (a.k.lastReadAt || 0));
    if (sort === 'closest') sorted.sort((a, b) => (a.k.status === 'done' ? 1 : 0) - (b.k.status === 'done' ? 1 : 0) || b.pct - a.pct);
    if (sort === 'alpha') sorted.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    return sorted;
  }, [rows, q, filter, sort]);

  return (
    <div className={`${OVERLAY_CLASS} ${PAGE_CLASS} fixed inset-0 z-[90] overflow-y-auto overscroll-contain khatma-list-page`} dir="rtl">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-4xl mx-auto flex items-center gap-2 px-3 py-2">
          <BackButton label="سجل الراحلين" onClick={onClose} />
        </div>
      </div>
      <main className="max-w-4xl mx-auto px-3 sm:px-5 py-4 space-y-4 pb-16">
        <PageHeader
          tone="emerald"
          as="h1"
          eyebrow={<MushafIcon className="w-12 h-12" />}
          title="الختمات القرآنية"
          subtitle="ختمات القرآن الكريم لأرواح الراحلين من العائلة. اختر ختمة واقرأ ولو صفحة واحدة."
        />

        {err && <HeritageAlert tone="gold">تعذّر تحميل الختمات الآن. تأكد من الاتصال بالإنترنت.</HeritageAlert>}

        <section aria-label="إحصاءات الختمات" className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3">
          <StatCard value={list ? stats.people : '…'} label="متوفون شُورك في ختماتهم" />
          <StatCard value={list ? stats.open : '…'} label="ختمات جارية" />
          <StatCard value={list ? stats.done : '…'} label="ختمات مكتملة" />
          <StatCard value={list ? stats.parts : '…'} label="مشاركات القراءة" />
          <StatCard value={list ? stats.pages : '…'} label="صفحات مكتملة القراءة" className="col-span-2 sm:col-span-1" />
        </section>

        {canManage && <AdminPanel nameOf={nameOf} />}

        <HeritageCard className="p-3 sm:p-4 space-y-3">
          <HeritageSearch value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو اسم الأب أو الجد أو اللقب" aria-label="البحث عن متوفى" />
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <HeritageTabs<Filter>
              label="تصفية الختمات"
              value={filter}
              onChange={setFilter}
              className="flex-1"
              tabs={[
                { id: 'all', label: 'جميع الختمات' },
                { id: 'open', label: 'الجارية' },
                { id: 'done', label: 'المكتملة' }
              ]}
            />
            <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
              الترتيب
              <HeritageSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="ترتيب الختمات" className="min-w-[11rem]">
                <option value="recent">الأحدث مشاركة</option>
                <option value="closest">الأقرب إلى الاكتمال</option>
                <option value="alpha">الترتيب الأبجدي</option>
              </HeritageSelect>
            </label>
          </div>
        </HeritageCard>

        {!list && !err && <HeritageCard className="p-8 text-center text-base animate-pulse">جارٍ تحميل الختمات…</HeritageCard>}
        {list && !rows.length && <HeritageCard className="p-6 text-center text-base text-slate-700">لم تبدأ القراءة في أي ختمة بعد. تظهر الختمة هنا بعد أول قراءة مؤكدة فيها.</HeritageCard>}
        {list && rows.length > 0 && !shown.length && <HeritageCard className="p-6 text-center text-base text-slate-700">لا توجد نتائج. جرّب جزءاً آخر من الاسم.</HeritageCard>}

        <div className="space-y-3">
          {shown.map((row) => (
            <KhatmaCard key={row.k.id} row={row} onShare={() => setShare(row)} />
          ))}
        </div>
      </main>
      {share && <ShareRow row={share} onClose={() => setShare(null)} />}
    </div>
  );
};

export default KhatmaListView;
