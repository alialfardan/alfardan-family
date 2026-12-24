import type { FamilyTreeProcessed, ProcessedPerson } from '../types/family';

/** الأفراد المسموح عرضهم، من سجل الموقع نفسه (نسخة عرض دون تعديل الأصل). */
export type Family = Map<string, ProcessedPerson>;

// لا نجتاز فرعاً مخفياً، ولا نستنتج أباً من تشابه الأسماء.
export function visibleFamily(registry: FamilyTreeProcessed, restricted: boolean) {
  const visible = new Map<string, ProcessedPerson>();
  const visit = (key: string) => {
    const p = registry.people.get(key);
    if (!p || p.deleted || visible.has(key) || (restricted && p.gender === 'f')) return;
    visible.set(key, {
      ...p, photo:p.gender==='f'?null:p.photo, mother:null,
      // الملاحظات تدخل في البحث وقد تذكر اسم امرأة: لا تصل إلى عرض الزائر
      note:restricted?'':p.note,
      spouses:restricted?[]:p.spouses?.map(({id,name,isFromFamily,personKey})=>({id,name,isFromFamily,personKey}))
    });
    for (const child of p.childrenKeys) {
      if (registry.people.get(child)?.parentKey === key) visit(child);
    }
  };
  visit(registry.rootKey);
  for(const p of visible.values())p.childrenKeys=p.childrenKeys.filter(k=>visible.get(k)?.parentKey===p.key);
  return visible;
}

/** «فلان بن فلان» أو «فلانة بنت فلان» حسب جنس كل فرد، من الأقرب إلى الأبعد. */
export function nasab(chain: ProcessedPerson[]) {
  return chain.map((p, i) => p.name + (i < chain.length - 1 ? (p.gender === 'f' ? ' بنت ' : ' بن ') : '')).join('');
}

export function lineage(people: Map<string, ProcessedPerson>, key: string) {
  const chain: ProcessedPerson[] = [];
  const seen = new Set<string>();
  let p = people.get(key);
  while (p && !seen.has(p.key)) {
    seen.add(p.key);
    chain.push(p);
    p = p.parentKey ? people.get(p.parentKey) : undefined;
  }
  return chain.reverse();
}

/** الزوجة المستقلة تُعرض قرب الزوج فقط ولا تصبح ابنة له. */
export function gardenNames(people:Family){
  const blooms:{id:string;name:string;anchor:string;wife:boolean;order:number}[]=[];
  const seen=new Set<string>();
  for(const p of people.values()){
    if(p.gender==='f')blooms.push({id:p.key,name:p.name,anchor:p.key,wife:false,order:0});
    else {
      let order=0;
      for(const w of p.spouses||[]){
      // لها سجل في الشجرة (ظاهر أو مخفي): لا وردة ثانية، وحالة سجلها هي المعتمدة
      if(w.personKey||!w.name?.trim())continue;
      const id='wife:'+JSON.stringify([p.key,w.id||w.name]);
      if(seen.has(id)||people.has(id))continue;
      seen.add(id);
      blooms.push({id,name:w.name,anchor:p.key,wife:true,order:order++});
      }
    }
  }
  return blooms;
}

/** موضع وردة الزوجة حول فرع زوجها حسب ترتيبها: على دائرة، فلا تتداخل ورود الزوجات (نصف قطر الوردة نحو 0.42). */
export function wifeOffset(order:number):[number,number,number]{
  const turn=.9+order*2.4;
  return [1.05*Math.cos(turn),.42+.12*order,1.05*Math.sin(turn)];
}
