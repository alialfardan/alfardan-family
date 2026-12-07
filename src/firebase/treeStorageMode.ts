/**
 * أين تُحفظ الشجرة؟
 * - 'legacy': المستند الواحد القديم family_tree/state (الوضع الحالي).
 * - 'people': مستند لكل شخص في tree_people + family_tree/meta.
 *
 * لا يُحوَّل إلى 'people' إلا بعد الترحيل ومطابقة الأعداد، وبموافقة المستخدم.
 * الرجوع للنظام القديم: إعادة القيمة إلى 'legacy' ونشر الموقع (المستند القديم لا يُحذف).
 */
export type TreeStorageMode = 'legacy' | 'people';
export const TREE_STORAGE_MODE: TreeStorageMode = 'legacy';
