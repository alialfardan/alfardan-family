/**
 * أيقونة الختمة القرآنية الرسمية: مصحف مفتوح بلون ذهبي معدني (SVG خفيف، بلا نصوص قرآنية).
 * الألوان من رموز الهوية (tokens.css) فتتكيّف مع الوضعين النهاري والليلي. docs/QURAN-KHATMA.md
 */
import React, { useId } from 'react';

export const MushafIcon: React.FC<{ className?: string; title?: string }> = ({ className = 'w-6 h-6', title }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = `mushaf-gold-${uid}`;
  const s = `mushaf-sheen-${uid}`;
  return (
    <svg viewBox="0 0 48 48" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--hds-gold-light)' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--hds-gold)' }} />
          <stop offset="1" style={{ stopColor: 'var(--hds-gold-border-strong)' }} />
        </linearGradient>
        <linearGradient id={s} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--hds-gold-light)', stopOpacity: 0.9 }} />
          <stop offset="1" style={{ stopColor: 'var(--hds-gold-light)', stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      {/* الحامل (الرحل) */}
      <path d="M8 40 L24 33 L40 40" fill="none" stroke={`url(#${g})`} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      {/* الصفحتان */}
      <path d="M24 13 C19 9.5 12.5 9 6.5 10.5 V35 C12.5 33.5 19 34 24 37.5 Z" fill={`url(#${g})`} />
      <path d="M24 13 C29 9.5 35.5 9 41.5 10.5 V35 C35.5 33.5 29 34 24 37.5 Z" fill={`url(#${g})`} />
      {/* لمعة خفيفة وأسطر مجرّدة (بلا نص) */}
      <path d="M8.5 12.3 C13 11.4 18 11.8 22 14.3 V17 C18 14.8 13 14.4 8.5 15.2 Z" fill={`url(#${s})`} opacity="0.7" />
      <g stroke="var(--hds-gold-ink)" strokeOpacity="0.45" strokeWidth="1.1" strokeLinecap="round">
        <path d="M10 19 C14 18.2 18 18.6 21.5 20.4" />
        <path d="M10 23 C14 22.2 18 22.6 21.5 24.4" />
        <path d="M10 27 C14 26.2 18 26.6 21.5 28.4" />
        <path d="M38 19 C34 18.2 30 18.6 26.5 20.4" />
        <path d="M38 23 C34 22.2 30 22.6 26.5 24.4" />
        <path d="M38 27 C34 26.2 30 26.6 26.5 28.4" />
      </g>
      {/* الكعب الأوسط */}
      <path d="M24 13 V37.5" stroke="var(--hds-gold-ink)" strokeOpacity="0.5" strokeWidth="1.2" />
      {/* نجمة صغيرة أعلى المنتصف */}
      <path d="M24 3.5 L25.3 6.7 L28.6 6.9 L26 9 L26.9 12.2 L24 10.4 L21.1 12.2 L22 9 L19.4 6.9 L22.7 6.7 Z" fill={`url(#${g})`} />
    </svg>
  );
};

export default MushafIcon;
