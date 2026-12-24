import * as T from 'three';
import { FEATURES, type Features } from '../config/features';
import { createRoses } from '../tree/roses';
import { GARDEN_TURN, createRng, smooth } from '../core/math';
import { createStage } from '../core/stage';
import { createViewer } from '../camera/viewer';
import { createCrest } from '../environment/crest';
import { createFireflies } from '../environment/fireflies';
import { createFlowers } from '../environment/flowers';
import { createGrass, createGround } from '../environment/ground';
import { createHaze } from '../environment/haze';
import { createPlants } from '../environment/plants';
import { createPond } from '../environment/pond';
import { createBirds, createButterflies } from '../environment/wildlife';
import { createDust } from '../effects/dust';
import { createFallingLeaves } from '../effects/fallingLeaves';
import { createSunRays } from '../effects/sunRays';
import { createAncestorsJourney } from '../journeys/ancestors';
import { createMarkers } from '../journeys/markers';
import type { Trip } from '../journeys/routes';
import { createTour } from '../journeys/tour';
import { createLabels } from '../labels/labels';
import { createLights } from '../lighting/lights';
import type { Family } from '../lineage';
import { layout } from '../tree/layout';
import { createTree } from '../tree/tree';
import { createState, type SceneContext, type SceneEvents, type SceneModule } from './context';

/**
 * مشهد «حديقة العائلة»: يجمع الوحدات ولا يرسم شيئاً بنفسه.
 * لإضافة مؤثر: وحدة جديدة تعيد SceneModule، وعلَم في config/features.ts، وسطر use(...) هنا.
 */
