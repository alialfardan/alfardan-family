// بناء اختبار الصلاحيات: بيانات اصطناعية + Firebase موجّه إلى محاكي محلي (demo-alfardan) فقط. لا يُستخدم في النشر.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(ROOT + '/package.json');
const { default: tailwindcss } = await import(require.resolve('@tailwindcss/vite'));
const { default: react } = await import(require.resolve('@vitejs/plugin-react'));
const { defineConfig } = await import(require.resolve('vite'));
export default defineConfig({
  root: ROOT, base: '/',
  plugins: [
    { name: 'synthetic-tree', enforce: 'pre', resolveId(s) { if (s.endsWith('initialTreeData.json')) return process.env.SYNTH_TREE; } },
    { name: 'emulator', enforce: 'pre', transform(code, id) {
        if (!id.endsWith('src/firebase/config.ts')) return;
        let c = code.replace("import { getAuth } from 'firebase/auth';", "import { getAuth, connectAuthEmulator } from 'firebase/auth';")
          .replace("enableNetwork } from 'firebase/firestore';", "enableNetwork, connectFirestoreEmulator } from 'firebase/firestore';")
          .replace('projectId: firebaseAppletConfig.projectId', "projectId: 'demo-alfardan'")
          .replace(/const dbId = firebaseAppletConfig\.firestoreDatabaseId;/, "const dbId = '';")
          .replace('export const db = createFirestoreWithCache();', "export const db = createFirestoreWithCache();\nconnectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });\nconnectFirestoreEmulator(db, '127.0.0.1', 8080);");
        if (!c.includes('connectFirestoreEmulator(db')) throw new Error('emulator patch failed');
        return c;
    } },
    // EMU_SEED=1: بناء «بذر» لمرة واحدة فقط يرفع حدّي الحفظ حتى يكتب أول حفظ للمالك الشجرة الاصطناعية كاملة في المحاكي.
    // اختبارات الصلاحيات نفسها تُجرى بالبناء العادي (الحدود كما هي).
    { name: 'emu-seed', enforce: 'pre', transform(code, id) {
        if (!process.env.EMU_SEED || !id.endsWith('src/firebase/peopleTreeService.ts')) return;
        const c = code.replace('MAX_DOCS_PER_SYNC = 60;', 'MAX_DOCS_PER_SYNC = 100000;').replace('MAX_DOC_WRITES_PER_HOUR = 600;', 'MAX_DOC_WRITES_PER_HOUR = 100000;');
        if (c === code) throw new Error('emu-seed patch failed');
        return c;
    } },
    react(), tailwindcss(),
  ],
  resolve: { alias: { '@': ROOT } },
  build: { sourcemap: false, outDir: process.env.OUT || '/tmp/alf-emu', emptyOutDir: true },
});
