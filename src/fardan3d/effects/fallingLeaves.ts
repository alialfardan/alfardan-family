import * as T from 'three';
import { V, clamp, ease } from '../core/math';
import type { SceneContext, SceneModule } from '../scenes/context';
import type { Tree } from '../tree/tree';

/** أوراق خريفية منفصلة عن نقاط النسب، تتحرّك من أغصان حقيقية إلى مستوى التربة. */
export function createFallingLeaves(ctx:SceneContext,{instances,blade}:Tree):SceneModule {
  const {stage:{world,reduced},state:S,assets:{leaf}}=ctx,rnd=ctx.rng.next;
  const litter=new T.Group();
  const driftMat=new T.MeshLambertMaterial({map:leaf,side:T.DoubleSide,alphaTest:.42,color:0xffbc4b,emissive:0x863806});
  const fallers:{mesh:T.Mesh;start:T.Vector3;shift:number;offset:number;period:number}[]=[];
  const launchSites=instances.map(m=>new V().setFromMatrixPosition(m))
    .filter(v=>v.y>5&&v.y<14&&Math.hypot(v.x,v.z)>3.5);
  for(let n=0;n<17&&launchSites.length;n++){
    const angle=n*2.39996;
    const ideal=new V(Math.sin(angle)*(n%3?8:5),8+rnd()*4,Math.cos(angle)*(n%3?8:5));
    let start=launchSites[0];
    for(const p of launchSites)if(p.distanceToSquared(ideal)<start.distanceToSquared(ideal))start=p;
    const mesh=new T.Mesh(blade,driftMat);
    const span=.53+rnd()*.47;
    mesh.scale.set(span*.51,span,span*.48);
    litter.add(mesh);
    fallers.push({mesh,start,shift:rnd()*6.28,offset:n/17,period:10+rnd()*6});
  }
  world.add(litter);
  function drift(t:number){
    for(const {mesh,start,shift,offset,period} of fallers){
      const u=(t/period+offset)%1;
      const p=Math.min(1,u/.82),sec=p*.82*period;
      const swing=sec*2.65+shift,amp=.65+.35*Math.sin(sec*.77+shift);
      const drop=p*(1-Math.exp(-p*22));
      mesh.position.set(start.x+sec*.27+amp*(Math.sin(swing)-Math.sin(shift))*.63,
        start.y-(start.y+2.91)*drop+.14*Math.sin(swing*2.)*Math.sin(Math.PI*p),
        start.z+.61*(Math.cos(shift+sec*1.85)-Math.cos(shift)));
      const land=ease(clamp((u-.78)/.04));
      mesh.rotation.set((1-land)*(.42+.85*Math.sin(swing))+land*Math.PI/2,sec*1.52+shift,(1-land)*(.73*Math.sin(swing+.6)+.42),'YXZ');
      mesh.visible=u<.97;
    }
  }
  ctx.noReflect.push(litter);
  return {
    before() {
      litter.visible=S.falling&&!reduced.matches;
      if(litter.visible)drift(S.activeTime);
    }
  };
}
