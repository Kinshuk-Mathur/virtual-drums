import type { Pad, Point } from './types';
export const UNIT: Point[] = [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
/** Solve the eight homography coefficients with partial-pivot Gaussian elimination. */
export function homography(from: Point[], to: Point[]): number[] | null {
  if(from.length !== 4 || to.length !== 4) return null;
  const a: number[][] = [];
  for(let i=0;i<4;i++) { const {x,y}=from[i], u=to[i].x, v=to[i].y; a.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v]); }
  for(let i=0;i<8;i++){ let pivot=i; for(let j=i+1;j<8;j++) if(Math.abs(a[j][i])>Math.abs(a[pivot][i])) pivot=j; if(Math.abs(a[pivot][i])<1e-9) return null; [a[i],a[pivot]]=[a[pivot],a[i]]; const divisor=a[i][i]; for(let k=i;k<9;k++) a[i][k]/=divisor; for(let j=0;j<8;j++) if(j!==i){const f=a[j][i];for(let k=i;k<9;k++) a[j][k]-=f*a[i][k];} }
  return [...a.map(row=>row[8]),1];
}
export function project(h:number[], p:Point): Point {const d=h[6]*p.x+h[7]*p.y+h[8]; return {x:(h[0]*p.x+h[1]*p.y+h[2])/d,y:(h[3]*p.x+h[4]*p.y+h[5])/d};}
export function validQuad(p:Point[]): boolean { if(p.length!==4) return false; let sign=0, area=0; for(let i=0;i<4;i++){const a=p[i],b=p[(i+1)%4],c=p[(i+2)%4]; const z=(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x); if(Math.abs(z)<.003 || (sign && Math.sign(z)!==sign))return false; sign=Math.sign(z); area+=a.x*b.y-b.x*a.y;} return Math.abs(area)>.04 && !!homography(p,UNIT); }
export function padDistance(p:Pad, q:Point):number {const c=Math.cos(p.rotation),s=Math.sin(p.rotation),dx=q.x-p.x,dy=q.y-p.y; return Math.hypot((dx*c+dy*s)/p.rx,(-dx*s+dy*c)/p.ry);}
export function closestPad(pads:Pad[],point:Point):Pad|undefined {
  let best:Pad|undefined,bestDistance=1;
  for(const pad of pads){const distance=padDistance(pad,point);if(distance<=1&&(!best||distance<bestDistance)){bestDistance=distance;best=pad;}}
  return best;
}
/** Find the nearest point of a segment in each pad's normalized ellipse space.
 * Unlike fixed stepping, this cannot skip a small pad during a fast movement. */
export function sweptPad(pads:Pad[],a:Point,b:Point):Pad|undefined {
  let best:Pad|undefined,bestDistance=1;
  for(const pad of pads){
    if(pad.rx<=0||pad.ry<=0)continue;
    const c=Math.cos(pad.rotation),s=Math.sin(pad.rotation);
    const ax=((a.x-pad.x)*c+(a.y-pad.y)*s)/pad.rx,ay=(-(a.x-pad.x)*s+(a.y-pad.y)*c)/pad.ry;
    const bx=((b.x-pad.x)*c+(b.y-pad.y)*s)/pad.rx,by=(-(b.x-pad.x)*s+(b.y-pad.y)*c)/pad.ry;
    const dx=bx-ax,dy=by-ay,den=dx*dx+dy*dy,t=den?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/den)):0;
    const distance=Math.hypot(ax+t*dx,ay+t*dy);
    if(distance<=1&&(!best||distance<bestDistance)){bestDistance=distance;best=pad;}
  }
  return best;
}
/** Project pad centres onto the image, then form circular screen-space hit areas.
 * Camera perspective still determines each centre and approximate size, while the
 * displayed circles and collision regions remain exactly the same shape. */
export function circularScreenPads(pads:Pad[], transform:number[], width:number, height:number):Pad[] {
  return pads.map(pad=>{
    const center=project(transform,pad);
    const xEdge=project(transform,{x:pad.x+pad.rx,y:pad.y});
    const yEdge=project(transform,{x:pad.x,y:pad.y+pad.ry});
    const xRadius=Math.hypot((xEdge.x-center.x)*width,(xEdge.y-center.y)*height);
    const yRadius=Math.hypot((yEdge.x-center.x)*width,(yEdge.y-center.y)*height);
    const estimatedRadius=(xRadius+yRadius)/2;
    const radius=Number.isFinite(estimatedRadius)?Math.min(estimatedRadius,Math.max(width,height)):0;
    return {...pad,x:center.x,y:center.y,rx:radius/width,ry:radius/height,rotation:0};
  });
}
