import type { ArchivalPhoto, FamilyVideo } from '../types/family';

/** صور قسم «الصور والذكريات»: صور المناسبات والصور التذكارية من أرشيف العائلة. */
export const MEMORY_CATEGORIES: Array<NonNullable<ArchivalPhoto['category']>> = ['events', 'portraits'];
export const isMemoryPhoto = (p: ArchivalPhoto): boolean =>
  !!p.url && MEMORY_CATEGORIES.includes((p.category || 'historical') as NonNullable<ArchivalPhoto['category']>);

/** نفس شروط العرض في المرئيات والذكريات وآخر التحديثات. */
export function canShowVideo(v: FamilyVideo, familyAccess: boolean) {
  return !!v && /^[A-Za-z0-9_-]{11}$/.test(v.youtubeId) && (v.visibility === 'public' || familyAccess);
}

export function videoThumbnail(v: FamilyVideo) {
  return 'https://i.ytimg.com/vi/' + v.youtubeId + '/hqdefault.jpg';
}
