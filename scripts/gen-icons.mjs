#!/usr/bin/env node
/**
 * يولّد src/icons/shapes.ts من مكتبة Phosphor (رخصة MIT): الأشكال المستعملة في الموقع فقط، بلا إضافة المكتبة نفسها.
 * التشغيل: ضع نسخة @phosphor-icons/react في مجلد خارج المشروع، ثم
 *   PHOSPHOR_DIR=<المجلد>/node_modules/@phosphor-icons/react node scripts/gen-icons.mjs
 * لإضافة أيقونة: أضف سطراً هنا، ثم أضف اسمها في src/icons/index.tsx.
 */
import fs from 'node:fs';
import path from 'node:path';
const DIR = process.env.PHOSPHOR_DIR;
if (!DIR) throw new Error('PHOSPHOR_DIR غير محدد');
// الاسم في الموقع: [اسم Phosphor، الوزن]. d = طبقتان، b = خط واضح للأوامر الصغيرة، f = ممتلئ
const MAP = {
  AlertCircle: ['WarningCircle', 'd'], AlertTriangle: ['Warning', 'd'], Archive: ['Archive', 'd'], ArrowDown: ['ArrowDown', 'b'],
  ArrowLeft: ['ArrowLeft', 'b'], ArrowRight: ['ArrowRight', 'b'], ArrowRightLeft: ['ArrowsLeftRight', 'b'], ArrowUp: ['ArrowUp', 'b'],
  ArrowUpDown: ['ArrowsDownUp', 'b'], Award: ['Medal', 'd'], Baby: ['Baby', 'd'], BarChart3: ['ChartBar', 'd'],
  Bell: ['Bell', 'd'], BellRing: ['BellRinging', 'd'], BookOpen: ['BookOpenText', 'd'], Bookmark: ['BookmarkSimple', 'd'],
  Box: ['Cube', 'd'], Calendar: ['CalendarBlank', 'd'], CalendarDays: ['CalendarDots', 'd'], Camera: ['Camera', 'd'],
  Check: ['Check', 'b'], CheckCircle2: ['CheckCircle', 'd'], ChevronDown: ['CaretDown', 'b'], ChevronLeft: ['CaretLeft', 'b'],
  ChevronRight: ['CaretRight', 'b'], ChevronUp: ['CaretUp', 'b'], CircleDashed: ['CircleDashed', 'b'], CirclePlay: ['PlayCircle', 'd'],
  Clapperboard: ['FilmSlate', 'd'], ClipboardCheck: ['ClipboardText', 'd'], ClipboardList: ['ClipboardText', 'd'], Clock: ['Clock', 'd'],
  CloudUpload: ['CloudArrowUp', 'd'], Compass: ['Compass', 'd'], Copy: ['Copy', 'd'], Crown: ['CrownSimple', 'd'],
  DatabaseZap: ['Database', 'd'], Download: ['DownloadSimple', 'd'], Edit2: ['PencilSimple', 'd'], Edit3: ['PencilSimpleLine', 'd'],
  ExternalLink: ['ArrowSquareOut', 'b'], Eye: ['Eye', 'd'], EyeOff: ['EyeSlash', 'd'], FileDown: ['FileArrowDown', 'd'],
  FileText: ['Scroll', 'd'], Filter: ['Funnel', 'd'], Flame: ['Flame', 'd'], Flower2: ['FlowerTulip', 'd'],
  GitBranch: ['TreeStructure', 'd'], GitMerge: ['GitMerge', 'd'], Github: ['GithubLogo', 'd'], Globe: ['Globe', 'd'],
  GripVertical: ['DotsSixVertical', 'b'], Hash: ['Hash', 'b'], Heart: ['Heart', 'd'], HeartHandshake: ['Handshake', 'd'],
  History: ['ClockCounterClockwise', 'd'], Home: ['HouseLine', 'd'], Hourglass: ['Hourglass', 'd'], Image: ['Image', 'd'],
  Images: ['Images', 'd'], Info: ['Info', 'd'], KeyRound: ['Key', 'd'], Keyboard: ['Keyboard', 'd'],
  Layers: ['Stack', 'd'], ListOrdered: ['ListNumbers', 'b'], Loader2: ['CircleNotch', 'b'], LocateFixed: ['Crosshair', 'd'],
  Lock: ['LockKey', 'd'], LogOut: ['SignOut', 'd'], Mail: ['EnvelopeSimple', 'd'], MapPin: ['MapPin', 'd'],
  MapPinned: ['MapPinArea', 'd'], Maximize2: ['ArrowsOutSimple', 'b'], Megaphone: ['Megaphone', 'd'], MessageCircle: ['ChatCircle', 'd'],
  Mic: ['Microphone', 'd'], Minimize2: ['ArrowsInSimple', 'b'], Minus: ['Minus', 'b'], Moon: ['Moon', 'd'],
  Move: ['ArrowsOutCardinal', 'b'], Navigation: ['NavigationArrow', 'd'], Network: ['TreeStructure', 'd'], Newspaper: ['Newspaper', 'd'],
  NotebookPen: ['Notebook', 'd'], Pencil: ['PencilSimple', 'd'], Phone: ['Phone', 'd'], Pin: ['PushPin', 'd'],
  Play: ['Play', 'd'], PlayCircle: ['PlayCircle', 'd'], Plus: ['Plus', 'b'], Printer: ['Printer', 'd'],
  RefreshCw: ['ArrowsClockwise', 'b'], Rose: ['FlowerTulip', 'd'], RotateCcw: ['ArrowCounterClockwise', 'b'], RotateCw: ['ArrowClockwise', 'b'],
  Save: ['FloppyDisk', 'd'], ScrollText: ['Scroll', 'd'], Search: ['MagnifyingGlass', 'b'], Send: ['PaperPlaneTilt', 'd'],
  Settings2: ['SlidersHorizontal', 'd'], Share2: ['ShareNetwork', 'd'], Shield: ['Shield', 'd'], ShieldAlert: ['ShieldWarning', 'd'],
  ShieldCheck: ['ShieldCheck', 'd'], Smartphone: ['DeviceMobile', 'd'], Space: ['ArrowsHorizontal', 'b'], Sparkles: ['ChatCircleDots', 'd'],
  Square: ['Square', 'd'], Sun: ['Sun', 'd'], Table: ['Table', 'd'], Tag: ['Tag', 'd'],
  Target: ['Target', 'd'], Trash: ['Trash', 'd'], Trash2: ['Trash', 'd'], TrendingUp: ['TrendUp', 'd'],
  Type: ['TextT', 'b'], Undo2: ['ArrowUUpLeft', 'b'], Unlock: ['LockKeyOpen', 'd'], Upload: ['UploadSimple', 'd'],
  UploadCloud: ['CloudArrowUp', 'd'], User: ['User', 'd'], UserCheck: ['UserCheck', 'd'], UserPlus: ['UserPlus', 'd'],
  Users: ['UsersThree', 'd'], Volume2: ['SpeakerHigh', 'd'], VolumeX: ['SpeakerX', 'd'], X: ['X', 'b'],
  XCircle: ['XCircle', 'd'], ZoomIn: ['MagnifyingGlassPlus', 'b'], ZoomOut: ['MagnifyingGlassMinus', 'b'], HouseIcon: ['HouseLine', 'd'],
  TreeIcon: ['Tree', 'd'], SquareFill: ['Square', 'f'],
};
const WEIGHT = { d: 'duotone', b: 'bold', f: 'fill' };
let out = `// مولَّد من scripts/gen-icons.mjs — لا يُعدَّل يدوياً.
// الأشكال من Phosphor Icons، رخصة MIT، Copyright (c) 2020 Phosphor Icons.
export type Shape = readonly [main: string, tint?: string];
`;
for (const [name, [ph, w]] of Object.entries(MAP)) {
  const txt = fs.readFileSync(path.join(DIR, 'dist/defs', `${ph}.es.js`), 'utf8');
  const from = txt.indexOf(`"${WEIGHT[w]}"`);
  const next = txt.indexOf('\n  [', from);
  const block = txt.slice(from, next < 0 ? undefined : next);
  const paths = [...block.matchAll(/d: "([^"]+)"(,\s*opacity: "0\.2")?/g)];
  const tags = (block.match(/createElement\(\s*"/g) || []).length;
  if (tags !== paths.length || !paths.length) throw new Error(`شكل غير متوقع: ${ph}`);
  const main = paths.filter((p) => !p[2]).map((p) => p[1]).join('');
  const tint = paths.filter((p) => p[2]).map((p) => p[1]).join('');
  out += `export const ${name}: Shape = ['${main}'${tint ? `, '${tint}'` : ''}];\n`;
}
fs.writeFileSync(new URL('../src/icons/shapes.ts', import.meta.url), out);
console.log(`${Object.keys(MAP).length} أيقونة، ${Math.round(out.length / 1024)}KB`);
