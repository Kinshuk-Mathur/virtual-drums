import {describe,it,expect} from 'vitest';
import {homography,project,UNIT,validQuad,closestPad,circularScreenPads} from '../engines/geometry';
import {StrikeDetector} from '../engines/strike';
import {ContactDetector} from '../engines/contact';
import {MultiColourTracker,sampleColour} from '../engines/vision';
import {cloneDefaults} from '../engines/types';
import type {Observation,Point} from '../engines/types';
const obs=(x:number,y:number):Observation=>({x,y,size:20,confidence:.9});
const image=(shapes:{x:number;y:number;w:number;h:number;color?:[number,number,number]}[])=>{const width=320,height=180,data=new Uint8ClampedArray(width*height*4);for(let i=0;i<width*height;i++){data[i*4]=24;data[i*4+1]=24;data[i*4+2]=24;data[i*4+3]=255;}for(const s of shapes)for(let y=s.y;y<s.y+s.h;y++)for(let x=s.x;x<s.x+s.w;x++){const k=(y*width+x)*4;[data[k],data[k+1],data[k+2]]=s.color||[220,15,20];}return {width,height,data,colorSpace:'srgb'} as ImageData;};
describe('perspective calibration',()=>{it('round trips points in a trapezoid',()=>{const quad:Point[]=[{x:.15,y:.2},{x:.85,y:.18},{x:.95,y:.9},{x:.05,y:.9}];expect(validQuad(quad)).toBe(true);const forward=homography(UNIT,quad)!,inverse=homography(quad,UNIT)!;for(const p of [{x:0,y:0},{x:.6,y:.7},{x:1,y:1}]){const q=project(inverse,project(forward,p));expect(q.x).toBeCloseTo(p.x,8);expect(q.y).toBeCloseTo(p.y,8);}});it('rejects crossed and degenerate surfaces',()=>{expect(validQuad([{x:0,y:0},{x:1,y:1},{x:1,y:0},{x:0,y:1}])).toBe(false);expect(validQuad([{x:0,y:0},{x:0,y:0},{x:0,y:0},{x:0,y:0}])).toBe(false);});it('resolves overlaps by normalized distance',()=>{const pads=cloneDefaults();expect(closestPad(pads,{x:.32,y:.72})?.instrument).toBe('Snare');});});
describe('strike state',()=>{const pads=cloneDefaults();it('plays once on deceleration, then rearms on rebound',()=>{const d=new StrikeDetector();expect(d.update(obs(.32,.55),0,pads)).toBeNull();expect(d.update(obs(.32,.62),40,pads)).toBeNull();expect(d.update(obs(.32,.7),80,pads)).toBeNull();expect(d.update(obs(.32,.71),120,pads)?.pad.instrument).toBe('Snare');expect(d.update(obs(.32,.71),160,pads)).toBeNull();d.update(obs(.32,.62),200,pads);d.update(obs(.32,.69),240,pads);expect(d.update(obs(.32,.7),280,pads)?.pad.instrument).toBe('Snare');});it('does not hit for stationary or lateral movement or after loss',()=>{const d=new StrikeDetector();for(let i=0;i<8;i++)expect(d.update(obs(.2+i*.02,.72),i*40,pads)).toBeNull();expect(d.update(null,400,pads)).toBeNull();expect(d.update(obs(.32,.72),440,pads)).toBeNull();});it('allows independent simultaneous hits',()=>{const a=new StrikeDetector(),b=new StrikeDetector();for(const d of [a,b]){d.update(obs(.32,.55),0,pads);d.update(obs(.32,.7),50,pads);}expect(a.update(obs(.32,.71),100,pads)).not.toBeNull();expect(b.update(obs(.32,.71),100,pads)).not.toBeNull();});});
describe('same-colour tracking',()=>{it('calibrates red across the hue wrap',()=>{const frame=image([{x:138,y:80,w:20,h:20,color:[230,10,20]},{x:158,y:80,w:20,h:20,color:[230,20,10]}]);const p=sampleColour([frame,frame,frame])!;expect(Math.min(p.hue,360-p.hue)).toBeLessThan(8);});it('finds two red markers in one shared mask and avoids phantom detections on loss',()=>{const tracker=new MultiColourTracker(320,180),profile={hue:0,saturation:.9,value:.9,size:80};const first=tracker.find(image([{x:65,y:55,w:8,h:12},{x:220,y:90,w:8,h:12}]),profile,100);expect(first.filter(Boolean)).toHaveLength(2);const second=tracker.find(image([{x:70,y:58,w:8,h:12},{x:215,y:87,w:8,h:12}]),profile,133);expect(second.filter(Boolean)).toHaveLength(2);const lost=tracker.find(image([]),profile,166);expect(lost).toEqual([null,null]);const reacquired=tracker.find(image([{x:74,y:60,w:8,h:12}]),profile,199);expect(reacquired.filter(Boolean)).toHaveLength(1);});it('does not invent two observations for one merged region',()=>{const tracker=new MultiColourTracker(320,180),profile={hue:0,saturation:.9,value:.9,size:80};tracker.find(image([{x:140,y:80,w:7,h:12},{x:158,y:80,w:7,h:12}]),profile,100);const merged=tracker.find(image([{x:140,y:80,w:25,h:12}]),profile,133);expect(merged).toEqual([null,null]);});});

