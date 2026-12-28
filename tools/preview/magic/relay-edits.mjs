// استبدالات TreeCanvas وقت بناء المعاينة: أسلوب Agent Relay لخط النسب. لا يتغير ملف src.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const D = path.dirname(fileURLToPath(import.meta.url));
const E = [
  [/<g key=\{`link-lineage-[\s\S]*?<\/g>/, '<RelayWire key={`relay-${link.target.data.key}`} d={d} step={idx} run={selectedKey} total={lineageLinks.length} />'],
  [/stroke="#cbd5e1"\s*strokeWidth=\{1\.5\}/, 'stroke="var(--rl-idle)" strokeWidth={1.5}'],
  [/(fill=\{isExpanded \? \(isNodeOnLineage \? )'#(?:000000|09090b)'/g, "$1'var(--rl-knob)'"],
  [/isNodeOnLineage(\s*)\?(\s*)'#000000'/g, "isNodeOnLineage$1?$2'var(--rl-line)'"],
  [/(: isSelected\s*\? )'#09090b'/, "$1'var(--rl-knob)'"],
  [/isNodeOnLineage \? 2\.8 : 1\.8/, 'isNodeOnLineage ? 2 : 1.8'],
  [/isSelected\s*\? 3\.2\s*: isAncestorOnPath\s*\? 3\b/, 'isSelected ? 2 : isAncestorOnPath ? 2'],
  [/\{isNodeOnLineage && \(\s*<rect[\s\S]*?\/>\s*\)\}/, '{isNodeOnLineage && <RelayRing w={cardWidth} h={cardHeight} rx={14} step={node.depth} run={selectedKey} total={lineageLinks.length} on={isSelected} />}'],
  [/(\{\/\* Background card \*\/\})/, '{isNodeOnLineage && <RelayRing w={cardWidth} h={cardHeight} rx={12} step={node.depth} run={selectedKey} total={lineageLinks.length} on={false} />}\n$1'],
  // عيب قديم: القوس الجانبي بلا fill فيظهر نصف دائرة سوداء؛ هنا نقطة وصل بلون الفرع
  [/(\{\/\* Branch \/ Gender Color Accent Stripe[^\n]*\n\s*<path)/, '$1 fill={isSibtLineage ? (isFemale ? "#f43f5e" : "#0d9488") : isFemale ? "#f43f5e" : branchInfo.accent}'],
  // في الاتجاه العمودي يدخل الخط من أعلى البطاقة، فتنتقل نقطة الوصل معه
  [/d=\{(`M \$\{cardWidth \/ 2\} \$\{-cardHeight \/ 2 \+ 10\}[^`]*`)\}/, 'd={isVertical ? `M -10 ${-cardHeight / 2} A 10 10 0 0 1 10 ${-cardHeight / 2}` : $1}'],
  [/(\{\/\* Avatar \/ Photo Container \*\/\}\s*<g transform=[^\n]*>)([\s\S]*?\}\)\(\)\})(\s*<\/g>)/, '$1<RelayPop step={node.depth} run={selectedKey} total={lineageLinks.length} on={isNodeOnLineage} loop={isSelected}>$2</RelayPop>$3'],
  [/(\{\/\* Expand \/ Collapse Button)/, "{isSelected && !person.isDeceased && <circle cx={-cardWidth / 2 + 19} cy={0} r={4.5} fill=\"var(--rl-pulse)\" />}\n$1"],
  [/isSelected \? '#38bdf8'/, "isSelected ? 'var(--rl-pulse)'"],
  [/(id="card-shadow-lineage"[^>]*>\s*<feDropShadow[^>]*?)floodColor="#000000" floodOpacity="0\.28"/, '$1floodColor="#144532" floodOpacity="0.2"'],
];
export function relay(code) {
  let out = code;
  for (const [from, to] of E) { const n = out.replace(from, to); if (n === out) throw new Error(`لم يوجد الموضع: ${from}`); out = n; }
  return `import { RelayWire, RelayRing, RelayPop } from '${D}/relay.tsx';\nimport '${D}/relay.css';\n` + out;
}
