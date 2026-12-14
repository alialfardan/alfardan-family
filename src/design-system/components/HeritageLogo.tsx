import React from 'react';
import { cx } from './cx';

/**
 * الشعار الرسمي المعتمد (الشجرة البيضاء بالطوق الذهبي) — public/heritage/logo-family*.webp.
 * ممنوع إعادة رسمه أو تلوينه أو استبداله. size بالبكسل؛ تحت 160 يُستعمل الملف الصغير تلقائياً.
 */
export const HeritageLogo: React.FC<{ size?: number; className?: string; alt?: string }> = ({
  size = 64,
  className,
  alt = 'شعار عائلة الفردان',
}) => (
  <span
    className={cx('inline-flex items-center justify-center rounded-full flex-shrink-0', className)}
    style={{
      width: size,
      height: size,
      background: 'radial-gradient(circle closest-side, #FFFFFF 0 84%, transparent 85%)',
      filter: 'drop-shadow(0 4px 10px rgba(165, 129, 56, 0.28))',
    }}
  >
    <img
      src={size < 160 ? '/heritage/logo-family-sm.webp' : '/heritage/logo-family.webp'}
      alt={alt}
      width={size}
      height={size}
      className="w-full h-full object-contain"
      draggable={false}
    />
  </span>
);
