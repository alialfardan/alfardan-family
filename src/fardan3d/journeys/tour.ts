import * as T from 'three';
import { V, Y, polar, smooth } from '../core/math';
import type { SceneContext, SceneEvents } from '../scenes/context';
import type { Markers } from './markers';
import type { Trip } from './routes';

/** رحلتا «ذريتي» و«صلة القرابة»: جولة على أوراق المسار، وتضيء ورقة كل فرد عند زيارته. */
export function createTour(ctx:SceneContext,markers:Markers,events:SceneEvents) {
  const {people,stage,state:S,assets:{leaf},uniforms:{occlusion,focusRange}}=ctx,{points,edges}=ctx.layout;
  const {canvas,world,reduced}=stage,{target,eye}=S,{marker,wing,halo,trail,glowMat}=markers;
  const routePoint=new V();
  let legTimes:number[]=[],newNode:boolean[]=[];
  const paths=new T.Group();world.add(paths);
  const lamps=new T.InstancedMesh(new T.PlaneGeometry(.32,.56),new T.MeshBasicMaterial({map:leaf,alphaTest:.36,transparent:true,side:T.DoubleSide,depthTest:false,depthWrite:false}),people.size);
  lamps.frustumCulled=false;lamps.renderOrder=4;paths.add(lamps);
  const sectionLines=[0xffcb55,0x55ffdc].map(c=>{
    const l=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:c,transparent:true,depthTest:false,depthWrite:false,opacity:.94}));l.renderOrder=3;paths.add(l);return l
  });
  const lineCounts:number[][]=[];
  const traces=sectionLines.map(l=>{
    const beam=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({color:l.material.color,size:.046,transparent:true,depthTest:false,depthWrite:false,opacity:.7,blending:T.AdditiveBlending}));
    beam.frustumCulled=false;beam.renderOrder=2;paths.add(beam);return beam;
  });
  const firstStops:number[]=[];
  function journey(plan:Trip,instant=false){
    if(plan.keys.length<2||plan.keys.some(k=>!points.has(k)))return;
    ctx.clearRoute();S.trip=plan;S.chain=plan.keys;S.detail=0;S.elapsed=0;S.done=false;S.paused=false;stage.invalidate();
    S.bloom=0;paths.visible=true;lamps.count=0;
    const seen=new Set<string>(),parts:T.Vector3[][]=[[],[]];
    legTimes=[0];newNode=[];firstStops.length=lineCounts.length=0;
    const o=new T.Object3D();
    S.chain.forEach((k,i)=>{
      const fresh=!seen.has(k),side=plan.mode==='pair'?(i>plan.meeting?1:0):1;
      if(i){
        const prev=S.chain[i-1],up=people.get(prev)?.parentKey===k;
        const curve=edges.get(up?prev:k)!;
        legTimes.push(legTimes[i-1]+(newNode[i-1]?1.85:.88));
        if(fresh){
          const seg=curve.getSpacedPoints(80);if(up)seg.reverse();
          for(let n=0;n<80;n++)parts[side].push(seg[n],seg[n+1]);
        }
      }
      newNode.push(fresh);lineCounts.push(parts.map(p=>p.length));
      if(fresh){
        o.position.copy(points.get(k)!);o.rotation.set(0,.42,.53*(i%2?1:-1));o.updateMatrix();
        lamps.setMatrixAt(seen.size,o.matrix);
        lamps.setColorAt(seen.size,new T.Color(i===plan.meeting?0xffdb6e:side?0x68ffd4:0xffc348).multiplyScalar(2.9));
        seen.add(k);firstStops.push(i)
      }
    });
    lamps.instanceMatrix.needsUpdate=true;if(lamps.instanceColor)lamps.instanceColor.needsUpdate=true;
    sectionLines.forEach((l,j)=>{l.geometry.dispose();l.geometry=new T.BufferGeometry().setFromPoints(parts[j]);traces[j].geometry.dispose();traces[j].geometry=l.geometry;l.frustumCulled=false});
    S.duration=legTimes[S.chain.length-1]+3.65;if(instant||reduced.matches)S.elapsed=S.duration
  }
  function follow(dt:number,plan:Trip){
    if(!S.paused)S.elapsed=Math.min(S.duration,S.elapsed+dt*S.rate);
    if(reduced.matches)S.elapsed=S.duration;
    const last=S.chain.length-1;
    let i=0;while(i<last&&S.elapsed>=legTimes[i+1])i++;
    const j=Math.min(i+1,last),hold=newNode[i]?.89:0;
    const f=i===last?0:smooth((S.elapsed-legTimes[i]-hold)/(legTimes[j]-legTimes[i]-hold));
    const k=S.chain[i],next=S.chain[j];
    if(i===last)routePoint.copy(points.get(k)!);
    else{
      const up=people.get(k)?.parentKey===next;
      edges.get(up?k:next)!.getPointAt(up?1-f:f,routePoint);
    }
    const end=S.elapsed>=S.duration,t=S.elapsed-legTimes[last],settle=smooth(t/1.55);
    S.bloom=smooth((t-1.55)/2.1);
    const stage=canvas.parentElement!;
    stage.style.setProperty('--open',String(S.bloom));stage.style.setProperty('--face',String(smooth((S.bloom-.12)/.78)));stage.style.setProperty('--travel',String(S.elapsed/S.duration));
    target.copy(routePoint);target.y+=.3*(1-settle);
    const a=points.get(plan.anchor)!,yaw=Math.atan2(a.x,a.z||.001)+.58*Math.sin(S.elapsed*.33)+.21*settle;
    eye.copy(target).add(polar(yaw,6.5+.6*Math.sin(S.elapsed*.67)-2.95*settle,.14*Math.cos(S.elapsed*.5)));
    focusRange.value=eye.distanceTo(target);occlusion.value=1;
    trail.visible=false;
    sectionLines.forEach((line,n)=>{const start=lineCounts[i][n],stop=lineCounts[j][n];line.geometry.setDrawRange(0,start+2*Math.floor((stop-start)*f/2))});
    lamps.count=firstStops.filter(x=>x<=i).length;
    const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(eye,target,Y));
    const obj=new T.Object3D();
    for(let n=0;n<lamps.count;n++){
      obj.position.copy(points.get(S.chain[firstStops[n]])!);obj.quaternion.copy(q);obj.rotateZ(n%2?.6:-.6);
      obj.scale.setScalar(ctx.features.familyRoses&&people.get(S.chain[firstStops[n]])?.gender==='f'?0:1+.13*Math.sin(S.elapsed*3+n));obj.updateMatrix();lamps.setMatrixAt(n,obj.matrix)
    }
    lamps.instanceMatrix.needsUpdate=true;
    ctx.visit(newNode[i]&&i!==last&&f<.36?k:'');
    if(k!==S.lastKey||S.done!==end){events.step(k,end);S.lastKey=k;S.done=end}
    marker.position.copy(routePoint);marker.position.y+=settle*.24;
    marker.scale.set(.16+settle*.48,.33+settle*.94,1);glowMat.color.setRGB(2.2,1.82,.64);glowMat.opacity=1;
    halo.position.copy(marker.position);halo.scale.setScalar(.25+settle*.48);halo.material.opacity=.85*(1-S.bloom);
    wing.visible=S.bloom>.001;wing.scale.copy(marker.scale);wing.position.copy(marker.position);
    const sway=new V(1,0,0).applyQuaternion(q).multiplyScalar(S.bloom*.78);
    marker.position.add(sway);wing.position.sub(sway);marker.position.y-=S.bloom*.18;wing.position.y-=S.bloom*.18;
  }
  return {journey,follow,hide(){paths.visible=false}};
}
