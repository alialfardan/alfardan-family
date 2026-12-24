import * as T from 'three';
import type { SceneContext, SceneModule } from '../scenes/context';

/** موضع البركة ومقاسها في الحديقة (تتوزع حولها الصخور والزهور). */
export const POND={cx:6.8,cz:5.1,rx:6.35,rz:4.1};

/** البركة: انعكاس حقيقي من كاميرا ثانية، ولا يُعاد رسمه إلا عند تغيّر الزاوية أو الإضاءة. */
export function createPond(ctx:SceneContext):SceneModule&{splash:(x:number,y:number)=>void} {
  const {garden,dummy,state:S,stage}=ctx,{camera,renderer,world}=stage,{target,eye}=S;
  const g=ctx.gardenRng.next,windClock=ctx.uniforms.wind;
  const waterY=-2.79,{cx,cz,rx,rz}=POND;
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
  ctx.noReflect.push(pool);
  const rock=ctx.assets.rock(),shore=new T.InstancedMesh(rock.geometry,rock.material,122);
  garden.add(shore);
  for(let j=0;j<122;j++){
    const a=j*.0515,x=cx+Math.cos(a)*(rx+g()*.37),z=cz+Math.sin(a)*(rz+g()*.34);
    dummy.position.set(x,-2.91,z);dummy.scale.set(.17+g()*.29,.16+g()*.19,.23+g()*.28);
    dummy.rotation.set(g()*.27,a+g(),g()*.23);dummy.updateMatrix();shore.setMatrixAt(j,dummy.matrix);
    shore.setColorAt(j,new T.Color(0xb7b4a1).multiplyScalar(.65+g()*.85));
  }
  let mirrorKey='';
  function reflect() {
    pool.visible=eye.y>waterY+.1;
    if(!pool.visible)return;
    waterMat.uniforms.shade.value.setHex([0x487e7b,0x966450,0x163349][S.hour]);
    const key=[eye.x,eye.y,eye.z,target.x,target.y,target.z,camera.aspect,S.hour].join();
    if(key===mirrorKey||S.chain.length&&S.elapsed>ctx.opening&&mirrorKey)return;
    mirrorKey=key;
    reflection.copy(camera);reflection.position.y=2*waterY-eye.y;
    reflection.up.set(0,-1,0);reflection.lookAt(target.x,2*waterY-target.y,target.z);
    reflection.updateMatrixWorld();waterMat.uniforms.mirrorVP.value.multiplyMatrices(reflection.projectionMatrix,reflection.matrixWorldInverse);
    const skip=ctx.noReflect;
    const was=skip.map(o=>o.visible);skip.forEach(o=>o.visible=false);
    renderer.setRenderTarget(mirrorRT);renderer.render(world,reflection);renderer.setRenderTarget(null);
    skip.forEach((o,i)=>o.visible=was[i]);
  }
  return {
    beforeRender:reflect,
    splash(x,y) {
      const hit=stage.hit(x,y,pool);if(!hit)return;
      const pt=pool.worldToLocal(hit.point);ripple.set(pt.x*rx,pt.y*rz,S.activeTime);stage.invalidate();
    },
    dispose(){mirrorRT.dispose()}
  };
}
