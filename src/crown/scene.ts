/** من سجل الموقع إلى أوراق الشجرة المصوّرة. قراءة فقط. */
import { indexMen, type Man, type Person } from '../poster/model';
import type { Job } from './layout';
import type { Leaf } from './engine';

export type Family = { index: Map<string, Man>; leaves: Leaf[]; job: Job; men: number };

/** الجذع: من أقدم جد في السجل نزولاً إلى فردان */
export function stemOf(people: ReadonlyMap<string, Person>, fardan: string): string[] {
  const stem: string[] = [];
  for (let k: string | null | undefined = fardan; k && people.get(k) && !stem.includes(k); k = people.get(k)!.parentKey) stem.unshift(k);
  return stem;
}

/**
 * الرجال بأسمائهم من خط الأب وحده، والبنات وردات بأسمائهن بلا صورة ولا معرّف، ولا تُضاف إلا لأفراد العائلة (`roses`).
 * ذرية البنات لا تدخل، ومن في رابطه التباس لا يُرسم.
 */
export function familyOf(people: ReadonlyMap<string, Person>, fardan: string, roses: boolean, photoOf: (id: string) => string | null): Family {
  const stem = stemOf(people, fardan), index = indexMen(people, stem[0]);
  const leaves: Leaf[] = [];
  const man = (id: string, father: number) => leaves.push({ id, name: index.get(id)!.name, father, rose: false, photo: photoOf(id) }) - 1;
  stem.forEach((id, i) => man(id, i - 1));
  const walk = (id: string, at: number) => {
    for (const key of people.get(id)!.childrenKeys) {
      const c = people.get(key);
      if (!c || c.deleted || c.isSibtLineage || c.parentKey !== id || stem.includes(key)) continue;
      if (index.get(key)?.father?.id === id) walk(key, man(key, at));
      else if (roses && c.gender === 'f') leaves.push({ id: '', name: c.name.trim().replace(/\s+/g, ' '), father: at, rose: true, photo: null });
    }
  };
  stem.forEach(walk);
  return { index, leaves, men: leaves.filter((l) => !l.rose).length, job: { father: leaves.map((l) => l.father), rose: leaves.map((l) => l.rose), stem: stem.length } };
}
