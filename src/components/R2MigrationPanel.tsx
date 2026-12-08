/**
 * نقل الصور الحالية إلى Cloudflare R2 (للمشرف العام، مرة واحدة).
 * - يأخذ الصور من ملفات الموقع الثابتة (/photos/...) فلا يقرأ من Firestore شيئاً.
 * - يرفع كل صورة إلى R2، ثم يستبدل روابطها في بيانات الأشخاص على دفعات صغيرة.
 * - لا يحذف أي صورة من Firestore؛ تبقى نسخة احتياطية.
 */
import React, { useState } from 'react';
import { CloudUpload, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import type { FamilyState } from '../types/family';
import { loadPhotoManifest, photoUrl } from '../firebase/photoManifest';
import { uploadPhotoToR2, type R2PhotoKind } from '../firebase/r2Photos';
import { parseGraveUrl } from '../firebase/gravePhotoStore';

export interface R2Mapping {
  photos: Record<string, string>; // مفتاح الشخص ← الرابط الجديد
  graves: Record<string, { from: string; to: string }>; // مفتاح الشخص ← (القيمة القديمة، الجديدة)
  archival: Record<string, string>; // معرّف الصورة ← الرابط الجديد
}

interface Item {
  kind: R2PhotoKind;
  target: 'photo' | 'grave' | 'archival';
  key: string;
  from: string;
  src: string;
}

interface Props {
  state: FamilyState;
  onApply: (m: R2Mapping, onProgress: (done: number, total: number) => void) => Promise<void>;
}

async function collect(state: FamilyState): Promise<{ items: Item[]; missing: string[] }> {
  const manifest = await loadPhotoManifest();
  const items: Item[] = [];
  const missing: string[] = [];
  const fromAvatarKey = (k: string) => (manifest?.avatars[k] ? photoUrl(manifest.avatars[k]) : null);

  for (const [k, v] of Object.entries(state.photos || {})) {
    if (typeof v !== 'string' || !v.startsWith('cloud:')) continue;
    const src = fromAvatarKey(v.slice(6).split('?')[0]);
    if (src) items.push({ kind: 'avatars', target: 'photo', key: k, from: v, src });
    else missing.push(k);
  }

  const graveValues: Array<[string, string]> = [];
  for (const [k, o] of Object.entries(state.over || {})) {
    const g = (o as any)?.graveImageUrl;
    if (typeof g === 'string') graveValues.push([k, g]);
  }
  for (const m of state.members || []) {
    const g = (m as any)?.graveImageUrl;
    if (m && typeof g === 'string') graveValues.push(['a' + m.id, g]);
  }
  for (const [k, g] of graveValues) {
    let src: string | null = null;
    if (g.startsWith('gphoto:')) {
      const { key, v } = parseGraveUrl(g);
      const st = manifest?.graves[key];
      if (st && st.v >= v) src = photoUrl(st.f);
    } else if (g.startsWith('cloud:')) {
      src = fromAvatarKey(g.slice(6).split('?')[0]);
    } else continue;
    if (src) items.push({ kind: 'graves', target: 'grave', key: k, from: g, src });
    else missing.push(k);
  }

  for (const ap of state.archivalPhotos || []) {
    if (ap?.id && typeof ap.url === 'string' && ap.url.startsWith('data:image/')) {
      items.push({ kind: 'archive', target: 'archival', key: ap.id, from: ap.url, src: ap.url });
    }
  }
  return { items, missing };
}

export const R2MigrationPanel: React.FC<Props> = ({ state, onApply }) => {
  const [phase, setPhase] = useState<'idle' | 'upload' | 'apply' | 'done'>('idle');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = useState<{ moved: number; failed: string[]; missing: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    setReport(null);
    const { items, missing } = await collect(state);
    if (!items.length) {
      setReport({ moved: 0, failed: [], missing });
      setPhase('done');
      return;
    }
    if (
      !window.confirm(
        `نقل ${items.length} صورة إلى Cloudflare R2:\n\n` +
          '• تؤخذ الصور من ملفات الموقع، بلا أي قراءة من Firebase.\n' +
          '• تُستبدل الروابط في بيانات الأشخاص على دفعات صغيرة.\n' +
          '• لا يُحذف شيء من Firebase.\n\nأبقِ الصفحة مفتوحة حتى ينتهي. هل نبدأ؟'
      )
    )
      return;

    setPhase('upload');
    const mapping: R2Mapping = { photos: {}, graves: {}, archival: {} };
    const failed: string[] = [];
    let i = 0;
    for (const it of items) {
      setProgress({ done: i, total: items.length });
      try {
        const blob = it.src.startsWith('data:') ? it.src : await (await fetch(it.src)).blob();
        const url = await uploadPhotoToR2(it.kind, blob);
        if (it.target === 'photo') mapping.photos[it.key] = url;
        else if (it.target === 'grave') mapping.graves[it.key] = { from: it.from, to: url };
        else mapping.archival[it.key] = url;
      } catch (e: any) {
        failed.push(`${it.key} (${e?.code || e?.message || 'خطأ'})`);
        if (e?.code === 'permission-denied') {
          setError('لا توجد صلاحية رفع: سجّل دخولك كمشرف عام من جديد');
          setPhase('idle');
          return;
        }
      }
      i++;
    }
    setProgress({ done: items.length, total: items.length });

    setPhase('apply');
    try {
      await onApply(mapping, (done, total) => setProgress({ done, total }));
      setReport({
        moved: Object.keys(mapping.photos).length + Object.keys(mapping.graves).length + Object.keys(mapping.archival).length,
        failed,
        missing
      });
      setPhase('done');
    } catch (e: any) {
      setError(`تعذّر حفظ الروابط: ${e?.code || e?.message || 'خطأ'}`);
      setPhase('idle');
    }
  };

  return (
    <div className="p-4 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-3">
      <div className="flex items-center gap-2 font-bold font-['Alexandria'] text-sm text-slate-900">
        <CloudUpload className="w-4 h-4 text-emerald-700" />
        نقل الصور إلى Cloudflare R2
      </div>
      <p className="text-[11px] text-slate-600 leading-relaxed">
        الصور الشخصية وصور القبور وصور الأرشيف المحفوظة في Firebase تُنقل إلى R2 مرة واحدة، فلا تستهلك من حصة القراءة بعد ذلك.
      </p>
      {phase !== 'done' && (
        <button
          type="button"
          disabled={phase !== 'idle'}
          onClick={start}
          className="min-h-[44px] w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-bold cursor-pointer disabled:opacity-70"
        >
          {phase === 'idle' ? (
            'ابدأ النقل'
          ) : (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {phase === 'upload' ? 'رفع الصور' : 'حفظ الروابط'} {progress ? `${progress.done} / ${progress.total}` : ''}
            </>
          )}
        </button>
      )}
      {error && (
        <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-2xl p-2.5 flex gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
        </p>
      )}
      {report && (
        <div className="text-xs bg-emerald-50 border border-emerald-200 rounded-2xl p-3 space-y-1 text-emerald-900">
          <p className="font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> نُقلت {report.moved} صورة
          </p>
          {report.failed.length > 0 && <p className="text-rose-800">تعذّر رفع: {report.failed.join('، ')}</p>}
          {report.missing.length > 0 && <p className="text-amber-800">لم أجد ملفها الثابت (تُنقل في المرة القادمة): {report.missing.join('، ')}</p>}
        </div>
      )}
    </div>
  );
};

export default R2MigrationPanel;
