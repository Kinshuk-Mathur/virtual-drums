import {afterEach,describe,expect,it,vi} from 'vitest';
import {onsetOffset,SampleKit} from '../engines/sample-kit';

type FakeBuffer=AudioBuffer&{tag:string};
function buffer(tag:string):FakeBuffer {
  const data=new Float32Array(1000);data[100]=.5;
  return {tag,numberOfChannels:1,length:data.length,sampleRate:1000,getChannelData:()=>data} as unknown as FakeBuffer;
}
function setup(missing='') {
  const played:{tag:string;rate:number;offset:number}[]=[],gains:{gain:{value:number;cancelScheduledValues:ReturnType<typeof vi.fn>;setTargetAtTime:ReturnType<typeof vi.fn>}}[]=[];
  vi.stubGlobal('window',{location:{href:'http://localhost/'}});
  vi.stubGlobal('fetch',vi.fn(async (input:URL)=>{
    const url=String(input);if(missing&&url.includes(missing))return {ok:false};
    if(url.endsWith('manifest.json'))return {ok:true,json:async()=>({gainDb:0,samples:[{file:'soft-a.m4a',velocityMin:0,velocityMax:63},{file:'soft-b.m4a',velocityMin:0,velocityMax:63},{file:'hard.m4a',velocityMin:64,velocityMax:127}]})};
    return {ok:true,arrayBuffer:async()=>new TextEncoder().encode(url).buffer};
  }));
  const context={currentTime:10,decodeAudioData:async(bytes:ArrayBuffer)=>buffer(new TextDecoder().decode(bytes)),
    createGain:()=>{const g={gain:{value:0,cancelScheduledValues:vi.fn(),setTargetAtTime:vi.fn()},connect:vi.fn(),disconnect:vi.fn()};gains.push(g);return g;},
    createBufferSource:()=>{const source={buffer:null as FakeBuffer|null,playbackRate:{value:1},onended:null,connect:vi.fn(),disconnect:vi.fn(),start:(_time:number,offset:number)=>played.push({tag:source.buffer!.tag,rate:source.playbackRate.value,offset})};return source;}
  } as unknown as AudioContext;
  return {kit:new SampleKit(context,{} as AudioNode),played,gains};
}
afterEach(()=>vi.unstubAllGlobals());
describe('acoustic sample playback',()=>{
  it('loads samples once, maps instruments to the right recordings and rotates velocity layers',async()=>{
    const {kit,played}=setup();await kit.load();expect(kit.state).toBe('ready');
    expect(kit.play('Kick',.25,1)).toBe(true);kit.play('Kick',.25,1);kit.play('Snare',.9,1);kit.play('Mid tom',.9,1);
    expect(played[0].tag).toContain('/acoustic-kick/soft-a.m4a');
    expect(played[1].tag).toContain('/acoustic-kick/soft-b.m4a');
    expect(played[2].tag).toContain('/acoustic-snare/hard.m4a');
    expect(played[3].tag).toContain('/toms/hard.m4a');expect(played[3].rate).toBeCloseTo(Math.pow(2,-3/12));
    expect(played[0].offset).toBeCloseTo(.099);
  });
  it('chokes an open hi-hat on a closed hi-hat strike',async()=>{
    const {kit,gains}=setup();await kit.load();kit.play('Open hat',.8,1);kit.play('Closed hat',.8,1);
    expect(gains[0].gain.setTargetAtTime).toHaveBeenCalledWith(.0001,10,.012);
  });
  it('reports partial loading and leaves a missing instrument for the fallback',async()=>{
    const {kit}=setup('/acoustic-crash/');await kit.load();expect(kit.state).toBe('partial');
    expect(kit.play('Crash',.8,1)).toBe(false);expect(kit.play('Kick',.8,1)).toBe(true);
  });
  it('finds the attack while retaining a tiny lead-in',()=>expect(onsetOffset(buffer('test'))).toBeCloseTo(.099));
});
