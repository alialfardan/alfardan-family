import * as T from 'three';
import type { SceneContext, SceneModule } from '../scenes/context';

/** شعار العائلة الرسمي (من ملف الموقع نفسه) على قاعدة حجرية. */
export function createCrest(ctx:SceneContext):SceneModule {
  const {garden,assets:{height:heightMap}}=ctx;
  const crestMap=ctx.stage.texture('/heritage/logo-family.webp');
  crestMap.wrapS=crestMap.wrapT=T.ClampToEdgeWrapping;
  const crest=new T.Group();
  crest.position.set(10.4,.76,-3.3);crest.rotation.y=-.15;garden.add(crest);
  const plaque=new T.MeshBasicMaterial({map:crestMap,alphaTest:.45});
  plaque.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`vec4 artwork=texture2D(map,vMapUv);
      diffuseColor.rgb*=mix(vec3(1.,.982,.923),artwork.rgb,artwork.a);
      diffuseColor.a=1.;`)};
  const bronze=new T.MeshStandardMaterial({color:0xc4903e,metalness:.48,roughness:.34,emissive:0x553002});
  const brass=new T.MeshStandardMaterial({color:0xffdf84,metalness:.25,roughness:.27,emissive:0x704204});
  const stone=new T.MeshStandardMaterial({color:0x39493b,roughness:.95,bumpMap:heightMap,bumpScale:.08});
  const core=new T.Mesh(new T.CylinderGeometry(2.77,2.77,.34,96),bronze);core.rotation.x=Math.PI/2;crest.add(core);
  const seal=new T.Mesh(new T.CircleGeometry(2.8,112),plaque);seal.position.z=.185;crest.add(seal);
  const frameGold=new T.Mesh(new T.TorusGeometry(2.77,.053,10,100),brass);frameGold.position.z=.16;crest.add(frameGold);
  for(const [y,r,h,trim] of [[-3.42,3.37,.6,0],[-3.07,3.13,.12,1],[-2.88,2.97,.28,0]]){
    const tier=new T.Mesh(new T.CylinderGeometry(r-.05,r,h,64),trim?bronze:stone);
    tier.position.y=y;tier.scale.z=.54;crest.add(tier);
  }
  return {setHour(n){plaque.color.setHex([0xffffff,0xffebc2,0xffefcd][n])}};
}
