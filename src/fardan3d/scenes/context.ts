import * as T from 'three';
import type { Features } from '../config/features';
import type { Rng } from '../core/math';
import { V } from '../core/math';
import type { Stage } from '../core/stage';
import type { Trip } from '../journeys/routes';
import type { TreeLayout } from '../tree/layout';
import type { Family } from '../lineage';

/** حالة المشهد المشتركة: تقرؤها الوحدات، ويغيّرها المشهد والرحلات فقط. */
export function createState() {
  return {
    hour:0, // 0 نهار · 1 غروب · 2 ليل
    detail:0, // زاوية المعاينة المختارة (0 = الشجرة كاملة)
    namesHidden:false,
    // مفاتيح الزائر للمؤثرات (غير Feature Flags: هذه أزرار في الواجهة)
    breeze:true, sun:true, falling:true, living:true,
    activeTime:0, lifeTime:0,
    // الرحلة الجارية
    flowerId:'', chain:[] as string[], trip:null as Trip|null,
    elapsed:0, duration:1, rate:1, paused:false, done:false, lastKey:'', visitKey:'',
    bloom:0, routeElapsed:0, approach:2.35, stops:[] as number[],
    target:new V(), eye:new V()
  };
}
export type SceneState = ReturnType<typeof createState>;

export interface SceneEvents {
  visit:(key:string)=>void;
  step:(key:string,finished:boolean)=>void;
  lost:()=>void;
}

/** ما تستلمه كل وحدة: المسرح والسجل والحالة. لا وحدة تستورد وحدة أخرى إلا عبر ما يُمرَّر لها. */
export interface SceneContext {
  stage:Stage; features:Features; state:SceneState;
  people:Family; root:string; layout:TreeLayout;
  garden:T.Group;
  rng:Rng; gardenRng:Rng;
  /** كائن مساعد مشترك لحساب مواضع النسخ المتكررة */
  dummy:T.Object3D;
  assets:{bark:T.Texture;normal:T.Texture;leaf:T.Texture;atlas:T.Texture;height:T.Texture;soil:T.Texture;rock:()=>{geometry:T.BufferGeometry;material:T.MeshStandardMaterial}};
  uniforms:{wind:{value:number};breeze:{value:number};occlusion:{value:number};focusRange:{value:number}};
  /** مدة المقدمة السينمائية بالثواني (0 إن أُوقفت) */
  opening:number;
  /** عناصر لا تظهر في انعكاس الماء */
  noReflect:T.Object3D[];
  visit:(key:string)=>void;
  clearRoute:()=>void;
}

/** واجهة كل وحدة. كل الدوال اختيارية، والمشهد يستدعيها بهذا الترتيب في كل إطار. */
export interface SceneModule {
  /** قبل تحديد موضع الكاميرا */
  before?(dt:number,active:boolean):void;
  /** بعد تحديد موضع الكاميرا */
  after?(dt:number):void;
  /** قبل الرسم مباشرة، بعد كل الوحدات (مثل انعكاس الماء) */
  beforeRender?():void;
  /** تغيّر وقت اليوم */
  setHour?(hour:number):void;
  /** ما لا يصل إليه التحرير العام للمشهد */
  dispose?():void;
}
