import React from 'react';
import { Award, Clapperboard, ArrowLeft, Images } from 'lucide-react';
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
      <div className="relative bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 rounded-3xl p-8 text-center overflow-hidden shadow-lg border border-emerald-950/50">
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        ></div>
        <div className="relative z-10">
          <h2 className="text-3xl font-bold font-['Alexandria'] text-white tracking-tight">
            أعلام العائلة
          </h2>
          <div className="w-24 h-1 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto mt-4 rounded-full"></div>
          <p className="mt-4 text-emerald-100/90 text-sm sm:text-base max-w-lg mx-auto font-medium leading-relaxed">
            سِيَر أعلام العائلة ومرئياتها وصورها وذكرياتها
          </p>
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              onClick={() => onNavigate(card.tab)}
              className="w-full sm:w-[calc(50%-12px)] group flex items-center justify-between text-right p-5 bg-white border border-slate-200 rounded-3xl shadow-sm hover:shadow-md hover:border-emerald-500 hover:-translate-y-1 transition-all duration-300 min-h-[100px] cursor-pointer"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 p-0.5 flex-shrink-0 shadow-sm">
                  <div className="w-full h-full bg-emerald-900 rounded-[14px] flex items-center justify-center">
                    <Icon className="w-6 h-6 text-amber-300" />
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-bold font-['Alexandria'] text-slate-900 mb-1">
                    {card.title}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium leading-snug">
                    {card.description}
                  </p>
                </div>
              </div>
              <div className="flex-shrink-0 mr-3 opacity-100 sm:opacity-0 sm:translate-x-2 sm:group-hover:opacity-100 sm:group-hover:translate-x-0 transition-all duration-300">
                <ArrowLeft className="w-5 h-5 text-emerald-700" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
