import test from 'node:test';
import assert from 'node:assert/strict';
import { yearsSinceDeathAr, yearsCountAr, formatBothAr, nextGregorianAnniversary } from '../../src/utils/hijri.ts';
import { buildMemorialPush, buildMemorialText, memorialDates } from '../../src/utils/memorialShare.ts';

const day = (y, m, d) => ({ y, m, d });

test('الميلادي أولاً ثم الهجري', () => {
  assert.equal(formatBothAr('1973-12-26').replace(/\u00a0/g, ' '), '26 ديسمبر 1973 · 1 ذو الحجة 1393 هـ');
  assert.equal(formatBothAr('1973'), '');
});
test('عدد السنوات على الوفاة حول يوم الذكرى', () => {
  const f = (t, w = false) => yearsSinceDeathAr('1973-12-26', 1973, w, t);
  assert.equal(f(day(2026, 12, 25)), '53 سنة على وفاته');
  assert.equal(f(day(2026, 12, 26), true), '53 سنة على وفاتها');
  assert.equal(f(day(2026, 12, 27)), 'مضت على وفاته 53 سنة');
  assert.equal(f(day(2026, 12, 18)), 'مضت على وفاته 52 سنة');
});
test('أول سنة، والسنة وحدها، وبلا تاريخ', () => {
  assert.equal(yearsSinceDeathAr('2026-06-01', 2026, false, day(2026, 12, 25)), null);
  assert.equal(yearsSinceDeathAr('2025-12-26', 2025, false, day(2026, 12, 25)), 'سنة واحدة على وفاته');
  assert.equal(yearsSinceDeathAr(null, 1950, false, day(2026, 12, 25)), 'مضت على وفاته 76 سنة تقريباً');
  assert.equal(yearsSinceDeathAr(null, null, false), null);
  assert.equal(yearsSinceDeathAr(null, 2026, false, day(2026, 12, 25)), null);
});
test('تمييز العدد', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 100, 103].map(yearsCountAr), ['سنة واحدة', 'سنتان', '3 سنوات', '10 سنوات', '11 سنة', '100 سنة', '103 سنوات']);
});
test('29 فبراير ونهاية السنة', () => {
  assert.equal(nextGregorianAnniversary('2004-02-29', day(2027, 2, 27), 7).daysUntil, 1);
  assert.equal(nextGregorianAnniversary('2004-01-02', day(2026, 12, 31), 7).years, 23);
});
const info = { key: 'x', fullName: 'فلان', female: false, deathDate: '1973-12-26', anniversaryTitle: 'الذكرى 53 لوفاة', anniversaryWhen: 'تحلّ غداً، 26 ديسمبر 2026', yearsSince: '53 سنة على وفاته' };
test('رسالة واتساب: الميلادي أولاً، والهجري «الموافق» فقط', () => {
  const t = buildMemorialText(info);
  assert.match(t, /تحلّ غداً، 26 ديسمبر 2026\n🗓️ توفي 26 ديسمبر 1973 \(الموافق 1 ذو الحجة 1393 هـ\)\n⏳ 53 سنة على وفاته\n/);
  assert.doesNotMatch(t, /الهجرية/);
});
test('الإشعار بالميلادي وحده', () => {
  const p = buildMemorialPush(info);
  assert.equal(p.title, '🕯️ الذكرى 53 لوفاة المرحوم فلان');
  assert.equal(p.body, 'تحلّ غداً، 26 ديسمبر 2026. توفي 26 ديسمبر 1973. رحم الله من قرأ سورة الفاتحة وأهدى ثوابها إلى روحه.');
  assert.doesNotMatch(p.title + p.body, /هـ|هجر/);
});
test('السنة وحدها، وبلا تاريخ', () => {
  const y = { key: 'x', fullName: 'فلانة', female: true, deathYear: 1950 };
  assert.match(buildMemorialText(y), /🗓️ توفيت سنة 1950م\n/);
  assert.match(buildMemorialPush(y).body, /^توفيت سنة 1950م\. رحم الله/);
  const none = { key: 'x', fullName: 'فلان', female: false };
  assert.doesNotMatch(buildMemorialText(none), /توفي \d|undefined|null/);
  assert.match(buildMemorialPush(none).body, /^رحم الله/);
});
