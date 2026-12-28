import React, { useState } from 'react';
import FocusLens from './FocusLens';
import PhotoWatermark from '../components/PhotoWatermark';

/** قراءة الوثيقة بعدسة مكبّرة تتبع الإصبع أو المؤشر، بأبعاد الوثيقة الحقيقية ومع علامة الموقع فوقها. */
export const DocumentLens: React.FC<{ src: string; alt: string; onError: (e: React.SyntheticEvent<HTMLImageElement>) => void }> = ({ src, alt, onError }) => {
  const [ratio, setRatio] = useState(0);
  return (
    <div dir="ltr" className="relative mx-auto" style={ratio ? { maxWidth: `calc(78vh * ${ratio.toFixed(4)})` } : undefined}
      onLoadCapture={(e) => { const i = e.target as HTMLImageElement; if (i.alt === alt && i.naturalHeight) setRatio(i.naturalWidth / i.naturalHeight); }}>
      <FocusLens src={src} alt={alt} onError={onError} zoom={2.2} diameter={170} width="100%" aspectRatio={ratio ? String(ratio) : '4 / 3'} radius={16} dispersion={0} showBadge={false}>
        <PhotoWatermark />
      </FocusLens>
    </div>
  );
};
