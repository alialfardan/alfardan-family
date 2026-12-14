import React from 'react';
import { Search } from 'lucide-react';
import { cx } from './cx';

/** حقل إدخال رسمي (نص، بريد، رقم...). */
export const HeritageInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...rest }, ref) => <input ref={ref} className={cx('hds-input', className)} {...rest} />
);
HeritageInput.displayName = 'HeritageInput';

export const HeritageTextarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...rest }, ref) => <textarea ref={ref} className={cx('hds-input', className)} {...rest} />
);
HeritageTextarea.displayName = 'HeritageTextarea';

export const HeritageSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...rest }, ref) => <select ref={ref} className={cx('hds-input', className)} {...rest} />
);
HeritageSelect.displayName = 'HeritageSelect';

/** حقل مع عنوانه. */
export const HeritageField: React.FC<{ label: React.ReactNode; htmlFor?: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }> = ({
  label,
  htmlFor,
  hint,
  children,
  className,
}) => (
  <div className={className}>
    <label className="hds-field-label" htmlFor={htmlFor}>{label}</label>
    {children}
    {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
  </div>
);

/** حقل البحث الرسمي: كبسولة بإطار ذهبي ودائرة ذهبية للأيقونة (مثل بحث الرئيسية). */
export const HeritageSearch = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = 'search', ...rest }, ref) => (
    <div className={cx('hds-search', className)}>
      <span className="hds-search__icon" aria-hidden="true"><Search className="w-4 h-4" /></span>
      <input ref={ref} type={type} className="hds-input" {...rest} />
    </div>
  )
);
HeritageSearch.displayName = 'HeritageSearch';
