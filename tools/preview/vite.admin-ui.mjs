// معاينة واجهة المالك (owner) للتصوير فقط: بيانات اصطناعية، والشبكة كلها محجوبة في سكربت التصوير،
// فلا قراءة ولا كتابة على Firebase. يفرض isAuthorized=true و adminRole='owner' في App.tsx أثناء البناء فقط.
// لا يُستخدم في النشر ولا يغيّر أي ملف في src. التشغيل: ADMIN_UI=1 bash tools/preview/run.sh 4302
import base from './vite.preview.mjs';
const force = {
  name: 'force-owner-ui', enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('src/App.tsx')) return;
    const c = code
      .replace('const [isAuthorized, setIsAuthorized] = useState<boolean>(false);', 'const [isAuthorized, setIsAuthorized] = useState<boolean>(true);')
      .replace("useState<'owner' | 'moderator' | null>(null);", "useState<'owner' | 'moderator' | null>('owner');")
      .replaceAll('setIsAuthorized(false)', 'setIsAuthorized(true)')
      .replaceAll('setAdminRoleState(null)', "setAdminRoleState('owner')");
    if (c === code) throw new Error('admin-ui patch failed');
    return c;
  },
};
export default { ...base, plugins: [force, ...base.plugins] };
