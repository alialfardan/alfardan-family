// معاينة نمط Magic UI: الموقع نفسه ببيانات اصطناعية، مع تبديل الأيقونات وطبقة المظهر وقت البناء فقط. لا يُستعمل في النشر.
// PHOSPHOR=<مجلد @phosphor-icons/react> SYNTH_TREE=… OUT=… npx vite build --config tools/preview/magic/vite.config.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { default: base } = await import('../vite.preview.mjs');
const D = path.dirname(fileURLToPath(import.meta.url));
base.plugins.unshift({
  name: 'magic-look', enforce: 'pre',
  resolveId(s, from) {
    if (s === 'lucide-react') return path.join(D, /Navbar\.tsx$/.test(from) ? 'icons-bar.tsx' : /FamilyExplorerView\.tsx$/.test(from) ? 'icons-nav.tsx' : 'icons.tsx');
  },
  transform(code, id) {
    if (id.endsWith('src/main.tsx')) return code.replace("import './safe-area.css';", `import './safe-area.css';\nimport '${D}/look.css';\nimport '${D}/effects.ts';`);
  }
});
base.resolve.alias = { ...base.resolve.alias, '@phosphor-icons/react': process.env.PHOSPHOR };
base.resolve.dedupe = ['react', 'react-dom'];
export default base;
