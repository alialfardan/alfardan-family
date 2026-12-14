import React from 'react';
import { Award, Clapperboard, Images } from 'lucide-react';
import { PageHeader, NavCard } from '../design-system';
import { ActiveTab } from '../types/family';

interface FamilyHeritageHubViewProps {
  notablesCount: number;
  videosCount: number;
  memoriesCount: number;
  /** المشرفون يرون البطاقات الفارغة ليضيفوا إليها */
  showEmpty?: boolean;
  onNavigate: (tab: ActiveTab) => void;
}

export const FamilyHeritageHubView: React.FC<FamilyHeritageHubViewProps> = ({
  notablesCount,
  videosCount,
  memoriesCount,
  showEmpty = false,
  onNavigate,
}) => {
  const counts: Record<string, number> = { notables: notablesCount, videos: videosCount, memories: memoriesCount };
  const allCards = [
    {
      id: 'notables',
      icon: Award,
      title: 'أعلام من العائلة',
      description: `${notablesCount} من أعلام العائلة وسيرهم`,
      tab: 'notables' as ActiveTab,
    },
    {
      id: 'videos',
      icon: Clapperboard,
      title: 'مرئيات العائلة',
      description:
        videosCount === 0
          ? 'مقاطع مناسبات العائلة ولقاءاتها'
          : `${videosCount} من مقاطع مناسبات العائلة ولقاءاتها`,
      tab: 'videos' as ActiveTab,
    },
    {
      id: 'memories',
      icon: Images,
      title: 'الصور والذكريات',
      description: memoriesCount === 0 ? 'صور المناسبات والذكريات — قريباً' : `${memoriesCount} من صور المناسبات والذكريات`,
      tab: 'memories' as ActiveTab,
    },
  ];
  // الزائر لا يرى البطاقة الفارغة (لا محتوى بعد). المرئيات تُحمَّل من السحابة بعد فتح الصفحة،
  // فبطاقتها تبقى ظاهرة دائماً حتى لا تختفي أثناء التحميل.
  const cards = showEmpty ? allCards : allCards.filter((c) => c.id === 'videos' || counts[c.id] > 0);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8 font-['Readex_Pro',sans-serif]">
      <PageHeader title="أعلام العائلة" subtitle="سِيَر أعلام العائلة ومرئياتها وصورها وذكرياتها" />

      <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
        {cards.map((card) => (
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
