import { lineage, type Family } from '../lineage';

// حساب مسارات الرحلات من معرّفات السجل فقط، بلا رسوم. لا يُستنتج نسب من تشابه الأسماء.
export type Trip={mode:'pair'|'family';keys:string[];meeting:number;summary:string;anchor:string;count:number};
export function between(people:Family,a:string,b:string):Trip|null{
  if(a===b||!people.has(a)||!people.has(b))return null;
  const left=lineage(people,a),right=lineage(people,b);
  let i=0;while(i<left.length&&i<right.length&&left[i].key===right[i].key)i++;
  if(!i)return null;
  const x=left.length-i,y=right.length-i;
  const keys=[...left.slice(i-1).reverse(),...right.slice(i)].map(p=>p.key);
  const pa=left[left.length-1],pb=right[right.length-1],A=pa.name,B=pb.name;
  const levels=(n:number)=>n.toLocaleString('ar-BH');
  // الصيغة تتبع جنس كل فرد في المسار: النساء وأبناؤهن يظهرون في وضع العائلة
  const f=(p:{gender:string})=>p.gender==='f';
  const parent=(p:{gender:string})=>f(p)?'والدة':'والد',grand=(p:{gender:string})=>f(p)?'جدّة':'جدّ';
  // أخو/أخت شخص ما بالنسبة لأبنائه: عمّ وعمّة من جهة الأب، خال وخالة من جهة الأم
  const uncle=(who:{gender:string},side:{gender:string})=>f(side)?(f(who)?'خالة':'خال'):(f(who)?'عمّة':'عمّ');
  let summary='';
  if(!x||!y){
    const n=x+y,older=x?pb:pa,younger=x?A:B;
    summary=n===1?`${older.name} ${parent(older)} ${younger}`:n===2?`${older.name} ${grand(older)} ${younger}`:`${older.name} من ${f(older)?'جدّات':'أجداد'} ${younger} بفارق ${levels(n)} أجيال`;
  }else if(x===1&&y===1)summary=A+' و'+B+(f(pa)&&f(pb)?' أختان':f(pa)?' أخت وأخ':f(pb)?' أخ وأخت':' أخوان')+(f(left[i-1])?' من الأم':' من الأب');
  else if(Math.min(x,y)===1){
    const elder=x===1?pa:pb,other=x===1?pb:pa,n=Math.max(x,y),line=x===1?right:left;
    const kin=uncle(elder,line[i]),up=line[line.length-2],up2=line[line.length-3];
    summary=elder.name+' '+(n===2?kin:n===3?kin+' '+parent(up):n===4?kin+' '+grand(up2):(f(elder)?'أخت':'أخ')+' لأحد أجداد')+' '+other.name;
  }else if(x===2&&y===2){
    const p1=left[i],p2=right[i];
    summary=!f(p1)&&!f(p2)&&!f(pa)&&!f(pb)?A+' و'+B+' ابنا عمّ':`${A} ${f(pa)?'ابنة':'ابن'} ${uncle(p1,p2)} ${B}`;
  }
  else summary='يلتقي النسب عند '+left[i-1].name+' · المسافة بالأجيال من الأول '+levels(x)+' ومن الثاني '+levels(y);
  return {mode:'pair',keys,meeting:x,anchor:a,count:keys.length,summary};
}
export function descendants(people:Family,a:string,depth:number):Trip{
  const seen=new Set<string>(),keys:string[]=[];
  function walk(k:string,d:number){
    seen.add(k);keys.push(k);
    if(d>=depth)return;
    for(const c of people.get(k)?.childrenKeys||[]){
      if(seen.has(c)||people.get(c)?.parentKey!==k)continue;
      walk(c,d+1);keys.push(k);
    }
  }
  if(people.has(a))walk(a,0);
  while(keys.length>1&&keys.indexOf(keys[keys.length-1])!==keys.length-1)keys.pop();
  const count=Math.max(0,seen.size-1);
  return {mode:'family',keys,meeting:0,anchor:a,count,summary:'ذرية '+people.get(a)?.name+' · '+count.toLocaleString('ar-BH')+' من الذرية الظاهرة'};
}
