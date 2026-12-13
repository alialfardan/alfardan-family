// إعداد بناء المعاينة: نفس تطبيق الموقع تماماً، لكن بيانات الشجرة اصطناعية (أسماء وهمية بنفس البنية).
// لا يُستخدم في النشر. التشغيل عبر tools/preview/run.sh
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(ROOT, 'package.json'));
const { default: tailwindcss } = await import(require.resolve('@tailwindcss/vite'));
const { default: react } = await import(require.resolve('@vitejs/plugin-react'));
const { defineConfig } = await import(require.resolve('vite'));
const SYNTH = process.env.SYNTH_TREE;
if (!SYNTH) throw new Error('SYNTH_TREE غير محدد: شغّل tools/preview/run.sh');
export default defineConfig({
  root: ROOT,
  base: '/',
  plugins: [
    { name: 'synthetic-tree', enforce: 'pre', resolveId(s) { if (s.endsWith('initialTreeData.json')) return SYNTH; } },
    react(), tailwindcss(),
  ],
  resolve: { alias: { '@': ROOT } },
  build: { sourcemap: false, outDir: process.env.OUT, emptyOutDir: true },
});
