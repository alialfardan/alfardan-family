import * as T from 'three';
import { V, Y } from '../core/math';
import type { SceneContext, SceneModule } from '../scenes/context';

/** أشعة الشمس (أو القمر ليلاً) داخل المشهد وتخضع لاختبار العمق: يظل الشجر أمام الضوء حاجباً له. */
export function createSunRays(ctx:SceneContext):SceneModule {
  const {stage:{world},state:S,uniforms:{wind:windClock}}=ctx,rnd=ctx.rng.next;
  const shafts=new T.Group();
  const sunAxis=new V(-.62,1,.27).normalize();
  const beamShape=new T.PlaneGeometry(1,1);
  const sunTint=new T.Color(0xffe8ac);
  function sunlight(x:number,y:number,z:number,r:number,len:number,opacity:number){
    const mat=new T.ShaderMaterial({
      uniforms:{time:windClock,amount:{value:opacity},seed:{value:rnd()*19},tint:{value:sunTint}},
      transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 localUv; varying float eyeDist;
        void main(){localUv=uv;vec4 p=modelViewMatrix*vec4(position,1.);eyeDist=-p.z;gl_Position=projectionMatrix*p;}`,
      fragmentShader:`uniform float time,amount,seed;uniform vec3 tint;varying vec2 localUv;varying float eyeDist;
        void main(){
          float y=localUv.y;
          float u=(localUv.x-.5)*(1.+y*.45);
          float fade=smoothstep(.0,.43,y)*(1.-smoothstep(.78,1.,y))*smoothstep(.6,3.,eyeDist);
          float w=exp(-u*u*24.)*(1.-smoothstep(.3,.49,abs(u)));
          float t=time*.47+seed;
          float s=.61+.21*sin(u*42.+sin(t)*.63+seed)+.12*sin(u*112.+t*.58)+.06*sin(u*207.+seed);
          gl_FragColor=vec4(tint,1.5*amount*w*fade*s*(.88+.12*sin(t)));
        }`
    });
    mat.forceSinglePass=true;
    const beam=new T.Mesh(beamShape,mat);
    beam.position.set(x,y,z);beam.scale.set(r,len,1);
    beam.quaternion.setFromUnitVectors(Y,sunAxis);
    beam.renderOrder=2;shafts.add(beam);
  }
  sunlight(-6,11,-5,10,42,.26);
  sunlight(1,13,-3,4.8,38,.28);
  sunlight(-3,10,4,6.5,36,.17);
  sunlight(-5.8,11,4,1.55,35,.21);
  sunlight(5.4,10,2,3.8,31,.16);
  sunlight(-.8,3,.8,2.4,17,.13);
  sunlight(-2.4,4,1.4,.68,18,.18);
  sunlight(.5,5,-2,1.2,20,.22);
  // توهج الشمس وتشتت الضوء في العدسة، بحسب اتجاه النظر.
  const sunlightView={value:new T.Vector2(.08,.96)},dazzle={value:1};
  const flareMat=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time:windClock,source:sunlightView,dazzle},
    vertexShader:`varying vec2 p; void main(){p=uv;gl_Position=vec4(position.xy*2.,0.,1.);}`,
    fragmentShader:`varying vec2 p;uniform vec2 source;uniform float time,dazzle;
    void main(){
      vec2 d=p-source;
      float r=length(d);
      float sun=.68*exp(-r*11.)+.23*exp(-r*3.6);
      float phase=.37*sin(time*.55);
      float a=atan(d.x,-d.y);
      float shafts=.09+.043*sin(a*22.+phase)+.055*sin(a*43.+phase*2.)+.023*sin(a*111.-phase);
      float sector=smoothstep(.02,.26,a)*(1.-smoothstep(.74,1.25,a));
      float energy=sun+sector*max(0.,shafts)*max(0.,1.-r*1.23);
      gl_FragColor=vec4(1.,.81,.46,dazzle*energy);
    }`
  });
  const flare=new T.Mesh(beamShape,flareMat);flare.frustumCulled=false;flare.renderOrder=3;shafts.add(flare);
  world.add(shafts);
  ctx.noReflect.push(shafts);
  return {
    before(){shafts.visible=S.sun},
    after() {
      const look=Math.atan2(S.eye.x-S.target.x,S.eye.z-S.target.z);
      sunlightView.value.set(.09+.2*Math.sin(.42-look),1.01+.03*Math.cos(look));
      dazzle.value=[1,1.28,0][S.hour]*(S.chain.length?.34:S.detail?.56:.87)*(.89+.11*Math.cos(look));
    },
    setHour(n){sunTint.setHex([0xffe8ac,0xff8f35,0x41709e][n])}
  };
}
