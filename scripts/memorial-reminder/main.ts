/**
 * صفحة داخلية لتذكير الذكرى (لا تُنشر في الموقع): تُفتح في متصفح آلي داخل GitHub Actions
 * على عنوان alfardanfamily.com نفسه، فتبني الشجرة كما يبنيها الموقع من الملف الجاهز
 * /tree-snapshot.json (بلا أي قراءة من Firebase)، ثم تجهّز بطاقة الذكرى ونصها بالدوال نفسها
 * التي يستعملها زر «مشاركة الذكرى في واتساب».
 */
import { DEFAULT_FAMILY_DATA, mergeFamilyStates, buildFamilyRegistry, deduplicateMembers } from '../../src/data/treeManager';
import { decodeState } from '../../src/firebase/peopleCodec';
import { buildMemorialInfo } from '../../src/utils/memorialInfo';
import { buildMemorialText, renderMemorialCard } from '../../src/utils/memorialShare';
import { todayYMD, buildHijriLookahead, nextHijriAnniversary } from '../../src/utils/hijri';

export interface ReminderItem {
  key: string;
  name: string;
  text: string;
  png: string | null; // data:image/png;base64,...
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

async function collect(daysAhead: number, onlyKey?: string): Promise<ReminderItem[]> {
  const res = await fetch(`/tree-snapshot.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`tree-snapshot.json: HTTP ${res.status}`);
  const snap = await res.json();
  const decoded = decodeState(snap.people || [], snap.meta || null);
  if (Array.isArray(decoded.members)) decoded.members = deduplicateMembers(decoded.members);
  const state = mergeFamilyStates(DEFAULT_FAMILY_DATA, decoded);
  const registry = buildFamilyRegistry(state);

  const look = buildHijriLookahead(todayYMD(), 370);
  const out: ReminderItem[] = [];
  for (const person of registry.people.values()) {
    if (!person.deathDate) continue;
    if (onlyKey ? person.key !== onlyKey : nextHijriAnniversary(person.deathDate, look)?.daysUntil !== daysAhead) continue;
    const info = buildMemorialInfo(person, registry);
    const card = await renderMemorialCard(info);
    out.push({
      key: person.key,
      name: info.shortName || info.fullName,
      text: buildMemorialText(info),
      png: card ? await blobToDataUrl(card) : null
    });
  }
  return out;
}

(window as any).__memorialReminders = collect;
(window as any).__memorialReady = true;
