import {describe,it,expect} from 'vitest';
import {MultiColourTracker} from '../engines/vision';

// A reproducible CPU-only scene; this is not a webcam or end-to-end latency test.
describe('tracker processing',()=>{
  it('keeps two markers observable with many same-colour distractors',()=>{
    const w=480,h=270,data=new Uint8ClampedArray(w*h*4);
    for(let i=0;i<w*h;i++){data[i*4]=42;data[i*4+1]=43;data[i*4+2]=42;data[i*4+3]=255;}
    const paint=(x:number,y:number,width:number,height:number)=>{for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++){const k=(j*w+i)*4;data[k]=195;data[k+1]=15;data[k+2]=22;}};
    paint(130,100,5,16);paint(350,150,5,16);
    for(let n=0;n<48;n++)paint(10+(n%12)*38,10+Math.floor(n/12)*48,3,3);
    const image={width:w,height:h,data,colorSpace:'srgb'} as ImageData;
    const tracker=new MultiColourTracker(w,h),profile={hue:358,saturation:.9,value:.8,size:80},times:number[]=[];
    for(let i=0;i<130;i++){const start=performance.now();const found=tracker.find(image,profile,i*33.333,18);const elapsed=performance.now()-start;if(i>=30)times.push(elapsed);expect(found.filter(Boolean)).toHaveLength(2);if(i===129){const xs=found.map(point=>point!.x).sort((a,b)=>a-b);expect(xs[0]).toBeCloseTo(132/w,1);expect(xs[1]).toBeCloseTo(352/w,1);}}
    times.sort((a,b)=>a-b);
    console.log(`Synthetic 480×270 tracker p50=${times[50].toFixed(2)}ms p95=${times[95].toFixed(2)}ms (100 frames; excludes camera, rendering and audio)`);
  });
});
