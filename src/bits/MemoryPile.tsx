import React, { useMemo } from 'react';
import type { ArchivalPhoto } from '../types/family';
import RubberSegment from './RubberSegment';
import Stack from './Stack';

export type MemoryLayout = 'grid' | 'pile';
/** أقل عدد صور يستحق التقليب */
export const MIN_PILE = 3;
const MAX_PILE = 12;

// أربعة مربعات تتجمع رزمةً عند اختيار «تقليب»
const Label: React.FC<{ text: string; pile?: boolean }> = ({ text, pile }) => (
  <span className="mem-seg-label">
    <svg className="mem-seg-icon" data-pile={pile || undefined} viewBox="0 0 24 24" aria-hidden="true">
      {[[2, 2], [13.4, 2], [2, 13.4], [13.4, 13.4]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="8.6" height="8.6" rx="2.4" />)}
    </svg>
    {text}
  </span>
);

/** المعرض أولاً للوصول المباشر إلى أي صورة، والتقليب اختيار ثانٍ (قرار المالك). */
export const MemoryLayoutSwitch: React.FC<{ value: MemoryLayout; onChange: (v: MemoryLayout) => void }> = ({ value, onChange }) => (
  <div className="mem-seg">
    <RubberSegment
      items={[{ value: 'grid', label: <Label text="معرض" /> }, { value: 'pile', label: <Label text="تقليب" pile={value === 'pile'} /> }]}
      value={value} onChange={(v) => onChange(v as MemoryLayout)} size="lg" radius={20} inset={5}
      trackColor="var(--seg-track)" thumbColor="var(--seg-thumb)" textColor="var(--hds-text-secondary)" activeTextColor="var(--seg-on)"
      aria-label="طريقة العرض" />
  </div>
);

export const MemoryPile: React.FC<{ photos: ArchivalPhoto[] }> = ({ photos }) => {
  const cards = useMemo(() => photos.slice(0, MAX_PILE).map((p) => (
    <figure key={p.id} className="mem-card">
      <img src={p.url} alt={p.title} draggable={false} />
      <figcaption dir="rtl">{p.title}</figcaption>
    </figure>
  )), [photos]);
  return (
    <section className="mem-pile" aria-label="تقليب الذكريات">
      <p>{photos.length > MAX_PILE ? `أحدث ${MAX_PILE} صورة. ` : ''}اسحب الصورة العليا أو اضغطها لترى التالية</p>
      <div dir="ltr"><Stack cards={cards} layout="pile" radius={18} frame={8} sendToBackOnClick /></div>
    </section>
  );
};
