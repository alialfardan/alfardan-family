import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, GripVertical, ListOrdered, Minus, Plus, AlertTriangle } from 'lucide-react';
import { HeritageModal, HeritageButton, HeritageAlert } from '../design-system';
import { MemberAvatar } from './MemberAvatar';
import type { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { birthDateConflicts, hasBirthOrder, hasSpouseOrder, validateBirthOrders } from '../utils/birthOrder';

/**
 * «ترتيب الزوجات والأبناء»: تبويبان في نافذة واحدة بنفس أداة القائمة.
 * - الأبناء والبنات: ترتيب الولادة بين جميع أبناء الأب من كل زوجاته (birthOrder).
 * - الزوجات: أسبقية الزواج (spouseOrder) ضمن علاقة الزواج نفسها.
 * المرتَّبون أعلى القائمة بأرقامهم، ومجهولو الترتيب في قسم مستقل دون تخمين.
 * سحب وإفلات (الحاسوب)، وأسهم أعلى/أسفل، وتعديل الرقم مباشرة. لا حفظ قبل تأكيد المشرف.
 * الحفظ يغيّر أرقام الترتيب فقط، لا أي علاقة؛ وترتيب الزوجات لا يغيّر ترتيب الأبناء.
 */
interface Row {
  key: string;
  name: string;
  gender: 'm' | 'f';
  photo: string | null;
  photoKey?: string;
  sub: string;
  year: number | null;
  birthDate: string | null;
  order: number | null;
}
type Orders = Record<string, number | null>;

interface Props {
  open: boolean;
  onClose: () => void;
  parent: ProcessedPerson;
  registry: FamilyTreeProcessed;
  /** يحفظ أرقام ترتيب الأبناء (null = مجهول). بعد تأكيد المشرف فقط. */
  onSave: (parentKey: string, orders: Orders) => void;
  /** يحفظ أرقام ترتيب الزوجات (حسب معرّف علاقة الزواج). */
  onSaveSpouses?: (personKey: string, orders: Orders) => void;
  initialTab?: 'spouses' | 'children';
}

const useOrderList = (initial: Row[]) => {
  const [rows, setRows] = useState<Row[]>(initial);
  const ordered = useMemo(() => rows.filter((r) => r.order != null).sort((a, b) => (a.order as number) - (b.order as number)), [rows]);
  const unknown = useMemo(() => rows.filter((r) => r.order == null), [rows]);
  const setOrder = (key: string, order: number | null) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, order } : r)));
  // ينقل فرداً إلى موضع جديد بين المرتَّبين، مع الإبقاء على مجموعة الأرقام نفسها (الفجوات تبقى)
  const moveTo = (key: string, toIndex: number) => {
    const list = ordered.map((r) => r.key);
    const from = list.indexOf(key);
    if (from < 0 || toIndex < 0 || toIndex >= list.length || from === toIndex) return;
    const nums = ordered.map((r) => r.order as number);
    list.splice(toIndex, 0, ...list.splice(from, 1));
    const next = new Map(list.map((k, i) => [k, nums[i]]));
    setRows((prev) => prev.map((r) => (next.has(r.key) ? { ...r, order: next.get(r.key)! } : r)));
  };
  const addToOrder = (key: string) => setOrder(key, Math.max(0, ...rows.map((r) => r.order || 0)) + 1);
  const changed = rows.some((r) => initial.find((i) => i.key === r.key)?.order !== r.order);
  const error = validateBirthOrders(rows.map((r) => r.order));
  return { rows, ordered, unknown, setOrder, moveTo, addToOrder, changed, error };
};

