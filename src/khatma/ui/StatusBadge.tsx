/**
 * حالات القراءة الموحّدة للأجزاء والسور والصفحات: لون + علامة + نص (لا لون وحده).
 */
import React from 'react';
import { Check, CircleDashed, Clock, Lock, Bookmark } from 'lucide-react';
import type { GroupState } from '../segments';

export const STATE_TEXT: Record<GroupState, string> = {
  free: 'متاح للقراءة',
  partial: 'مقروء جزئياً',
  done: 'قُرئ',
  other: 'محجوز لقارئ آخر',
  mine: 'محجوز لك'
};
export const STATE_SHORT: Record<GroupState, string> = { free: 'متاح', partial: 'جزئي', done: 'قُرئ', other: 'محجوز', mine: 'لك' };

export const StateIcon: React.FC<{ state: GroupState; className?: string }> = ({ state, className = 'w-3.5 h-3.5' }) => {
  if (state === 'done') return <Check className={className} aria-hidden />;
  if (state === 'partial') return <CircleDashed className={className} aria-hidden />;
  if (state === 'other') return <Lock className={className} aria-hidden />;
  if (state === 'mine') return <Bookmark className={className} aria-hidden />;
  return <Clock className={`${className} opacity-0`} aria-hidden />;
};

const TONE: Record<GroupState, string> = {
  free: 'bg-white border-slate-300 text-slate-700',
  partial: 'bg-[var(--hds-gold-soft)] border-[var(--hds-gold-border-strong)] text-[var(--hds-gold-soft-text)]',
  done: 'bg-emerald-700 border-emerald-700 text-white',
  other: 'bg-slate-100 border-slate-300 text-slate-600',
  mine: 'bg-[var(--hds-gold-soft)] border-[var(--hds-gold)] text-[var(--hds-gold-soft-text)]'
};

export const StatusBadge: React.FC<{ state: GroupState; className?: string }> = ({ state, className = '' }) => (
  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm font-bold whitespace-nowrap ${TONE[state]} ${className}`}>
    {state !== 'free' && <StateIcon state={state} />}
    {STATE_TEXT[state]}
  </span>
);

/** فئات مربع جزء/حزب/صفحة حسب الحالة */
export const TILE_TONE: Record<GroupState, string> = {
  free: 'bg-white border-slate-200 text-slate-800 hover:border-emerald-500',
  partial: 'bg-white border-[var(--hds-gold-border-strong)] text-slate-800 hover:border-emerald-500',
  done: 'bg-emerald-700 border-emerald-700 text-white',
  other: 'bg-slate-100 border-slate-300 text-slate-500',
  mine: 'bg-[var(--hds-gold-soft)] border-[var(--hds-gold)] text-[var(--hds-gold-soft-text)]'
};
