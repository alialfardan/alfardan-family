import * as T from 'three';
import type { SceneContext } from '../scenes/context';
import { swayWithBreeze } from './sway';

/** الصخور والنباتات الأرضية حول الشجرة والشعار. */
export function createPlants(ctx:SceneContext) {
  const {garden,dummy,assets:{leaf}}=ctx,g=ctx.gardenRng.next,rock=ctx.assets.rock();
  const rocks=new T.InstancedMesh(rock.geometry,rock.material,210);
  const gardenBlade=new T.PlaneGeometry(1,1,4,8);
  gardenBlade.translate(0,.5,0);
  const gardenPos=gardenBlade.attributes.position;
  for(let j=0;j<gardenPos.count;j++){
    const x=gardenPos.getX(j),y=gardenPos.getY(j);
    gardenPos.setZ(j,-.59*y*y+.26*Math.abs(x));gardenPos.setY(j,y-.34*y**3)
  }
  gardenBlade.computeVertexNormals();
  const ferns=new T.InstancedMesh(gardenBlade,new T.MeshLambertMaterial({map:leaf,alphaTest:.47,side:T.DoubleSide}),3100);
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
  swayWithBreeze(ferns.material,ctx.uniforms,'swayScale=.14*position.y;');
}
