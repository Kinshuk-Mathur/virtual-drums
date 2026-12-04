import {closestPad,sweptPad} from './geometry';
import type {Observation,Pad,Point} from './types';
export type StrikeState='IDLE'|'ARMED'|'APPROACHING'|'REBOUND';
export type Hit={pad:Pad;velocity:number};
type ImpactLine={padId:string;position:number};

/** Independent, observation-only stroke detector for one stick. */
export class StrikeDetector {
  state:StrikeState='IDLE';previous:Observation|null=null;time=0;peak=0;lastHit=-Infinity;
  direction:Point={x:0,y:1};minSpeed=.42;debounce=45;lastVelocity:Point={x:0,y:0};
  private line:ImpactLine|null=null;private requireRebound=false;private reboundPosition:number|null=null;
  /** A short occlusion retains only the learned line; new motion must rearm it. */
  reset(preserveLine=false){
    this.state='IDLE';this.previous=null;this.peak=0;this.reboundPosition=null;this.lastVelocity={x:0,y:0};
    if(!preserveLine)this.line=null;
    this.requireRebound=preserveLine&&!!this.line;
  }
  beginRebound(point:Point,now:number){this.state='REBOUND';this.peak=0;this.lastHit=now;this.reboundPosition=point.x*this.direction.x+point.y*this.direction.y;}
  setDirection(p:Point){const n=Math.hypot(p.x,p.y);if(n>.001){this.direction={x:p.x/n,y:p.y/n};this.line=null;}}
  update(p:Observation|null,now:number,pads:Pad[],quick=false):Hit|null {
    if(!p||p.confidence<.35){this.reset();return null;}
    if(!this.previous||now-this.time>180){
      this.previous=p;this.time=now;this.state=this.requireRebound?'REBOUND':'ARMED';this.requireRebound=false;return null;
    }
    const prev=this.previous,dt=Math.max(.008,(now-this.time)/1000);this.previous=p;this.time=now;
    const vx=(p.x-prev.x)/dt,vy=(p.y-prev.y)/dt;this.lastVelocity={x:vx,y:vy};
    const approach=vx*this.direction.x+vy*this.direction.y;
    if(this.state==='REBOUND'){
      const observedPosition=p.x*this.direction.x+p.y*this.direction.y;
      this.reboundPosition=this.reboundPosition===null?observedPosition:Math.max(this.reboundPosition,observedPosition);
      if(approach < -this.minSpeed*.25){
        // The last observed turnaround gives a pad-specific contact estimate. It
        // is updated only on real observations, never extrapolated track points.
        const pad=closestPad(pads,prev)||closestPad(pads,p);
        if(pad){const previousPosition=prev.x*this.direction.x+prev.y*this.direction.y;const position=Math.max(previousPosition,this.reboundPosition??previousPosition);
          this.line={padId:pad.id,position:this.line?.padId===pad.id?this.line.position*.7+position*.3:position};}
        this.state='ARMED';this.peak=0;this.reboundPosition=null;
      }
      return null;
    }
    if(approach>this.minSpeed){
      this.peak=Math.max(this.peak,approach);
      if(quick&&this.line&&now-this.lastHit>=this.debounce){
        const pad=closestPad(pads,p)||sweptPad(pads,prev,p);
        const before=prev.x*this.direction.x+prev.y*this.direction.y;
        const current=p.x*this.direction.x+p.y*this.direction.y;
        const threshold=this.line.position-.003;
        if(pad?.id===this.line.padId&&before<threshold&&current>=threshold){
          const velocity=Math.min(1,Math.max(.2,this.peak/3));this.beginRebound(p,now);
          return {pad,velocity};
        }
      }
      this.state='APPROACHING';return null;
    }
    if(this.state==='APPROACHING'&&approach<this.peak*.45){
      const pad=closestPad(pads,p)||sweptPad(pads,prev,p);const velocity=Math.min(1,Math.max(.2,this.peak/3));
      if(pad&&now-this.lastHit>=this.debounce){this.beginRebound(p,now);const previousPosition=prev.x*this.direction.x+prev.y*this.direction.y;this.reboundPosition=Math.max(this.reboundPosition??previousPosition,previousPosition);return {pad,velocity};}
      this.state='REBOUND';this.peak=0;
    }else if(this.state!=='APPROACHING')this.state='ARMED';
    return null;
  }
}
