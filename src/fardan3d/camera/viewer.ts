import type { SceneContext } from '../scenes/context';
import { GARDEN_TURN, Y, polar } from '../core/math';
import type { Tree } from '../tree/tree';

/** كاميرا الزائر خارج الرحلات: الدوران والتكبير وزوايا المعاينة (الشجرة، الجذع، الأغصان، الأوراق، الحديقة، البركة). */
export function createViewer(ctx:SceneContext,{spine,leafTip}:Tree) {
  const {stage,state:S,layout:{center,size}}=ctx,{camera}=stage,{target,eye}=S;
  let turn=.42,tilt=.13,zoom=1;
  const distance=()=>Math.max(size.y+6,(Math.max(size.x,size.z)+4)/camera.aspect)*1.38;
  return {
    place() {
      const detail=S.detail;
      ctx.uniforms.occlusion.value=0;
      target.copy(center);target.y+=.58;
      if(detail===1)target.set(0,-.25,0);
      if(detail===2)target.copy(spine.getPoint(.63));
      if(detail===3)target.copy(leafTip);target.y+=detail===3?.16:0;
      if(detail===4)target.set(8.2,.32,-3.3).applyAxisAngle(Y,GARDEN_TURN);
      if(detail===5)target.set(5.5,-.91,1.8).applyAxisAngle(Y,GARDEN_TURN);
      eye.copy(target).add(polar(turn,(detail?[0,10.5,10.2,3.15,Math.max(11,13.5/camera.aspect),Math.max(16.4,16/camera.aspect)][detail]:distance())*zoom,tilt));
    },
    reset(){turn=.42;zoom=1;tilt=.13},
    inspect(which:number){S.detail=which;turn=[.42,-.94,2.54,-.61,.42,.42][which];tilt=[.13,.17,-.16,.14,.065,.24][which]},
    rotate(dx:number,dy:number){if(S.chain.length)return;turn+=dx*.009;tilt=Math.max(-.7,Math.min(.8,tilt+dy*.007));stage.invalidate()},
    magnify(f:number){zoom=Math.max(.24,Math.min(2.2,zoom*f));stage.invalidate()}
  };
}
