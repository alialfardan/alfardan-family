import React, { useMemo, useState } from 'react';
import { ListOrdered, Search } from 'lucide-react';
import type { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { birthOrderStatus, spouseOrderStatus, type BirthOrderStatus } from '../utils/birthOrder';
import { BirthOrderModal } from './BirthOrderModal';
import { normalizeForGenealogySearch } from '../data/treeManager';

/**
 * «ترتيب الزوجات والأبناء» في لوحة المشرف: إحصائيات مستخرجة من الشجرة مباشرة (لا بيانات مكررة)،
 * وبحث باسم الأب، وتصفية بالفرع والجيل وحالة ترتيب الأبناء وحالة ترتيب الزوجات، وفتح أداة الترتيب.
 * العائلة = شخص له اثنان من الأبناء أو اثنتان من الزوجات فأكثر؛ وحالة كلٍّ منهما مستقلة.
 */
const STATUS_LABEL: Record<BirthOrderStatus, string> = { complete: 'مكتمل', partial: 'جزئي', none: 'غير مرتب' };
const STATUS_CLS: Record<BirthOrderStatus, string> = {
  complete: 'bg-emerald-100 border-emerald-300 text-emerald-800',
  partial: 'bg-amber-50 border-amber-300 text-amber-800',
  none: 'bg-slate-50 border-slate-200 text-slate-600'
};

interface Props {
  registry: FamilyTreeProcessed;
  onSave: (parentKey: string, orders: Record<string, number | null>) => void;
  onSaveSpouses?: (personKey: string, orders: Record<string, number | null>) => void;
}

export const BirthOrderCenter: React.FC<Props> = ({ registry, onSave, onSaveSpouses }) => {
  const [q, setQ] = useState('');
  const [branch, setBranch] = useState('');
  const [gen, setGen] = useState('');
  const [status, setStatus] = useState<'' | BirthOrderStatus>('');
  const [wstatus, setWstatus] = useState<'' | BirthOrderStatus>('');
  const [limit, setLimit] = useState(60);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const families = useMemo(() => {
    const out: Array<{ p: ProcessedPerson; n: number; st: BirthOrderStatus | null; w: number; wst: BirthOrderStatus | null }> = [];
    registry.people.forEach((p) => {
      if (p.deleted) return;
      const kids = p.childrenKeys.map((k) => registry.people.get(k)).filter((c): c is ProcessedPerson => !!c && !c.deleted);
      const w = (p.spouses || []).length;
      if (kids.length < 2 && w < 2) return;
      out.push({ p, n: kids.length, st: kids.length >= 2 ? birthOrderStatus(kids) : null, w, wst: w >= 2 ? spouseOrderStatus(p.spouses) : null });
    });
    return out.sort((a, b) => a.p.generation - b.p.generation);
  }, [registry.people]);

  const stats = useMemo(() => {
    const s = { complete: 0, partial: 0, none: 0 };
    const w = { complete: 0, partial: 0, none: 0 };
    families.forEach((f) => {
      if (f.st) s[f.st]++;
      if (f.wst) w[f.wst]++;
    });
    return { ...s, w };
  }, [families]);
  const branches = useMemo(() => Array.from(new Set(families.map((f) => f.p.branchName || 'سلسلة الأجداد'))), [families]);
  const gens = useMemo(() => Array.from(new Set(families.map((f) => f.p.generation))).sort((a, b) => a - b), [families]);

  const norm = (t: string) => normalizeForGenealogySearch(t);
  const list = useMemo(() => {
    const nq = norm(q);
    return families.filter(
      (f) =>
        (!nq || norm(f.p.name).includes(nq)) &&
        (!branch || (f.p.branchName || 'سلسلة الأجداد') === branch) &&
        (!gen || String(f.p.generation) === gen) &&
        (!status || f.st === status) &&
        (!wstatus || f.wst === wstatus)
    );
  }, [families, q, branch, gen, status, wstatus]);

  const openPerson = openKey ? registry.people.get(openKey) : null;
  const sel = 'min-h-[44px] w-full px-2 rounded-xl border border-amber-200 bg-white text-sm text-slate-800';

  return (
    <div className="space-y-3" dir="rtl">
      <div className="grid grid-cols-3 gap-2">
        {(['complete', 'partial', 'none'] as BirthOrderStatus[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setStatus(status === k ? '' : k)}
            className={`min-h-[64px] rounded-2xl border p-2 text-center cursor-pointer ${STATUS_CLS[k]} ${status === k ? 'ring-2 ring-amber-400' : ''}`}
          >
            <div className="text-xl font-extrabold font-['Alexandria']">{stats[k]}</div>
            <div className="text-[11px] font-bold">{k === 'complete' ? 'أبناء مكتملو الترتيب' : k === 'partial' ? 'أبناء مرتبون جزئياً' : 'أبناء غير مرتبين'}</div>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(['complete', 'partial', 'none'] as BirthOrderStatus[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setWstatus(wstatus === k ? '' : k)}
            className={`min-h-[56px] rounded-2xl border p-2 text-center cursor-pointer ${STATUS_CLS[k]} ${wstatus === k ? 'ring-2 ring-amber-400' : ''}`}
          >
            <div className="text-lg font-extrabold font-['Alexandria']">{stats.w[k]}</div>
            <div className="text-[11px] font-bold">{k === 'complete' ? 'زوجات مكتملات الترتيب' : k === 'partial' ? 'زوجات مرتبات جزئياً' : 'زوجات غير مرتبات'}</div>
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث باسم الأب…"
          aria-label="البحث باسم الأب"
          className="w-full min-h-[44px] pr-9 pl-3 rounded-xl border border-amber-200 bg-white text-sm"
        />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <select value={branch} onChange={(e) => setBranch(e.target.value)} className={sel} aria-label="الفرع">
          <option value="">كل الفروع</option>
          {branches.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
        <select value={gen} onChange={(e) => setGen(e.target.value)} className={sel} aria-label="الجيل">
          <option value="">كل الأجيال</option>
          {gens.map((g) => (
            <option key={g} value={String(g)}>الجيل {g}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as '' | BirthOrderStatus)} className={sel} aria-label="حالة الترتيب">
          <option value="">الأبناء: كل الحالات</option>
          <option value="complete">الأبناء: مكتمل</option>
          <option value="partial">الأبناء: جزئي</option>
          <option value="none">الأبناء: غير مرتب</option>
        </select>
        <select value={wstatus} onChange={(e) => setWstatus(e.target.value as '' | BirthOrderStatus)} className={sel} aria-label="حالة ترتيب الزوجات">
          <option value="">الزوجات: كل الحالات</option>
          <option value="complete">الزوجات: مكتمل</option>
          <option value="partial">الزوجات: جزئي</option>
          <option value="none">الزوجات: غير مرتب</option>
        </select>
      </div>

      <p className="text-xs text-slate-500">{list.length} عائلة</p>
      <ul className="space-y-1.5">
        {list.slice(0, limit).map(({ p, n, st, w, wst }) => (
          <li key={p.key} className="flex items-center gap-2 p-2.5 rounded-2xl border border-amber-200/80 bg-white">
            <div className="min-w-0 flex-1">
              <div className="font-bold text-sm text-emerald-950 truncate">{p.name}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {p.branchName || 'سلسلة الأجداد'} · الجيل {p.generation} · {n} أبناء{w ? ` · ${w} ${p.gender === 'f' ? 'أزواج' : 'زوجات'}` : ''}
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              {wst && <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${STATUS_CLS[wst]}`}>الزوجات: {STATUS_LABEL[wst]}</span>}
              {st && <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${STATUS_CLS[st]}`}>الأبناء: {STATUS_LABEL[st]}</span>}
            </div>
            <button
              type="button"
              onClick={() => setOpenKey(p.key)}
              className="min-h-[44px] px-3 inline-flex items-center gap-1 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold cursor-pointer"
            >
              <ListOrdered className="w-4 h-4" />
              ترتيب
            </button>
          </li>
        ))}
      </ul>
      {list.length > limit && (
        <button type="button" onClick={() => setLimit(limit + 60)} className="w-full min-h-[44px] rounded-xl border border-amber-300 text-emerald-900 text-sm font-bold cursor-pointer">
          عرض المزيد
        </button>
      )}
      {openPerson && <BirthOrderModal open onClose={() => setOpenKey(null)} parent={openPerson} registry={registry} onSave={onSave} onSaveSpouses={onSaveSpouses} />}
    </div>
  );
};

export default BirthOrderCenter;
