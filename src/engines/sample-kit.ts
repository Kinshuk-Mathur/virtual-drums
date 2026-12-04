import type {Instrument} from './types';

type SampleEntry = {file:string; velocityMin:number; velocityMax:number; roundRobinIndex?:number};
type Manifest = {gainDb:number; samples:SampleEntry[]};
type Voice = SampleEntry & {buffer:AudioBuffer; offset:number};
type Group = {voices:Voice[];gain:number};
type KitState = 'idle'|'loading'|'ready'|'partial'|'fallback';

const SOURCES: Record<string,{manifest:string;directory:string}> = {
  kick:{manifest:'acoustic-kick/manifest.json',directory:'acoustic-kick'},
  snare:{manifest:'acoustic-snare/manifest.json',directory:'acoustic-snare'},
  closed:{manifest:'acoustic-hihat-closed/manifest.json',directory:'acoustic-hihat-closed'},
  open:{manifest:'acoustic-hihat-open/manifest.json',directory:'acoustic-hihat-open'},
  crash:{manifest:'acoustic-crash/manifest.json',directory:'acoustic-crash'},
  ride:{manifest:'acoustic-ride/manifest.json',directory:'acoustic-ride'},
  highTom:{manifest:'toms/htom-manifest.json',directory:'toms'},
  floorTom:{manifest:'toms/ltom-manifest.json',directory:'toms'},
};
const PARTS:Record<Instrument,{group:string;rate:number}>={
  Kick:{group:'kick',rate:1}, Snare:{group:'snare',rate:1},
  'Closed hat':{group:'closed',rate:1}, 'Open hat':{group:'open',rate:1},
  'High tom':{group:'highTom',rate:1}, 'Mid tom':{group:'highTom',rate:Math.pow(2,-3/12)},
  'Floor tom':{group:'floorTom',rate:1}, Crash:{group:'crash',rate:1}, Ride:{group:'ride',rate:1},
};

/** The source recordings include a little lead-in. Find the first audible transient
 * during loading, retaining one millisecond of pre-attack rather than adding silence
 * to every strike. No decoding or waveform scanning happens on the hit path. */
export function onsetOffset(buffer:AudioBuffer):number {
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  let peak=0;for(const channel of channels)for(let i=0;i<channel.length;i++)peak=Math.max(peak,Math.abs(channel[i]));
  if(peak<1e-6)return 0;
  const threshold=peak*.012,limit=Math.min(buffer.length,Math.floor(buffer.sampleRate*.25));
  for(let i=0;i<limit;i++)if(channels.some(channel=>Math.abs(channel[i])>=threshold))return Math.max(0,(i-buffer.sampleRate*.001)/buffer.sampleRate);
  return 0;
}

/** Acoustic recordings are decoded once and played polyphonically from memory. */
export class SampleKit {
  state:KitState='idle'; private groups=new Map<string,Group>(); private loadPromise:Promise<void>|null=null;
  private counters=new Map<string,number>(); private openHats=new Set<GainNode>();
  constructor(private context:AudioContext,private destination:AudioNode){}
  load():Promise<void>{
    if(this.loadPromise)return this.loadPromise;
    this.state='loading';
    this.loadPromise=this.loadGroups();return this.loadPromise;
  }
  private async loadGroups(){
    const base=new URL(`${import.meta.env.BASE_URL}samples/virtuosity/`,window.location.href);
    const results=await Promise.allSettled(Object.entries(SOURCES).map(async([key,source])=>{
      const response=await fetch(new URL(source.manifest,base));if(!response.ok)throw new Error(`Could not load ${source.manifest}`);
      const manifest=await response.json() as Manifest;
      const decoded=await Promise.allSettled(manifest.samples.map(async sample=>{
        const res=await fetch(new URL(`${source.directory}/${sample.file}`,base));if(!res.ok)throw new Error(`Could not load ${sample.file}`);
        const buffer=await this.context.decodeAudioData(await res.arrayBuffer());
        return {...sample,buffer,offset:onsetOffset(buffer)};
      }));
      const voices=decoded.flatMap(result=>result.status==='fulfilled'?[result.value]:[]);
      if(!voices.length)throw new Error(`No playable recordings for ${key}`);
      this.groups.set(key,{voices,gain:Math.pow(10,(manifest.gainDb||0)/20)});
      return voices.length===manifest.samples.length;
    }));
    const complete=results.filter(r=>r.status==='fulfilled').length;
    this.state=complete===results.length&&results.every(r=>r.status==='fulfilled'&&r.value)?'ready':complete?'partial':'fallback';
  }
  play(instrument:Instrument,velocity:number,volume:number):boolean {
    const part=PARTS[instrument],group=this.groups.get(part.group);
    if(!group)return false;
    const midi=Math.max(1,Math.min(127,Math.round(velocity*126)+1));
    let eligible=group.voices.filter(s=>midi>=s.velocityMin&&midi<=s.velocityMax);
    if(!eligible.length){const distance=(s:Voice)=>Math.min(Math.abs(midi-s.velocityMin),Math.abs(midi-s.velocityMax));const nearest=Math.min(...group.voices.map(distance));eligible=group.voices.filter(s=>distance(s)===nearest);}
    const key=`${part.group}:${eligible[0].velocityMin}`,count=this.counters.get(key)||0;
    const sample=eligible[count%eligible.length];this.counters.set(key,count+1);
    const now=this.context.currentTime;
    if(instrument==='Closed hat')for(const hat of this.openHats){hat.gain.cancelScheduledValues(now);hat.gain.setTargetAtTime(.0001,now,.012);}
    const source=this.context.createBufferSource(),gain=this.context.createGain();
    source.buffer=sample.buffer;source.playbackRate.value=part.rate;
    gain.gain.value=group.gain*Math.max(0,Math.min(1,volume))*(.5+Math.max(0,Math.min(1,velocity))*.5);
    source.connect(gain);gain.connect(this.destination);
    if(instrument==='Open hat')this.openHats.add(gain);
    source.onended=()=>{this.openHats.delete(gain);source.disconnect();gain.disconnect();};
    source.start(now,sample.offset);return true;
  }
}
