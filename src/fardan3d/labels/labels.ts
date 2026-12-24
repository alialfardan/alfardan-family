import { V } from '../core/math';
import type { SceneContext } from '../scenes/context';

/** بطاقات الأسماء فوق المشهد: عناصر HTML عادية تتبع مواضعها، ولا تتراكب. */
export function createLabels(ctx:SceneContext,tags:Map<string,HTMLButtonElement>) {
  const {stage,state:S,layout:{points}}=ctx,{camera}=stage;
  const projected=new V();
  return function labels(key:string) {
    const {w,h}=stage.size;
    const placed:number[][]=[];
    const keys=S.chain.length?(S.routeElapsed<S.approach*.64||S.visitKey?[]:[key]):S.detail||S.namesHidden?[]:[...tags.keys()];
    for(const el of tags.values())el.hidden=true; if(S.trip||S.chain.length&&S.bloom>.08)return;
    for(const k of keys){
      const tag=tags.get(k),point=points.get(k);
      if(!tag||!point||!tag.hidden)continue;
      projected.copy(point).project(camera);
      const x=(1+projected.x)*w/2+(!S.chain.length&&point.y<9?(placed.length%2===0?44:-44):0);
      const y=(1-projected.y)*h/2+(S.chain.length&&S.routeElapsed>=S.stops[S.chain.length-1]&&k===key?h*.163:-43);
      if(S.chain.length&&k!==key&&(S.done||Math.abs(S.chain.indexOf(k)-S.chain.indexOf(key))>1))continue;
      if(S.chain.length&&S.routeElapsed>=S.stops[S.chain.length-1]&&k!==key)continue;
      if(Math.abs(projected.z)>1||x<46||x>w-46||y<23||y>h-23||placed.some(([a,b])=>Math.abs(x-a)<108&&Math.abs(y-b)<48))continue;
      tag.style.left=x+'px';tag.style.top=y+'px';tag.hidden=false;
      placed.push([x,y]);
    }
  }
}
