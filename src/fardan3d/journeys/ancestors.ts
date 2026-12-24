import * as T from 'three';
import { GARDEN_TURN, V, Y, clamp, ease, polar, smooth, wrap } from '../core/math';
import { lineage } from '../lineage';
import type { SceneContext, SceneEvents } from '../scenes/context';
import type { Tree } from '../tree/tree';
import type { Markers } from './markers';

/**
 * رحلة «أجدادي»: مقدمة في الحديقة، ثم صعود من الجذع عبر الأجداد، ومرور على الإخوة، ثم ورقة الفرد.
 * مسار متصل يعبر الأسماء المسجّلة فقط.
 */
export function createAncestorsJourney(ctx:SceneContext,{stem,spots}:Tree,markers:Markers,events:SceneEvents) {
  const {people,root,stage,state:S,opening,uniforms:{occlusion,focusRange}}=ctx,{points,edges}=ctx.layout;
  const {canvas,camera,reduced,size:view}=stage,{target,eye}=S,{marker,wing,halo,trail,glowMat}=markers;
  const span=2.35; // مدة المرور على كل أخ
  let baseYaw=.42,basePitch=0,baseRange=1,angle=.42,azimuths:number[]=[];
  let brothers:string[]=[],passAt=0;
  const startAim=new V(),routePoint=new V();
  const local=(x:number,y:number,z:number)=>new V(x,y,z).applyAxisAngle(Y,GARDEN_TURN);
  const introCam=new T.CatmullRomCurve3([local(-6,16,31),local(3,6.6,20),local(7,-.48,11),local(9,.28,4.9),local(4,1.25,6),local(0,1.35,10)]);
  const introAim=new T.CatmullRomCurve3([local(2,2,0),local(6,-1.4,2),local(9,-1.7,1),local(10.4,.7,-3.3),local(2,.4,0),local(0,0,0)]);
  let flowerPoint:T.Vector3|undefined;
  function travel(key:string,instant=false,flowerId=''){
    ctx.clearRoute();
    const nextChain=lineage(people,key).map(x=>x.key);
    if(nextChain[0]!==root||nextChain.some(k=>!points.has(k)))return;
    S.flowerId=flowerId;
    flowerPoint=spots.find(p=>p.key===(flowerId||key))?.position;
    ctx.visit('');S.routeElapsed=0;
    const dad=people.get(key)?.parentKey;
    brothers=dad&&!flowerId?[...new Set(people.get(dad)?.childrenKeys||[])].filter(k=>k!==key&&points.has(k)&&people.get(k)?.parentKey===dad&&people.has(k)):[];
    startAim.set(0,0,0);baseRange=10;basePitch=.135;baseYaw=.42;
    S.detail=0;S.chain=nextChain;
    const dest=points.get(key)!;
    angle=Math.hypot(dest.x,dest.z)>.7?Math.atan2(dest.x,dest.z):.64;
    // نصعد على طول الجذع بقوس، ثم نقترب من اتجاه الفرع الذي ينتمي إليه الفرد.
    const startAngle=baseYaw+wrap(angle-1.26-baseYaw)*.28;
    const finalAngle=startAngle+wrap(angle-startAngle);
    S.approach=baseRange>13?2.48:2.05;
    S.stops=[S.approach+.72];azimuths=[startAngle];
    const vertices=[stem.clone()];
    for(let j=1;j<=40;j++)vertices.push(stem.clone().lerp(points.get(root)!,j/40));
    for(let j=1;j<S.chain.length;j++){
      const curve=edges.get(S.chain[j])!;
      vertices.push(...curve.getSpacedPoints(40).slice(1));
      S.stops.push(S.stops[j-1]+2.02+Math.min(.65,curve.getLength()*.095));
      const u=j/(S.chain.length-1);
      azimuths.push(startAngle+(finalAngle-startAngle)*ease(u)+.53*Math.sin(4.8*u)+.16*Math.sin(j*1.45));
    }
    trail.geometry.dispose();trail.geometry=new T.BufferGeometry().setFromPoints(vertices);
    passAt=S.stops[Math.max(0,S.stops.length-2)]+1.3;
    if(brothers.length)S.stops[S.stops.length-1]+=.6;
    S.duration=opening+S.stops[S.stops.length-1]+3.65+brothers.length*span;
    S.elapsed=instant||reduced.matches?S.duration:0;
    S.paused=false;S.done=false;stage.invalidate();S.lastKey='';
  }
  function fly(dt:number){
    if(!S.paused)S.elapsed=Math.min(S.duration,S.elapsed+dt*S.rate);
    if(reduced.matches)S.elapsed=S.duration;
    const pathTime=S.elapsed-opening,last=S.chain.length-1;
    const extra=brothers.length*span;
    const brotherTime=pathTime-passAt;
    const cross=brotherTime>=0&&brotherTime<extra;
    const t=S.routeElapsed=Math.max(0,pathTime-Math.min(extra,Math.max(0,brotherTime)));
    if(pathTime<0){
      const f=S.elapsed/opening;
      eye.copy(introCam.getPoint(f));target.copy(introAim.getPoint(f));
      marker.visible=halo.visible=trail.visible=false;S.bloom=0;
      occlusion.value=0;ctx.visit('');canvas.parentElement?.style.setProperty('--travel',String(S.elapsed/S.duration));return
    }
    const intro=smooth(t/S.approach);
    S.bloom=smooth((t-S.stops[last]-1.55)/2.1);
    const stage=canvas.parentElement!;
    stage.style.setProperty('--open',String(S.bloom));
    stage.style.setProperty('--face',String(smooth((S.bloom-.12)/.78)));
    const settle=smooth((t-S.stops[last])/1.55);
    const rootPhase=ease(clamp((t-S.approach+.38)/1.10));
    let i=0;
    while(i<last&&t>=S.stops[i+1])i++;
    const j=Math.min(i+1,last);
    const phase=i===last?0:clamp((t-S.stops[i]-(j===last&&extra?1.32:.72))/(S.stops[j]-S.stops[i]-(j===last&&extra?1.42:.82)));
    const mix=ease(phase),pos=i+mix;
    if(t<S.stops[0]){
      routePoint.copy(stem).lerp(points.get(root)!,rootPhase);
    }else if(i===j)routePoint.copy(points.get(S.chain[i])!);
    else edges.get(S.chain[j])!.getPointAt(mix,routePoint);
    // نتجنب التفافاً حاداً حول الجذع عند تغيّر اتجاه الفرع.
    if(flowerPoint&&i===last)routePoint.lerp(flowerPoint,settle);
    const u=clamp((t-S.approach)/Math.max(.001,S.duration-opening-extra-2.1-S.approach));
    const a=azimuths[i]+(azimuths[j]-azimuths[i])*ease(i===j?0:clamp((t-S.stops[i])/(S.stops[j]-S.stops[i])));
    const yaw=baseYaw+(a-baseYaw)*intro+.28*Math.sin(Math.PI*intro)+.26*Math.sin(u*5.2)+settle*.32;
    const tracking=8.4-2.2*rootPhase+.42*Math.sin(pos*1.8)-2.65*settle;
    const radius=baseRange+(tracking-baseRange)*intro;
    const pitch=basePitch*(1-intro)+intro*(.14-.24*rootPhase+.09*Math.cos(pos*1.47)+.2*settle);
    target.copy(startAim).lerp(routePoint,intro);
    target.y+=intro*(.96*(1-rootPhase)+.36*rootPhase*(1-settle));
    eye.copy(target).add(polar(yaw,radius,pitch));
    let face='';
    if(cross){
      const n=Math.floor(brotherTime/span),f=brotherTime/span-n;
      const k=brothers[n],branch=edges.get(k)!;
      const weight=smooth(Math.min(1,f/.37,(1-f)/.32));
      // The camera follows the son's own branch out and back. The gold lineage stays at the father.
      routePoint.copy(branch.getPointAt(weight));
      const conv=routePoint.clone().sub(points.get(S.chain[last-1])!);
      target.add(conv);eye.addScaledVector(conv,.79);
      eye.add(polar(yaw+Math.PI/2,weight*(n%2?-.84:.84),0));
      stage.style.setProperty('--side-x',((n%2?-1:1)*Math.min(view.w*.26,140)*Math.pow((f-.51)*2.7,3))+'px');
      stage.style.setProperty('--side-alpha',String(Math.min(smooth((f-.11)/.17),smooth((.92-f)/.16))));
      if(f>.11&&f<.92)face=k;
    }else if(i<last&&t>=S.stops[i]-.01&&phase<.33&&!(extra&&brotherTime>=extra))face=S.chain[i];
    ctx.visit(face);
    focusRange.value=eye.distanceTo(target);occlusion.value=intro;
    const index=phase>.64?j:i;
    const key=S.chain[index],end=S.elapsed>=S.duration;
    if(key!==S.lastKey||end!==S.done){events.step(key,end);S.lastKey=key;S.done=end}
    canvas.parentElement?.style.setProperty('--travel',String(S.elapsed/S.duration));
    const pulse=reduced.matches?0:Math.sin(t*4.2);
    const reveal=ease(clamp((intro-.62)/.38));
    trail.geometry.setDrawRange(0,1+Math.round((rootPhase+pos)*40));
    trail.material.opacity=.94*reveal;
    marker.position.copy(routePoint);marker.position.y+=settle*.24;
    marker.scale.set(.094+settle*.55,.22+settle*1.05,1);glowMat.color.setRGB(2.2,1.82,.64);
    marker.material.opacity=reveal;
    wing.visible=S.bloom>.001;
    wing.scale.copy(marker.scale);wing.position.copy(marker.position);
    const sway=new V(1,0,0).applyQuaternion(camera.quaternion).multiplyScalar(S.bloom*.78);
    marker.position.add(sway);wing.position.sub(sway);
    marker.position.y-=S.bloom*.18;wing.position.y-=S.bloom*.18;
    halo.position.copy(marker.position);halo.scale.setScalar(.22+settle*.51+pulse*.034);
    halo.material.opacity=(.71+.12*pulse)*reveal*(1-S.bloom);
  }
  return {travel,fly};
}
