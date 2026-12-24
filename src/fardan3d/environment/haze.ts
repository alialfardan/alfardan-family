import * as T from 'three';
import type { SceneContext, SceneModule } from '../scenes/context';

/** ضباب خفيف خلف الشجرة في النهار. */
export function createHaze(ctx:SceneContext):SceneModule {
  const {garden,state:S,uniforms:{wind:windClock}}=ctx;
  const haze=new T.Mesh(new T.PlaneGeometry(44,7),new T.ShaderMaterial({uniforms:{time:windClock},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;uniform float time;void main(){
      float x=19.*v.x+.17*time;
      float y=v.y-.38-.042*sin(x)-.03*cos(2.*x);
      gl_FragColor=vec4(.83,.9,.8,.23*exp(-19.*y*y)*sin(v.x*3.14159)*(.8+.2*sin(x+v.y*14.)));}`}));
  haze.position.set(0,-1,-7);garden.add(haze);
  return {after(){haze.visible=S.hour===0}};
}
