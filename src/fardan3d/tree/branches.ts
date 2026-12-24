import * as T from 'three';
import { V, type Rng } from '../core/math';

/** يجمع كل الأغصان في مجسّم واحد (رسم واحد بدل آلاف). */
export function createBranches(rng:Rng) {
  const rnd=rng.next;
  const thickness:number[]=[],positions:number[]=[],uvs:number[]=[],indices:number[]=[];
  function branch(points:T.Vector3[],r:number,end:number,base=false){
    const seg=base?88:r>.38?34:r>.12?15:5;
    if(!base&&r>.075&&points.length<=5)points=new T.CatmullRomCurve3(points).getPoints(8);
    let side=new V(1,0,.18),v=0;
    const phase=rnd()*6;
    if(!base){const a=points[0],b=points[points.length-1];points=[a.clone().lerp(points[1],-.35),...points,b.clone().lerp(points[points.length-2],-.25)];}
    for(let i=0;i<points.length;i++){
      const p=points[i],t=i/(points.length-1);
      const axis=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize();
      const front=axis.clone().cross(side).normalize();side=front.clone().cross(axis).normalize();
      if(i)v+=p.distanceTo(points[i-1])/Math.max(1.65,5*r);
      const radius=(!base&&(i===0||i===points.length-1)?.01:1)*(r*(1-t)+end*t)*(1+(base? .37: .13)*Math.pow(1-t,5));
      for(let j=0;j<=seg;j++){
        const a=j/seg*Math.PI*2;
        const collar=base?1+.11*Math.sin(8*a+2*t)*Math.exp(-t*8):1+.23*Math.exp(-((t-.13)**2)/.01);
        const striation=base?.026*Math.cos(16*a-3*t+.7*Math.sin(t*19+a*4))+.016*Math.sin(29*a+t*6):0;
        const s=radius*(collar+striation)*(1+.085*Math.sin(a*5+phase+t*2)+.07*Math.sin(3*a-t)+.032*Math.cos(a*9+phase));
        const q=p.clone().addScaledVector(side,s*Math.cos(a)).addScaledVector(front,s*Math.sin(a));
        let n=positions.length/3;
        thickness.push(Math.min(1,radius*.78));
        positions.push(q.x,q.y,q.z);uvs.push(j/seg*(base?3:r>.48?2:1)+phase,v);
        if(i&&j)indices.push(n-seg-2,n-seg-1,n,n-seg-2,n,n-1);
      }
    }
  }
  function geometry() {
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();
    geo.setAttribute('radiusFactor',new T.Float32BufferAttribute(thickness,1));
    return geo;
  }
  return {branch,geometry};
}
