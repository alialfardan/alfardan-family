import React from 'react';
import { Rose } from 'lucide-react';
import { MemberAvatar } from '../components/MemberAvatar';
import { BRANCH_COLORS } from '../data/treeManager';
import type { ProcessedPerson } from '../types/family';
import { FEATURES } from './config/features';

type RowPerson = Pick<ProcessedPerson, 'key' | 'name' | 'gender' | 'photo' | 'generation' | 'branch' | 'branchName'>;

/** إطار النتائج: نفس تصميم البحث في بقية أقسام الموقع (العدد أعلاه ثم الأسماء). */
export function ResultsPanel({ count, empty, className = '', children }: { count: number; empty: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={'fd-panel ' + className}>
      <div className="fd-panel-head" role="status">نتائج البحث المطابقة ({count})</div>
      {count ? children : <p className="fd-panel-empty">{empty}</p>}
    </div>
  );
}

/**
 * سطر نتيجة: الصورة بجانب الاسم، والجيل والفرع، ثم النسب.
 * صور الرجال بمكوّن الموقع نفسه (تُحمّل عند ظهور السطر فقط). المرأة وردة دائماً، بلا صورة ولا وجه افتراضي.
 */
export const PersonRow: React.FC<{
  person: RowPerson;
  lineage: string;
  action: string;
  onPick: () => void;
  /** للزوجة المستقلة: اسمها وشارتها بدل جيل زوجها */
  wife?: { name: string };
}> = ({ person, lineage, action, onPick, wife }) => {
  const woman = !!wife || person.gender === 'f';
  const branch = BRANCH_COLORS[person.branch] || BRANCH_COLORS.b0;
  return (
    <button type="button" className="fd-row" onClick={onPick}>
      <span className="fd-row-photo" data-photo={!woman && !!person.photo} style={woman ? undefined : { backgroundColor: branch.bg, color: branch.accent }}>
        {woman ? (
          <Rose aria-hidden="true" />
        ) : (
          <MemberAvatar src={FEATURES.loadPortraits ? person.photo : null} personKey={person.key} name={person.name} gender="m" className="w-full h-full" imgClassName="w-full h-full object-cover" />
        )}
      </span>
      <span className="fd-row-text">
        <span className="fd-row-name">
          <strong>{wife?.name || person.name}</strong>
          <span className="fd-row-badge" style={{ backgroundColor: branch.badge, color: branch.text }}>
            {wife ? 'زوجة' : <>الجيل {person.generation}{person.branchName ? ` · ${person.branchName}` : ''}</>}
          </span>
        </span>
        <small>{lineage}</small>
      </span>
      <span className="fd-row-go"><span>{action} </span>←</span>
    </button>
  );
};
