import * as T from 'three';
import type { SceneContext, SceneModule } from '../scenes/context';
import { swayWithBreeze } from '../environment/sway';

/**
 * زهور العائلة: كل امرأة مسموح عرضها وردة على غصنها. مجسمات مولَّدة محلياً، بلا صور ولا ملفات خارجية.
 * ثلاث درجات تفصيل: خفيفة للبعيد (كلها في رسم واحد)، ومتوسطة لأقرب الورود إلى الكاميرا، ووردة تفصيلية واحدة
 * تُبنى عند أول رحلة إلى امرأة ويُعاد استعمالها، وتتفتّح عند الوصول.
 */

// عمق البتلة ولونها وحافتها: جوري أحمر، خوخي، عاجي، وردي، ذهبي، ليلكي
const shades=[
  [0x410017,0xbd0632,0xff5474],[0x912335,0xf97361,0xffd2a2],
  [0x754118,0xf9d89c,0xfffdf4],[0x561240,0xe95a96,0xffdbea],
  [0x702009,0xff9417,0xffea80],[0x310e47,0x9955bc,0xefd2ff]
].map(set=>set.map(c=>new T.Color(c)));
export const ROSE_COLORS=shades.length;

/** لون ثابت يُحسب من المعرّف وحده: لا يتغير بالترتيب ولا بالجهاز ولا بإضافة فرد، ولا يُخزَّن. */
export function roseIndex(key:string){
  let code=0;
  for(const c of key)code=(Math.imul(code,31)+c.charCodeAt(0))>>>0;
  return code%shades.length;
}

const DETAIL={
  far:{cols:4,rows:2,petals:9},
  near:{cols:6,rows:4,petals:14},
  bloom:{cols:54,rows:29,petals:30}
};
export function corolla(level:keyof typeof DETAIL) {
  const pos:number[]=[],bud:number[]=[],color:number[]=[],idx:number[]=[],tones:number[]=[];
  const {cols,rows,petals:total}=DETAIL[level],fine=level==='bloom';
  const {sin,cos,pow}=Math;
  for(let p=0;p<total;p++){
    const t=p/(total-1),a=p*2.39996+.11*sin(p*13),seed=p*7.123;
    const offset=pos.length/3;
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      const v=i/rows,u=2*j/cols-1,q=u*u,lip=v**6,edge=v**15;
      const wave=sin(7*u+seed)+.46*sin(15*u+seed*2)+.15*sin(31*u+seed);
      const top=1-.30*q-.09*q*q+.034*wave-.035*Math.exp(-u*u*47);
      const span=(.96*pow(1-t,1.39)+.036)*(1+.08*sin(seed));
      const phi=a+u*(1.36+.80*t)*(.58+.45*sin(v*1.85))+.47*v;
      const cup=.18*sin(v*3.37)*(1-t*.9);
      const roll=(.119+.035*wave)*(1-t)**1.1;
      const r=.008+span*(v*top*(1+.13*u)+.05*u*v)+cup+lip*roll+.026*sin(u*9+seed+v)*v*(1-t);
      const z=(.51+.48*t)*sin(v*(1.98-.52*t))-.31*q*v*(1-.6*t)+.115*u*v
        +(.044*wave+.05*sin(seed))*lip-(.14*lip+.063*edge)*(1-t)+.017*sin(21*u+v+seed)*v;
      pos.push(r*cos(phi),r*sin(phi),z);
      if(fine){
        const closed=(.13+.28*sin(v*2.8))*(1-.84*t)*(.9-.19*q);
        bud.push(closed*cos(phi),closed*sin(phi),v*.96+.06*t-.1*q);
        const g=Math.min(1,.06+.56*v**2+.22*lip+.12*edge+.042*sin(seed)+.02*wave);
        const vein=.018*sin(86*u+sin(v*6+seed))+.012*cos(149*u+seed+v);
        tones.push(g,(.31+.72*v**3)*(1-.38*t)+vein);
      }
      const b=.16+.92*v**3;color.push(b,b,b);
      if(i&&j){const n=offset+i*(cols+1)+j;idx.push(n-cols-2,n-cols-1,n,n-cols-2,n,n-1)}
    }
  }
  const geo=new T.BufferGeometry();geo.setIndex(idx);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  if(fine)geo.morphAttributes.position=[new T.Float32BufferAttribute(bud,3)];
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3));
  if(fine)geo.computeVertexNormals();
  geo.userData.tones=tones;
  return geo;
}

export interface RoseSpot { key:string; position:T.Vector3 }
const NEAR_MAX=40,NEAR_RANGE=9;
// ضوء الورود حسب الوقت: نهار، غروب، ليل
const HOUR_TINT=[[1,1,1],[1,.86,.72],[.36,.42,.62]];

