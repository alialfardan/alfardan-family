import * as T from 'three';

/**
 * المسرح: كل ما يحتاجه أي مشهد ثلاثي الأبعاد ولا علاقة له بمحتواه.
 * العارض والكاميرا والخامات، وحلقة الرسم الواحدة، والمقاس، والتوقف خارج الشاشة، وتدرّج الجودة، وتحرير الذاكرة.
 * أي قسم ثلاثي الأبعاد قادم يبدأ من createStage ولا يعيد كتابة شيء منها.
 */
export interface StageLoop {
  /** هل في المشهد حركة مستمرة الآن؟ */
  active():boolean;
  /** هل يمكن التوقف عن الرسم تماماً (بلا حركة ولا رحلة)؟ */
  idle():boolean;
  /** أقل زمن بين إطارين بالملّي ثانية */
  interval():number;
  draw(dt:number,active:boolean,dirty:boolean):void;
}

export interface StageOptions {
  fov:number; near:number; far:number;
  shadows:boolean; adaptiveQuality:boolean;
  onLost:()=>void;
}

export function createStage(canvas:HTMLCanvasElement,options:StageOptions) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'});
  // جودة تتدرّج على الأجهزة الضعيفة: تُخفَّض دقة العرض خطوة خطوة إن بطؤ الرسم، والتصميم كما هو
  const ratios=[Math.min(1.35,window.devicePixelRatio||1),1,.75];
  let quality=0,slowFrames=0;
  renderer.setPixelRatio(ratios[0]);
  renderer.shadowMap.enabled=options.shadows;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;

  const world=new T.Scene();
  const camera=new T.PerspectiveCamera(options.fov,1,options.near,options.far);
  const size={w:1,h:1};
  let dirty=true,inView=true,frame=0,previous=0;
  const invalidate=()=>{dirty=true};

  // الخامات: تُحمَّل من ملفات الموقع نفسه، وتُحرَّر كلها مع المسرح
  const textures:T.Texture[]=[];
  const loader=new T.TextureLoader();
  function texture(url:string,color=true) {
    const map=loader.load(url,()=>{dirty=true;renderer.shadowMap.needsUpdate=true});
    if(color)map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
    textures.push(map);return map;
  }
  /** لون من هوية الموقع (tokens.css) */
  const style=getComputedStyle(canvas);
  const token=(name:string)=>new T.Color(style.getPropertyValue('--hds-'+name).trim());

  function resize() {
    size.w=Math.max(1,canvas.clientWidth);size.h=Math.max(1,canvas.clientHeight);
    renderer.setSize(size.w,size.h,false);
    camera.aspect=size.w/size.h;camera.updateProjectionMatrix();dirty=true;
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);resize();
  const visibility=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;dirty=true});
  visibility.observe(canvas);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const lost=(e:Event)=>{e.preventDefault();cancelAnimationFrame(frame);options.onLost()};
  canvas.addEventListener('webglcontextlost',lost);

  // أقل من 14 إطاراً في الثانية لمدة متصلة: درجة أقل من الدقة (لا رجوع تلقائي حتى لا تتذبذب)
  function watchQuality(dt:number,active:boolean) {
    if(!options.adaptiveQuality)return;
    if(active&&dt>.07&&quality<ratios.length-1){if(++slowFrames>40){quality++;slowFrames=0;renderer.setPixelRatio(Math.min(ratios[0],ratios[quality]));resize()}}
    else if(slowFrames)slowFrames--;
  }

  function start(loop:StageLoop) {
    const tick=(now:number)=>{
      frame=requestAnimationFrame(tick);
      const active=loop.active();
      if(document.hidden||!inView){previous=now;return}
      if(!active&&loop.idle()&&!dirty){previous=now;return}
      if(now-previous<loop.interval()&&!dirty)return;
      const wasDirty=dirty;
      const dt=Math.min(.12,(now-previous)/1000);previous=now;dirty=false;
      loop.draw(dt,active,wasDirty);
      watchQuality(dt,active);
    };
    frame=requestAnimationFrame(tick);
  }

  const ray=new T.Raycaster();
  /** أول ما يصيبه الضغط على العنصر عند نقطة من اللوحة */
  function hit(x:number,y:number,object:T.Object3D) {
    ray.setFromCamera(new T.Vector2(x/size.w*2-1,1-y/size.h*2),camera);
    return ray.intersectObject(object,false)[0];
  }

  function dispose() {
    cancelAnimationFrame(frame);visibility.disconnect();observer.disconnect();
    canvas.removeEventListener('webglcontextlost',lost);
    world.traverse(el=>{
      const part=el as T.Mesh;
      part.geometry?.dispose();
      for(const material of [part.material,part.customDepthMaterial].flat())material?.dispose();
      if(el instanceof T.InstancedMesh)el.dispose();
      if(el instanceof T.DirectionalLight)el.shadow.dispose();
    });
    textures.forEach(map=>map.dispose());
    renderer.dispose();
    // عند مغادرة القسم (لا عند تحديث السجل على اللوحة نفسها) يُغلق سياق الرسوم فوراً لتعود ذاكرته
    setTimeout(()=>{if(!canvas.isConnected)renderer.forceContextLoss()});
  }
  return {canvas,renderer,world,camera,size,reduced,texture,token,invalidate,start,hit,dispose};
}
export type Stage = ReturnType<typeof createStage>;
