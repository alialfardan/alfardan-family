import * as T from 'three';
import type { ProcessedPerson } from '../types/family';
import { lineage } from './lineage';

type Family = Map<string, ProcessedPerson>;
type Events = { step: (key: string, finished: boolean) => void; lost: () => void };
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
      const r=list.length===1 && depth<2 ? .18 : radius+1.6+1.45*Math.sin(i*3.7+depth*1.8)**2;
      const end=new V(Math.sin(angle)*r, (depth+1)*2.45+Math.sin(i*2.4+depth)*.48,Math.cos(angle)*r);
      const mid=at.clone().lerp(end,.5);
      mid.y-=.38;
      mid.x+=.21*Math.cos(angle);
      mid.z-=.21*Math.sin(angle);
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
  renderer.setPixelRatio(Math.min(1.6,window.devicePixelRatio||1));
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(49,1,.055,240);
  const {points,edges,weights}=layout(people,root);
  const style=getComputedStyle(canvas);
  const color=(name:string)=>new T.Color(style.getPropertyValue('--hds-'+name).trim());
  const gold=color('gold'), pale=color('icon-on-emerald'), green=color('emerald-from');
  const light=new T.DirectionalLight(pale,2.3);
  light.position.set(8,25,12);
  world.add(light,new T.HemisphereLight(0xffffff,green,2));
  const bounds=new T.Box3().setFromPoints([...points.values()]);
  const center=bounds.getCenter(new V());
  const size=bounds.getSize(new V());
  const Y=new V(0,1,0), stem=new V(0,-3,0);
  const branchBase=new T.MeshStandardMaterial({color:gold.clone().lerp(green,.56),roughness:.74});
  const wood=new T.InstancedMesh(new T.CylinderGeometry(.88,1,1,7),branchBase,(edges.size+1)*5+16);
  const obj=new T.Object3D();
  let count=0;
  function stick(a:T.Vector3,b:T.Vector3,r:number) {
    const v=b.clone().sub(a);
    obj.position.copy(a).lerp(b,.5);
    obj.scale.set(r,v.length()*1.09,r);
    obj.quaternion.setFromUnitVectors(Y,v.normalize());
    obj.updateMatrix(); wood.setMatrixAt(count++,obj.matrix);
  }
  stick(stem,points.get(root)!, .51);
  for(let i=0;i<16;i++)stick(new V(0,-2.05,0),new V(2.3*Math.cos(i*2.4),-3.15,2.3*Math.sin(i*2.4)),.15);
  const foliage=new T.InstancedMesh(new T.SphereGeometry(1,7,5),
    new T.MeshStandardMaterial({roughness:.44,metalness:.12}),points.size*6);
  const selectable:string[]=[];
  let seed=479;
  const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
  for(const [key,to] of points) {
    const curve=edges.get(key);
    if(curve){
      const samples=curve.getPoints(5);
      const thick=.03+.39*Math.sqrt(weights.get(key)!/weights.get(root)!);
      for(let i=0;i<5;i++)stick(samples[i],samples[i+1],thick*(1-.035*i));
    }
    const leaves=weights.get(key)!>5?1:6;
    for(let i=0;i<leaves;i++) {
      const angle=i*2.4+rnd()*.8;
      obj.position.copy(to).add(new V(.27*Math.cos(angle),.13+rnd()*.25,.27*Math.sin(angle)));
      obj.scale.set(.23,.5+rnd()*.33,.078);
      obj.rotation.set(Math.sin(angle)*.85,angle,-Math.cos(angle)*.95);
      obj.updateMatrix();
      foliage.setMatrixAt(selectable.length,obj.matrix);
      foliage.setColorAt(selectable.length,green.clone().multiplyScalar(1.55+rnd()*3.5).lerp(pale,rnd()*.14));
      selectable.push(key);
    }
  }
  wood.count=count; foliage.count=selectable.length;
  world.add(wood,foliage);
  const specks=new T.BufferGeometry();
  const dust=Array.from({length:1200},(_,i)=>i%3===1?rnd()*(size.y+6)-3:(rnd()-.5)*40);
  specks.setAttribute('position',new T.Float32BufferAttribute(dust,3));
  const stars=new T.Points(specks,new T.PointsMaterial({color:pale,size:.065,transparent:true,opacity:.74}));
  world.add(stars);
  const glowMat=new T.MeshBasicMaterial({color:pale,vertexColors:true,side:T.DoubleSide,depthTest:false,depthWrite:false,transparent:true});
  const marker=new T.Mesh(leafGeometry(),glowMat);
  marker.renderOrder=5;
  const halo=new T.Mesh(new T.RingGeometry(.88,1,48),new T.MeshBasicMaterial({color:gold,transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide}));
  halo.renderOrder=6;
  world.add(marker,halo);
  const trail=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:pale,depthTest:false,transparent:true}));
  trail.renderOrder=4;
  world.add(trail);
  let w=1,h=1,frame=0,previous=0,elapsed=0,duration=1,turn=.42,tilt=.13,zoom=1;
  let chain:string[]=[],lastKey='',paused=false,done=false,dirty=true,angle=.42;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const target=new V(),eye=new V();
  const distance=()=>Math.max(size.y+7,(Math.max(size.x,size.z)+4)/camera.aspect)*1.36;
  const offset=(a:number,r:number,t:number)=>new V(Math.sin(a)*r,t*r,Math.cos(a)*r);
  const observer=new ResizeObserver(resize);
  function resize(){
    w=Math.max(1,canvas.clientWidth);h=Math.max(1,canvas.clientHeight);
    renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;
  }
  observer.observe(canvas);resize();
  function travel(key:string,instant=false){
    chain=lineage(people,key).map(x=>x.key);
    if(chain[0]!==root){ reset(); return }
    const dest=points.get(key)!;
    angle=dest.length()>.1?Math.atan2(dest.x,dest.z):.42;
    const vertices=[stem,points.get(root)!];
    for(const k of chain.slice(1))vertices.push(...edges.get(k)!.getPoints(20).slice(1));
    trail.geometry.dispose();
    trail.geometry=new T.BufferGeometry().setFromPoints(vertices);
    duration=2.4+chain.length*1.12;
    elapsed=instant||reduced.matches?duration:0;
    done=false;paused=false;dirty=true;lastKey='';zoom=1;turn=.42;tilt=.13;
  }
  function reset(){chain=[];lastKey='';turn=.42;zoom=1;tilt=.13;paused=false;done=false;dirty=true}
  const projected=new V();
  function labels(key:string){
    const placed:number[][]=[];
    const keys=[key,...tags.keys()];
    for(const el of tags.values())el.hidden=true;
    for(const k of keys){
      const tag=tags.get(k),point=points.get(k);
      if(!tag||!point||!tag.hidden)continue;
      projected.copy(point).project(camera);
      const x=(1+projected.x)*w/2;
      const y=(1-projected.y)*h/2+(done && k===key ? h*.12 : -35);
      if(done && k!==key)continue;
      if(Math.abs(projected.z)>1||x<46||x>w-46||y<23||y>h-23||placed.some(([a,b])=>Math.abs(x-a)<108&&Math.abs(y-b)<48))continue;
      tag.style.left=x+'px';tag.style.top=y+'px';tag.hidden=false;
      placed.push([x,y]);
    }
  }
  function tick(now:number){
    frame=requestAnimationFrame(tick);
    if((paused||reduced.matches||!chain.length)&&!dirty){previous=now;return}
    if(now-previous<32&&!dirty)return;
    const dt=Math.min(.12,(now-previous)/1000); previous=now;dirty=false;
    const flying=chain.length>0;
    marker.visible=halo.visible=trail.visible=flying;
    if(!paused&&!reduced.matches)stars.rotation.y+=dt*.013;
    if(!flying){
      target.copy(center);eye.copy(center).add(offset(turn,distance()*zoom,tilt));
    }else{
      if(!paused)elapsed=Math.min(duration,elapsed+dt);
      const intro=ease(clamp(elapsed/1.35));
      const pos=clamp((elapsed-1.35)/(duration-2.4))*Math.max(0,chain.length-1);
      const step=Math.floor(pos);
      const next=chain[step+1];
      const here=points.get(chain[step])!;
      const loc=next?edges.get(next)!.getPointAt(ease(pos-step)):here;
      const arrival=ease(clamp((elapsed-duration+1.05)/1.05));
      const key=chain[Math.round(pos)];
      const end=elapsed>=duration;
      if(key!==lastKey||end!==done){events.step(key,end);lastKey=key;done=end}
      target.copy(stem).lerp(points.get(root)!,intro);
      if(intro===1)target.copy(loc);
      const yaw=angle+.45*Math.sin(pos*1.18)+.42*(1-intro)+.3*arrival;
      eye.copy(target).add(offset(yaw,(8-3.4*intro-1.75*arrival)*zoom,.12+.11*Math.cos(pos*1.7)));
      trail.geometry.setDrawRange(0,2+Math.round(pos*20));
      const pulse=reduced.matches?0:Math.sin(now*.004);
      marker.position.copy(target);marker.position.y+=arrival*.24;
      marker.scale.set(.12+arrival*.14,.12+arrival*.37,.12);
      marker.quaternion.setFromEuler(new T.Euler(0,yaw,-.52));
      halo.position.copy(marker.position);halo.scale.setScalar(.32+arrival*.34+pulse*.055);
      halo.material.opacity=.55+.16*pulse;
    }
    camera.position.copy(eye);camera.lookAt(target);camera.updateMatrixWorld();
    halo.quaternion.copy(camera.quaternion);
    renderer.render(world,camera);labels(lastKey);
  }
  frame=requestAnimationFrame(tick);
  const ray=new T.Raycaster();
  const lost=(e:Event)=>{e.preventDefault();cancelAnimationFrame(frame);events.lost()};
  canvas.addEventListener('webglcontextlost',lost);
  return {travel,reset,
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
      cancelAnimationFrame(frame);observer.disconnect();canvas.removeEventListener('webglcontextlost',lost);
      for(const mesh of [wood,foliage,stars,trail,marker,halo]){mesh.geometry.dispose();mesh.material.dispose()}
      wood.dispose();foliage.dispose();renderer.dispose();
    }
  };
}
