import type { ArchivalPhoto } from '../types/family';

/** صور قسم «الصور والذكريات»: صور المناسبات والصور التذكارية من أرشيف العائلة. */
export const MEMORY_CATEGORIES: Array<NonNullable<ArchivalPhoto['category']>> = ['events', 'portraits'];
export const isMemoryPhoto = (p: ArchivalPhoto): boolean =>
  !!p.url && MEMORY_CATEGORIES.includes((p.category || 'historical') as NonNullable<ArchivalPhoto['category']>);
