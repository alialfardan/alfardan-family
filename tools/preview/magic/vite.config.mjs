// معاينة نمط Magic UI: الموقع نفسه ببيانات اصطناعية، مع تبديل الأيقونات وطبقة المظهر وقت البناء فقط. لا يُستعمل في النشر.
// PHOSPHOR=<مجلد @phosphor-icons/react> SYNTH_TREE=… OUT=… npx vite build --config tools/preview/magic/vite.config.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { default: base } = await import(process.env.ADMIN_UI ? '../vite.admin-ui.mjs' : '../vite.preview.mjs');
const D = path.dirname(fileURLToPath(import.meta.url));
import { relay } from './relay-edits.mjs';
// مواضع الحركات الست: تُستبدل وقت بناء المعاينة فقط، ولا يتغير أي ملف في src
const EDITS = {
  'AboutAndAnalyticsView.tsx': [[/(<span className="block text-2xl font-bold font-\['Alexandria'\] text-slate-900">\s*)\{(registry\.stats\.\w+)\}/g, '$1<RollNumber n={$2} />']],
  'FamilyExplorerView.tsx': [[/\{onEnableNotifications && \(\s*<button[\s\S]*?<\/button>\s*\)\}/, '{onEnableNotifications && <HomeBell granted={isNotificationsGranted} onEnable={onEnableNotifications} />}']],
  'HomeButton.tsx': [['<span className="f3-plate">', '<span className="f3-plate"><PlateGlare />']],
  'AddEditMemberModal.tsx': [[/<button\s+type="button"\s+onClick=\{\(\) => \{\s*onDelete\(targetKey\);[\s\S]*?<\/button>/, '<HoldDelete onHold={() => { onDelete(targetKey); onClose(); }} />']],
  'DocumentArchiveView.tsx': [[/const primaryDocUrl =[\s\S]*?;/, "const primaryDocUrl = '/doc-demo.webp';"], [/(<div className="space-y-3">\s*)(<div\s+onTouchStart=\{handleDocTouchStart\})/, '$1<DocLens src={primaryDocUrl} alt="الوثيقة الأصلية" />\n$2']],
  'MemoriesView.tsx': [['<div className="grid grid-cols-2 sm:grid-cols-3 gap-3">', '{tab !== "videos" && !search && !category && <MemoryStack photos={shown} />}\n<div className="grid grid-cols-2 sm:grid-cols-3 gap-3">']],
  'App.tsx': [[/familyState\.archivalPhotos \|\| \[\]/g, 'DEMO_MEMORIES']],
};
base.plugins.unshift({
  name: 'magic-look', enforce: 'pre',
  resolveId(s, from) {
    if (s === 'lucide-react') return path.join(D, /Navbar\.tsx$/.test(from) ? 'icons-bar.tsx' : /FamilyExplorerView\.tsx$/.test(from) ? 'icons-nav.tsx' : 'icons.tsx');
  },
  transform(code, id) {
    const file = id.split('?')[0];
    if (file.endsWith('src/main.tsx')) return code.replace("import './safe-area.css';", `import './safe-area.css';\nimport '${D}/look.css';\nimport '${D}/effects.ts';`);
    if (file.endsWith('src/components/TreeCanvas.tsx')) return relay(code);
    if (!process.env.BITS) return;
    if (file.endsWith('src/index.css')) return code.replace(/(@import ["']tailwindcss["'];)/, `$1\n@source "${process.env.BITS}";\n@source "${D}";`);
    const edit = EDITS[path.basename(file)];
    if (!edit || !file.startsWith(path.resolve(D, '../../../src'))) return;
    let out = code;
    for (const [from, to] of edit) { const next = out.replace(from, to); if (next === out) throw new Error(`لم يوجد الموضع في ${file}: ${from}`); out = next; }
    return `import { RollNumber, HomeBell, PlateGlare, HoldDelete, DocLens, MemoryStack, DEMO_MEMORIES } from '${D}/bits.tsx';\n` + out;
  }
});
base.resolve.alias = { ...base.resolve.alias, '@phosphor-icons/react': process.env.PHOSPHOR };
if (process.env.BITS) {
  const N = path.resolve(process.env.BITS, '../../node_modules');
  Object.assign(base.resolve.alias, { '@bits': process.env.BITS, 'motion/react': `${N}/motion/dist/es/react.mjs`, '@hugeicons/react': `${N}/@hugeicons/react`, '@hugeicons/core-free-icons': `${N}/@hugeicons/core-free-icons` });
}
base.resolve.dedupe = ['react', 'react-dom'];
export default base;
