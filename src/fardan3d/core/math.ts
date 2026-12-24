import * as T from 'three';

export const V = T.Vector3;
export const Y = new V(0,1,0);
/** زاوية ميل الحديقة حول الشجرة: كل ما في الحديقة يُحسب بها */
export const GARDEN_TURN = .42;

export const clamp = (n:number) => Math.max(0,Math.min(1,n));
export const ease = (v:number) => v*v*(3-2*v);
export const smooth = (x:number) => {x=clamp(x);return x*x*x*(x*(6*x-15)+10)};
export const wrap = (a:number) => Math.atan2(Math.sin(a),Math.cos(a));
/** إزاحة حول نقطة: زاوية أفقية، ونصف قطر، وميل رأسي */
export const polar = (a:number,r:number,t:number) => new V(Math.sin(a)*r,t*r,Math.cos(a)*r);

/** عشوائية ثابتة البذرة: المشهد نفسه في كل مرة. لكل قسم جديد بذرته حتى لا يغيّر ترتيب غيره. */
export function createRng(seed:number) {
  const next=()=>(seed=seed*16807%2147483647)/2147483647;
  return {next,signed:()=>next()*2-1};
}
export type Rng = ReturnType<typeof createRng>;
