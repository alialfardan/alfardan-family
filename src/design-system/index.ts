/**
 * Al Fardan Heritage Design System V1.0 — نقطة الدخول الوحيدة لمكوّنات الهوية.
 * أي صفحة أو ميزة جديدة تستورد من هنا: import { PageHeader, HeritageButton } from '../design-system';
 * التوثيق: docs/DESIGN-SYSTEM.md
 */
export { cx } from './components/cx';
export { HeritageLogo } from './components/HeritageLogo';
export { OrnamentDivider } from './components/OrnamentDivider';
export { PageHeader, HeritageBanner } from './components/PageHeader';
export type { PageHeaderProps } from './components/PageHeader';
export { IconTile } from './components/IconTile';
export { HeritageButton, BackButton } from './components/HeritageButton';
export type { HeritageButtonProps, HeritageButtonVariant, HeritageButtonSize } from './components/HeritageButton';
export { HeritageCard, NavCard } from './components/HeritageCard';
export { HeritageInput, HeritageTextarea, HeritageSelect, HeritageField, HeritageSearch } from './components/HeritageField';
export { HeritageBadge, StatCard, HeritageTable, HeritageTabs } from './components/HeritageData';
export { HeritageAlert, HeritageModal } from './components/HeritageFeedback';

/** فئات الحاويات: كل صفحة داخلية تُلفّ بـ PAGE_CLASS، وكل نافذة منبثقة تبدأ بـ OVERLAY_CLASS. */
export const PAGE_CLASS = 'hds-skin hds-page';
export const OVERLAY_CLASS = 'hds-overlay';
