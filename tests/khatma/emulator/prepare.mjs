// يجهّز نسخة مستقلة من طبقة الختمة لكل «مستخدم» اختباري (زائران، مشرف، مالك) موجّهة إلى المحاكي فقط.
// لا يلمس الكود الأصلي. الاستعمال: node tests/khatma/emulator/prepare.mjs <مجلد-مؤقت>
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const out = process.argv[2];
const actors = ['a', 'b', 'mod', 'owner', 'anon'];
const files = ['khatmaService.ts', 'segments.ts', 'quranAyat.ts', 'quranData.ts'];
for (const a of actors) {
  const dir = path.join(out, a);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) {
    const s = fs.readFileSync(path.join(ROOT, 'src/khatma', f), 'utf8').replace("'../firebase/config'", "'./testConfig'").replace("'../firebase/r2Photos'", "'./r2'");
    fs.writeFileSync(path.join(dir, f), s);
  }
  fs.writeFileSync(path.join(dir, 'r2.ts'), "export const PHOTOS_SERVICE_URL = 'http://127.0.0.1:1';\n");
  fs.writeFileSync(
    path.join(dir, 'testConfig.ts'),
    `import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
export const app = initializeApp({ projectId: 'demo-alfardan', apiKey: 'demo-key', appId: 'demo-${a}' }, 'actor-${a}');
export const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
export const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
`
  );
}
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(out, 'node_modules'), 'dir');
// مثل المشروع: وحدات ES حتى تُحمَّل نسخة Firebase نفسها في الاختبار والطبقة
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify({ type: 'module' }));
console.log('actors ready in', out);
