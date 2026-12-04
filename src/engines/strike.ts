import { closestPad, sweptPad } from './geometry';
import type { Observation, Pad, Point } from './types';
export type StrikeState = 'IDLE' | 'ARMED' | 'APPROACHING' | 'REBOUND';
export type Hit = {pad:Pad;velocity:number};
/** Detect a decelerating approach and require a rebound before rearming. Input positions are observed, never predictions. */
export class StrikeDetector {
  state:StrikeState='IDLE'; previous:Observation|null=null; time=0; peak=0; lastHit=0; direction:Point={x:0,y:1}; minSpeed=.42; debounce=55; lastVelocity:Point={x:0,y:0};
  reset(){this.state='IDLE';this.previous=null;this.peak=0;this.lastVelocity={x:0,y:0};}
  setDirection(p:Point){const n=Math.hypot(p.x,p.y);if(n>.001)this.direction={x:p.x/n,y:p.y/n};}
  update(p:Observation|null, now:number, pads:Pad[]):Hit|null {
    if(!p || p.confidence<.35){this.reset();return null;}
    if(!this.previous || now-this.time>180){this.previous=p;this.time=now;this.state='ARMED';return null;}
    const prev=this.previous, dt=Math.max(.008,(now-this.time)/1000); this.previous=p;this.time=now;
    const vx=(p.x-prev.x)/dt,vy=(p.y-prev.y)/dt;this.lastVelocity={x:vx,y:vy}; const approach=vx*this.direction.x+vy*this.direction.y;
    if(this.state==='REBOUND'){if(approach < -this.minSpeed*.25){this.state='ARMED';this.peak=0;} return null;}
    if(approach>this.minSpeed){this.state='APPROACHING';this.peak=Math.max(this.peak,approach);return null;}
    if(this.state==='APPROACHING'){
      if(approach<this.peak*.45){const pad=closestPad(pads,p) || sweptPad(pads,prev,p); const velocity=Math.min(1,Math.max(.2,this.peak/3));this.state='REBOUND';this.peak=0;if(pad && now-this.lastHit>this.debounce){this.lastHit=now;return {pad,velocity};}}
    } else this.state='ARMED';
    return null;
  }
}
