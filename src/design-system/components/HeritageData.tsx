import React from 'react';
import { cx } from './cx';

/** شارة: gold (معتمد/إعلان)، emerald (حالة إيجابية)، onEmerald (فوق اللافتات الزمردية). */
export const HeritageBadge: React.FC<{ tone?: 'gold' | 'emerald' | 'onEmerald'; className?: string; children: React.ReactNode }> = ({
  tone = 'gold',
  className,
  children,
}) => <span className={cx('hds-badge', tone === 'onEmerald' ? 'hds-badge--on-emerald' : `hds-badge--${tone}`, className)}>{children}</span>;

/** بطاقة رقم إحصائي (مثل بطاقتي الإحصاء في الرئيسية). */
export const StatCard: React.FC<{ value: React.ReactNode; label: React.ReactNode; className?: string }> = ({ value, label, className }) => (
  <div className={cx('hds-stat', className)}>
    <div className="hds-stat__value">{value}</div>
    <div className="hds-stat__label">{label}</div>
  </div>
);

/** جدول رسمي: رأس دافئ بنص زمردي، حدود ذهبية، وتمرير أفقي داخلي على الشاشات الصغيرة. */
export const HeritageTable: React.FC<{ columns: React.ReactNode[]; rows: React.ReactNode[][]; caption?: string; className?: string }> = ({
  columns,
  rows,
  caption,
  className,
}) => (
  <div className={cx('hds-table-wrap', className)}>
    <table className="hds-table">
      {caption && <caption className="sr-only">{caption}</caption>}
      <thead>
        <tr>{columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** تبويبات رسمية. */
export function HeritageTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  className,
}: {
  tabs: { id: T; label: React.ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cx('hds-tabs', className)}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === value} className="hds-tab" onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
