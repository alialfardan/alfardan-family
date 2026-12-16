import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, GripVertical, ListOrdered, Minus, Plus, AlertTriangle } from 'lucide-react';
import { HeritageModal, HeritageButton, HeritageAlert } from '../design-system';
import { MemberAvatar } from './MemberAvatar';
import type { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { birthDateConflicts, hasBirthOrder, validateBirthOrders } from '../utils/birthOrder';

/**
 * أداة «ترتيب الأبناء حسب العمر»: كل أبناء وبنات الأب (من كل زوجاته) في قائمة واحدة.
 * - المرتَّبون أعلى القائمة بأرقامهم (1 = الأكبر)، ومجهولو الترتيب في قسم مستقل دون تخمين.
 * - سحب وإفلات (الحاسوب)، وأسهم أعلى/أسفل، وتعديل الرقم مباشرة.
 * - لا يُحفظ شيء قبل تأكيد المشرف. الحفظ يغيّر رقم الترتيب فقط، لا أي علاقة.
 */
interface Row {
  key: string;
  name: string;
  gender: 'm' | 'f';
  photo: string | null;
  mother: string;
  year: number | null;
  birthDate: string | null;
  order: number | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  parent: ProcessedPerson;
  registry: FamilyTreeProcessed;
  /** يحفظ أرقام الترتيب (null = مجهول). يُستدعى بعد تأكيد المشرف فقط. */
  onSave: (parentKey: string, orders: Record<string, number | null>) => void;
}

export const BirthOrderModal: React.FC<Props> = ({ open, onClose, parent, registry, onSave }) => {
  const initial = useMemo<Row[]>(
    () =>
      (parent.childrenKeys || [])
        .map((k) => registry.people.get(k))
        .filter((c): c is ProcessedPerson => !!c && !c.deleted)
        .map((c) => ({
          key: c.key,
          name: c.name,
          gender: c.gender === 'f' ? 'f' : 'm',
          photo: c.photo || null,
          mother: c.mother?.name || '',
          year: c.year ?? null,
          birthDate: c.birthDate ?? null,
          order: hasBirthOrder(c) ? (c.birthOrder as number) : null
        })),
    [parent, registry.people]
  );
  const [rows, setRows] = useState<Row[]>(initial);
  const [confirming, setConfirming] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);

  const ordered = useMemo(() => rows.filter((r) => r.order != null).sort((a, b) => (a.order as number) - (b.order as number)), [rows]);
  const unknown = useMemo(() => rows.filter((r) => r.order == null), [rows]);
  const error = validateBirthOrders(rows.map((r) => r.order));
  const conflicts = useMemo(() => birthDateConflicts(rows), [rows]);
  const changed = rows.some((r) => initial.find((i) => i.key === r.key)?.order !== r.order);

  const setOrder = (key: string, order: number | null) => {
    setConfirming(false);
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, order } : r)));
  };
  // ينقل فرداً إلى موضع جديد بين المرتَّبين، مع الإبقاء على مجموعة الأرقام نفسها (الفجوات تبقى)
  const moveTo = (key: string, toIndex: number) => {
    const list = ordered.map((r) => r.key);
    const from = list.indexOf(key);
    if (from < 0 || toIndex < 0 || toIndex >= list.length || from === toIndex) return;
    const nums = ordered.map((r) => r.order as number);
    list.splice(toIndex, 0, ...list.splice(from, 1));
    const next = new Map(list.map((k, i) => [k, nums[i]]));
    setConfirming(false);
    setRows((prev) => prev.map((r) => (next.has(r.key) ? { ...r, order: next.get(r.key)! } : r)));
  };
  const addToOrder = (key: string) => setOrder(key, Math.max(0, ...rows.map((r) => r.order || 0)) + 1);

  const save = () => {
    if (error) return;
    if (!confirming) return setConfirming(true);
    onSave(parent.key, Object.fromEntries(rows.map((r) => [r.key, r.order])));
    onClose();
  };

  const rowCls = (r: Row) =>
    `flex items-center gap-2 p-2 rounded-2xl border ${
      r.gender === 'f' ? 'bg-rose-50 border-rose-200 text-rose-950' : 'bg-emerald-50 border-emerald-200 text-emerald-950'
    }`;
  const iconBtn =
    'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/80 border border-amber-300/70 text-emerald-900 hover:bg-amber-50 disabled:opacity-30 cursor-pointer disabled:cursor-default';

  const Person = ({ r }: { r: Row }) => (
    <>
      <div className={`w-10 h-10 rounded-full overflow-hidden flex-shrink-0 border-2 ${r.gender === 'f' ? 'border-rose-300' : 'border-emerald-400'}`}>
        <MemberAvatar src={r.photo} personKey={r.key} name={r.name} gender={r.gender} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-bold text-sm truncate">{r.name}</div>
        <div className="text-[11px] opacity-75 leading-snug line-clamp-2">{r.mother ? `الوالدة: ${r.mother}` : 'الوالدة غير مسجّلة'}</div>
      </div>
    </>
  );

  // تُعرض فوق كل شيء (خارج البطاقة)، حتى لا يغطي رأس الموقع عنوان النافذة
  return createPortal(
    <HeritageModal
      open={open}
      onClose={onClose}
      icon={ListOrdered}
      size="md"
      title={`ترتيب أبناء ${parent.name} حسب العمر`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <HeritageButton variant="ghost" onClick={onClose}>
            إلغاء
          </HeritageButton>
          <HeritageButton variant={confirming ? 'gold' : 'primary'} onClick={save} disabled={!!error || !changed}>
            {confirming ? 'تأكيد الحفظ' : 'حفظ الترتيب'}
          </HeritageButton>
        </div>
      }
    >
      <div className="space-y-3" dir="rtl">
        <p className="text-xs text-slate-600 leading-relaxed">
          رقم 1 هو الأكبر سناً بين جميع أبناء الأب من كل زوجاته. من لا يُعرف ترتيبه يبقى في قسم «غير معروف الترتيب» دون تخمين.
        </p>
        {error && <HeritageAlert tone="danger">{error}</HeritageAlert>}
        {conflicts.length > 0 && (
          <HeritageAlert tone="gold" icon={AlertTriangle}>
            تعارض مع تاريخ ميلاد موثق:{' '}
            {conflicts.slice(0, 3).map(([a, b]) => `«${a.name}» قبل «${b.name}» لكنه أصغر`).join('، ')}
          </HeritageAlert>
        )}
        {confirming && !error && (
          <HeritageAlert tone="gold">
            سيُحفظ ترتيب {ordered.length} من {rows.length}. اضغط «تأكيد الحفظ» للمتابعة.
          </HeritageAlert>
        )}

        <section>
          <h4 className="text-[13px] font-bold text-emerald-900 mb-1.5">الترتيب المعتمد ({ordered.length})</h4>
          {ordered.length === 0 && <p className="text-xs text-slate-500 py-2">لم يُرتَّب أحد بعد. أضف الأبناء من القسم التالي بالترتيب من الأكبر.</p>}
          <ol className="space-y-1.5">
            {ordered.map((r, i) => (
              <li
                key={r.key}
                draggable
                onDragStart={() => setDragKey(r.key)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => dragKey && moveTo(dragKey, i)}
                onDragEnd={() => setDragKey(null)}
                className={`${rowCls(r)} ${dragKey === r.key ? 'opacity-50' : ''}`}
              >
                <GripVertical className="w-4 h-4 opacity-40 flex-shrink-0 hidden sm:block cursor-grab" aria-hidden="true" />
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  aria-label={`رقم ترتيب ${r.name}`}
                  value={r.order ?? ''}
                  onChange={(e) => setOrder(r.key, e.target.value === '' ? null : Math.floor(Number(e.target.value)))}
                  className="w-12 min-h-[44px] text-center font-bold rounded-xl border border-amber-300 bg-white text-emerald-900"
                />
                <Person r={r} />
                <button type="button" className={iconBtn} disabled={i === 0} onClick={() => moveTo(r.key, i - 1)} aria-label={`${r.name} أكبر`}>
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" className={iconBtn} disabled={i === ordered.length - 1} onClick={() => moveTo(r.key, i + 1)} aria-label={`${r.name} أصغر`}>
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button type="button" className={iconBtn} onClick={() => setOrder(r.key, null)} aria-label={`ترتيب ${r.name} غير معروف`} title="غير معروف الترتيب">
                  <Minus className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ol>
        </section>

        {unknown.length > 0 && (
          <section>
            <h4 className="text-[13px] font-bold text-amber-900 mb-1.5">غير معروف الترتيب ({unknown.length})</h4>
            <ul className="space-y-1.5">
              {unknown.map((r) => (
                <li key={r.key} className={`${rowCls(r)} border-dashed`}>
                  <span className="w-12 text-center text-xs opacity-60">—</span>
                  <Person r={r} />
                  <button type="button" className={`${iconBtn} px-2 gap-1 text-xs font-bold`} onClick={() => addToOrder(r.key)} aria-label={`إضافة ${r.name} للترتيب`}>
                    <Plus className="w-4 h-4" />
                    <span>للترتيب</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </HeritageModal>,
    document.body
  );
};

export default BirthOrderModal;
