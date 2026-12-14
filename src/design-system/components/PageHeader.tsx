import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cx } from './cx';
import { OrnamentDivider } from './OrnamentDivider';
import { IconTile } from './IconTile';

export interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: LucideIcon;
  /** شارة صغيرة فوق العنوان */
  eyebrow?: React.ReactNode;
  /** أزرار أو عناصر تحت النص (مثل «إضافة») */
  actions?: React.ReactNode;
  /** ivory: الترويسة العاجية الافتراضية. emerald: لافتة رسمية (الوثائق، الأرشيف، الأدعية). */
  tone?: 'ivory' | 'emerald';
  /** مستوى العنوان (للحفاظ على بنية الصفحة القائمة) */
  as?: 'h1' | 'h2';
  className?: string;
  children?: React.ReactNode;
}

/**
 * ترويسة الصفحة الموحّدة: إطار ذهبي مزدوج، زخرفة الأغصان الأصلية في الزاويتين، عنوان Alexandria،
 * وفاصل ذهبي. كل صفحة داخلية تبدأ بها بدل كتابة ترويسة خاصة.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  icon,
  eyebrow,
  actions,
  tone = 'ivory',
  as: Heading = 'h2',
  className,
  children,
}) => (
  <header className={cx(tone === 'emerald' ? 'hds-banner' : 'hds-page-header', 'px-5 py-7 sm:px-10 sm:py-9', className)}>
    <div className="hds-banner__ornament" aria-hidden="true" />
    <div className="relative max-w-2xl mx-auto flex flex-col items-center">
      {icon && <IconTile icon={icon} size="md" className="mb-4" />}
      {eyebrow && <div className="mb-3">{eyebrow}</div>}
      <Heading
        className={cx(
          'hds-page-header__title text-2xl sm:text-3xl',
          tone === 'emerald' && '!text-white'
        )}
      >
        {title}
      </Heading>
      <OrnamentDivider className="mt-4" />
      {subtitle && (
        <p
          className={cx(
            'hds-page-header__subtitle mt-3 text-sm sm:text-base max-w-lg font-medium',
            tone === 'emerald' && '!text-emerald-50/90'
          )}
        >
          {subtitle}
        </p>
      )}
      {actions && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
    {children}
  </header>
);

/** لافتة زمردية بإطار ذهبي مزدوج يُوضع داخلها محتوى حر (للترويسات الغنية القائمة). */
export const HeritageBanner: React.FC<React.HTMLAttributes<HTMLDivElement> & { ornament?: boolean }> = ({
  className,
  children,
  ornament = true,
  ...rest
}) => (
  <div className={cx('hds-banner', className)} {...rest}>
    {ornament && <div className="hds-banner__ornament" aria-hidden="true" />}
    {children}
  </div>
);
