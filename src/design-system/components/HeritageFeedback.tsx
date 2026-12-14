import React from 'react';
import { X, Info, AlertTriangle, ShieldAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cx } from './cx';

/** تنبيه داخل الصفحة: info (زمردي)، gold (تنبيه هادئ)، danger (خطأ أو حذف). */
export const HeritageAlert: React.FC<{ tone?: 'info' | 'gold' | 'danger'; icon?: LucideIcon; className?: string; children: React.ReactNode }> = ({
  tone = 'info',
  icon,
  className,
  children,
}) => {
  const Icon = icon || (tone === 'danger' ? ShieldAlert : tone === 'gold' ? AlertTriangle : Info);
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('hds-alert', `hds-alert--${tone}`, className)}>
      <Icon className="w-4 h-4" />
      <div className="min-w-0">{children}</div>
    </div>
  );
};

export interface HeritageModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  icon?: LucideIcon;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** أقصى عرض للنافذة */
  size?: 'sm' | 'md' | 'lg';
}

/**
 * النافذة المنبثقة الرسمية: خلفية زمردية شفافة، لوحة بإطار ذهبي، ترويسة زمردية بخط ذهبي.
 * على الهاتف تملأ العرض وتلتصق بالأسفل، والمحتوى يتمرر داخلها.
 */
export const HeritageModal: React.FC<HeritageModalProps> = ({ open, onClose, title, icon: Icon, children, footer, size = 'md' }) => {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const width = size === 'sm' ? 'sm:max-w-md' : size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-xl';
  return (
    <div
      className="hds-overlay hds-modal-backdrop fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cx('hds-modal w-full max-h-[92dvh] flex flex-col rounded-b-none sm:rounded-b-3xl', width)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="hds-modal__header">
          {Icon && <Icon className="w-5 h-5 text-amber-300 flex-shrink-0" />}
          <h2 className="hds-modal__title flex-1 min-w-0">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 flex-shrink-0 inline-flex items-center justify-center rounded-xl text-white/85 hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 text-slate-700">{children}</div>
        {footer && <div className="p-4 border-t border-slate-200 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
};
