import * as T from 'three';
import type { SceneContext } from '../scenes/context';
import { swayWithBreeze } from './sway';

export function createGround(ctx:SceneContext) {
  const {stage:{world},assets:{soil}}=ctx;
  soil.repeat.set(4,4);
  const floor=new T.Mesh(new T.CircleGeometry(20,72),new T.MeshLambertMaterial({map:soil,color:0x838c7c,transparent:true}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-2.96;floor.receiveShadow=true;
  floor.material.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nfloat r=length(vMapUv/4.-.5); diffuseColor.rgb*=.24+.67*smoothstep(.035,.15,r);diffuseColor.a*=1.-smoothstep(.09,.49,r);')};world.add(floor);
  ctx.noReflect.push(floor);
}

export function createGrass(ctx:SceneContext) {
  const {stage:{world}}=ctx,rnd=ctx.rng.next,rv=ctx.rng.signed;
  const grassPoints:number[]=[],grassColors:number[]=[];
  for(let i=0;i<1500;i++){
    const a=rnd()*Math.PI*2,r=1.75+Math.pow(rnd(),1.6)*9;
    const x=r*Math.cos(a),z=r*Math.sin(a);
    if(Math.sin(x*1.6)+Math.sin(z*.85)<-.52)continue;
    const sz=.13+.26*rnd();
    for(let k=0;k<6;k++){
      const px=x+.27*rv(),pz=z+.27*rv(),h=sz*(.45+rnd()),v=.026;
      grassPoints.push(px-v,-2.97,pz-v,px+v,-2.97,pz+v,px+rv()*h,-2.93+h,pz+rv()*h);
      grassColors.push(.04,.06,.012,.05,.06,.014,.16+rnd()*.15,.25+rnd()*.14,.04);
    }
  }
  const grassGeo=new T.BufferGeometry();
  grassGeo.setAttribute('position',new T.Float32BufferAttribute(grassPoints,3));grassGeo.setAttribute('color',new T.Float32BufferAttribute(grassColors,3));grassGeo.computeVertexNormals();
  const grass=new T.Mesh(grassGeo,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  grass.receiveShadow=true;world.add(grass);
  swayWithBreeze(grass.material,ctx.uniforms);
  ctx.noReflect.push(grass);
}
