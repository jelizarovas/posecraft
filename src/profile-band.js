import {wrapAngle} from './index.js';
/** Half-width of the edge-on profile band around ±90 degrees of root yaw: a spatial rig shown there is a sliver. */
export const PROFILE=22;
/** A facing space in which the profile band is compressed to ±`w` degrees. `show` maps facing to the yaw put
 * on screen and `face` inverts it: a linear turn in facing degrees stays linear outside the band and sweeps
 * the band on an eased curve (a cubic matched to the outer slope), so a turn crosses profile quickly without
 * a cut. Both are odd and wrap at 180. */
export function compressBand(w){const k=(90-PROFILE)/(90-w),a=(3-k*w/PROFILE)/2,b=1-a,h=v=>(a+b*v*v)*v;
 return {w,k,
  show(y){const t=wrapAngle(y),m=Math.abs(t);return Math.sign(t)*(m<=90-w?m*k:m>=90+w?180-(180-m)*k:90+PROFILE*h((m-90)/w));},
  // Bisection keeps the inverse deterministic; it runs only when an authored or activity yaw is handed over.
  face(y){const t=wrapAngle(y),m=Math.abs(t);let u;if(m<=90-PROFILE)u=m/k;else if(m>=90+PROFILE)u=180-(180-m)/k;else{let lo=-1,hi=1;for(let i=0;i<40;i++){const c=(lo+hi)/2;if(h(c)<(m-90)/PROFILE)lo=c;else hi=c;}u=90+w*(lo+hi)/2;}return Math.sign(t)*u;}};}
/** The band for a walker turning at `turn` degrees per second: crossing it takes about `sweep` seconds. */
export const profileBand=(turn,sweep=.08)=>compressBand(Math.min(20,180*turn*sweep/(272+2*turn*sweep)));
/** Activity transitions blend root yaw in this space, so a transition never lingers edge-on. */
export const transitionBand=compressBand(12);
