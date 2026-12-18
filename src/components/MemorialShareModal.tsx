/**
 * نافذة مشاركة ذكرى الوفاة: تعرض البطاقة المصوّرة والنص (الفاتحة، الاسم الكامل، التاريخان،
 * موقع القبر، والرابط المباشر)، ثم تشاركها في واتساب.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, Copy, Check, Download, Loader2, X } from 'lucide-react';
import { isModeratorMode } from '../firebase/role';
import { announceOnce, wasAnnounced } from '../services/notificationService';
import { todayYMD } from '../utils/hijri';
import { buildMemorialText, renderMemorialCard, shareMemorial, type MemorialCardText, type MemorialInfo } from '../utils/memorialShare';

interface Props {
  info: MemorialInfo;
  /** المشرف العام والمشرفون: تعديل النص قبل الإرسال. الزائر: مشاركة مباشرة فقط */
  canEdit?: boolean;
  onClose: () => void;
  /** لاستعمال النافذة نفسها في غير الذكرى (مثل ختمة القرآن) */
  cardText?: MemorialCardText;
  initialText?: string;
  fileName?: string;
  title?: string;
}

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden>
    <path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.3-.6-.4zM12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4C2.7 15.6 2.2 13.8 2.2 12 2.2 6.6 6.6 2.2 12 2.2c2.6 0 5.1 1 6.9 2.9 1.8 1.8 2.9 4.3 2.9 6.9 0 5.4-4.4 9.8-9.8 9.8z" />
  </svg>
);

export default function MemorialShareModal({ info, canEdit = false, onClose, cardText, initialText: givenText, fileName, title = 'مشاركة الذكرى في واتساب' }: Props) {
  const [card, setCard] = useState<Blob | null>(null);
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState(false);
  const initialText = useMemo(() => givenText || buildMemorialText(info), [info, givenText]);
  const [text, setText] = useState(initialText);
  useEffect(() => setText(initialText), [initialText]);

  // ===== إشعار العائلة بموعد الذكرى (المشرف العام فقط، لنافذة الذكرى لا الختمة) =====
  const canPush = canEdit && !cardText && !isModeratorMode();
  const pushId = useMemo(() => {
    const t = todayYMD();
    return `memorial-${String(info.key).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30)}-${t.y}${String(t.m).padStart(2, '0')}${String(t.d).padStart(2, '0')}`;
  }, [info.key]);
  const [pushSent, setPushSent] = useState<boolean | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<{ text: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!canPush) return;
    let alive = true;
    wasAnnounced(pushId).then((v) => alive && setPushSent(v));
    return () => {
      alive = false;
    };
  }, [canPush, pushId]);
  const sendFamilyPush = async () => {
    const honor = info.female ? 'المرحومة' : 'المرحوم';
    const title = `🕯️ ${info.anniversaryTitle || 'ذكرى وفاة'} ${honor} ${info.shortName || info.fullName}`.slice(0, 120);
    const body = `${info.anniversaryWhen ? `${info.anniversaryWhen}. ` : ''}رحم الله من قرأ سورة الفاتحة وأهدى ثوابها إلى ${info.female ? 'روحها' : 'روحه'}.`;
    if (!window.confirm(`إرسال هذا الإشعار لهواتف العائلة؟\n\n${title}\n${body}`)) return;
    setPushBusy(true);
    const r = await announceOnce(pushId, title, body, `/r/${encodeURIComponent(info.key)}`);
    setPushBusy(false);
    setPushMsg({ text: r.message, ok: r.ok });
    if (r.ok) setPushSent(true);
  };

  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    renderMemorialCard(info, cardText)
      .then((b) => {
        if (!alive) return;
        setCard(b);
        if (b) {
          url = URL.createObjectURL(b);
          setCardUrl(url);
        }
      })
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [info, cardText]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* تجاهل */
    }
  };

  return createPortal(
    <div className="hds-overlay fixed inset-0 sa-overlay z-[200002] bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[94dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <h2 className="font-bold font-['Alexandria'] text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="w-11 h-11 rounded-2xl hover:bg-slate-100 flex items-center justify-center cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="rounded-2xl overflow-hidden bg-emerald-950 aspect-[4/5] flex items-center justify-center">
            {busy ? (
              <Loader2 className="w-8 h-8 text-amber-300 animate-spin" />
            ) : cardUrl ? (
              <img src={cardUrl} alt="بطاقة الذكرى" className="w-full h-full object-contain" />
            ) : (
              <p className="text-amber-100 text-sm p-4 text-center">تعذّر تجهيز الصورة، ستُرسل الرسالة نصاً.</p>
            )}
          </div>

          {canEdit && (
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-700">نص الرسالة (يمكنك تعديله قبل الإرسال)</span>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={8}
                dir="rtl"
                className="w-full rounded-2xl border border-slate-300 p-3 text-sm leading-relaxed text-slate-800 bg-white"
              />
              {text !== initialText && (
                <button type="button" onClick={() => setText(initialText)} className="min-h-[36px] text-xs font-bold text-emerald-800 cursor-pointer">
                  إرجاع النص الأصلي
                </button>
              )}
            </label>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => shareMemorial(info, card, text, fileName)}
            className="w-full min-h-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold font-['Alexandria'] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <WhatsAppIcon /> مشاركة في واتساب
          </button>
          {cardUrl && (
            <a
              href={cardUrl}
              download={fileName || `ذكرى-${info.key}.png`}
              className="w-full min-h-[48px] rounded-2xl border-2 border-amber-500 text-amber-800 font-bold flex items-center justify-center gap-2 cursor-pointer hover:bg-amber-50"
            >
              <Download className="w-5 h-5" /> حفظ الصورة
            </a>
          )}
          {canEdit && (
          <button
            type="button"
            onClick={copy}
            className="w-full min-h-[48px] rounded-2xl border-2 border-emerald-700 text-emerald-800 font-bold flex items-center justify-center gap-2 cursor-pointer hover:bg-emerald-50"
          >
            {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
            {copied ? 'نُسخ النص' : 'نسخ النص'}
          </button>
          )}
          {canPush && (
            <div className="space-y-2">
              {pushSent ? (
                <p className="w-full min-h-[48px] rounded-2xl bg-emerald-50 text-emerald-800 font-bold flex items-center justify-center gap-2">
                  <Check className="w-5 h-5" /> أُرسل إشعار الذكرى للعائلة اليوم
                </p>
              ) : (
                <button
                  type="button"
                  disabled={pushBusy || pushSent === null}
                  onClick={sendFamilyPush}
                  className="w-full min-h-[48px] rounded-2xl border-2 border-amber-500 bg-amber-50 text-amber-900 font-bold flex items-center justify-center gap-2 cursor-pointer hover:bg-amber-100 disabled:opacity-60"
                >
                  {pushBusy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Bell className="w-5 h-5" />}
                  {pushBusy ? 'جارٍ الإرسال…' : 'إشعار للعائلة بموعد الذكرى'}
                </button>
              )}
              {pushMsg && <p className={`text-xs text-center font-bold ${pushMsg.ok ? 'text-emerald-800' : 'text-amber-800'}`}>{pushMsg.text}</p>}
            </div>
          )}
          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            من الجوال تُرسل الصورة مع النص؛ اختر قروب العائلة من قائمة المشاركة. من الكمبيوتر: احفظ الصورة ثم أرفقها في واتساب.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
