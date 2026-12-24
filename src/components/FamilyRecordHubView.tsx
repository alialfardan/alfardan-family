import React from 'react';
import { BookOpen, BarChart3, Flower2 } from 'lucide-react';
import { PageHeader, NavCard } from '../design-system';
import { enabledSections3D } from '../fardan3d/config/sections';
import { FamilyTreeProcessed, ActiveTab } from '../types/family';

interface FamilyRecordHubViewProps {
  registry: FamilyTreeProcessed;
  onNavigate: (tab: ActiveTab) => void;
}

export const FamilyRecordHubView: React.FC<FamilyRecordHubViewProps> = ({ registry, onNavigate }) => {
  const cards = [
    { id: 'directory', icon: BookOpen, title: 'الدليل الشامل', description: `${registry.stats.totalCount} فرداً مع البحث والفلترة`, tab: 'directory' as ActiveTab },
    { id: 'about', icon: BarChart3, title: 'الإحصاءات', description: 'أرقام ورسوم بيانية عن أجيال العائلة وفروعها', tab: 'about' as ActiveTab },
    ...enabledSections3D.map(({ id, icon, title, description }) => ({ id, icon, title, description, tab: id as ActiveTab })),
    { id: 'graves', icon: Flower2, title: 'سجل الراحلين', description: 'أماكن قبورهم وتواريخ وفاتهم', tab: 'graves' as ActiveTab }
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8 font-['Readex_Pro',sans-serif]">
      <PageHeader
        title="سجل العائلة"
        subtitle="البوابة المركزية لأسماء العائلة، والإحصاءات والرسوم البيانية، وسجل الراحلين وأماكن قبورهم."
      />

      <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
        {cards.map(card => (
          <NavCard
            key={card.id}
            icon={card.icon}
            title={card.title}
            description={card.description}
            onClick={() => onNavigate(card.tab)}
            className="w-full sm:w-[calc(50%-12px)]"
          />
        ))}
      </div>
    </div>
  );
};
