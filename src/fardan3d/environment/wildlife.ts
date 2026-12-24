import * as T from 'three';
import { V, Y, GARDEN_TURN } from '../core/math';
import type { SceneContext, SceneModule } from '../scenes/context';

function ovalMaker() {
  const sphere=new T.SphereGeometry(1,12,8);
  return function oval(parent:T.Group,x:number,y:number,z:number,a:number,b:number,c:number,color:number){
    const m=new T.Mesh(sphere,new T.MeshLambertMaterial({color}));m.scale.set(a,b,c);m.position.set(x,y,z);parent.add(m);return m
  }
}
function habitat(ctx:SceneContext) {
  const wildlife=new T.Group();ctx.garden.add(wildlife);ctx.noReflect.push(wildlife);return wildlife;
}

/** طائران على غصنين: يطيران إذا اقتربت الكاميرا أو بدأت رحلة، ثم يعودان. */
export function createBirds(ctx:SceneContext,perches:T.Vector3[]):SceneModule {
  const {state:S,stage:{reduced}}=ctx,wildlife=habitat(ctx),oval=ovalMaker();
  const depart=[0,0],fixed=[0,0];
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
  return {
    after(dt) {
      const t=S.lifeTime,localEye=S.eye.clone().applyAxisAngle(Y,-GARDEN_TURN);
      flock.forEach(({bird,wings},i)=>{
        const start=perches[i],near=localEye.distanceTo(start)<7.8;
        if(near||S.chain.length&&(depart[i]>0||S.elapsed>ctx.opening+.8))depart[i]=Math.min(1,depart[i]+dt*.47);
        else depart[i]=Math.max(0,depart[i]-dt*.3);
        if(!S.living||reduced.matches||S.paused)depart[i]=fixed[i];else fixed[i]=depart[i];
        const a=depart[i],sign=i?-1:1;
        bird.position.copy(start).add(new V(sign*a*9,a*6+Math.sin(a*3.14)*2+.012*Math.sin(3*t),-a*4));
        bird.rotation.y=sign*(a>.01?(near||S.chain.length?1.96:-1.2):.86+.18*Math.cos(t*1.2));
        wings.forEach((wing,k)=>{const side=k?-1:1;wing.rotation.set(0,side*(a>.01?0:1.46),side*(a>.01?Math.sin(t*25)*.98:-.21),'ZYX')});
      });
    }
  };
}

/** فراشات حول البركة والأغصان، تنام ليلاً. */
export function createButterflies(ctx:SceneContext):SceneModule {
  const {state:S}=ctx,wildlife=habitat(ctx),oval=ovalMaker();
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
  return {
    after() {
      const t=S.lifeTime;
      butterflies.forEach(({bug,wings},i)=>{
        bug.visible=S.hour!==2;
        const a=t*(.51+i*.051)+i*2.42;
        bug.position.set(i<4?5.3+2.9*Math.cos(a):1.2+3.7*Math.sin(a),i<4?-.97+1.14*Math.sin(1.7*a)+.14*Math.cos(t*6+i):2.8+2*Math.sin(a),i<4?3.3+1.7*Math.sin(a):3.1+Math.cos(a));
        bug.rotation.set(.29*Math.sin(a*3),i<4?-a:a+1.57,.22*Math.sin(a*2));
        wings.forEach((w,k)=>w.rotation.z=(k?-1:1)*(.52+.73*Math.sin(t*29+i)));
      });
    }
  };
}
