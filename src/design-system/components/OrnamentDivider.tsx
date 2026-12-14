import React from 'react';
import { cx } from './cx';

/** الفاصل الذهبي: خطّان رفيعان ومعيّن في الوسط (من «كرزكان - البحرين» في الرئيسية). */
export const OrnamentDivider: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cx('hds-ornament', className)} aria-hidden="true">
    <i />
  </div>
);
