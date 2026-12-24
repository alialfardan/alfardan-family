import type { ComponentType } from 'react';
import { Box, type LucideIcon } from 'lucide-react';
import type { FamilyTreeProcessed } from '../../types/family';
import { FEATURES } from './features';

/** ما يستلمه كل قسم ثلاثي الأبعاد من الموقع. السجل واحد للجميع: لا قسم يفتح اتصالاً بقاعدة البيانات. */
export interface Section3DProps {
  registry: FamilyTreeProcessed;
  /** العرض العام: تُخفى النساء وفروعهن حسب قاعدة الموقع */
  restricted: boolean;
  back: () => void;
  openPerson: (key: string) => void;
}

interface Section3D {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  enabled: boolean;
  /** تحميل عند الفتح فقط: لا مكتبة رسوم ولا خامات قبل ذلك */
  load: () => Promise<{ default: ComponentType<Section3DProps> }>;
}

/**
 * سجل الأقسام ثلاثية الأبعاد. قسم جديد = سطر هنا وملف واجهته:
 * تظهر بطاقته في «سجل العائلة» وتعمل صفحته وزر الرجوع دون تعديل App.tsx أو Navbar.tsx.
 */
export const SECTIONS_3D = [
  {
    id: 'fardan3d',
    title: 'الفردان 3D',
    description: 'رحلة بين الأغصان من الجد الأكبر إلى ورقة كل فرد',
    icon: Box,
    enabled: FEATURES.section,
    load: () => import('../FardanJourney')
  }
] as const satisfies readonly Section3D[];

export type Section3DId = (typeof SECTIONS_3D)[number]['id'];

export const enabledSections3D = SECTIONS_3D.filter((s) => s.enabled);
export const find3DSection = (tab: string) => enabledSections3D.find((s) => s.id === tab);
