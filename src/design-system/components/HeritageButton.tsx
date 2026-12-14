import React from 'react';
import { cx } from './cx';

export type HeritageButtonVariant = 'primary' | 'gold' | 'secondary' | 'ghost' | 'danger' | 'heritage';
export type HeritageButtonSize = 'sm' | 'md' | 'lg';

export interface HeritageButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: HeritageButtonVariant;
  size?: HeritageButtonSize;
  block?: boolean;
}

/**
 * الزر الرسمي. كل الأحجام لا تقل عن 44px.
 * primary: زمردي بإطار ذهبي — الإجراء الأساسي. gold: إجراء مميّز. secondary: إجراء ثانوي.
 * ghost: إجراء خفيف. danger: الحذف فقط. heritage: إطار أزرار الرئيسية المزدوج (للاختصارات البارزة).
 */
export const HeritageButton = React.forwardRef<HTMLButtonElement, HeritageButtonProps>(
  ({ variant = 'primary', size = 'md', block, className, type = 'button', ...rest }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cx('hds-btn', `hds-btn--${variant}`, size !== 'md' && `hds-btn--${size}`, block && 'hds-btn--block', className)}
      {...rest}
    />
  )
);
HeritageButton.displayName = 'HeritageButton';

/** زر الرجوع الموحّد أعلى الصفحات الفرعية. */
export const BackButton: React.FC<{ label: string; onClick: () => void; className?: string }> = ({ label, onClick, className }) => (
  <HeritageButton variant="secondary" size="sm" onClick={onClick} className={cx('hds-back pointer-events-auto', className)}>
    <span aria-hidden="true">→</span>
    <span>{label}</span>
  </HeritageButton>
);
