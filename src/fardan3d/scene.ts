import * as T from 'three';
import type { ProcessedPerson } from '../types/family';
import { lineage } from './lineage';

type Family = Map<string, ProcessedPerson>;
type Events = { visit:(k:string)=>void; step: (key: string, finished: boolean) => void; lost: () => void };
const V = T.Vector3;

function leafGeometry(){
  const leaf=new T.Shape();
  leaf.moveTo(0,-1);
  leaf.bezierCurveTo(-1.2,-.6,-1,.48,0,1);
  leaf.bezierCurveTo(1,.48,1.2,-.6,0,-1);
  const geo=new T.ShapeGeometry(leaf);
  const p=geo.getAttribute('position');
  const colors:number[]=[];
  for(let i=0;i<p.count;i++){
    const shade=p.getX(i)<0 ? .72 : 1;
    colors.push(shade,shade,shade);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geo;
}
const ease = (v: number) => v*v*(3-2*v);
const clamp = (n: number) => Math.max(0, Math.min(1,n));

// توزيع حصة الفرع حسب حجم الذرية، مع الحفاظ على ترتيب الإخوة.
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
  return {points,edges,weights};
}

export function createScene(canvas:HTMLCanvasElement, people:Family, root:string,
  tags:Map<string,HTMLButtonElement>, events:Events) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'});
  // جودة تتدرّج على الأجهزة الضعيفة: تُخفَّض دقة العرض خطوة خطوة إن بطؤ الرسم، والتصميم كما هو
  const ratios=[Math.min(1.35,window.devicePixelRatio||1),1,.75];
  let quality=0,slowFrames=0;
  renderer.setPixelRatio(ratios[0]);
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(49,1,.055,240);
  const {points,edges,weights}=layout(people,root);
  const style=getComputedStyle(canvas);
  const color=(name:string)=>new T.Color(style.getPropertyValue('--hds-'+name).trim());
  const gold=color('gold'), pale=color('icon-on-emerald'), green=color('emerald-from');
  const light=new T.DirectionalLight(0xffebc6,3.4);
  light.position.set(-23,26,12);
  light.target.position.set(0,7,0);world.add(light.target);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  light.castShadow=true;
  Object.assign(light.shadow.camera,{left:-19,right:19,top:19,bottom:-19,near:1,far:75});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.mapSize.set(1536,1536);light.shadow.bias=-.00024;light.shadow.normalBias=.035;
  const rim=new T.DirectionalLight(0xffedae,1.6);
  rim.position.set(5,8,-7);world.add(rim);
  world.add(light,new T.HemisphereLight(0xfffdea,0xaba78c,1.48));
  const bounds=new T.Box3().setFromPoints([...points.values()]);
  const center=bounds.getCenter(new V());
  const size=bounds.getSize(new V());
  const Y=new V(0,1,0), stem=new V(0,-3,0);
  const loader=new T.TextureLoader();
  function texture(url:string,col=true){
    const map=loader.load(url,()=>{dirty=true;renderer.shadowMap.needsUpdate=true});
    if(col)map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;return map;
  }
  const bark=texture('/fardan3d/bark.jpg'),norm=texture('/fardan3d/norm.jpg',false),leaf=texture('/fardan3d/leaf.webp');
  const atlas=texture('/fardan3d/botany.webp'),heightMap=texture('/fardan3d/relief.jpg',false),soil=texture('/fardan3d/ground.jpg');
  const thickness:number[]=[];
  const branchBase=new T.MeshStandardMaterial({map:bark,normalMap:norm,normalScale:new T.Vector2(1.5,1.5),roughness:1,side:T.DoubleSide});
  const positions=[],uvs=[],indices=[];
  let seed=479;
  const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
  const rv=()=>rnd()*2-1;
  function branch(points:T.Vector3[],r:number,end:number,base=false){
    const seg=base?88:r>.38?34:r>.12?15:5;
    if(!base&&r>.075&&points.length<=5)points=new T.CatmullRomCurve3(points).getPoints(8);
    let side=new V(1,0,.18),v=0;
    const phase=rnd()*6;
    if(!base){const a=points[0],b=points[points.length-1];points=[a.clone().lerp(points[1],-.35),...points,b.clone().lerp(points[points.length-2],-.25)];}
    for(let i=0;i<points.length;i++){
      const p=points[i],t=i/(points.length-1);
      const axis=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize();
      const front=axis.clone().cross(side).normalize();side=front.clone().cross(axis).normalize();
      if(i)v+=p.distanceTo(points[i-1])/Math.max(1.65,5*r);
      const radius=(!base&&(i===0||i===points.length-1)?.01:1)*(r*(1-t)+end*t)*(1+(base? .37: .13)*Math.pow(1-t,5));
      for(let j=0;j<=seg;j++){
        const a=j/seg*Math.PI*2;
        const collar=base?1+.11*Math.sin(8*a+2*t)*Math.exp(-t*8):1+.23*Math.exp(-((t-.13)**2)/.01);
        const striation=base?.026*Math.cos(16*a-3*t+.7*Math.sin(t*19+a*4))+.016*Math.sin(29*a+t*6):0;
        const s=radius*(collar+striation)*(1+.085*Math.sin(a*5+phase+t*2)+.07*Math.sin(3*a-t)+.032*Math.cos(a*9+phase));
        const q=p.clone().addScaledVector(side,s*Math.cos(a)).addScaledVector(front,s*Math.sin(a));
        let n=positions.length/3;
        thickness.push(Math.min(1,radius*.78));
        positions.push(q.x,q.y,q.z);uvs.push(j/seg*(base?3:r>.48?2:1)+phase,v);
        if(i&&j)indices.push(n-seg-2,n-seg-1,n,n-seg-2,n,n-1);
      }
    }
  }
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
      obj.updateMatrix();instances.push(obj.matrix.clone());selectable.push(key);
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
  const trunkKey=head;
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
  const perches=[new V(3.6,1.25,1.35),new V(-3.1,1.8,.9)];
  const depart=[0,0],fixed=[0,0];
  for(const seat of perches){
    const foot=seat.clone().add(new V(0,-.34,0)),end=foot.clone().multiplyScalar(1.29);
    branch([new V(0,-.04,0),foot.clone().multiplyScalar(.55).add(new V(0,.31,0)),foot,end].map(q=>q.applyAxisAngle(Y,.42)),.23,.039);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();
  geo.setAttribute('radiusFactor',new T.Float32BufferAttribute(thickness,1));
  branchBase.onBeforeCompile=shader=>{
    shader.uniforms.relief={value:heightMap};
    shader.vertexShader='attribute float radiusFactor; uniform sampler2D relief;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\ntransformed+=normal*radiusFactor*.115*(texture2D(relief,uv).r-.5);');
  };
  const wood=new T.Mesh(geo,branchBase);wood.receiveShadow=true;wood.castShadow=true;
  const blade=new T.PlaneGeometry(1,1,2,2);blade.translate(0,.5,0);
  const bp=blade.attributes.position;
  for(let i=0;i<bp.count;i++)bp.setZ(i,-.36*bp.getY(i)**2+.18*Math.abs(bp.getX(i))+.055*Math.sin(bp.getY(i)*3.14));
  blade.computeVertexNormals();
  const windClock={value:0},strength={value:1};
  const leafMat=new T.MeshLambertMaterial({map:atlas,alphaTest:.45,side:T.DoubleSide});
  const leafTip=new V(),leafFront=new V(-.56,0,.83).normalize();
  let best=-Infinity;
  for(const m of instances){
    const p=new V().setFromMatrixPosition(m);
    const score=p.dot(leafFront)-.25*Math.abs(p.y-11)-.1*Math.abs(.83*p.x+.56*p.z);
    if(score>best){best=score;leafTip.copy(p)}
  }
  const foliage=new T.InstancedMesh(blade,leafMat,instances.length);
  const cells:number[]=[];
  instances.forEach((m,i)=>{
    const n=Math.floor(rnd()*6);
    cells.push(n%3,1-Math.floor(n/3));
    const top=ease(clamp((m.elements[13]-4)/15));
    const lightness=(.39+.53*top+rnd()*.46)*(n===2||n===3?.75:1);
    foliage.setMatrixAt(i,m);
    foliage.setColorAt(i,new T.Color(.66+rnd()*.28,1.05+rnd()*.27,.68+rnd()*.42).multiplyScalar(lightness));
  });
  blade.setAttribute('cell',new T.InstancedBufferAttribute(new Float32Array(cells),2));
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:atlas,alphaTest:.45,side:T.DoubleSide});
  for(const mat of [leafMat,depth])mat.onBeforeCompile=s=>{
    s.vertexShader='attribute vec2 cell;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=(cell+uv*.994+.003)/vec2(3.,2.);');
    s.uniforms.breezeTime=windClock;s.uniforms.breezeLevel=strength;
    s.vertexShader='uniform float breezeTime,breezeLevel;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 anchor=instanceMatrix[3].xyz;
      float wave=dot(anchor,vec3(.53,.35,.21));
      float t=breezeTime;
      float gust=.68+.32*sin(t*1.21-wave*.62);
      float sway=sin(t*2.17-wave)+.28*sin(t*4.17+anchor.x*2.);
      float flicker=sin(t*6.2+wave*2.3+instanceMatrix[0].x*22.);
      float bend=breezeLevel*gust*position.y*position.y;
      transformed.z+=bend*(.35*sway+.123*flicker);
      transformed.x+=bend*(.18*sway+.068*flicker);
      transformed.y-=bend*.044*abs(sway);
    `);
    if(mat===leafMat)s.fragmentShader='uniform float breezeTime,breezeLevel;\n'+s.fragmentShader.replace('#include <opaque_fragment>','#ifndef FLAT_SHADED\n outgoingLight+=diffuseColor.rgb*vec3(.22,.25,.07)*(1.-abs(normal.z));\n#endif\n#include <opaque_fragment>');
  };
  foliage.customDepthMaterial=depth;foliage.receiveShadow=foliage.castShadow=true;
  world.add(wood,foliage);
  soil.repeat.set(4,4);
  const floor=new T.Mesh(new T.CircleGeometry(20,72),new T.MeshLambertMaterial({map:soil,color:0x838c7c,transparent:true}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-2.96;floor.receiveShadow=true;
  floor.material.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nfloat r=length(vMapUv/4.-.5); diffuseColor.rgb*=.24+.67*smoothstep(.035,.15,r);diffuseColor.a*=1.-smoothstep(.09,.49,r);')};world.add(floor);
  const grassPoints:number[]=[],grassColors:number[]=[];
  for(let i=0;i<1500;i++){
    const a=rnd()*Math.PI*2,r=1.75+Math.pow(rnd(),1.6)*9;
    const x=r*Math.cos(a),z=r*Math.sin(a);
    if(Math.sin(x*1.6)+Math.sin(z*.85)<-.52)continue;
    const sz=.13+.26*rnd();
    for(let k=0;k<6;k++){
      const px=x+.27*rv(),pz=z+.27*rv(),h=sz*(.45+rnd()),v=.026;
      grassPoints.push(px-v,-2.97,pz-v,px+v,-2.97,pz+v,px+rv()*h,-2.93+h,pz+rv()*h);
      grassColors.push(.04,.06,.012,.05,.06,.014,.16+rnd()*.15,.25+rnd()*.14,.04);
    }
  }
  const grassGeo=new T.BufferGeometry();
  grassGeo.setAttribute('position',new T.Float32BufferAttribute(grassPoints,3));grassGeo.setAttribute('color',new T.Float32BufferAttribute(grassColors,3));grassGeo.computeVertexNormals();
  const grass=new T.Mesh(grassGeo,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  grass.receiveShadow=true;world.add(grass);
  // الأشعة داخل المشهد وتخضع لاختبار العمق. يظل الشجر أمام الضوء حاجباً له.
  const shafts=new T.Group();
  const sunAxis=new V(-.62,1,.27).normalize();
  const beamShape=new T.PlaneGeometry(1,1);
  const beams:T.ShaderMaterial[]=[];
  const sunTint=new T.Color(0xffe8ac);
  function sunlight(x:number,y:number,z:number,r:number,len:number,opacity:number){
    const mat=new T.ShaderMaterial({
      uniforms:{time:windClock,amount:{value:opacity},seed:{value:rnd()*19},tint:{value:sunTint}},
      transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 localUv; varying float eyeDist;
        void main(){localUv=uv;vec4 p=modelViewMatrix*vec4(position,1.);eyeDist=-p.z;gl_Position=projectionMatrix*p;}`,
      fragmentShader:`uniform float time,amount,seed;uniform vec3 tint;varying vec2 localUv;varying float eyeDist;
        void main(){
          float y=localUv.y;
          float u=(localUv.x-.5)*(1.+y*.45);
          float fade=smoothstep(.0,.43,y)*(1.-smoothstep(.78,1.,y))*smoothstep(.6,3.,eyeDist);
          float w=exp(-u*u*24.)*(1.-smoothstep(.3,.49,abs(u)));
          float t=time*.47+seed;
          float s=.61+.21*sin(u*42.+sin(t)*.63+seed)+.12*sin(u*112.+t*.58)+.06*sin(u*207.+seed);
          gl_FragColor=vec4(tint,1.5*amount*w*fade*s*(.88+.12*sin(t)));
        }`
    });
    mat.forceSinglePass=true;beams.push(mat);
    const beam=new T.Mesh(beamShape,mat);
    beam.position.set(x,y,z);beam.scale.set(r,len,1);
    beam.quaternion.setFromUnitVectors(Y,sunAxis);
    beam.renderOrder=2;shafts.add(beam);
  }
  sunlight(-6,11,-5,10,42,.26);
  sunlight(1,13,-3,4.8,38,.28);
  sunlight(-3,10,4,6.5,36,.17);
  sunlight(-5.8,11,4,1.55,35,.21);
  sunlight(5.4,10,2,3.8,31,.16);
  sunlight(-.8,3,.8,2.4,17,.13);
  sunlight(-2.4,4,1.4,.68,18,.18);
  sunlight(.5,5,-2,1.2,20,.22);
  // توهج الشمس وتشتت الضوء في العدسة، بحسب اتجاه النظر.
  const sunlightView={value:new T.Vector2(.08,.96)},dazzle={value:1};
  const flareMat=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time:windClock,source:sunlightView,dazzle},
    vertexShader:`varying vec2 p; void main(){p=uv;gl_Position=vec4(position.xy*2.,0.,1.);}`,
    fragmentShader:`varying vec2 p;uniform vec2 source;uniform float time,dazzle;
    void main(){
      vec2 d=p-source;
      float r=length(d);
      float sun=.68*exp(-r*11.)+.23*exp(-r*3.6);
      float phase=.37*sin(time*.55);
      float a=atan(d.x,-d.y);
      float shafts=.09+.043*sin(a*22.+phase)+.055*sin(a*43.+phase*2.)+.023*sin(a*111.-phase);
      float sector=smoothstep(.02,.26,a)*(1.-smoothstep(.74,1.25,a));
      float energy=sun+sector*max(0.,shafts)*max(0.,1.-r*1.23);
      gl_FragColor=vec4(1.,.81,.46,dazzle*energy);
    }`
  });
  const flare=new T.Mesh(beamShape,flareMat);flare.frustumCulled=false;flare.renderOrder=3;shafts.add(flare);
  world.add(shafts);
  // أوراق خريفية منفصلة عن نقاط النسب، تتحرّك من أغصان حقيقية إلى مستوى التربة.
  const litter=new T.Group();
  const driftMat=new T.MeshLambertMaterial({map:leaf,side:T.DoubleSide,alphaTest:.42,color:0xffbc4b,emissive:0x863806});
  const fallers=[];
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
  const specks=new T.BufferGeometry();
  const dust=Array.from({length:1200},(_,i)=>i%3===1?rnd()*(size.y+6)-3:(rnd()-.5)*40);
  specks.setAttribute('position',new T.Float32BufferAttribute(dust,3));
  const stars=new T.Points(specks,new T.PointsMaterial({color:pale,size:.035,transparent:true,opacity:.74}));
  world.add(stars);
  const glowMat=new T.MeshBasicMaterial({map:leaf,color:0xffffff,alphaTest:.3,side:T.DoubleSide,depthTest:false,depthWrite:false,transparent:true});
  const marker=new T.Mesh(new T.PlaneGeometry(1,1,20,20),glowMat);
  marker.renderOrder=5;
  const wing=marker.clone();world.add(wing);
  const bladePos=marker.geometry.attributes.position;
  for(let n=0;n<bladePos.count;n++){
    const x=bladePos.getX(n), y=bladePos.getY(n);
    bladePos.setZ(n,.16*Math.abs(x)-.23*y*y);
  }
  let bloom=0;
  const halo=new T.Mesh(new T.RingGeometry(.985,1,64),new T.MeshBasicMaterial({color:gold,transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide}));
  halo.renderOrder=6;
  world.add(marker,halo);
  const trail=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:pale,depthTest:false,transparent:true}));
  trail.renderOrder=4;
  world.add(trail);
  let detail=0,namesHidden=false;
  const garden=new T.Group();
  garden.rotation.y=.42;world.add(garden);
  const crestMap=texture('/heritage/logo-family.webp');
  crestMap.wrapS=crestMap.wrapT=T.ClampToEdgeWrapping;
  const crest=new T.Group();
  crest.position.set(10.4,.76,-3.3);crest.rotation.y=-.15;garden.add(crest);
  const plaque=new T.MeshBasicMaterial({map:crestMap,alphaTest:.45});
  plaque.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`vec4 artwork=texture2D(map,vMapUv);
      diffuseColor.rgb*=mix(vec3(1.,.982,.923),artwork.rgb,artwork.a);
      diffuseColor.a=1.;`)};
  const bronze=new T.MeshStandardMaterial({color:0xc4903e,metalness:.48,roughness:.34,emissive:0x553002});
  const brass=new T.MeshStandardMaterial({color:0xffdf84,metalness:.25,roughness:.27,emissive:0x704204});
  const stone=new T.MeshStandardMaterial({color:0x39493b,roughness:.95,bumpMap:heightMap,bumpScale:.08});
  const core=new T.Mesh(new T.CylinderGeometry(2.77,2.77,.34,96),bronze);core.rotation.x=Math.PI/2;crest.add(core);
  const seal=new T.Mesh(new T.CircleGeometry(2.8,112),plaque);seal.position.z=.185;crest.add(seal);
  const frameGold=new T.Mesh(new T.TorusGeometry(2.77,.053,10,100),brass);frameGold.position.z=.16;crest.add(frameGold);
  for(const [y,r,h,trim] of [[-3.42,3.37,.6,0],[-3.07,3.13,.12,1],[-2.88,2.97,.28,0]]){
    const tier=new T.Mesh(new T.CylinderGeometry(r-.05,r,h,64),trim?bronze:stone);
    tier.position.y=y;tier.scale.z=.54;crest.add(tier);
  }
  let gs=342;
  const g=()=> (gs=gs*16807%2147483647)/2147483647;
  const dummy=new T.Object3D();
  const rocks=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:1,map:soil,bumpMap:heightMap,bumpScale:.17}),210);
  const gardenBlade=new T.PlaneGeometry(1,1,4,8);
  gardenBlade.translate(0,.5,0);
  const gardenPos=gardenBlade.attributes.position;
  for(let j=0;j<gardenPos.count;j++){
    const x=gardenPos.getX(j),y=gardenPos.getY(j);
    gardenPos.setZ(j,-.59*y*y+.26*Math.abs(x));gardenPos.setY(j,y-.34*y**3)
  }
  gardenBlade.computeVertexNormals();
  const ferns=new T.InstancedMesh(gardenBlade,new T.MeshLambertMaterial({map:leaf,alphaTest:.47,side:T.DoubleSide}),3100);
  ferns.geometry.deleteAttribute('cell');
  garden.add(rocks,ferns);
  let fi=0;
  for(let i=0;i<210;i++){
    let x=g()*33-16.5,z=-6-g()*6;
    if(i<85){x=10.4+(g()-.5)*11;z=-3.3+(g()-.5)*6}
    if(i>=85&&i<130){x=(g()<.5?-1:1)*(6+g()*8);z=g()*8}
    if(z>-3.55&&Math.abs(x-9.8)<3.75)z=-5.5-g();
    if(((x-6.8)/6.6)**2+((z-5.1)/4.4)**2<1)z=-6;
    const near=Math.abs(x-10.4)<3.6&&z>-4;
    const size=(.23+g()**2*1.2)*(near?.45:1);
    dummy.position.set(x,-2.98,z);dummy.scale.set(size*1.3,size*.41,size);dummy.rotation.set(.45*g(),g()*6,.4*g());dummy.updateMatrix();
    rocks.setMatrixAt(i,dummy.matrix);rocks.setColorAt(i,new T.Color(0xcac5b2).multiplyScalar(.3+g()*.62));
    const height=(.46+g()*1.6)*(near?.36:1);
    for(let j=0;j<14;j++){
      dummy.position.set(x+.68,-2.94,z+.4);
      const len=height*(.62+g()*.65);
      dummy.rotation.set(-g()*1.07,j*2.4,.14,'YXZ');
      dummy.scale.set(len*(.13+g()*.2),len,len*.6);dummy.updateMatrix();
      ferns.setMatrixAt(fi,dummy.matrix);
      ferns.setColorAt(fi++,new T.Color(.58+g()*.75,.78+g()*.55,.53).multiplyScalar(.29+g()*.68));
    }
  }
  ferns.count=fi;rocks.receiveShadow=ferns.receiveShadow=true;
  const glimmer=new T.MeshBasicMaterial({color:0xffe898});
  const bulbs=new T.InstancedMesh(new T.SphereGeometry(1,8,6),glimmer,88);
  garden.add(bulbs);
  for(let k=0;k<88;k++){
    dummy.position.set(g()*31-15,-2.68+g()**2*1.32,-7+g()*9);
    dummy.scale.setScalar(.023+g()*.051);dummy.updateMatrix();bulbs.setMatrixAt(k,dummy.matrix)
  }
  const lantern=new T.PointLight(0xffb347,0,12);lantern.position.set(10,-.75,.45);garden.add(lantern);
  const skyLight=world.children.find(v=>v instanceof T.HemisphereLight) as T.HemisphereLight;
  let hour=0;
  function daylight(n:number){
    hour=n;
    light.color.setHex([0xffebc6,0xffa352,0x84afff][n]);light.intensity=[3.4,3.15,1.23][n];
    skyLight.intensity=[1.48,.92,.42][n];skyLight.color.setHex([0xfffdea,0xffd697,0x779fcc][n]);
    rim.color.setHex([0xffedae,0xff8737,0x7cceff][n]);rim.intensity=[1.6,2.7,1.85][n];
    lantern.intensity=[0,23,58][n];bulbs.visible=n>0;
    plaque.color.setHex([0xffffff,0xffebc2,0xffefcd][n]);
    sunTint.setHex([0xffe8ac,0xff8f35,0x41709e][n]);
    stars.material.size=[.035,.048,.075][n];dirty=true
  }
  let w=1,h=1,frame=0,previous=0,elapsed=0,duration=1,turn=.42,tilt=.13,zoom=1;
  let chain:string[]=[],lastKey='',paused=false,done=false,dirty=true,angle=.42;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let atmosphere=true, sun=true, falling=true, inView=true, activeTime=0;
  const visibility=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;dirty=true});
  visibility.observe(canvas);
  function handleMotion(){if(reduced.matches&&chain.length){paused=false;elapsed=duration}dirty=true}
  reduced.addEventListener('change',handleMotion);
  const target=new V(),eye=new V();
  const distance=()=>Math.max(size.y+6,(Math.max(size.x,size.z)+4)/camera.aspect)*1.38;
  const offset=(a:number,r:number,t:number)=>new V(Math.sin(a)*r,t*r,Math.cos(a)*r);
  const observer=new ResizeObserver(resize);
  function resize(){
    w=Math.max(1,canvas.clientWidth);h=Math.max(1,canvas.clientHeight);
    renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;
  }
  observer.observe(canvas);resize();
  // مسار متصل يبدأ من وضع المشاهد الحالي ويعبر الأسماء المسجّلة فقط.
  let rate=1,approach=2.35,baseYaw=.42,basePitch=0,baseRange=1;
  let stops:number[]=[],azimuths:number[]=[];
  const startAim=new V(),routePoint=new V();
  const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
  const smooth=(x:number)=>{x=clamp(x);return x*x*x*(x*(6*x-15)+10)};
  const occlusion={value:0},focusRange={value:0};
  // تدرج تغطية الأغصان القريبة من العدسة حتى يبقى موضع الاسم ظاهراً.
  for(const mat of [branchBase,leafMat]){
    const original=mat.onBeforeCompile.bind(mat);
    mat.onBeforeCompile=(shader,renderer)=>{
      original(shader,renderer);
      shader.uniforms.routeBlend=occlusion;
      shader.uniforms.routeDistance=focusRange;
      shader.fragmentShader='uniform float routeBlend,routeDistance;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        if(routeBlend>0.001){
          float z=1./gl_FragCoord.w;
          float nearLens=1.-smoothstep(.36,1.24,z);
          float screenR=length(vViewPosition.xy)/max(.01,z);
          float isNear=1.-smoothstep(routeDistance*.45,routeDistance*.77,z);
          float block=max(nearLens,isNear*(1.-smoothstep(.095,.45,screenR)));
          if(block>.0 && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<routeBlend*block)discard;
        }`);
    };
  }
  const opening=5.6,span=2.35;
  let brothers:string[]=[],passAt=0,visitKey='',routeElapsed=0;
  const local=(x:number,y:number,z:number)=>new V(x,y,z).applyAxisAngle(Y,.42);
  const introCam=new T.CatmullRomCurve3([local(-6,16,31),local(3,6.6,20),local(7,-.48,11),local(9,.28,4.9),local(4,1.25,6),local(0,1.35,10)]);
  const introAim=new T.CatmullRomCurve3([local(2,2,0),local(6,-1.4,2),local(9,-1.7,1),local(10.4,.7,-3.3),local(2,.4,0),local(0,0,0)]);
  function visit(k:string){if(visitKey!==k){visitKey=k;events.visit(k)}}
  let trip:Trip|null=null,legTimes:number[]=[],newNode:boolean[]=[];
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
  function clearTrip(){trip=null;paths.visible=false;visit('');lastKey=''}
  clearTrip();
  function journey(plan:Trip,instant=false){
    if(plan.keys.length<2||plan.keys.some(k=>!points.has(k)))return;
    clearTrip();trip=plan;chain=plan.keys;detail=0;elapsed=0;done=false;paused=false;dirty=true;
    brothers=[];bloom=0;paths.visible=true;lamps.count=0;
    const seen=new Set<string>(),parts:T.Vector3[][]=[[],[]];
    legTimes=[0];newNode=[];firstStops.length=lineCounts.length=0;
    const o=new T.Object3D();
    chain.forEach((k,i)=>{
      const fresh=!seen.has(k),side=plan.mode==='pair'?(i>plan.meeting?1:0):1;
      if(i){
        const prev=chain[i-1],up=people.get(prev)?.parentKey===k;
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
    duration=legTimes[chain.length-1]+3.65;if(instant||reduced.matches)elapsed=duration
  }
  function follow(dt:number,plan:Trip){
    if(!paused)elapsed=Math.min(duration,elapsed+dt*rate);
    if(reduced.matches)elapsed=duration;
    const last=chain.length-1;
    let i=0;while(i<last&&elapsed>=legTimes[i+1])i++;
    const j=Math.min(i+1,last),hold=newNode[i]?.89:0;
    const f=i===last?0:smooth((elapsed-legTimes[i]-hold)/(legTimes[j]-legTimes[i]-hold));
    const k=chain[i],next=chain[j];
    if(i===last)routePoint.copy(points.get(k)!);
    else{
      const up=people.get(k)?.parentKey===next;
      edges.get(up?k:next)!.getPointAt(up?1-f:f,routePoint);
    }
    const end=elapsed>=duration,t=elapsed-legTimes[last],settle=smooth(t/1.55);
    bloom=smooth((t-1.55)/2.1);
    const stage=canvas.parentElement!;
    stage.style.setProperty('--open',String(bloom));stage.style.setProperty('--face',String(smooth((bloom-.12)/.78)));stage.style.setProperty('--travel',String(elapsed/duration));
    target.copy(routePoint);target.y+=.3*(1-settle);
    const a=points.get(plan.anchor)!,yaw=Math.atan2(a.x,a.z||.001)+.58*Math.sin(elapsed*.33)+.21*settle;
    eye.copy(target).add(offset(yaw,6.5+.6*Math.sin(elapsed*.67)-2.95*settle,.14*Math.cos(elapsed*.5)));
    focusRange.value=eye.distanceTo(target);occlusion.value=1;
    trail.visible=false;
    sectionLines.forEach((line,n)=>{const start=lineCounts[i][n],stop=lineCounts[j][n];line.geometry.setDrawRange(0,start+2*Math.floor((stop-start)*f/2))});
    lamps.count=firstStops.filter(x=>x<=i).length;
    const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(eye,target,Y));
    const obj=new T.Object3D();
    for(let n=0;n<lamps.count;n++){
      obj.position.copy(points.get(chain[firstStops[n]])!);obj.quaternion.copy(q);obj.rotateZ(n%2?.6:-.6);
      obj.scale.setScalar(1+.13*Math.sin(elapsed*3+n));obj.updateMatrix();lamps.setMatrixAt(n,obj.matrix)
    }
    lamps.instanceMatrix.needsUpdate=true;
    visit(newNode[i]&&i!==last&&f<.36?k:'');
    if(k!==lastKey||done!==end){events.step(k,end);lastKey=k;done=end}
    marker.position.copy(routePoint);marker.position.y+=settle*.24;
    marker.scale.set(.16+settle*.48,.33+settle*.94,1);glowMat.color.setRGB(2.2,1.82,.64);glowMat.opacity=1;
    halo.position.copy(marker.position);halo.scale.setScalar(.25+settle*.48);halo.material.opacity=.85*(1-bloom);
    wing.visible=bloom>.001;wing.scale.copy(marker.scale);wing.position.copy(marker.position);
    const sway=new V(1,0,0).applyQuaternion(q).multiplyScalar(bloom*.78);
    marker.position.add(sway);wing.position.sub(sway);marker.position.y-=bloom*.18;wing.position.y-=bloom*.18;
  }
  function travel(key:string,instant=false){
    clearTrip();
    const nextChain=lineage(people,key).map(x=>x.key);
    if(nextChain[0]!==root||nextChain.some(k=>!points.has(k)))return;
    visit('');routeElapsed=0;
    const dad=people.get(key)?.parentKey;
    brothers=dad?[...new Set(people.get(dad)?.childrenKeys||[])].filter(k=>k!==key&&points.has(k)&&people.get(k)?.parentKey===dad&&people.get(k)?.gender==='m'):[];
    startAim.set(0,0,0);baseRange=10;basePitch=.135;baseYaw=.42;
    detail=0;chain=nextChain;
    const dest=points.get(key)!;
    angle=Math.hypot(dest.x,dest.z)>.7?Math.atan2(dest.x,dest.z):.64;
    // نصعد على طول الجذع بقوس، ثم نقترب من اتجاه الفرع الذي ينتمي إليه الفرد.
    const startAngle=baseYaw+wrap(angle-1.26-baseYaw)*.28;
    const finalAngle=startAngle+wrap(angle-startAngle);
    approach=baseRange>13?2.48:2.05;
    stops=[approach+.72];azimuths=[startAngle];
    const vertices=[stem.clone()];
    for(let j=1;j<=40;j++)vertices.push(stem.clone().lerp(points.get(root)!,j/40));
    for(let j=1;j<chain.length;j++){
      const curve=edges.get(chain[j])!;
      vertices.push(...curve.getSpacedPoints(40).slice(1));
      stops.push(stops[j-1]+2.02+Math.min(.65,curve.getLength()*.095));
      const u=j/(chain.length-1);
      azimuths.push(startAngle+(finalAngle-startAngle)*ease(u)+.53*Math.sin(4.8*u)+.16*Math.sin(j*1.45));
    }
    trail.geometry.dispose();trail.geometry=new T.BufferGeometry().setFromPoints(vertices);
    passAt=stops[Math.max(0,stops.length-2)]+1.3;
    if(brothers.length)stops[stops.length-1]+=.6;
    duration=opening+stops[stops.length-1]+3.65+brothers.length*span;
    elapsed=instant||reduced.matches?duration:0;
    paused=false;done=false;dirty=true;lastKey='';
  }
  function fly(dt:number){
    if(!paused)elapsed=Math.min(duration,elapsed+dt*rate);
    if(reduced.matches)elapsed=duration;
    const pathTime=elapsed-opening,last=chain.length-1;
    const extra=brothers.length*span;
    const brotherTime=pathTime-passAt;
    const cross=brotherTime>=0&&brotherTime<extra;
    const t=routeElapsed=Math.max(0,pathTime-Math.min(extra,Math.max(0,brotherTime)));
    if(pathTime<0){
      const f=elapsed/opening;
      eye.copy(introCam.getPoint(f));target.copy(introAim.getPoint(f));
      marker.visible=halo.visible=trail.visible=false;bloom=0;
      occlusion.value=0;visit('');canvas.parentElement?.style.setProperty('--travel',String(elapsed/duration));return
    }
    const intro=smooth(t/approach);
    bloom=smooth((t-stops[last]-1.55)/2.1);
    const stage=canvas.parentElement!;
    stage.style.setProperty('--open',String(bloom));
    stage.style.setProperty('--face',String(smooth((bloom-.12)/.78)));
    const settle=smooth((t-stops[last])/1.55);
    const rootPhase=ease(clamp((t-approach+.38)/1.10));
    let i=0;
    while(i<last&&t>=stops[i+1])i++;
    const j=Math.min(i+1,last);
    const phase=i===last?0:clamp((t-stops[i]-(j===last&&extra?1.32:.72))/(stops[j]-stops[i]-(j===last&&extra?1.42:.82)));
    const mix=ease(phase),pos=i+mix;
    if(t<stops[0]){
      routePoint.copy(stem).lerp(points.get(root)!,rootPhase);
    }else if(i===j)routePoint.copy(points.get(chain[i])!);
    else edges.get(chain[j])!.getPointAt(mix,routePoint);
    // نتجنب التفافاً حاداً حول الجذع عند تغيّر اتجاه الفرع.
    const u=clamp((t-approach)/Math.max(.001,duration-opening-extra-2.1-approach));
    const a=azimuths[i]+(azimuths[j]-azimuths[i])*ease(i===j?0:clamp((t-stops[i])/(stops[j]-stops[i])));
    const yaw=baseYaw+(a-baseYaw)*intro+.28*Math.sin(Math.PI*intro)+.26*Math.sin(u*5.2)+settle*.32;
    const tracking=8.4-2.2*rootPhase+.42*Math.sin(pos*1.8)-2.65*settle;
    const radius=baseRange+(tracking-baseRange)*intro;
    const pitch=basePitch*(1-intro)+intro*(.14-.24*rootPhase+.09*Math.cos(pos*1.47)+.2*settle);
    target.copy(startAim).lerp(routePoint,intro);
    target.y+=intro*(.96*(1-rootPhase)+.36*rootPhase*(1-settle));
    eye.copy(target).add(offset(yaw,radius,pitch));
    let face='';
    if(cross){
      const n=Math.floor(brotherTime/span),f=brotherTime/span-n;
      const k=brothers[n],branch=edges.get(k)!;
      const weight=smooth(Math.min(1,f/.37,(1-f)/.32));
      // The camera follows the son's own branch out and back. The gold lineage stays at the father.
      routePoint.copy(branch.getPointAt(weight));
      const conv=routePoint.clone().sub(points.get(chain[last-1])!);
      target.add(conv);eye.addScaledVector(conv,.79);
      eye.add(offset(yaw+Math.PI/2,weight*(n%2?-.84:.84),0));
      stage.style.setProperty('--side-x',((n%2?-1:1)*Math.min(w*.26,140)*Math.pow((f-.51)*2.7,3))+'px');
      stage.style.setProperty('--side-alpha',String(Math.min(smooth((f-.11)/.17),smooth((.92-f)/.16))));
      if(f>.11&&f<.92)face=k;
    }else if(i<last&&t>=stops[i]-.01&&phase<.33&&!(extra&&brotherTime>=extra))face=chain[i];
    visit(face);
    focusRange.value=eye.distanceTo(target);occlusion.value=intro;
    const index=phase>.64?j:i;
    const key=chain[index],end=elapsed>=duration;
    if(key!==lastKey||end!==done){events.step(key,end);lastKey=key;done=end}
    canvas.parentElement?.style.setProperty('--travel',String(elapsed/duration));
    const pulse=reduced.matches?0:Math.sin(t*4.2);
    const reveal=ease(clamp((intro-.62)/.38));
    trail.geometry.setDrawRange(0,1+Math.round((rootPhase+pos)*40));
    trail.material.opacity=.94*reveal;
    marker.position.copy(routePoint);marker.position.y+=settle*.24;
    marker.scale.set(.094+settle*.55,.22+settle*1.05,1);glowMat.color.setRGB(2.2,1.82,.64);
    marker.material.opacity=reveal;
    wing.visible=bloom>.001;
    wing.scale.copy(marker.scale);wing.position.copy(marker.position);
    const sway=new V(1,0,0).applyQuaternion(camera.quaternion).multiplyScalar(bloom*.78);
    marker.position.add(sway);wing.position.sub(sway);
    marker.position.y-=bloom*.18;wing.position.y-=bloom*.18;
    halo.position.copy(marker.position);halo.scale.setScalar(.22+settle*.51+pulse*.034);
    halo.material.opacity=(.71+.12*pulse)*reveal*(1-bloom);
  }
  function reset(){clearTrip();visit('');detail=0;chain=[];lastKey='';turn=.42;zoom=1;tilt=.13;paused=false;done=false;dirty=true}
  const projected=new V();
  function labels(key:string){
    const placed:number[][]=[];
    const keys=chain.length?(routeElapsed<approach*.64||visitKey?[]:[key]):detail||namesHidden?[]:[...tags.keys()];
    for(const el of tags.values())el.hidden=true; if(trip||chain.length&&bloom>.08)return;
    for(const k of keys){
      const tag=tags.get(k),point=points.get(k);
      if(!tag||!point||!tag.hidden)continue;
      projected.copy(point).project(camera);
      const x=(1+projected.x)*w/2+(!chain.length&&point.y<9?(placed.length%2===0?44:-44):0);
      const y=(1-projected.y)*h/2+(chain.length&&routeElapsed>=stops[chain.length-1]&&k===key?h*.163:-43);
      if(chain.length&&k!==key&&(done||Math.abs(chain.indexOf(k)-chain.indexOf(key))>1))continue;
      if(chain.length&&routeElapsed>=stops[chain.length-1]&&k!==key)continue;
      if(Math.abs(projected.z)>1||x<46||x>w-46||y<23||y>h-23||placed.some(([a,b])=>Math.abs(x-a)<108&&Math.abs(y-b)<48))continue;
      tag.style.left=x+'px';tag.style.top=y+'px';tag.hidden=false;
      placed.push([x,y]);
    }
  }
  // Garden coordinates. Render a second camera only when the viewpoint or lighting changes.
  const waterY=-2.79, cx=6.8, cz=5.1, rx=6.35, rz=4.1;
  const mirrorRT=new T.WebGLRenderTarget(512,512,{depthBuffer:true});
  const reflection=camera.clone();
  const ripple=new T.Vector3(0,0,-20);
  const waterMat=new T.ShaderMaterial({
    uniforms:{mirrorVP:{value:new T.Matrix4()},view:{value:mirrorRT.texture},t:windClock,shade:{value:new T.Color()},splash:{value:ripple}},
    vertexShader:`uniform mat4 mirrorVP; varying vec4 clip;varying vec2 local;
    void main(){local=position.xy;clip=mirrorVP*modelMatrix*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D view;uniform vec3 shade,splash;uniform float t;
    varying vec4 clip;varying vec2 local;
    void main(){
      vec2 p=local*vec2(6.35,4.1);
      float r=length(p-splash.xy),age=t-splash.z;
      float ring=sin(19.*r-23.*age)*exp(-4.*abs(r-1.45*age))*max(0.,1.-age*.34);
      float d=sin(p.y*24.+sin(3.*p.x+t)+t*1.3)+.5*sin(p.y*47.-t*2.+p.x*1.2)+.3*sin(p.y*86.+p.x*2.+t);
      vec2 uv=clip.xy/clip.w*.5+.5;
      vec2 shift=vec2(.002*sin(p.x*3.+t),d*.0035)+.023*ring*normalize(p-splash.xy+.0001);
      vec4 sky=texture2D(view,uv+shift);
      float edge=smoothstep(.82,1.,length(local));
      vec3 c=mix(shade,sky.rgb*vec3(.74,.86,.77),.83*sky.a);
      c=mix(c,shade*.37,edge*.73)+shade*(.09*d+.4*abs(ring))+.13*max(0.,d-1.54);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`});
  const pool=new T.Mesh(new T.CircleGeometry(1,112),waterMat);
  pool.rotation.x=-Math.PI/2;pool.scale.set(rx,rz,1);pool.position.set(cx,waterY,cz);garden.add(pool);
  const shore=new T.InstancedMesh(rocks.geometry,rocks.material,122);
  garden.add(shore);
  const meadow=new T.Group();garden.add(meadow);
  const petals=new T.InstancedMesh(new T.SphereGeometry(1,7,5),new T.MeshLambertMaterial(),1440);
  const stalks=new T.InstancedMesh(new T.CylinderGeometry(.009,.016,1,5),new T.MeshLambertMaterial({color:0x73902a}),240);
  meadow.add(petals,stalks);
  for(let j=0;j<122;j++){
    const a=j*.0515,x=cx+Math.cos(a)*(rx+g()*.37),z=cz+Math.sin(a)*(rz+g()*.34);
    dummy.position.set(x,-2.91,z);dummy.scale.set(.17+g()*.29,.16+g()*.19,.23+g()*.28);
    dummy.rotation.set(g()*.27,a+g(),g()*.23);dummy.updateMatrix();shore.setMatrixAt(j,dummy.matrix);
    shore.setColorAt(j,new T.Color(0xb7b4a1).multiplyScalar(.65+g()*.85));
  }
  for(let j=0;j<240;j++){
    const a=j*.02618,l=.32+g()*1.42,x=cx+Math.cos(a)*(rx+l),z=cz+Math.sin(a)*(rz+l);
    const h=.22+g()*.58,y=-2.97+h,s=.7+g()*.66;
    dummy.position.set(x,y-h/2,z);dummy.scale.set(1,h,1);dummy.rotation.set(0,0,0);dummy.updateMatrix();stalks.setMatrixAt(j,dummy.matrix);
    const col=new T.Color([0xfff6dd,0xe3ceff,0xffb830,0xffefad][Math.floor(g()*4)]);
    for(let k=0;k<6;k++){
      const u=k*Math.PI*.4+j,r=k===5?0:.061*s;
      dummy.position.set(x+r*Math.cos(u),y,z+r*Math.sin(u));
      dummy.scale.set(k===5?.041:.069,.023,.034).multiplyScalar(s);dummy.rotation.set(0,-u,.36,'YXZ');dummy.updateMatrix();
      petals.setMatrixAt(j*6+k,dummy.matrix);petals.setColorAt(j*6+k,k===5?new T.Color(0xc57209):col);
    }
  }
  for(const mat of [stalks.material,petals.material,grass.material,ferns.material]){
    mat.onBeforeCompile=s=>{
      s.uniforms.breath=windClock;s.uniforms.sway=strength;
      s.vertexShader='uniform float breath,sway;\n'+s.vertexShader.replace('#include <project_vertex>',`
      #ifdef USE_INSTANCING
        vec3 site=instanceMatrix[3].xyz;
        float swayScale=clamp(site.y+2.97,0.,1.);
        ${mat===stalks.material?'swayScale*=2.*(position.y+.5);':mat===ferns.material?'swayScale=.14*position.y;':''}
      #else
        vec3 site=position;float swayScale=max(0.,position.y+2.97);
      #endif
      vec4 mvPosition=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        mvPosition=instanceMatrix*mvPosition;
      #endif
      mvPosition.x+=sway*swayScale*(.13*sin(breath*1.65+site.z*.81+site.x*.72)+.058*sin(breath*3.2+site.x));
      mvPosition=modelViewMatrix*mvPosition;
      gl_Position=projectionMatrix*mvPosition;`);
    };
    mat.customProgramCacheKey=()=>mat.uuid;
  }
  const haze=new T.Mesh(new T.PlaneGeometry(44,7),new T.ShaderMaterial({uniforms:{time:windClock},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;uniform float time;void main(){
      float x=19.*v.x+.17*time;
      float y=v.y-.38-.042*sin(x)-.03*cos(2.*x);
      gl_FragColor=vec4(.83,.9,.8,.23*exp(-19.*y*y)*sin(v.x*3.14159)*(.8+.2*sin(x+v.y*14.)));}`}));
  haze.position.set(0,-1,-7);garden.add(haze);
  let mirrorKey='';
  function water(){
    pool.visible=eye.y>waterY+.1;
    if(!pool.visible)return;
    waterMat.uniforms.shade.value.setHex([0x487e7b,0x966450,0x163349][hour]);
    const key=[eye.x,eye.y,eye.z,target.x,target.y,target.z,camera.aspect,hour].join();
    if(key===mirrorKey||chain.length&&elapsed>opening&&mirrorKey)return;
    mirrorKey=key;
    reflection.copy(camera);reflection.position.y=2*waterY-eye.y;
    reflection.up.set(0,-1,0);reflection.lookAt(target.x,2*waterY-target.y,target.z);
    reflection.updateMatrixWorld();waterMat.uniforms.mirrorVP.value.multiplyMatrices(reflection.projectionMatrix,reflection.matrixWorldInverse);
    const skip=[wildlife,glow,bulbs,pool,floor,grass,shafts,marker,trail,halo,wing,litter,stars];
    const was=skip.map(o=>o.visible);skip.forEach(o=>o.visible=false);
    renderer.setRenderTarget(mirrorRT);renderer.render(world,reflection);renderer.setRenderTarget(null);
    skip.forEach((o,i)=>o.visible=was[i]);
  }
  const wildlife=new T.Group();garden.add(wildlife);
  const sphere=new T.SphereGeometry(1,12,8);
  function oval(parent:T.Group,x:number,y:number,z:number,a:number,b:number,c:number,color:number){
    const m=new T.Mesh(sphere,new T.MeshLambertMaterial({color}));m.scale.set(a,b,c);m.position.set(x,y,z);parent.add(m);return m
  }
  const flock=[0,1].map((i)=>{
    const bird=new T.Group();wildlife.add(bird);
    const coat=i?0x496a78:0x725943;
    oval(bird,0,0,0,.16,.185,.31,coat);
    oval(bird,0,-.046,.09,.148,.16,.23,i?0xef9244:0xffe9c0);
    oval(bird,0,.14,.21,.142,.152,.146,coat);
    oval(bird,0,-.005,-.31,.098,.038,.23,0x342e2b).rotation.x=.15;
    const beak=new T.Mesh(new T.ConeGeometry(.042,.138,9),new T.MeshLambertMaterial({color:0x39261d}));
    beak.rotation.x=Math.PI/2;beak.position.set(0,.126,.397);bird.add(beak);
    const wings=[1,-1].map(sign=>{
      oval(bird,.103*sign,.168,.295,.022,.024,.022,0x0a0a08);
      oval(bird,.076*sign,-.19,.034,.014,.085,.014,0x64401f);
      const joint=new T.Group();joint.position.set(.117*sign,.038,0);bird.add(joint);
      oval(joint,.22*sign,0,-.065,.29,.047,.139,coat);
      oval(joint,.43*sign,0,-.15,.24,.031,.095,0x283235).rotation.y=.4*sign;
      return joint
    });
    return {bird,wings};
  });
  const butterflies=Array.from({length:7},(_,i)=>{
    const bug=new T.Group();bug.scale.setScalar(1.37);wildlife.add(bug);
    oval(bug,0,0,0,.015,.02,.127,0x2c2116);
    const wings=[1,-1].map(sign=>{
      const joint=new T.Group();bug.add(joint);
      for(const k of [0,1]){
        const x=(k?.113:.151)*sign,z=k?-.082:.061,a=k?.11:.167;
        const color=[0xff8c19,0xffe897,0x60ceef,0xffc44c][i%4];
        oval(joint,x,0,z,a,.009,.103,0x33231b).rotation.y=sign*(k?.37:-.43);
        oval(joint,x*.9,.002,z,a*.82,.012,.081,color).rotation.y=sign*(k?.37:-.43);
      }
      return joint
    });
    return {bug,wings};
  });
  const sparks=Array.from({length:88},()=>[g()*25-9,g()*3.5-2.58,g()*13-5,g()*7]);
  const glow=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;void main(){float f=exp(-22.*dot(v,v));gl_FragColor=vec4(1.,.82,.19,.42*f);}`}),88);
  glow.frustumCulled=false;garden.add(glow);
  let lifeTime=0,living=true;
  const inverseGarden=garden.quaternion.clone().invert();
  function animateGarden(dt:number){
    if(living&&!paused&&!reduced.matches)lifeTime+=dt;
    const t=lifeTime;
    haze.visible=hour===0;
    const localEye=eye.clone().applyAxisAngle(Y,-.42);
    flock.forEach(({bird,wings},i)=>{
      const start=perches[i],near=localEye.distanceTo(start)<7.8;
      if(near||chain.length&&(depart[i]>0||elapsed>opening+.8))depart[i]=Math.min(1,depart[i]+dt*.47);
      else depart[i]=Math.max(0,depart[i]-dt*.3);
      if(!living||reduced.matches||paused)depart[i]=fixed[i];else fixed[i]=depart[i];
      const a=depart[i],sign=i?-1:1;
      bird.position.copy(start).add(new V(sign*a*9,a*6+Math.sin(a*3.14)*2+.012*Math.sin(3*t),-a*4));
      bird.rotation.y=sign*(a>.01?(near||chain.length?1.96:-1.2):.86+.18*Math.cos(t*1.2));
      wings.forEach((wing,k)=>{const side=k?-1:1;wing.rotation.set(0,side*(a>.01?0:1.46),side*(a>.01?Math.sin(t*25)*.98:-.21),'ZYX')});
    });
    butterflies.forEach(({bug,wings},i)=>{
      bug.visible=hour!==2;
      const a=t*(.51+i*.051)+i*2.42;
      bug.position.set(i<4?5.3+2.9*Math.cos(a):1.2+3.7*Math.sin(a),i<4?-.97+1.14*Math.sin(1.7*a)+.14*Math.cos(t*6+i):2.8+2*Math.sin(a),i<4?3.3+1.7*Math.sin(a):3.1+Math.cos(a));
      bug.rotation.set(.29*Math.sin(a*3),i<4?-a:a+1.57,.22*Math.sin(a*2));
      wings.forEach((w,k)=>w.rotation.z=(k?-1:1)*(.52+.73*Math.sin(t*29+i)));
    });
    glow.visible=bulbs.visible;
    if(bulbs.visible){
      sparks.forEach(([x,y,z,a],i)=>{
        dummy.position.set(x+.56*Math.cos(t*.83+a),y+.34*Math.sin(a+t),z+.45*Math.cos(t*.61+a));
        dummy.quaternion.copy(inverseGarden).multiply(camera.quaternion);
        const s=.012+.038*(.5+.5*Math.sin(t*2.6+3*a))**3;
        dummy.scale.setScalar(s);dummy.updateMatrix();bulbs.setMatrixAt(i,dummy.matrix);
        dummy.scale.setScalar(s*19);dummy.updateMatrix();glow.setMatrixAt(i,dummy.matrix);
      });
      bulbs.instanceMatrix.needsUpdate=glow.instanceMatrix.needsUpdate=true;
    }
  }
  function tick(now:number){
    frame=requestAnimationFrame(tick);
    const active=(living||atmosphere||falling||sun)&&!reduced.matches&&!paused;
    if(document.hidden||!inView){previous=now;return}
    if(!active&&(paused||reduced.matches||done||!chain.length)&&!dirty){previous=now;return}
    if(now-previous<(chain.length&&!done?32:43)&&!dirty)return;
    const redrawLabels=dirty||(chain.length&&!done&&!paused);
    const dt=Math.min(.12,(now-previous)/1000); previous=now;dirty=false;
    if(active)activeTime+=dt;
    windClock.value=activeTime;
    strength.value=atmosphere&&!reduced.matches?1:0;
    shafts.visible=sun;
    litter.visible=falling&&!reduced.matches;
    if(litter.visible)drift(activeTime);
    if(active){stars.rotation.y=activeTime*.019;stars.position.y=.28*Math.sin(activeTime*.72)}
    const flying=chain.length>0;
    wing.visible=false;marker.visible=halo.visible=trail.visible=flying;

    if(!flying){
      occlusion.value=0;
      target.copy(center);target.y+=.58;
      if(detail===1)target.set(0,-.25,0);
      if(detail===2)target.copy(spine.getPoint(.63));
      if(detail===3)target.copy(leafTip);target.y+=detail===3?.16:0;
      if(detail===4)target.set(8.2,.32,-3.3).applyAxisAngle(Y,.42);
      if(detail===5)target.set(5.5,-.91,1.8).applyAxisAngle(Y,.42);
      eye.copy(target).add(offset(turn,(detail?[0,10.5,10.2,3.15,Math.max(11,13.5/camera.aspect),Math.max(16.4,16/camera.aspect)][detail]:distance())*zoom,tilt));
    }else{
      if(trip)follow(dt,trip);else fly(dt);
    }
    const look=Math.atan2(eye.x-target.x,eye.z-target.z);
    sunlightView.value.set(.09+.2*Math.sin(.42-look),1.01+.03*Math.cos(look));
    dazzle.value=[1,1.28,0][hour]*(flying?.34:detail?.56:.87)*(.89+.11*Math.cos(look));
    camera.position.copy(eye);camera.lookAt(target);camera.updateMatrixWorld();
    halo.quaternion.copy(camera.quaternion);marker.quaternion.copy(camera.quaternion);marker.rotateZ(-.48-.48*bloom);marker.rotateY(.36*bloom);
    wing.quaternion.copy(camera.quaternion);wing.rotateZ(-.48+1.44*bloom);wing.rotateY(-.36*bloom);
    animateGarden(dt);water();renderer.render(world,camera);if(redrawLabels)labels(lastKey);
    // أقل من 14 إطاراً في الثانية لمدة متصلة: درجة أقل من الدقة (لا رجوع تلقائي حتى لا تتذبذب)
    if(active&&dt>.07&&quality<ratios.length-1){if(++slowFrames>40){quality++;slowFrames=0;renderer.setPixelRatio(Math.min(ratios[0],ratios[quality]));resize()}}
    else if(slowFrames)slowFrames--;
  }
  frame=requestAnimationFrame(tick);
  const ray=new T.Raycaster();
  const lost=(e:Event)=>{e.preventDefault();cancelAnimationFrame(frame);events.lost()};
  canvas.addEventListener('webglcontextlost',lost);
  return {travel,reset,journey,
    daylight,
    skipOpening(){if(chain.length&&elapsed<opening){elapsed=opening;dirty=true}},
    animate(v:boolean){living=v;dirty=true},
    splash(x:number,y:number){
      if(reduced.matches||paused)return;
      ray.setFromCamera(new T.Vector2(x/w*2-1,1-y/h*2),camera);
      const hit=ray.intersectObject(pool,false)[0];if(!hit)return;
      const pt=pool.worldToLocal(hit.point);ripple.set(pt.x*rx,pt.y*rz,activeTime);dirty=true
    },
    speed(v:number){rate=v},
    effects(b:boolean,s:boolean,f:boolean){atmosphere=b;sun=s;falling=f;dirty=true},
    hideNames(v:boolean){namesHidden=v;dirty=true},
    inspect(which:number){reset();detail=which;turn=[.42,-.94,2.54,-.61,.42,.42][which];tilt=[.13,.17,-.16,.14,.065,.24][which]},
    refresh(){dirty=true},
    pause(value:boolean){paused=value;dirty=true},
    rotate(dx:number,dy:number){if(chain.length)return;turn+=dx*.009;tilt=Math.max(-.7,Math.min(.8,tilt+dy*.007));dirty=true},
    magnify(f:number){zoom=Math.max(.24,Math.min(2.2,zoom*f));dirty=true},
    pick(x:number,y:number){
      ray.setFromCamera(new T.Vector2(x/w*2-1,1-y/h*2),camera);
      const hit=ray.intersectObject(foliage,false)[0];
      return hit?.instanceId===undefined?undefined:selectable[hit.instanceId];
    },
    dispose(){
      visibility.disconnect();reduced.removeEventListener('change',handleMotion);
      flareMat.dispose();beamShape.dispose();beams.forEach(m=>m.dispose());driftMat.dispose();
      cancelAnimationFrame(frame);observer.disconnect();canvas.removeEventListener('webglcontextlost',lost);
      for(const mesh of [wood,foliage,stars,trail,marker,halo]){mesh.geometry.dispose();mesh.material.dispose()}
      for(const beam of traces)beam.material.dispose();
      for(const m of [lamps,...sectionLines]){m.geometry.dispose();m.material.dispose()}lamps.dispose();
      mirrorRT.dispose();
      garden.traverse(el=>{if(el instanceof T.Mesh){el.geometry.dispose();el.material.dispose()}if(el instanceof T.InstancedMesh)el.dispose()});crestMap.dispose();
      grassGeo.dispose();grass.material.dispose();light.shadow.dispose();depth.dispose();atlas.dispose();soil.dispose();heightMap.dispose();bark.dispose();norm.dispose();leaf.dispose();floor.geometry.dispose();floor.material.dispose();foliage.dispose();renderer.dispose();
      // عند مغادرة القسم (لا عند تحديث السجل على اللوحة نفسها) يُغلق سياق الرسوم فوراً لتعود ذاكرته
      setTimeout(()=>{if(!canvas.isConnected)renderer.forceContextLoss()});
    }
  };
}
