import * as T from 'three';
import { V, clamp, ease } from '../core/math';
import type { SceneContext } from '../scenes/context';
import { fadeNearLens } from './fadeNearLens';

/** أوراق الشجرة كلها نسخ متكررة من ورقة واحدة، تتمايل مع النسيم. */
export function createFoliage(ctx:SceneContext,instances:T.Matrix4[]) {
  const {assets:{atlas},uniforms:{wind:windClock,breeze:strength}}=ctx,rnd=ctx.rng.next;
  const blade=new T.PlaneGeometry(1,1,2,2);blade.translate(0,.5,0);
  const bp=blade.attributes.position;
  for(let i=0;i<bp.count;i++)bp.setZ(i,-.36*bp.getY(i)**2+.18*Math.abs(bp.getX(i))+.055*Math.sin(bp.getY(i)*3.14));
  blade.computeVertexNormals();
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
  fadeNearLens(leafMat,ctx.uniforms);
  return {foliage,blade,leafTip};
}
