import type * as T from 'three';

/** تدرج تغطية الأغصان والأوراق القريبة من العدسة حتى يبقى موضع الاسم ظاهراً. */
export function fadeNearLens(mat:T.Material,{occlusion,focusRange}:{occlusion:{value:number};focusRange:{value:number}}) {
  const original=mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile=(shader,renderer)=>{
    original(shader,renderer);
    shader.uniforms.routeBlend=occlusion;
    shader.uniforms.routeDistance=focusRange;
    shader.fragmentShader='uniform float routeBlend,routeDistance;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      if(routeBlend>0.001){
        float z=1./gl_FragCoord.w;
        float nearLens=1.-smoothstep(.36,1.24,z);
        float screenR=length(vViewPosition.xy)/max(.01,z);
        float isNear=1.-smoothstep(routeDistance*.45,routeDistance*.77,z);
        float block=max(nearLens,isNear*(1.-smoothstep(.095,.45,screenR)));
        if(block>.0 && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<routeBlend*block)discard;
      }`);
  };
}
