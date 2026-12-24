import * as T from 'three';
import type { SceneContext, SceneModule } from '../scenes/context';

/** ورقة الدليل الذهبية وهالتها والخط الذهبي خلفها، وتفتّح الورقة عند الوصول. */
export function createMarkers(ctx:SceneContext) {
  const {stage,state:S,assets:{leaf}}=ctx,{world,camera}=stage;
  const glowMat=new T.MeshBasicMaterial({map:leaf,color:0xffffff,alphaTest:.3,side:T.DoubleSide,depthTest:false,depthWrite:false,transparent:true});
  const marker=new T.Mesh(new T.PlaneGeometry(1,1,20,20),glowMat);
  marker.renderOrder=5;
  const wing=marker.clone();world.add(wing);
  const bladePos=marker.geometry.attributes.position;
  for(let n=0;n<bladePos.count;n++){
    const x=bladePos.getX(n), y=bladePos.getY(n);
    bladePos.setZ(n,.16*Math.abs(x)-.23*y*y);
  }
  const halo=new T.Mesh(new T.RingGeometry(.985,1,64),new T.MeshBasicMaterial({color:stage.token('gold'),transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide}));
  halo.renderOrder=6;
  world.add(marker,halo);
  const trail=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:stage.token('icon-on-emerald'),depthTest:false,transparent:true}));
  trail.renderOrder=4;
  world.add(trail);
  ctx.noReflect.push(marker,trail,halo,wing);
  const module:SceneModule={
    before(){wing.visible=false;marker.visible=halo.visible=trail.visible=S.chain.length>0},
    after() {
      const bloom=S.bloom;
      halo.quaternion.copy(camera.quaternion);marker.quaternion.copy(camera.quaternion);marker.rotateZ(-.48-.48*bloom);marker.rotateY(.36*bloom);
      wing.quaternion.copy(camera.quaternion);wing.rotateZ(-.48+1.44*bloom);wing.rotateY(-.36*bloom);
    }
  };
  return {module,marker,wing,halo,trail,glowMat};
}
export type Markers = ReturnType<typeof createMarkers>;
