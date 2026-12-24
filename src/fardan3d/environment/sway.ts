import type * as T from 'three';

/** تمايل النباتات مع النسيم. scale: مقدار التمايل لكل نوع (سطر GLSL). */
export function swayWithBreeze(mat:T.Material,{wind,breeze}:{wind:{value:number};breeze:{value:number}},scale='') {
  mat.onBeforeCompile=s=>{
  s.uniforms.breath=wind;s.uniforms.sway=breeze;
  s.vertexShader='uniform float breath,sway;\n'+s.vertexShader.replace('#include <project_vertex>',`
  #ifdef USE_INSTANCING
    vec3 site=instanceMatrix[3].xyz;
    float swayScale=clamp(site.y+2.97,0.,1.);
    ${scale}
  #else
    vec3 site=position;float swayScale=max(0.,position.y+2.97);
  #endif
  vec4 mvPosition=vec4(transformed,1.);
  #ifdef USE_INSTANCING
    mvPosition=instanceMatrix*mvPosition;
  #endif
  mvPosition.x+=sway*swayScale*(.13*sin(breath*1.65+site.z*.81+site.x*.72)+.058*sin(breath*3.2+site.x));
  mvPosition=modelViewMatrix*mvPosition;
  gl_Position=projectionMatrix*mvPosition;`);
};
  mat.customProgramCacheKey=()=>mat.uuid;
}
