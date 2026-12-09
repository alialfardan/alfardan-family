/**
 * علامة مائية شفافة فوق صور العرض الكبير: «عائلة الفردان · alfardanfamily.com» مكررة بشكل مائل.
 * لا تمنع لقطة الشاشة (لا يمكن لأي موقع ذلك) لكنها تبقى ظاهرة في أي لقطة أو تسجيل.
 * توضع داخل حاوية لها position: relative، ولا تعترض اللمس أو التكبير.
 */
import React from 'react';

const TEXT = 'عائلة الفردان · alfardanfamily.com';

const svg = (fill: string, stroke: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='170'>` +
      `<text x='150' y='95' text-anchor='middle' transform='rotate(-24 150 85)' ` +
      `font-family='Readex Pro, Tahoma, Arial, sans-serif' font-size='17' font-weight='700' ` +
      `fill='${fill}' stroke='${stroke}' stroke-width='0.6' paint-order='stroke'>${TEXT}</text></svg>`
  )}")`;

const BG = svg('rgba(255,255,255,0.42)', 'rgba(0,0,0,0.28)');

export default function PhotoWatermark({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`photo-watermark pointer-events-none select-none absolute inset-0 z-[5] ${className}`}
      style={{ backgroundImage: BG, backgroundRepeat: 'repeat', backgroundSize: '300px 170px', opacity: 0.38 }}
    />
  );
}
