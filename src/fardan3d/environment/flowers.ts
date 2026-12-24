import * as T from 'three';
import type { SceneContext } from '../scenes/context';
import { POND } from './pond';
import { swayWithBreeze } from './sway';

/** زهور على حافة البركة. */
export function createFlowers(ctx:SceneContext) {
  const {garden,dummy}=ctx,g=ctx.gardenRng.next,{cx,cz,rx,rz}=POND;
  const meadow=new T.Group();garden.add(meadow);
  const petals=new T.InstancedMesh(new T.SphereGeometry(1,7,5),new T.MeshLambertMaterial(),1440);
  const stalks=new T.InstancedMesh(new T.CylinderGeometry(.009,.016,1,5),new T.MeshLambertMaterial({color:0x73902a}),240);
  meadow.add(petals,stalks);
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
  swayWithBreeze(stalks.material,ctx.uniforms,'swayScale*=2.*(position.y+.5);');
  swayWithBreeze(petals.material,ctx.uniforms);
}