export const BirthOrderModal: React.FC<Props> = ({ open, onClose, parent, registry, onSave, onSaveSpouses, initialTab }) => {
  const childRows = useMemo<Row[]>(
    () =>
      (parent.childrenKeys || [])
        .map((k) => registry.people.get(k))
        .filter((c): c is ProcessedPerson => !!c && !c.deleted)
        .map((c) => ({
          key: c.key,
          name: c.name,
          gender: c.gender === 'f' ? 'f' : 'm',
          photo: c.photo || null,
          sub: c.mother?.name ? `الوالدة: ${c.mother.name}` : 'الوالدة غير مسجّلة',
          year: c.year ?? null,
          birthDate: c.birthDate ?? null,
          order: hasBirthOrder(c) ? (c.birthOrder as number) : null
        })),
    [parent, registry.people]
  );
  const spouseRows = useMemo<Row[]>(
    () =>
      (parent.spouses || []).map((s) => {
        const sp = s.personKey ? registry.people.get(s.personKey) : null;
        return {
          key: s.id,
          name: s.name,
          gender: parent.gender === 'f' ? 'm' : 'f',
          photo: sp?.photo || null,
          photoKey: sp?.key,
          sub: s.isFromFamily ? 'من عائلة الفردان' : s.familyOrigin || 'من خارج العائلة',
          year: null,
          birthDate: null,
          order: hasSpouseOrder(s) ? (s.spouseOrder as number) : null
        };
      }),
    [parent, registry.people]
  );
  const kids = useOrderList(childRows);
  const wives = useOrderList(spouseRows);
  const showSpouses = !!onSaveSpouses && spouseRows.length >= 2;
  const showKids = childRows.length >= 2;
  const [tab, setTab] = useState<'spouses' | 'children'>(initialTab === 'spouses' && showSpouses ? 'spouses' : showKids ? 'children' : 'spouses');
  const [confirming, setConfirming] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);

  const conflicts = useMemo(() => birthDateConflicts(kids.rows), [kids.rows]);
  const error = kids.error || wives.error;
  const changed = kids.changed || wives.changed;
  const wifeNoun = parent.gender === 'f' ? 'الأزواج' : 'الزوجات';

  const save = () => {
    if (error || !changed) return;
    if (!confirming) return setConfirming(true);
    if (wives.changed && onSaveSpouses) onSaveSpouses(parent.key, Object.fromEntries(wives.rows.map((r) => [r.key, r.order])));
    if (kids.changed) onSave(parent.key, Object.fromEntries(kids.rows.map((r) => [r.key, r.order])));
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
        <MemberAvatar src={r.photo} personKey={r.photoKey ?? (r.key.startsWith('o') || r.key.startsWith('a') ? r.key : undefined)} name={r.name} gender={r.gender} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-bold text-sm leading-snug line-clamp-2 break-words">{r.name}</div>
        <div className="text-[11px] opacity-75 leading-snug line-clamp-2">{r.sub}</div>
      </div>
    </>
  );

  const list = tab === 'spouses' ? wives : kids;
  const touch = () => setConfirming(false);
  const tabBtn = (id: 'spouses' | 'children', label: string, n: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`flex-1 min-h-[44px] rounded-xl text-sm font-bold cursor-pointer border ${
        tab === id ? 'bg-emerald-800 text-white border-amber-400' : 'bg-white text-emerald-900 border-amber-200 hover:bg-amber-50'
      }`}
    >
      {label} ({n})
    </button>
  );

  return createPortal(
    <HeritageModal
      open={open}
      onClose={onClose}
      icon={ListOrdered}
      size="md"
      title={`ترتيب ${showSpouses ? `${wifeNoun} و` : ''}أبناء ${parent.name}`}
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
        {showSpouses && showKids && (
          <div className="flex gap-2" role="tablist">
            {tabBtn('spouses', `ترتيب ${wifeNoun}`, spouseRows.length)}
            {tabBtn('children', 'ترتيب الأبناء والبنات', childRows.length)}
          </div>
        )}
        <p className="text-xs text-slate-600 leading-relaxed">
          {tab === 'spouses'
            ? `رقم 1 ${parent.gender === 'f' ? 'هو الزوج الأول' : 'هي الزوجة الأولى'} حسب أسبقية الزواج. ترتيبهن لا يغيّر ترتيب الأبناء ولا ارتباط كل ${parent.gender === 'f' ? 'زوج' : 'زوجة'} بأبنائها.`
            : 'رقم 1 هو الأكبر سناً بين جميع أبناء الأب من كل زوجاته.'}{' '}
          من لا يُعرف ترتيبه يبقى في قسم «غير معروف الترتيب» دون تخمين.
        </p>
        {error && <HeritageAlert tone="danger">{error}</HeritageAlert>}
        {tab === 'children' && conflicts.length > 0 && (
          <HeritageAlert tone="gold" icon={AlertTriangle}>
            تعارض مع تاريخ ميلاد موثق:{' '}
            {conflicts.slice(0, 3).map(([a, b]) => `«${a.name}» قبل «${b.name}» لكنه أصغر`).join('، ')}
          </HeritageAlert>
        )}
        {confirming && !error && (
          <HeritageAlert tone="gold">
            سيُحفظ {[wives.changed && `ترتيب ${wifeNoun}`, kids.changed && 'ترتيب الأبناء'].filter(Boolean).join(' و')}. اضغط «تأكيد الحفظ» للمتابعة.
          </HeritageAlert>
        )}

        <section>
          <h4 className="text-[13px] font-bold text-emerald-900 mb-1.5">الترتيب المعتمد ({list.ordered.length})</h4>
          {list.ordered.length === 0 && <p className="text-xs text-slate-500 py-2">لم يُرتَّب أحد بعد. أضف من القسم التالي بالترتيب من الأول.</p>}
          <ol className="space-y-1.5">
            {list.ordered.map((r, i) => (
              <li
                key={r.key}
                draggable
                onDragStart={() => setDragKey(r.key)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragKey) {
                    touch();
                    list.moveTo(dragKey, i);
                  }
                }}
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
                  onChange={(e) => {
                    touch();
                    list.setOrder(r.key, e.target.value === '' ? null : Math.floor(Number(e.target.value)));
                  }}
                  className="w-12 min-h-[44px] text-center font-bold rounded-xl border border-amber-300 bg-white text-emerald-900"
                />
                <Person r={r} />
                <button type="button" className={iconBtn} disabled={i === 0} onClick={() => { touch(); list.moveTo(r.key, i - 1); }} aria-label={`${r.name} أسبق`}>
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" className={iconBtn} disabled={i === list.ordered.length - 1} onClick={() => { touch(); list.moveTo(r.key, i + 1); }} aria-label={`${r.name} لاحق`}>
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button type="button" className={iconBtn} onClick={() => { touch(); list.setOrder(r.key, null); }} aria-label={`ترتيب ${r.name} غير معروف`} title="غير معروف الترتيب">
                  <Minus className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ol>
        </section>

        {list.unknown.length > 0 && (
          <section>
            <h4 className="text-[13px] font-bold text-amber-900 mb-1.5">غير معروف الترتيب ({list.unknown.length})</h4>
            <ul className="space-y-1.5">
              {list.unknown.map((r) => (
                <li key={r.key} className={`${rowCls(r)} border-dashed`}>
                  <span className="w-12 text-center text-xs opacity-60">—</span>
                  <Person r={r} />
                  <button type="button" className={`${iconBtn} px-2 gap-1 text-xs font-bold`} onClick={() => { touch(); list.addToOrder(r.key); }} aria-label={`إضافة ${r.name} للترتيب`}>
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
