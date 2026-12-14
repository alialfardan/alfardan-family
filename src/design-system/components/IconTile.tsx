import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cx } from './cx';

/** مربّع أيقونة تراثي: زمردي ملكي، إطار ذهبي مزدوج بزوايا مقطوعة (مثل أزرار الرئيسية). */
export const IconTile: React.FC<{ icon: LucideIcon; size?: 'sm' | 'md' | 'lg'; className?: string }> = ({
  icon: Icon,
  size = 'md',
  className,
}) => (
  <span className={cx('hds-icon-tile', `hds-icon-tile--${size}`, className)} aria-hidden="true">
    <Icon className={size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-7 h-7' : 'w-6 h-6'} />
  </span>
);