describe('camera-facing regressions',()=>{
  it('calibrates the red tip at the target centre instead of surrounding saturated colour',()=>{
    const f=image([{x:150,y:80,w:20,h:20,color:[210,100,0]},{x:157,y:85,w:6,h:10,color:[165,10,15]}]);
    const profile=sampleColour([f,f,f]);
    expect(profile).not.toBeNull();
    expect(Math.min(profile!.hue,360-profile!.hue)).toBeLessThan(12);
  });
  it('tracks two narrow red tips without choosing the less saturated skin-coloured region',()=>{
    const tracker=new MultiColourTracker(320,180), profile={hue:0,saturation:.88,value:.65,size:36};
    const f=image([{x:70,y:50,w:3,h:12,color:[170,20,25]},{x:230,y:95,w:3,h:12,color:[160,18,20]},{x:140,y:50,w:30,h:40,color:[180,110,95]}]);
    const points=tracker.find(f,profile,100);
    expect(points.filter(Boolean)).toHaveLength(2);
    expect(points.every(p=>p&& (p.x<.3||p.x>.65))).toBe(true);
  });
  it('keeps observations on moving markers, and reports no observation during a missed frame',()=>{
    const tracker=new MultiColourTracker(320,180), profile={hue:0,saturation:.9,value:.7,size:72};
    for(let i=0;i<5;i++){
      const points=tracker.find(image([{x:40+i*8,y:40+i*3,w:6,h:12},{x:240-i*8,y:110-i*3,w:6,h:12}]),profile,100+i*33);
      expect(points.filter(Boolean)).toHaveLength(2);
      expect(points.every(p=>p&&p.x>.1&&p.x<.9)).toBe(true);
    }
    expect(tracker.find(image([]),profile,265)).toEqual([null,null]);
  });
});


describe('circular overlay geometry',()=>{
  it('matches circular screen hit areas after perspective projection',()=>{
    const quad=[{x:.12,y:.12},{x:.86,y:.18},{x:.94,y:.9},{x:.07,y:.84}];
    const projected=circularScreenPads(cloneDefaults(),homography(UNIT,quad)!,1200,675);
    for(const pad of projected)expect(pad.rx*1200).toBeCloseTo(pad.ry*675,8);
    const pad=projected[2];
    expect(closestPad([pad],{x:pad.x+pad.rx*.9,y:pad.y})).toBeDefined();
    expect(closestPad([pad],{x:pad.x,y:pad.y+pad.ry*1.1})).toBeUndefined();
  });
});

describe('contact response',()=>{
  const pad=cloneDefaults().find(p=>p.instrument==='Snare')!;
  it('plays immediately on entering a pad, without repeating while held still',()=>{
    const d=new ContactDetector();
    expect(d.update(obs(.32,.50),100,[pad],'touch')).toBeNull();
    expect(d.update(obs(.32,.60),133,[pad],'touch')?.pad.id).toBe(pad.id);
    expect(d.update(obs(.32,.60),166,[pad],'touch')).toBeNull();
    expect(d.update(obs(.32,.60),199,[pad],'touch')).toBeNull();
  });
  it('rearms after leaving and supports fast repeated contacts',()=>{
    const d=new ContactDetector();d.update(obs(.32,.50),100,[pad],'touch');
    expect(d.update(obs(.32,.60),133,[pad],'touch')).not.toBeNull();
    d.update(obs(.32,.50),166,[pad],'touch');
    expect(d.update(obs(.32,.60),199,[pad],'touch')).not.toBeNull();
  });
  it('never hits on first acquisition or reacquisition inside a pad',()=>{
    const d=new ContactDetector();expect(d.update(obs(.32,.72),100,[pad],'touch')).toBeNull();
    expect(d.update(null,133,[pad],'touch')).toBeNull();
    expect(d.update(obs(.32,.72),166,[pad],'touch')).toBeNull();
  });
  it('detects a fast observed crossing and supports independent simultaneous hits',()=>{
    const left=new ContactDetector(),right=new ContactDetector();
    for(const d of [left,right])d.update(obs(.32,.50),100,[pad],'touch');
    expect(left.update(obs(.32,.95),133,[pad],'touch')).not.toBeNull();
    expect(right.update(obs(.32,.95),133,[pad],'touch')).not.toBeNull();
  });
  it('preserves the directional impact-only option',()=>{
    const d=new ContactDetector();d.update(obs(.32,.50),100,[pad],'impact');
    expect(d.update(obs(.32,.61),133,[pad],'impact')).toBeNull();
    expect(d.update(obs(.32,.70),166,[pad],'impact')).toBeNull();
    expect(d.update(obs(.32,.71),199,[pad],'impact')).not.toBeNull();
  });
});
