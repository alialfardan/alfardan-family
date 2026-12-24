import React from 'react';
import { PAGE_CLASS } from '../design-system';
import { SECTIONS_3D, find3DSection, type Section3DProps } from './config/sections';

const VIEWS = Object.fromEntries(SECTIONS_3D.map((s) => [s.id, React.lazy(s.load)]));

/** يعرض القسم ثلاثي الأبعاد المفتوح، ولا شيء إن لم يكن التبويب قسماً ثلاثي الأبعاد (أو كان موقوفاً). */
export function Section3DHost({ tab, ...props }: Section3DProps & { tab: string }) {
  const section = find3DSection(tab);
  if (!section) return null;
  const View = VIEWS[section.id];
  return (
    <div className={PAGE_CLASS + ' w-full h-full overflow-y-auto overscroll-contain'}>
      <React.Suspense fallback={<p role="status" className="p-6 text-center">جارٍ تجهيز الشجرة…</p>}>
        <View key={section.id + (props.restricted ? '-public' : '-family')} {...props} />
      </React.Suspense>
    </div>
  );
}
