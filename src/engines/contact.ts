import {closestPad,padDistance,sweptPad} from './geometry';
import {StrikeDetector} from './strike';
import type {Hit,StrikeState} from './strike';
import type {Observation,Pad,Point} from './types';
export type HitMode='touch'|'impact';

/** Entry is based only on two observed positions. After entry, the impact detector
 * waits for rebound before allowing another hit while remaining on the same pad. */
export class ContactDetector {
  private impact=new StrikeDetector();private previous:Observation|null=null;private time=0;
  private latchedPad:string|null=null;private lastHit=-Infinity;private missingSince:number|null=null;
  get state():StrikeState{return this.impact.state;}
  get lastVelocity():Point{return this.impact.lastVelocity;}
  set minSpeed(value:number){this.impact.minSpeed=value;}
  setDirection(p:Point){this.impact.setDirection(p);}
  reset(){this.impact.reset();this.previous=null;this.latchedPad=null;this.time=0;this.missingSince=null;this.lastHit=-Infinity;}
  update(point:Observation|null,now:number,pads:Pad[],mode:HitMode):Hit|null {
    if(!point||point.confidence<.35){
      if(this.missingSince===null){this.missingSince=now;this.impact.reset(true);this.previous=null;this.latchedPad=null;this.time=0;}
      else if(now-this.missingSince>180)this.impact.reset();
      return null;
    }
    if(this.missingSince!==null&&now-this.missingSince>180)this.impact.reset();
    this.missingSince=null;
    const previous=this.previous,elapsed=now-this.time;
    this.previous=point;this.time=now;
    const impact=this.impact.update(point,now,pads,mode==='touch');
    if(!previous||elapsed<=0||elapsed>180){this.latchedPad=closestPad(pads,point)?.id||null;return null;}
    if(mode==='impact')return impact;
    const latched=pads.find(p=>p.id===this.latchedPad);
    if(latched&&padDistance(latched,point)>1.08)this.latchedPad=null;
    const inside=closestPad(pads,point);
    const crossing=!inside&&!closestPad(pads,previous)?sweptPad(pads,previous,point):undefined;
    const candidate=inside||crossing;
    const speed=Math.hypot(point.x-previous.x,point.y-previous.y)/(elapsed/1000);
    const entered=candidate&&candidate.id!==this.latchedPad&&padDistance(candidate,previous)>1&&speed>.08;
    if(entered&&now-this.lastHit>=45){
      this.latchedPad=candidate.id;this.lastHit=now;
      // A subsequent hit on this pad must be preceded by a rebound.
      this.impact.beginRebound(point,now);
      return {pad:candidate,velocity:Math.min(1,Math.max(.25,speed/2.4))};
    }
    if(impact&&now-this.lastHit>=45){this.lastHit=now;return impact;}
    return null;
  }
}
