/**
 * إعلان الختمة الجماعية للعائلة (المشرف العام فقط): عند البدء وعند الاكتمال، بأمر المشرف.
 * يُرسل مرة واحدة لكل ختمة (معرّف ثابت)، ويصل للهواتف المشتركة والموقع مغلق.
 */
import React, { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { HeritageAlert, HeritageButton, HeritageCard } from '../design-system';
import { isModeratorMode } from '../firebase/role';
import { announceOnce, wasAnnounced } from '../services/notificationService';

export function khatmaAnnouncement(kind: 'start' | 'done', round: number) {
  const n = round > 1 ? ` رقم ${round}` : '';
  return kind === 'start'
    ? {
        id: `khatma-start-${round}`,
        title: '📖 بدأت الختمة القرآنية الجماعية',
        body: `بدأت الختمة${n}. شاركوا بقراءة جزء أو سورة أو صفحة، إهداءً لأرواح موتانا وجميع موتى المؤمنين والمؤمنات.`
      }
    : {
        id: `khatma-done-${round}`,
        title: '🎉 اكتملت الختمة القرآنية الجماعية',
        body: `بحمد الله اكتملت الختمة${n}. تقبّل الله من جميع المشاركين، ورحم موتانا وموتاكم.`
      };
}

export const KhatmaAnnounce: React.FC<{ kind: 'start' | 'done'; round: number }> = ({ kind, round }) => {
  const a = khatmaAnnouncement(kind, round);
  const [sent, setSent] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const owner = !isModeratorMode();

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    setSent(null);
    wasAnnounced(a.id).then((v) => alive && setSent(v));
    return () => {
      alive = false;
    };
  }, [a.id, owner]);

  if (!owner) return null;

  const send = async () => {
    if (!window.confirm(`إرسال هذا الإشعار لهواتف العائلة؟\n\n${a.title}\n${a.body}`)) return;
    setBusy(true);
    const r = await announceOnce(a.id, a.title, a.body, '/k');
    setBusy(false);
    setMsg({ text: r.message, ok: r.ok });
    if (r.ok) setSent(true);
  };

  return (
    <HeritageCard className="p-4 space-y-3 text-right">
      <p className="font-['Alexandria',sans-serif] font-bold text-slate-900 text-base">
        {kind === 'start' ? 'إشعار العائلة ببدء الختمة' : 'إشعار العائلة باكتمال الختمة'}
      </p>
      <p className="text-sm text-slate-700 leading-relaxed">
        <b>{a.title}</b>
        <br />
        {a.body}
      </p>
      {sent ? (
        <p className="flex items-center gap-2 text-base font-bold text-emerald-800">
          <Check className="w-5 h-5" /> أُرسل هذا الإشعار للعائلة
        </p>
      ) : (
        <HeritageButton size="lg" block disabled={busy || sent === null} onClick={send}>
          <Bell className="w-5 h-5" />
          {busy ? 'جارٍ الإرسال…' : kind === 'start' ? 'إرسال إشعار البدء للعائلة' : 'إرسال إشعار الاكتمال للعائلة'}
        </HeritageButton>
      )}
      {msg && (
        <HeritageAlert tone={msg.ok ? 'info' : 'gold'} className="text-base">
          {msg.text}
        </HeritageAlert>
      )}
    </HeritageCard>
  );
};
