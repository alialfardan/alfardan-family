import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft } from 'lucide-react';
import { cx } from './cx';
import { IconTile } from './IconTile';

/** البطاقة الرسمية: سطح أبيض/زمردي ليلاً، إطار ذهبي هادئ، rounded-3xl، ظل ناعم. framed يضيف زخرفة الزوايا الذهبية. */
export const HeritageCard: React.FC<React.HTMLAttributes<HTMLDivElement> & { warm?: boolean; framed?: boolean }> = ({
  className,
  warm,
  framed,
  ...rest
}) => <div className={cx('hds-card', warm && 'hds-card--warm', framed && 'hds-frame', className)} {...rest} />;

export interface NavCardProps {
  icon: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  onClick: () => void;
  className?: string;
}

/** بطاقة تنقّل (البوابات: سجل العائلة، أعلام العائلة...): أيقونة تراثية + عنوان + وصف + سهم. */
export const NavCard: React.FC<NavCardProps> = ({ icon, title, description, onClick, className }) => (
  <button
    type="button"
    onClick={onClick}
    className={cx(
      'hds-card hds-card--interactive group flex items-center justify-between text-right p-5 min-h-[100px]',
      className
    )}
  >
    <span className="flex items-center gap-4 min-w-0">
      <IconTile icon={icon} size="md" />
      <span className="flex-1 min-w-0">
        <span className="block text-lg font-bold font-['Alexandria'] text-slate-900 mb-1">{title}</span>
        {description && <span className="block text-xs text-slate-500 font-medium leading-snug">{description}</span>}
      </span>
    </span>
    <span className="flex-shrink-0 mr-3 opacity-100 sm:opacity-0 sm:translate-x-2 sm:group-hover:opacity-100 sm:group-hover:translate-x-0 transition-all duration-300">
      <ArrowLeft className="w-5 h-5 text-amber-600" />
    </span>
  </button>
);
