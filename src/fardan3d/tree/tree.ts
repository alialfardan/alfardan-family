import * as T from 'three';
import { V, Y, GARDEN_TURN } from '../core/math';
import type { SceneContext } from '../scenes/context';
import { gardenNames, wifeOffset } from '../lineage';
import { createBranches } from './branches';
import { createFoliage } from './foliage';
import { fadeNearLens } from './fadeNearLens';

/** الشجرة: كل غصن يحمل اسماً من السجل، ومعه أغصان وأوراق مكمّلة للشكل الطبيعي. */
export function createTree(ctx:SceneContext) {
  const {people,root,assets:{bark,normal:norm,height:heightMap}}=ctx,{points,edges,weights}=ctx.layout;
  const rnd=ctx.rng.next,rv=ctx.rng.signed;
  const stem=new V(0,-3,0);
  const branchBase=new T.MeshStandardMaterial({map:bark,normalMap:norm,normalScale:new T.Vector2(1.5,1.5),roughness:1,side:T.DoubleSide});
  const branches=createBranches(ctx.rng),branch=branches.branch;
  const stemCurve=new T.CatmullRomCurve3([stem,new V(-.28,-1.9,.1),new V(-.1,-.7,.1),new V()]);
  const trunkNodes:T.Vector3[]=[];
  let head=root;
  const spineKeys=new Set([root]);
  while(points.get(head)!.y<6.4){
    const next=people.get(head)!.childrenKeys.filter(k=>points.has(k)&&!spineKeys.has(k)).sort((a,b)=>weights.get(b)!-weights.get(a)!)[0];
    if(!next)break;
    head=next;spineKeys.add(head);trunkNodes.push(points.get(head)!);
  }
  const crown=points.get(head)!;
  const spine=new T.CatmullRomCurve3([...stemCurve.points,...trunkNodes,crown.clone().add(new V(.14,1.55,.16)),crown.clone().add(new V(.22,2.7,.24))]);
  branch(spine.getPoints(138),1.32,.21,true);
  for(let i=0;i<10;i++){
    const a=i*2.4+rv()*.16,d=new V(Math.cos(a),0,Math.sin(a));
    const lateral=new V(-d.z,0,d.x);
    const at=(s:number,y:number,z=0)=>d.clone().multiplyScalar(s).setY(y).addScaledVector(lateral,z);
    const len=3.2+rnd()*2.8,veer=rv()*.7;
    const outer=at(len*.6,-2.82,veer);
    branch(new T.CatmullRomCurve3([at(.07,-.88-rnd()*.6),at(.85,-2.1,.14),at(1.63,-2.49),outer,at(len*.86,-2.9,-veer*.3),at(len,-3.18)]).getPoints(26),.4+rnd()*.34,.024);
    branch([outer,at(len*.76,-2.87,veer+.4),at(len*.85,-3.09,veer+1.7)],.13,.01);
  }
  const instances:T.Matrix4[]=[],selectable:string[]=[],obj=new T.Object3D();
  function spray(p:T.Vector3,key:string,dir:T.Vector3,scale:number){
    const q=p.clone().addScaledVector(dir,scale);
    branch([p,p.clone().lerp(q,.48).add(new V(0,.08,0)),q],.028*scale,.008);
    for(let i=0;i<9;i++){
      const a=i*2.4+Math.atan2(dir.x,dir.z)+rnd()*.32;
      const f=.16+i*.104;
      obj.position.copy(p).lerp(q,f);obj.position.y+=.08*(1-Math.abs(2*f-1));
      const len=(.43+rnd()*.48)*scale;
      obj.scale.set(len*(.35+rnd()*.14),len,len*.63);
      obj.rotation.set(.72+rnd()*1.15,a,rv()*.68,'YXZ');
      obj.updateMatrix();instances.push(obj.matrix.clone());selectable.push(ctx.features.familyRoses&&people.get(key)?.gender==='f'?'':key);
    }
  }
  function clump(at:T.Vector3,key:string,sz:number,n:number){
    for(let i=0;i<n;i++){
      const a=i*2.4+rnd(),d=new V(Math.sin(a),rv()*.85+.34,Math.cos(a)).normalize();
      spray(at,key,d,sz*(.65+rnd()*.7));
    }
  }
  for(const [key,to] of points){
    const curve=edges.get(key);
    if(!curve||spineKeys.has(key))continue;
    const mass=weights.get(key)!/weights.get(root)!;
    const r=.028+1.08*Math.pow(mass,.54);
    branch(curve.getPoints(r>.3?13:5),Math.min(r,.66),Math.min(r,.66)*.76);
    if(weights.get(key)!<=6)clump(to,key,1.02,3);
    if(to.y<5.6)continue;
    if(r>.13 || rnd()<.2){
      const a=rnd()*6.28;
      const s=curve.getPoint(.43+rnd()*.48),len=r>.3?3.4:1.6;
      const tip=s.clone().add(new V(Math.sin(a)*len,len*(.32+rnd()*.8),Math.cos(a)*len));
      branch([s,s.clone().lerp(tip,.54).add(new V(.2,-.3,-.2)),tip],Math.min(.18,r*.52),.018);
      clump(tip,key,1.07,5);
    }
  }
  for(let j=0;j<13;j++){
    let a=2.4*j,span=2.4+(j%5)*1.46;
    const s=spine.getPoint(.58+j*.025),h=14.9-span*.55+rnd()*2;
    const top=s.clone().add(new V(Math.cos(a)*span,h,Math.sin(a)*span));
    const curve=new T.CatmullRomCurve3([s,s.clone().lerp(top,.36).add(new V(rv(),0,rv())),s.clone().lerp(top,.7).add(new V(rv(),0,rv())),top]);
    branch(curve.getPoints(10),.32,.04);
    for(let k=0;k<11;k++){
      const p=curve.getPoint(.46+k*.049),ang=k*2.4+j;
      const f=p.clone().add(new V(Math.sin(ang)*2,1+rnd(),Math.cos(ang)*2));
      branch([p,p.clone().lerp(f,.45).add(new V(.17,-.28,.1)),f],.075,.02);
      clump(f,"",1.34,6);
    }
  }
  for(let j=0;j<17;j++){
    const a=j*2.4,span=6.4+rnd()*3.8;
    const s=spine.getPoint(.45+j*.021);
    const end=s.clone().add(new V(Math.cos(a)*span,3.2+rnd()*4.3,Math.sin(a)*span));
    const m=s.clone().lerp(end,.53).add(new V(rv(),-.8,rv()));
    const c=new T.CatmullRomCurve3([s,s.clone().lerp(m,.4).add(new V(.26,.36,-.11)),m,m.clone().lerp(end,.48).add(new V(-.24,.37,rv()*.55)),end]);
    branch(c.getPoints(17),.2+rnd()*.3,.032);
    for(let i=0;i<7;i++){
      const start=c.getPoint(.64+.055*i);
      const tip=start.clone().add(new V(rv()*2,rv()*1.65,rv()*2));
      branch([start,start.clone().lerp(tip,.4).add(new V(.14,.2,.14)),tip],.075,.02);
      clump(tip,"",1.36,4)
    }
  }
  // مجثما الطيور
  const perches=[new V(3.6,1.25,1.35),new V(-3.1,1.8,.9)];
  for(const seat of perches){
    const foot=seat.clone().add(new V(0,-.34,0)),end=foot.clone().multiplyScalar(1.29);
    branch([new V(0,-.04,0),foot.clone().multiplyScalar(.55).add(new V(0,.31,0)),foot,end].map(q=>q.applyAxisAngle(Y,GARDEN_TURN)),.23,.039);
  }
  branchBase.onBeforeCompile=shader=>{
    shader.uniforms.relief={value:heightMap};
    shader.vertexShader='attribute float radiusFactor; uniform sampler2D relief;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\ntransformed+=normal*radiusFactor*.115*(texture2D(relief,uv).r-.5);');
  };
  // عنق كل وردة. الطور ثابت (0) حتى لا تُسحب العشوائية المشتركة، فتبقى الحديقة كما هي في وضعي الزائر والعائلة.
  // زوجات الرجل الواحد تتوزع حول فرعه بترتيبهن المعتمد دون تداخل.
  const spots=ctx.features.familyRoses?gardenNames(people).flatMap(b=>{
    const at=points.get(b.anchor);
    if(!at)return [];
    const end=at.clone().add(b.wife?new V(...wifeOffset(b.order)):new V(.18,.34,.44));
    branch([at,at.clone().lerp(end,.45).add(new V(.03,.08,0)),end],.04,.016,false,0);
    return [{key:b.id,position:end}];
  }):[];
  const wood=new T.Mesh(branches.geometry(),branchBase);wood.receiveShadow=true;wood.castShadow=true;
  fadeNearLens(branchBase,ctx.uniforms);
  const {foliage,blade,leafTip}=createFoliage(ctx,instances);
  ctx.stage.world.add(wood,foliage);
  return {spots,stem,spine,perches,instances,selectable,foliage,blade,leafTip};
}
export type Tree = ReturnType<typeof createTree>;
