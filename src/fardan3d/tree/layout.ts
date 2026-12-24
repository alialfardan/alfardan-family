import * as T from 'three';
import { V } from '../core/math';
import type { Family } from '../lineage';

// توزيع حصة الفرع حسب حجم الذرية، مع الحفاظ على ترتيب الإخوة.
export function layout(people: Family, root: string) {
  const points = new Map<string,T.Vector3>();
  const edges = new Map<string,T.CatmullRomCurve3>();
  const weights = new Map<string,number>();
  const children = (id:string) => people.get(id)!.childrenKeys.filter(k=>people.get(k)?.parentKey===id);
  function weigh(id:string):number {
    if(weights.has(id)) return 0;
    weights.set(id,0);
    const n = Math.max(1,children(id).reduce((s,k)=>s+weigh(k),0));
    weights.set(id,n);
    return n;
  }
  function grow(id:string, start:number, arc:number, depth:number, radius:number) {
    const at=points.get(id)!;
    const list=children(id);
    const masses=list.map(k=>Math.sqrt(weights.get(k)!));
    const total=masses.reduce((a,b)=>a+b,0);
    let cursor=start;
    list.forEach((k,i)=>{
      if(points.has(k)) return;
      const width=arc*masses[i]/total;
      const angle=cursor+width/2;
      const twist=Math.sin(i*3.47+depth*1.6+angle*4);
      const r=depth<4?.28+depth*.11:radius+1.0+1.27*twist**2;
      const rise=depth<4?1.72:1.05+1.18*Math.sin(i*7.5+angle*5+depth)**2;
      const end=new V(Math.sin(angle)*r+twist*.57,at.y+rise,Math.cos(angle)*r);
      const mid=at.clone().lerp(end,.47);
      mid.y-=depth<4?0:.32;
      mid.x+=.31*Math.cos(angle+depth);
      mid.z-=.34*Math.sin(angle+depth);
      edges.set(k,new T.CatmullRomCurve3([at,mid,end]));
      points.set(k,end);
      grow(k,cursor,width,depth+1,r);
      cursor+=width;
    });
  }
  if(people.has(root)) {
    weigh(root);
    points.set(root,new V());
    grow(root,-Math.PI+.45,Math.PI*2,0,0);
  }
  const bounds=new T.Box3().setFromPoints([...points.values()]);
  return {points,edges,weights,center:bounds.getCenter(new V()),size:bounds.getSize(new V())};
}
export type TreeLayout = ReturnType<typeof layout>;