export function createRoses(ctx:SceneContext,spots:RoseSpot[]) {
  if(!spots.length)return null;
  const {stage:{world,camera:sceneCamera}}=ctx;
  const petals=()=>{const m=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});swayWithBreeze(m,ctx.uniforms,'swayScale=.32;');return m};
  const far=new T.InstancedMesh(corolla('far'),petals(),spots.length);
  const near=new T.InstancedMesh(corolla('near'),petals(),Math.min(NEAR_MAX,spots.length));
  const hidden=new T.Matrix4().makeScale(0,0,0),d=new T.Object3D();
  const places=spots.map(({key,position},i)=>{
    d.position.copy(position);d.rotation.set(-.22,.42+.5*Math.sin(i*3.4),i*2.4,'YXZ');
    d.scale.setScalar(.37+.08*Math.sin(i*5));d.updateMatrix();
    far.setMatrixAt(i,d.matrix);far.setColorAt(i,shades[roseIndex(key)][1]);
    return d.matrix.clone();
  });
  far.computeBoundingSphere();
  for(let n=0;n<near.instanceMatrix.count;n++)near.setColorAt(n,shades[0][1]);
  near.count=0;near.frustumCulled=false;
  world.add(far,near);

  // أقرب الورود فقط بالتفصيل المتوسط. يُراجع أربع مرات في الثانية، وبلا كائنات جديدة في كل إطار
  const order:number[]=[],distance=new Float32Array(spots.length);
  let shown:number[]=[],wait=0;
  function sortNear() {
    order.length=0;
    for(let i=0;i<spots.length;i++){
      distance[i]=spots[i].position.distanceToSquared(sceneCamera.position);
      if(distance[i]<NEAR_RANGE*NEAR_RANGE)order.push(i);
    }
    if(order.length>NEAR_MAX){order.sort((a,b)=>distance[a]-distance[b]);order.length=NEAR_MAX}
    order.sort((a,b)=>a-b);
    if(order.length===shown.length&&order.every((v,n)=>v===shown[n]))return;
    for(const i of shown)far.setMatrixAt(i,places[i]);
    order.forEach((i,n)=>{far.setMatrixAt(i,hidden);near.setMatrixAt(n,places[i]);near.setColorAt(n,shades[roseIndex(spots[i].key)][1])});
    shown=order.slice();near.count=shown.length;near.boundingSphere=null;
    far.instanceMatrix.needsUpdate=near.instanceMatrix.needsUpdate=true;
    if(near.instanceColor)near.instanceColor.needsUpdate=true;
  }

  // مشهد الوصول: وردة واحدة لكل الرحلات
  const stage=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,15);
  camera.position.z=6;
  const rim=new T.DirectionalLight(0xffe3cd,1.45);rim.position.set(4,1,-2);
  const keyLight=new T.DirectionalLight(0xfff6ed,2.5);keyLight.position.set(-3,5,5);
  const sky=new T.HemisphereLight(0xfffcf9,0xffe1eb,1.12);
  stage.add(rim,keyLight,sky);
  let flower:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>|null=null,last=-1;
  function bloomMesh() {
    if(!flower){
      flower=new T.Mesh(corolla('bloom'),new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.84}));
      stage.add(flower);
    }
    return flower;
  }
  const tone=new T.Color();
  function tint(index:number){
    if(last===index)return;
    last=index;
    const {geometry}=bloomMesh(),palette=shades[index],tones=geometry.userData.tones as number[];
    const attr=geometry.getAttribute('color');
    for(let i=0;i<attr.count;i++){
      const v=tones[i*2],n=v<.56?0:1;
      tone.copy(palette[n]).lerp(palette[n+1],n?(v-.56)/.44:v/.56).multiplyScalar(tones[i*2+1]);
      attr.setXYZ(i,tone.r,tone.g,tone.b);
    }
    attr.needsUpdate=true;
  }
  const module:SceneModule={
    after(dt){wait-=dt;if(wait<=0){wait=.25;sortNear()}},
    setHour(n) {
      const [r,g,b]=HOUR_TINT[n];
      far.material.color.setRGB(r,g,b);near.material.color.setRGB(r,g,b);
      keyLight.intensity=[2.5,2.3,1.5][n];keyLight.color.setHex([0xfff6ed,0xffdcb4,0xcfdcff][n]);
      rim.intensity=[1.45,2,1.7][n];sky.intensity=[1.12,.95,.62][n];
    },
    dispose() {
      if(flower){flower.geometry.dispose();flower.material.dispose()}
    }
  };
  return {
    module,
    /** تجهيز الوردة التفصيلية أثناء المقدمة حتى لا تتوقف الحركة عند الوصول. */
    prepare(key:string){tint(roseIndex(key))},
    pick(hit:(obj:T.Object3D)=>T.Intersection|undefined) {
      const close=hit(near)?.instanceId;
      if(close!==undefined)return spots[shown[close]]?.key;
      const id=hit(far)?.instanceId;
      return id===undefined?undefined:spots[id].key;
    },
    show(renderer:T.WebGLRenderer,w:number,h:number,amount:number,clock:number,key:string) {
      if(amount<=0)return;
      const mesh=bloomMesh();tint(roseIndex(key));
      const r=w/h;camera.left=-r;camera.right=r;camera.updateProjectionMatrix();
      mesh.position.y=.16;mesh.rotation.set(-.29+.04*Math.sin(clock),.12,.13*amount+.04*Math.sin(clock*.6));
      mesh.scale.setScalar(Math.min(.435,r*.68)*(.38+.62*amount));
      mesh.morphTargetInfluences![0]=1-amount;
      const clear=renderer.autoClear;renderer.autoClear=false;renderer.clearDepth();renderer.render(stage,camera);renderer.autoClear=clear;
    }
  };
}
