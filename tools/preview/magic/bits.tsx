// @ts-nocheck — معاينة فقط: مكونات React Bits من مجلد خارجي (BITS)، لا تُحفظ شيفرتها في المستودع
import React, { useMemo, useState } from 'react';
import BellToggle from '@bits/BellToggle';
import CountUp from '@bits/CountUp';
import FocusLens from '@bits/FocusLens';
import GlareHover from '@bits/GlareHover';
import HoldButton from '@bits/HoldButton';
import StackCards from '@bits/Stack';
import { Bell, ZoomIn } from 'lucide-react';

export const RollNumber = ({ n }) => <bdi dir="ltr"><CountUp key={n} to={n} mode="roll" duration={1.4} /></bdi>;

export const HomeBell = ({ granted, onEnable }) => (
  <div className="mu-bell"><BellToggle offLabel="إشعارات" onLabel="مفعّلة" label="إشعارات العائلة" icon={<Bell size={18} />} pressed={granted}
    color="#F6E7C1" background="#144532" onColor="#3f2f0c" onBackground="#E6CC8C" size="sm" radius={14} badge={false} waves onChange={() => onEnable?.()} /></div>
);

export const PlateGlare = () => <GlareHover className="mu-glare" width="100%" height="100%" background="transparent" borderColor="transparent" borderRadius="22px" glareColor="#D9B25F" glareOpacity={0.6} intro />;

export const HoldDelete = ({ onHold }) => (
  <HoldButton size="lg" fillDirection="up" holdTime={1300} radius={14} backgroundColor="#F8E4DF" fillColor="#9B2C1F" textColor="#7A2116" fillTextColor="#fff" doneLabel="تم التأكيد" onHold={onHold}>اضغط مطوّلاً للحذف</HoldButton>
);

export const DocLens = ({ src, alt }) => {
  const [on, setOn] = useState(false);
  return <div className="mu-lens" data-on={on || undefined}>
    <button type="button" aria-pressed={on} onClick={() => setOn(!on)} className="min-h-[44px] px-4 rounded-2xl bg-white border border-slate-200 text-emerald-800 text-sm font-bold flex items-center gap-2 cursor-pointer"><ZoomIn size={20} />{on ? 'إيقاف العدسة' : 'القراءة بالعدسة'}</button>
    {on && <div dir="ltr" style={{ marginTop: 12 }}><FocusLens src={src} alt={alt} zoom={2.2} diameter={170} width={Math.min(900, innerWidth - 48)} aspectRatio="7 / 5" radius={16} dispersion={0} showBadge={false} /></div>}
  </div>;
};

export const MemoryStack = ({ photos }) => {
  const cards = useMemo(() => photos.slice(0, 6).map((p) => <figure key={p.id} className="mu-shot"><img src={p.url} alt={p.title} draggable={false} /><figcaption dir="rtl">{p.title}</figcaption></figure>), [photos]);
  if (cards.length < 3) return null;
  return <section className="mu-pile" aria-label="قلّب الذكريات"><h2>قلّب الذكريات</h2><p>اسحب الصورة العليا أو اضغطها لترى التالية</p><div dir="ltr"><StackCards cards={cards} layout="pile" radius={18} frame={8} frameColor="#FFFDF7" sendToBackOnClick /></div></section>;
};

// صور مرسومة للتجربة، بلا أشخاص حقيقيين
const scene = (sky, land, extra) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="${sky}"/>${extra}<path d="M0 270Q110 235 210 268T400 250V400H0Z" fill="${land}"/></svg>`);
const palm = '<g fill="none" stroke="#24513b" stroke-width="13" stroke-linecap="round"><path d="M285 290Q272 210 290 140" stroke="#6d4b27"/><path d="M290 140Q240 100 205 142M290 140Q265 82 222 88M290 140Q330 84 368 104M290 140Q345 118 368 164"/></g>';
export const DEMO_MEMORIES = [
  ['مجلس العائلة في كرزكان', scene('#F3D9A4', '#C08B4A', '<g fill="#8B5A2B"><rect x="70" y="150" width="230" height="140"/><path d="M165 290v-70a25 25 0 0 1 50 0v70z" fill="#3b2412"/></g>')],
  ['نخيل المزرعة', scene('#CFE3DA', '#5F8A55', palm)],
  ['رحلة إلى البحر', scene('#BFDDE6', '#D9BE8B', '<rect y="190" width="400" height="120" fill="#2F7C8A"/><path d="M120 200h130l-24 36h-86z" fill="#5a3a1c"/><path d="M185 194V90l66 92z" fill="#FFF7E3"/>')],
  ['غروب شتاء البحرين', scene('#E9A36B', '#5B3A2E', '<circle cx="200" cy="225" r="62" fill="#FBE3A8"/>')],
].map(([title, url], i) => ({ id: `demo-${i}`, title, url, category: 'events', era: 'صورة تجريبية', createdAt: 100 - i }));
