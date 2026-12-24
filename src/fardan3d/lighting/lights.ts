import * as T from 'three';
import type { SceneContext, SceneModule } from '../scenes/context';

/** إضاءة المشهد: الشمس أو القمر، وضوء الحافة، والسماء، وفانوس الشعار. القيم بترتيب: نهار، غروب، ليل. */
export function createLights(ctx:SceneContext):SceneModule {
  const {world}=ctx.stage;
  const light=new T.DirectionalLight(0xffebc6,3.4);
  light.position.set(-23,26,12);
  light.target.position.set(0,7,0);world.add(light.target);
  light.castShadow=ctx.features.shadows;
  Object.assign(light.shadow.camera,{left:-19,right:19,top:19,bottom:-19,near:1,far:75});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.mapSize.set(1536,1536);light.shadow.bias=-.00024;light.shadow.normalBias=.035;
  const rim=new T.DirectionalLight(0xffedae,1.6);
  rim.position.set(5,8,-7);world.add(rim);
  const sky=new T.HemisphereLight(0xfffdea,0xaba78c,1.48);
  world.add(light,sky);
  const lantern=new T.PointLight(0xffb347,0,12);lantern.position.set(10,-.75,.45);ctx.garden.add(lantern);
  return {
    setHour(n) {
      light.color.setHex([0xffebc6,0xffa352,0x84afff][n]);light.intensity=[3.4,3.15,1.23][n];
      sky.intensity=[1.48,.92,.42][n];sky.color.setHex([0xfffdea,0xffd697,0x779fcc][n]);
      rim.color.setHex([0xffedae,0xff8737,0x7cceff][n]);rim.intensity=[1.6,2.7,1.85][n];
      lantern.intensity=[0,23,58][n];
    }
  };
}
