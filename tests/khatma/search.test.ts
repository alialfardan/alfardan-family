// التشغيل: npx tsx tests/khatma/search.test.ts
import { matchesName, normalizeArabic } from '../../src/khatma/search';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : (fail++, console.log('❌', n)); };
const full = 'عبدالله بن محمد بن محسن بن محمد بن فردان';
ok('الاسم الكامل', matchesName(full, full));
ok('جزء من الاسم', matchesName(full, 'محسن'));
ok('اسم الأب والجد', matchesName(full, 'محمد محسن'));
ok('اللقب', matchesName('حسين بن علي الفردان', 'الفردان'));
ok('تجاهل التشكيل', matchesName(full, 'عَبْدُاللّٰه'));
ok('الألف والهمزة', matchesName('إبراهيم بن أحمد', 'ابراهيم احمد'));
ok('التاء المربوطة والياء', matchesName('فاطمة بنت عيسى', 'فاطمه عيسي'));
ok('مسافات زائدة', matchesName(full, '   عبدالله    محمد  '));
ok('«بن» لا تُشترط', matchesName(full, 'عبدالله بن محمد'));
ok('لا تطابق خاطئ', !matchesName(full, 'جعفر'));
ok('التطويل', normalizeArabic('محـــمد') === 'محمد');
console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
