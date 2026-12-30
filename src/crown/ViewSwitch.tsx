import React, { useEffect, useState } from 'react';
import { Network, TreeIcon } from '../icons';

/** وقت آخر تبديل: المفتاح نفسه يُرسم من جديد في الشكل الآخر، فيُظهر اسم الشجرة لحظة ثم يخفيه */
let switchedAt = 0;
const TIP = 1600;

/** المفتاح الصغير بين الشجرة التفاعلية والشجرة المصوّرة. مكانه واحد في الشكلين. */
export const ViewSwitch: React.FC<{ crown: boolean; onSwitch: () => Promise<void> }> = ({ crown, onSwitch }) => {
  const [on, setOn] = useState(crown);
  const [tip, setTip] = useState(() => Date.now() - switchedAt < TIP);
  useEffect(() => {
    if (!tip) return;
    const t = setTimeout(() => setTip(false), TIP);
    return () => clearTimeout(t);
  }, [tip]);
  const press = () => {
    if (on !== crown) return;
    setOn(!crown); // يتحرك فوراً، ولو احتاج الشكل الآخر لحظة تحميل
    switchedAt = Date.now();
    onSwitch().catch(() => { switchedAt = 0; setOn(crown); });
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={press}
      title={on ? 'العودة إلى الشجرة التفاعلية' : 'عرض الشجرة المصوّرة'}
      aria-label={on ? 'الشجرة المصوّرة — العودة إلى الشجرة التفاعلية' : 'الشجرة التفاعلية — عرض الشجرة المصوّرة'}
      className="relative min-h-[44px] flex items-center justify-center flex-shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
    >
      <span dir="ltr" className="relative w-[64px] h-[32px] rounded-full border flex items-center justify-between px-[7px] shadow-sm bg-amber-50 border-amber-300">
        <Network className="w-[14px] h-[14px] text-amber-600" />
        <TreeIcon className="w-[14px] h-[14px] text-amber-600" />
        <span className={`absolute top-[3px] left-[3px] w-[24px] h-[24px] rounded-full shadow-md flex items-center justify-center bg-emerald-800 ring-1 ring-amber-300 motion-safe:transition-transform motion-safe:duration-300 ease-out ${on ? 'translate-x-[32px]' : 'translate-x-0'}`}>
          {on ? <TreeIcon className="w-[13px] h-[13px] text-amber-300" /> : <Network className="w-[13px] h-[13px] text-amber-300" />}
        </span>
      </span>
      {tip && (
        <span aria-hidden className="absolute top-full mt-0.5 z-50 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold shadow-md bg-emerald-900 text-amber-200 border border-emerald-700 pointer-events-none">
          {crown ? 'الشجرة المصوّرة' : 'الشجرة التفاعلية'}
        </span>
      )}
    </button>
  );
};
