// التشغيل: npx tsx tests/khatma/share.test.ts
import { shortFamilyName, dedicationLine } from '../../src/khatma/share';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean, x = '') => { c ? pass++ : (fail++, console.log('❌', n, x)); };
const eq = (n: string, a: string, b: string) => ok(n, a === b, `${a} ≠ ${b}`);
eq('الاسم الطويل', shortFamilyName('محمد بن جعفر بن عبد الرؤوف بن إبراهيم بن علي بن محمد بن فردان'), 'محمد جعفر عبد الرؤوف الفردان');
eq('اسم المرأة', shortFamilyName('صباح بنت محمد علي بن عبدالله بن علي بن محمد بن فردان'), 'صباح محمد علي عبدالله الفردان');
eq('اسم قصير ينتهي بفردان', shortFamilyName('عبدالله بن فردان'), 'عبدالله الفردان');
eq('اسم ينتهي بالفردان', shortFamilyName('حسين بن علي الفردان'), 'حسين علي الفردان');
eq('فردان في وسط النسب', shortFamilyName('حسين بن فردان بن حسين بن محمد بن فردان'), 'حسين فردان حسين الفردان');
eq('اسمه فردان', shortFamilyName('فردان'), 'فردان الفردان');
ok('سطر الإهداء بالاسم المختصر', dedicationLine('محمد بن جعفر بن عبد الرؤوف بن إبراهيم', false) === 'إهداءً لروح فقيدنا العزيز محمد جعفر عبد الرؤوف الفردان وأرواح جميع موتى المؤمنين والمؤمنات.');
ok('فقيدتنا للمرأة', dedicationLine('صباح بنت محمد', true).startsWith('إهداءً لروح فقيدتنا العزيزة صباح محمد الفردان'));
console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
