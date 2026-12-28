import React, { useRef } from 'react';
import { Bell } from '../icons';

/** جرس الإشعارات في الرئيسية: يهتز عند الضغط، ويتحول إلى الذهبي ونص «مفعّلة» بعد التفعيل. */
export const HomeBell: React.FC<{ granted: boolean; onPress: () => void }> = ({ granted, onPress }) => {
  const bell = useRef<HTMLSpanElement>(null);
  const ring = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    bell.current?.animate(
      [0, 17, -14, 10, -7, 3, 0].map((d) => ({ transform: `rotate(${d}deg)` })), { duration: 820, easing: 'ease-in-out' });
  };
  const label = granted ? 'الإشعارات مفعّلة' : 'تفعيل إشعارات العائلة';
  return (
    <button type="button" className="home-bell" data-on={granted || undefined} aria-label={label} title={label}
      onClick={() => { ring(); onPress(); }}>
      <span ref={bell} className="home-bell-icon"><Bell size={18} /></span>
      {granted ? 'مفعّلة' : 'إشعارات'}
    </button>
  );
};
