/**
 * نافذة المشرف من سجل الراحلين: يبدأ ختمة القرآن لروح المتوفى، أو يفتح الختمة القائمة ويشاركها.
 * قراءة واحدة عند الفتح (بحث عن ختمة الشخص)، وكتابة واحدة عند البدء.
 */
import React, { useEffect, useState } from 'react';
import { BookOpen, Share2 } from 'lucide-react';
import { auth } from '../firebase/config';
import { HeritageAlert, HeritageButton, HeritageModal } from '../design-system';
import { createKhatma, findKhatmaForPerson, readCount, type Khatma, type KhatmaInfo } from './khatmaService';
import { buildKhatmaShareText } from './share';
import { openKhatmaPage } from './nav';
import { renderMemorialCard, shareMemorial, type MemorialInfo } from '../utils/memorialShare';
import { isLazyGraveUrl, loadGravePhoto } from '../firebase/gravePhotoStore';
import { getSilhouetteDataUri } from '../components/MemberAvatar';
import { TOTAL_PAGES } from './quranData';

interface Props {
  personKey: string;
  fullName: string;
  female: boolean;
  info: KhatmaInfo;
  onClose: () => void;
}

const KhatmaStartModal: React.FC<Props> = ({ personKey, fullName, female, info, onClose }) => {
  const [k, setK] = useState<Khatma | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const honor = female ? 'المرحومة' : 'المرحوم';

  useEffect(() => {
    let alive = true;
    findKhatmaForPerson(personKey)
      .then((x) => alive && setK(x))
      .catch(() => alive && (setK(null), setErr('تعذّر التحقق من وجود ختمة سابقة. تأكد من الاتصال.')));
    return () => {
      alive = false;
    };
  }, [personKey]);

  const start = async () => {
    setBusy(true);
    setErr(null);
    try {
      const id = await createKhatma(personKey, fullName, female, auth.currentUser?.uid || null, info);
      onClose();
      openKhatmaPage(id);
    } catch {
      setErr('تعذّر بدء الختمة. تأكد من الدخول كمشرف ومن الاتصال.');
    } finally {
      setBusy(false);
    }
  };

  // بطاقة مصوّرة مثل بطاقة ذكرى الوفاة، تُجهَّز مسبقاً حتى تعمل المشاركة من الجوال فوراً
  const [card, setCard] = useState<{ info: MemorialInfo; blob: Blob | null } | null>(null);
  useEffect(() => {
    if (!k) return;
    let alive = true;
    (async () => {
      const g = info.graveUrl ? (isLazyGraveUrl(info.graveUrl) ? await loadGravePhoto(info.graveUrl).catch(() => null) : info.graveUrl) : null;
      const mi: MemorialInfo = {
        key: personKey,
        fullName,
        female,
        deathDate: info.deathDate,
        deathYear: info.deathYear,
        burialPlace: info.burialPlace,
        photoUrl: info.photoUrl,
        defaultPhotoUrl: getSilhouetteDataUri(female ? 'f' : 'm'),
        graveUrl: g
      };
      const read = readCount(k);
      const sub = k.status === 'done' ? 'اكتملت الختمة بحمد الله' : read ? `قُرئ ${read} من ${TOTAL_PAGES} صفحة` : `${TOTAL_PAGES} صفحة متاحة للقراءة`;
      const blob = await renderMemorialCard(mi, { title: 'ختمة القرآن الكريم', subtitle: sub, closing: `شاركونا قراءة القرآن ${female ? 'لروحها' : 'لروحه'} الطاهرة` }).catch(() => null);
      if (alive) setCard({ info: mi, blob });
    })();
    return () => {
      alive = false;
    };
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps

  const share = (x: Khatma) => {
    const text = buildKhatmaShareText(x);
    if (card) void shareMemorial(card.info, card.blob, text, `ختمة-${x.id}.png`);
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  return (
    <HeritageModal open size="sm" icon={BookOpen} title="ختمة القرآن الكريم" onClose={() => !busy && onClose()}>
      <div className="space-y-4">
        <p className="text-base font-bold text-slate-900 break-words">
          لروح {honor} {fullName}
        </p>

        {k === undefined && <div className="py-6 text-center text-base text-slate-500 animate-pulse">جارٍ التحقق…</div>}

        {k === null && (
          <>
            <p className="text-base text-slate-700 leading-relaxed">
              تُنشأ صفحة فيها المصحف كاملاً ({TOTAL_PAGES} صفحة)، ويختار كل من معه الرابط جزءاً أو سورة أو صفحات ليقرأها، ويظهر «فاعل خير». بعدها شارك الرابط في واتساب.
            </p>
            <HeritageButton size="lg" block disabled={busy} onClick={start}>
              <BookOpen className="w-5 h-5" />
              {busy ? 'جارٍ البدء…' : 'بدء الختمة'}
            </HeritageButton>
          </>
        )}

        {k && (
          <>
            <HeritageAlert tone="info">
              {k.status === 'done'
                ? `اكتملت الختمة رقم ${k.round}. يمكنك بدء ختمة جديدة من صفحتها.`
                : k.status === 'closed'
                  ? 'الختمة موقوفة مؤقتاً.'
                  : `الختمة رقم ${k.round} قائمة: قُرئ ${readCount(k)} من ${TOTAL_PAGES} صفحة.`}
            </HeritageAlert>
            <div className="grid grid-cols-1 gap-2">
              <HeritageButton
                size="lg"
                block
                onClick={() => {
                  onClose();
                  openKhatmaPage(k.id);
                }}
              >
                <BookOpen className="w-5 h-5" />
                فتح صفحة الختمة
              </HeritageButton>
              <HeritageButton variant="gold" size="lg" block onClick={() => share(k)}>
                <Share2 className="w-5 h-5" />
                مشاركة في واتساب
              </HeritageButton>
            </div>
          </>
        )}

        {err && <HeritageAlert tone="danger">{err}</HeritageAlert>}
      </div>
    </HeritageModal>
  );
};

export default KhatmaStartModal;
