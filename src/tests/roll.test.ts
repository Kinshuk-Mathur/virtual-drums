import {describe,it,expect} from 'vitest';
import {ContactDetector} from '../engines/contact';
import {MultiColourTracker} from '../engines/vision';
import {cloneDefaults} from '../engines/types';
import type {Observation} from '../engines/types';
const pad=cloneDefaults().find(p=>p.instrument==='Snare')!;
const observed=(x:number,y:number):Observation=>({x,y,size:30,confidence:.9});
function simulateRoll(fps:number,rate:number,phase:number,amplitude=.035,dropFrame=-1){
 const detector=new ContactDetector(),hits:number[]=[],expected:number[]=[];const seconds=4,step=1000/fps;
 for(let n=0;n<rate*seconds+2;n++){const t=(n-phase)/rate;if(t>=1&&t<=seconds-.1)expected.push(t*1000);}
 for(let frame=0;frame<=Math.round(fps*seconds);frame++){
  const ms=frame*step,t=ms/1000;
  const jitter=.00035*Math.sin(frame*2.1),y=pad.y-amplitude+amplitude*Math.cos(2*Math.PI*(rate*t+phase))+jitter;
  if(detector.update(frame===dropFrame?null:observed(pad.x,y),ms,[pad],'touch'))hits.push(ms);
 }
 const candidates=hits.filter(t=>t>=1000&&t<=(seconds-.1)*1000),unused=new Set(candidates),errors:number[]=[];
 for(const time of expected){let selected:number|undefined;for(const hit of unused)if(Math.abs(hit-time)<=step*1.05&&(selected===undefined||Math.abs(hit-time)<Math.abs(selected-time)))selected=hit;
  if(selected!==undefined){unused.delete(selected);errors.push(selected-time);}}
 return {hits,candidates,expected,errors,extra:unused.size};
}
describe('continuous drum rolls',()=>{
 for(const fps of [30,60])for(const rate of [4,6])for(const phase of [0,.23,.61])it(`${rate} hits/s at ${fps} FPS, phase ${phase}`,()=>{
   const result=simulateRoll(fps,rate,phase);const frame=1000/fps;
   expect(result.errors.length).toBeGreaterThanOrEqual(result.expected.length-1);
   expect(result.extra).toBeLessThanOrEqual(1);
   expect(result.errors.every(error=>Math.abs(error)<=frame*1.05)).toBe(true);
 });
 it('continues a roll after one missing observation without a phantom on reacquisition',()=>{
   const result=simulateRoll(60,5,.23,.035,94);
   expect(result.errors.length).toBeGreaterThanOrEqual(result.expected.length-2);
   expect(result.extra).toBeLessThanOrEqual(1);
 });
 it('supports two independent sticks alternating on the same pad',()=>{
   const detectors=[new ContactDetector(),new ContactDetector()],hits:number[][]=[[],[]],fps=60,rate=4;
   for(let i=0;i<=240;i++)for(let hand=0;hand<2;hand++){
     const t=i/fps,y=pad.y-.035+.035*Math.cos(2*Math.PI*(rate*t+hand*.5));
     if(detectors[hand].update(observed(pad.x,y),t*1000,[pad],'touch'))hits[hand].push(t*1000);
   }
   expect(hits[0].length).toBeGreaterThanOrEqual(14);expect(hits[1].length).toBeGreaterThanOrEqual(14);
 });
});

describe('camera markers to repeated hits',()=>{
  for(const fps of [30,60])it(`tracks two same-colour markers and plays alternating rolls at ${fps} FPS`,()=>{
    const width=320,height=180,detectors=[new ContactDetector(),new ContactDetector()];
    const profile={hue:358,saturation:.9,value:.8,size:32},tracker=new MultiColourTracker(width,height),hits=[0,0];
    for(let frame=0;frame<=fps*3;frame++){
      const data=new Uint8ClampedArray(width*height*4);for(let i=0;i<width*height;i++){data[i*4]=25;data[i*4+1]=25;data[i*4+2]=25;data[i*4+3]=255;}
      for(let hand=0;hand<2;hand++){
        const x=Math.round((pad.x+(hand? .045:-.045))*width),y=Math.round((pad.y-.04+.04*Math.cos(2*Math.PI*(4*frame/fps+hand*.5)))*height);
        for(let dy=-4;dy<4;dy++)for(let dx=-2;dx<2;dx++){const i=((y+dy)*width+x+dx)*4;data[i]=205;data[i+1]=12;data[i+2]=20;}
      }
      const image={width,height,data,colorSpace:'srgb'} as ImageData;
      const points=tracker.find(image,profile,frame*1000/fps,18);
      points.forEach((point,hand)=>{if(detectors[hand].update(point,frame*1000/fps,[pad],'touch'))hits[hand]++;});
    }
    expect(hits[0]).toBeGreaterThanOrEqual(9);expect(hits[1]).toBeGreaterThanOrEqual(9);
  });
});


describe('safe recovery and playing dynamics',()=>{
  it('waits for observed rebound after a lost marker before playing another roll hit',()=>{
    const d=new ContactDetector();
    d.update(observed(pad.x,.65),100,[pad],'touch');d.update(observed(pad.x,.70),133,[pad],'touch');
    d.update(observed(pad.x,.72),166,[pad],'touch');expect(d.update(observed(pad.x,.70),199,[pad],'touch')).not.toBeNull();
    d.update(observed(pad.x,.66),232,[pad],'touch');expect(d.update(null,265,[pad],'touch')).toBeNull();
    expect(d.update(observed(pad.x,.68),298,[pad],'touch')).toBeNull();
    expect(d.update(observed(pad.x,.72),331,[pad],'touch')).toBeNull();
    expect(d.update(observed(pad.x,.68),364,[pad],'touch')).toBeNull();
    expect(d.update(observed(pad.x,.72),397,[pad],'touch')).not.toBeNull();
  });
  it('assigns a higher velocity to a faster observed pad contact',()=>{
    const slow=new ContactDetector(),fast=new ContactDetector();
    slow.update(observed(pad.x,.55),0,[pad],'touch');fast.update(observed(pad.x,.55),0,[pad],'touch');
    const soft=slow.update(observed(pad.x,.59),90,[pad],'touch');
    const hard=fast.update(observed(pad.x,.65),30,[pad],'touch');
    expect(soft).not.toBeNull();expect(hard).not.toBeNull();expect(hard!.velocity).toBeGreaterThan(soft!.velocity);
  });
});
