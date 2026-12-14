/**
 * مشاركة الختمة من بطاقة المتوفى في سجل الراحلين (V3):
 * لا تُنشأ ختمة فردية. البطاقة المصوّرة نفسها (الصورة، القبر، الاسم، التاريخان، المقبرة، الشعار، الموقع)
 * تصبح دعوة للمشاركة في الختمة القرآنية الجماعية إهداءً لروح المتوفى وأرواح جميع المؤمنين، والرابط دائماً /k.
 * قراءة واحدة لمستند الختمة الجماعية (لنسبة الإنجاز) عند فتح النافذة.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { COLLECTIVE_ID, decodeKhatma, type Khatma, type KhatmaInfo } from './khatmaService';
import { COLLECTIVE_TITLE, buildCollectiveShareText, khatmaPercent, shortFamilyName } from './share';
import type { MemorialInfo } from '../utils/memorialShare';
import MemorialShareModal from '../components/MemorialShareModal';
import { isLazyGraveUrl, loadGravePhoto } from '../firebase/gravePhotoStore';
import { getSilhouetteDataUri } from '../components/MemberAvatar';

interface Props {
  personKey: string;
  fullName: string;
  female: boolean;
  info: KhatmaInfo;
  onClose: () => void;
}

const KhatmaStartModal: React.FC<Props> = ({ personKey, fullName, female, info, onClose }) => {
  const [k, setK] = useState<Khatma | null | undefined>(undefined);
  const [grave, setGrave] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    getDoc(doc(db, 'khatmas', COLLECTIVE_ID))
      .then((s) => alive && setK(s.exists() ? decodeKhatma(s.id, s.data()) : null))
      .catch(() => alive && setK(null));
    const u = info.graveUrl;
    if (!u) setGrave(null);
    else if (isLazyGraveUrl(u)) loadGravePhoto(u).then((x) => alive && setGrave(x)).catch(() => alive && setGrave(null));
    else setGrave(u);
    return () => {
      alive = false;
    };
  }, [info.graveUrl]);

  const mi = useMemo<MemorialInfo>(
    () => ({
      key: personKey,
      fullName: shortFamilyName(fullName) || fullName,
      female,
      deathDate: info.deathDate,
      deathYear: info.deathYear,
      burialPlace: info.burialPlace,
      photoUrl: info.photoUrl,
      defaultPhotoUrl: getSilhouetteDataUri(female ? 'f' : 'm'),
      graveUrl: grave || null
    }),
    [personKey, fullName, female, info, grave]
  );
  const open = k !== undefined && k?.status === 'open';
  const cardText = useMemo(
    () => ({
      title: COLLECTIVE_TITLE,
      // نسبة الإنجاز للختمة الجماعية الحالية (لا لهذا المتوفى)
      subtitle: open && k && k.sg.includes('1') ? `إنجاز الختمة الجماعية الحالية ${khatmaPercent(k.sg)}%` : 'شاركوا بقراءة جزء أو سورة أو صفحة',
      closing: `إهداءً لروح ${female ? 'فقيدتنا العزيزة' : 'فقيدنا العزيز'}`
    }),
    [k, open, female]
  );

  if (k === undefined || grave === undefined) return null;
  return (
    <MemorialShareModal
      info={mi}
      cardText={cardText}
      initialText={buildCollectiveShareText(open ? k : null, { name: fullName, female })}
      fileName={`الختمة-الجماعية-${personKey}.png`}
      title="دعوة للختمة القرآنية الجماعية"
      canEdit
      onClose={onClose}
    />
  );
};

export default KhatmaStartModal;
