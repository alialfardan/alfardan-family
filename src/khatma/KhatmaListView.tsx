/**
 * أرشيف إداري (V3): منذ الختمة الجماعية صارت صفحة /k هي الختمة الجماعية نفسها (KhatmaView)،
 * وهذا الملف يحمل للمشرفين فقط:
 *  - أرشيف الختمات الفردية السابقة (للاطلاع، بلا حذف شيء منها)، مع أرشفتها (إيقافها) بتأكيد.
 *  - سجل العمليات الإدارية.
 * قائمة المتوفين العامة وبحثها وتصفيتها أُزيلت من الواجهة العامة بقرار المالك (V3).
 */
import React, { useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Archive, ShieldCheck } from 'lucide-react';
import type { FamilyTreeProcessed } from '../types/family';
import { buildMemorialInfo } from '../utils/memorialInfo';
import { formatHijriAr } from '../utils/hijri';
import { db } from '../firebase/config';
import { HeritageAlert, HeritageButton, HeritageCard, HeritageSearch } from '../design-system';
import { COLLECTIVE_ID, RESERVE_MS, activeReservations, archiveIndividualKhatmas, listAllKhatmas, upgradeKhatmaV1, type Khatma } from './khatmaService';
import { donePages } from './segments';
import { khatmaPercent } from './share';
import { matchesName } from './search';
import { TOTAL_PAGES } from './quranData';

const fmtHijri = (ms?: number | null) => (ms ? formatHijriAr(new Date(ms).toISOString().slice(0, 10)) || '' : '');
const ACTION: Record<string, string> = {
  create: 'إنشاء ختمة فردية',
  'new-round': 'ختمة جديدة',
  reset: 'إعادة بدء',
  close: 'إيقاف',
  open: 'فتح',
  release: 'إلغاء حجز',
  verify: 'مطابقة',
  'upgrade-v1': 'ترقية',
  'collective-start': 'بدء الختمة الجماعية',
  'collective-new-round': 'ختمة جماعية جديدة',
  'archive-individual': 'أرشفة الختمات الفردية'
};

/** لوحة المشرف: أرشيف الختمات الفردية + سجل العمليات */
export const AdminArchivePanel: React.FC<{ registry: FamilyTreeProcessed }> = ({ registry }) => {
  const [all, setAll] = useState<Khatma[] | null>(null);
  const [logs, setLogs] = useState<Array<{ action: string; khatma: string; at: number | null }>>([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameOf = (k: Khatma) => {
    if (k.kind === 'collective') return 'الختمة القرآنية الجماعية';
    const p = registry.people.get(k.personKey);
    return p ? buildMemorialInfo(p, registry).fullName : k.name;
  };
  const load = async () => {
    try {
      setAll(await listAllKhatmas());
      const ls = await getDocs(query(collection(db, 'khatma_logs'), orderBy('at', 'desc'), limit(30)));
      setLogs(ls.docs.map((d) => ({ action: String(d.data().action || ''), khatma: String(d.data().khatma || ''), at: d.data().at?.toMillis?.() ?? null })));
    } catch {
      setMsg('تعذّر تحميل الأرشيف. تأكد من الدخول كمشرف.');
    }
  };
  useEffect(() => {
    void load();
  }, []);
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
  const now = Date.now();
  const individual = (all || []).filter((k) => k.kind !== 'collective');
  const notArchived = individual.filter((k) => !k.archived);
  const list = individual.filter((k) => matchesName(nameOf(k), q));
  const nameById = (id: string) => (id === COLLECTIVE_ID ? 'الختمة الجماعية' : (() => { const k = (all || []).find((x) => x.id === id); return k ? nameOf(k) : id; })());

  return (
    <HeritageCard framed className="p-4 sm:p-5 space-y-3">
      <h2 className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-lg flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-emerald-800" />
        أرشيف الختمات الفردية وسجل العمليات (للمشرفين)
      </h2>
      {msg && <HeritageAlert tone="info">{msg}</HeritageAlert>}
      {!all ? (
        <p className="text-base text-slate-600 animate-pulse">جارٍ التحميل…</p>
      ) : (
        <>
          <p className="text-sm text-slate-700">
            {individual.length} ختمة فردية سابقة · مؤرشفة {individual.length - notArchived.length} · مفتوحة {notArchived.length}. لا يُحذف منها شيء، ولا تُجمع قراءاتها في الختمة الجماعية.
          </p>
          {notArchived.length > 0 && (
            <HeritageButton
              variant="gold"
              disabled={busy}
              onClick={() => run(() => archiveIndividualKhatmas(), 'أُرشفت الختمات الفردية (أُوقفت المشاركة فيها مع حفظ كل بياناتها).', `أرشفة ${notArchived.length} ختمة فردية؟ تُوقف المشاركة فيها وتبقى كل بياناتها وقراءاتها محفوظة.`)}
            >
              <Archive className="w-4 h-4" />
              أرشفة الختمات الفردية
            </HeritageButton>
          )}
          {individual.length > 0 && <HeritageSearch value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في الأرشيف باسم المتوفى" aria-label="البحث في أرشيف الختمات الفردية" />}
          <div className="space-y-2 max-h-[50vh] overflow-y-auto overscroll-contain">
            {list.map((k) => {
              const active = activeReservations(k, now).length;
              const expired = Object.values(k.rs).filter((r) => now - r.t >= RESERVE_MS).length;
              return (
                <div key={k.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                  <div className="font-bold text-slate-900 text-sm">{nameOf(k)}</div>
                  <div className="text-sm text-slate-700">
                    {k.archived ? 'مؤرشفة' : k.status === 'done' ? 'مكتملة' : k.status === 'closed' ? 'موقوفة' : 'مفتوحة'} · ختمة {k.round} · {donePages(k.sg)} من {TOTAL_PAGES} صفحة ({khatmaPercent(k.sg)}%) · مشاركات {k.readers}
                    {k.doneCount ? ` · مكتملة ${k.doneCount}` : ''}
                    {active ? ` · حجوزات نشطة ${active}` : ''}
                    {expired ? ` · منتهية ${expired}` : ''}
                  </div>
                  {k.v !== 2 && (
                    <HeritageButton size="sm" variant="secondary" disabled={busy} onClick={() => run(() => upgradeKhatmaV1(k.id), 'رُقّيت الختمة مع حفظ قراءاتها.', 'ترقية هذه الختمة الفردية القديمة (للأرشيف)؟ لا تُحذف أي بيانات.')}>
                      ترقية للأرشيف
                    </HeritageButton>
                  )}
                </div>
              );
            })}
            {!individual.length && <p className="text-sm text-slate-600">لا توجد ختمات فردية سابقة.</p>}
          </div>
          {logs.length > 0 && (
            <details className="text-sm text-slate-700">
              <summary className="cursor-pointer font-bold min-h-[44px] flex items-center">سجل العمليات الإدارية (آخر 30)</summary>
              <ul className="space-y-1 pt-1">
                {logs.map((l, i) => (
                  <li key={i}>
                    {ACTION[l.action] || l.action} · {nameById(l.khatma)} · {fmtHijri(l.at)}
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

export default AdminArchivePanel;