export function createFamilyGarden(canvas:HTMLCanvasElement,people:Family,root:string,
  tags:Map<string,HTMLButtonElement>,events:SceneEvents,features:Features=FEATURES) {
  const stage=createStage(canvas,{fov:49,near:.055,far:240,shadows:features.shadows,adaptiveQuality:features.adaptiveQuality,onLost:events.lost});
  const {world,camera,reduced}=stage,S=createState();
  const garden=new T.Group();garden.rotation.y=GARDEN_TURN;world.add(garden);

  const modules:SceneModule[]=[];
  const use=<M extends SceneModule>(module:M)=>{modules.push(module);return module};
  const visit=(key:string)=>{if(S.visitKey!==key){S.visitKey=key;events.visit(key)}};
  const assets={
    bark:stage.texture('/fardan3d/bark.jpg'),normal:stage.texture('/fardan3d/norm.jpg',false),leaf:stage.texture('/fardan3d/leaf.webp'),
    atlas:stage.texture('/fardan3d/botany.webp'),height:stage.texture('/fardan3d/relief.jpg',false),soil:stage.texture('/fardan3d/ground.jpg')
  };
  let rock:ReturnType<SceneContext['assets']['rock']>|undefined;
  const ctx:SceneContext={
    stage,features,state:S,people,root,layout:layout(people,root),garden,
    // الترتيب أدناه جزء من التصميم: الوحدات تتشارك العشوائية الثابتة، فتغييره يغيّر مواضع العناصر
    rng:createRng(479),gardenRng:createRng(342),dummy:new T.Object3D(),
    assets:{...assets,rock:()=>rock??={geometry:new T.DodecahedronGeometry(1,0),material:new T.MeshStandardMaterial({roughness:1,map:assets.soil,bumpMap:assets.height,bumpScale:.17})}},
    uniforms:{wind:{value:0},breeze:{value:1},occlusion:{value:0},focusRange:{value:0}},
    opening:features.openingShot?5.6:0,
    noReflect:[],visit,
    clearRoute(){S.flowerId='';S.trip=null;tour.hide();visit('');S.lastKey=''}
  };

  use(createLights(ctx));
  const tree=createTree(ctx);
  const floral=createRoses(ctx,tree.spots);if(floral)use(floral.module);
  createGround(ctx);
  if(features.grass)createGrass(ctx);
  if(features.sunRays)use(createSunRays(ctx));
  if(features.fallingLeaves)use(createFallingLeaves(ctx,tree));
  if(features.dust)use(createDust(ctx));
  const markers=createMarkers(ctx);use(markers.module);
  if(features.crest)use(createCrest(ctx));
  if(features.plants)createPlants(ctx);
  const fireflies=features.fireflies?createFireflies(ctx):null;
  const ancestors=createAncestorsJourney(ctx,tree,markers,events);
  const tour=createTour(ctx,markers,events);
  const pond=features.pond?use(createPond(ctx)):null;
  if(features.flowers)createFlowers(ctx);
  if(features.haze)use(createHaze(ctx));
  if(features.birds)use(createBirds(ctx,tree.perches));
  if(features.butterflies)use(createButterflies(ctx));
  if(fireflies)use(fireflies.light());
  const viewer=createViewer(ctx,tree),labels=createLabels(ctx,tags);
  ctx.clearRoute();

  function handleMotion(){if(reduced.matches&&S.chain.length){S.paused=false;S.elapsed=S.duration}stage.invalidate()}
  reduced.addEventListener('change',handleMotion);

  stage.start({
    active:()=>(S.living||S.breeze||S.falling||S.sun)&&!reduced.matches&&!S.paused,
    idle:()=>S.paused||reduced.matches||S.done||!S.chain.length,
    interval:()=>S.chain.length&&!S.done?32:43,
    draw(dt,active,dirty) {
      const redrawLabels=dirty||(S.chain.length&&!S.done&&!S.paused);
      if(active)S.activeTime+=dt;
      ctx.uniforms.wind.value=S.activeTime;
      ctx.uniforms.breeze.value=S.breeze&&!reduced.matches?1:0;
      for(const m of modules)m.before?.(dt,active);
      if(!S.chain.length)viewer.place();
      else if(S.trip)tour.follow(dt,S.trip);
      else ancestors.fly(dt);
      camera.position.copy(S.eye);camera.lookAt(S.target);camera.updateMatrixWorld();
      if(S.living&&!S.paused&&!reduced.matches)S.lifeTime+=dt;
      for(const m of modules)m.after?.(dt);
      for(const m of modules)m.beforeRender?.();
      const last=S.chain[S.chain.length-1];
      const key=S.flowerId||(people.get(last)?.gender==='f'?last:'');
      const close=key&&floral?smooth((S.elapsed-S.duration+3.65)/1.45):0;
      if(floral&&(close>0||people.get(S.visitKey)?.gender==='f'))markers.marker.visible=markers.wing.visible=false;
      stage.renderer.render(world,camera);
      if(close>0)floral?.show(stage.renderer,stage.size.w,stage.size.h,.05*close+.95*S.bloom,S.breeze?S.activeTime:0,key);
      if(redrawLabels)labels(S.lastKey);
    }
  });

  function reset(){ctx.clearRoute();S.detail=0;S.chain=[];viewer.reset();S.paused=false;S.done=false;stage.invalidate()}
  return {
    // الرحلات
    travel(key:string,instant=false,flowerId='') {
      const rose=flowerId||(people.get(key)?.gender==='f'?key:'');
      if(rose)floral?.prepare(rose);
      ancestors.travel(key,instant,flowerId);
    },
    journey(plan:Trip,instant=false) {
      const last=plan.keys[plan.keys.length-1];
      if(people.get(last)?.gender==='f')floral?.prepare(last);
      tour.journey(plan,instant);
    },
    reset,
    skipOpening(){if(S.chain.length&&S.elapsed<ctx.opening){S.elapsed=ctx.opening;stage.invalidate()}},
    pause(v:boolean){S.paused=v;stage.invalidate()},
    speed(v:number){S.rate=v},
    // الإضاءة والمؤثرات
    daylight(n:number){S.hour=n;for(const m of modules)m.setHour?.(n);stage.invalidate()},
    effects(breeze:boolean,sun:boolean,falling:boolean){S.breeze=breeze;S.sun=sun;S.falling=falling;stage.invalidate()},
    animate(v:boolean){S.living=v;stage.invalidate()},
    splash(x:number,y:number){if(!reduced.matches&&!S.paused)pond?.splash(x,y)},
    // الكاميرا والأسماء
    inspect(which:number){reset();viewer.inspect(which)},
    rotate:viewer.rotate,magnify:viewer.magnify,
    hideNames(v:boolean){S.namesHidden=v;stage.invalidate()},
    refresh(){stage.invalidate()},
    pick(x:number,y:number) {
      const flower=floral?.pick(object=>stage.hit(x,y,object));
      if(flower)return flower;
      const hit=stage.hit(x,y,tree.foliage);
      return hit?.instanceId===undefined?undefined:tree.selectable[hit.instanceId];
    },
    dispose() {
      reduced.removeEventListener('change',handleMotion);
      for(const m of modules)m.dispose?.();
      stage.dispose();
    }
  };
}
export type FamilyGarden = ReturnType<typeof createFamilyGarden>;
