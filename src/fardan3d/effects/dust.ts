import * as T from 'three';
import type { SceneContext, SceneModule } from '../scenes/context';

/** ذرات ضوء عائمة حول الشجرة. */
export function createDust(ctx:SceneContext):SceneModule {
  const {stage,state:S,layout:{size}}=ctx,rnd=ctx.rng.next;
  const specks=new T.BufferGeometry();
  const dust=Array.from({length:1200},(_,i)=>i%3===1?rnd()*(size.y+6)-3:(rnd()-.5)*40);
  specks.setAttribute('position',new T.Float32BufferAttribute(dust,3));
  const stars=new T.Points(specks,new T.PointsMaterial({color:stage.token('icon-on-emerald'),size:.035,transparent:true,opacity:.74}));
  stage.world.add(stars);
  ctx.noReflect.push(stars);
  return {
    before(_dt,active){if(active){stars.rotation.y=S.activeTime*.019;stars.position.y=.28*Math.sin(S.activeTime*.72)}},
    setHour(n){stars.material.size=[.035,.048,.075][n]}
  };
}
