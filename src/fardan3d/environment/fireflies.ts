import * as T from 'three';
import type { SceneContext, SceneModule } from '../scenes/context';

/** يراعات الغروب والليل. تُبنى أجسامها مع النباتات، ثم توهجها (light) في آخر المشهد. */
export function createFireflies(ctx:SceneContext) {
  const {garden,dummy,state:S,stage:{camera}}=ctx,g=ctx.gardenRng.next;
  const glimmer=new T.MeshBasicMaterial({color:0xffe898});
  const bulbs=new T.InstancedMesh(new T.SphereGeometry(1,8,6),glimmer,88);
  garden.add(bulbs);
  for(let k=0;k<88;k++){
    dummy.position.set(g()*31-15,-2.68+g()**2*1.32,-7+g()*9);
    dummy.scale.setScalar(.023+g()*.051);dummy.updateMatrix();bulbs.setMatrixAt(k,dummy.matrix)
  }
  bulbs.visible=false;
  ctx.noReflect.push(bulbs);
  function light():SceneModule {
    const sparks=Array.from({length:88},()=>[g()*25-9,g()*3.5-2.58,g()*13-5,g()*7]);
    const glow=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;void main(){float f=exp(-22.*dot(v,v));gl_FragColor=vec4(1.,.82,.19,.42*f);}`}),88);
    glow.frustumCulled=false;garden.add(glow);
    glow.visible=false;ctx.noReflect.push(glow);
    const inverseGarden=garden.quaternion.clone().invert();
    return {
      setHour(n){bulbs.visible=glow.visible=n>0},
      after() {
        if(!bulbs.visible)return;
        const t=S.lifeTime;
        sparks.forEach(([x,y,z,a],i)=>{
          dummy.position.set(x+.56*Math.cos(t*.83+a),y+.34*Math.sin(a+t),z+.45*Math.cos(t*.61+a));
          dummy.quaternion.copy(inverseGarden).multiply(camera.quaternion);
          const s=.012+.038*(.5+.5*Math.sin(t*2.6+3*a))**3;
          dummy.scale.setScalar(s);dummy.updateMatrix();bulbs.setMatrixAt(i,dummy.matrix);
          dummy.scale.setScalar(s*19);dummy.updateMatrix();glow.setMatrixAt(i,dummy.matrix);
        });
        bulbs.instanceMatrix.needsUpdate=glow.instanceMatrix.needsUpdate=true;
      }
    };
  }
  return {light};
}
