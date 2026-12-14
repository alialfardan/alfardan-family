"""
يولّد src/khatma/quranAyat.ts من حزمة quran-meta (npm) — رواية حفص، مصحف المدينة 604 صفحة.
الاستعمال: npm pack quran-meta && tar xzf quran-meta-*.tgz && python3 -I scripts/gen-quran-ayat.py package/dist
يقرأ الجداول PageList وSurahList وJuzList وHizbQuarterList من ملف HafsLists-*.js نصاً (دون تشغيله).
"""
import glob, json, re, sys

src = open(glob.glob(sys.argv[1] + '/HafsLists-*.js')[0]).read()

def arr(name):
    i = src.index(name + ':'); j = src.index('[', i); depth = 0
    for k in range(j, len(src)):
        if src[k] == '[': depth += 1
        elif src[k] == ']':
            depth -= 1
            if depth == 0: return json.loads(re.sub(r',(\s*\])', r'\1', src[j:k + 1]))

P, J, H, S = arr('PageList'), arr('JuzList'), arr('HizbQuarterList'), arr('SurahList')
d = {'page': P[1:605], 'surah': [x[0] for x in S[1:115]], 'count': [x[1] for x in S[1:115]], 'juz': J[1:31], 'hizb': [H[1 + 4 * i] for i in range(60)]}
assert sum(d['count']) == 6236 and len(d['page']) == 604 and len(d['juz']) == 30 and len(d['hizb']) == 60
f = lambda a: '[' + ','.join(map(str, a)) + ']'
out = f'''/**
 * بيانات مصحف المدينة (حفص) على مستوى الآيات — مولَّدة من حزمة quran-meta (مدقّقة على مصادر منشورة).
 * أرقام الآيات هنا «تسلسلية» من 1 إلى 6236 عبر المصحف كله.
 * المولِّد: scripts/gen-quran-ayat.py — لا تعدّل الأرقام يدوياً.
 */
export const AYAH_TOTAL = 6236;
/** أول آية (تسلسلية) في كل صفحة من 1 إلى 604 */
export const PAGE_FIRST_AYAH = {f(d['page'])};
/** أول آية في كل سورة من 1 إلى 114 */
export const SURAH_FIRST_AYAH = {f(d['surah'])};
/** عدد آيات كل سورة */
export const SURAH_AYAH_COUNT = {f(d['count'])};
/** أول آية في كل جزء من 1 إلى 30 */
export const JUZ_FIRST_AYAH = {f(d['juz'])};
/** أول آية في كل حزب من 1 إلى 60 */
export const HIZB_FIRST_AYAH = {f(d['hizb'])};
'''
open('src/khatma/quranAyat.ts', 'w').write(out)
print('ok')
