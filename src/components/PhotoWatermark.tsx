/**
 * علامة مائية شفافة فوق صور العرض الكبير:
 *  - نص «عائلة الفردان · alfardanfamily.com» مكرر بشكل مائل.
 *  - شعار العائلة صغيراً في الزاوية اليسرى العلوية للصورة نفسها (لا لإطار النافذة).
 * لا تمنع لقطة الشاشة (لا يمكن لأي موقع ذلك) لكنها تبقى ظاهرة في أي لقطة أو تسجيل.
 * توضع بعد عنصر <img> مباشرة داخل حاوية لها position: relative، ولا تعترض اللمس أو التكبير.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';

const TEXT = 'عائلة الفردان · alfardanfamily.com';
const LOGO = '/watermark-logo.webp';

const svg = (fill: string, stroke: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='170'>` +
      `<text x='150' y='95' text-anchor='middle' transform='rotate(-24 150 85)' ` +
      `font-family='Readex Pro, Tahoma, Arial, sans-serif' font-size='17' font-weight='700' ` +
      `fill='${fill}' stroke='${stroke}' stroke-width='0.6' paint-order='stroke'>${TEXT}</text></svg>`
  )}")`;

const BG = svg('rgba(255,255,255,0.42)', 'rgba(0,0,0,0.28)');

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** مكان الصورة المرسومة فعلاً داخل عنصرها (مع object-contain) بالنسبة لطبقة العلامة. */
function imageBox(layer: HTMLElement): Box | null {
  const img = layer.previousElementSibling;
  if (!(img instanceof HTMLImageElement) || !img.naturalWidth) return null;
  const lr = layer.getBoundingClientRect();
  const ir = img.getBoundingClientRect();
  if (!lr.width || !ir.width) return null;
  const scale = lr.width / layer.offsetWidth || 1; // التكبير بالـ transform
  const s = Math.min(ir.width / img.naturalWidth, ir.height / img.naturalHeight);
  const w = img.naturalWidth * s;
  const h = img.naturalHeight * s;
  return {
    left: (ir.left - lr.left + (ir.width - w) / 2) / scale,
    top: (ir.top - lr.top + (ir.height - h) / 2) / scale,
    width: w / scale,
    height: h / scale
  };
}

export default function PhotoWatermark({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);

  useLayoutEffect(() => {
    const layer = ref.current;
    if (!layer) return;
    const update = () => setBox(imageBox(layer));
    update();
    const img = layer.previousElementSibling;
    img?.addEventListener('load', update);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(layer);
    if (img) ro?.observe(img);
    window.addEventListener('resize', update);
    return () => {
      img?.removeEventListener('load', update);
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  // حجم الشعار: نحو 13% من أصغر بعدي الصورة، بين 34 و72 بكسل
  const size = box ? Math.round(Math.max(34, Math.min(72, Math.min(box.width, box.height) * 0.13))) : 0;
  const gap = Math.round(size * 0.22);

  return (
    <div ref={ref} aria-hidden="true" className={`photo-watermark pointer-events-none select-none absolute inset-0 z-[5] ${className}`}>
      {/* النص المائي على الصورة نفسها فقط (لا يمتد خارجها) */}
      <div
        className="absolute overflow-hidden"
        style={{
          ...(box ? { left: box.left, top: box.top, width: box.width, height: box.height } : { inset: 0 }),
          backgroundImage: BG,
          backgroundRepeat: 'repeat',
          backgroundSize: '300px 170px',
          opacity: 0.5
        }}
      />
      {box && size > 0 && (
        <img
          src={LOGO}
          alt=""
          draggable={false}
          className="absolute rounded-full"
          style={{
            width: size,
            height: size,
            left: box.left + gap,
            top: box.top + gap,
            opacity: 0.85,
            filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.45))'
          }}
        />
      )}
    </div>
  );
}
