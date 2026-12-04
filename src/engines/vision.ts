import type { ColourProfile, Observation } from './types';
const hueDistance=(a:number,b:number)=>Math.min(Math.abs(a-b),360-Math.abs(a-b));
function hsv(r:number,g:number,b:number):[number,number,number]{const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;let h=0;if(d){h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360;}return [h,max?d/max:0,max/255];}
/** Sample the small visible target, choose its strongest saturated hue, then
 * average only nearby hues. This prevents skin or a colourful background from
 * pulling a red marker's calibration toward an unrelated colour. */
export function sampleColour(frames:ImageData[]):ColourProfile|null {
  if(!frames.length)return null;
  const bins=new Float64Array(72);let eligible=0;
  const visit=(fn:(h:number,s:number,v:number,weight:number)=>void)=>{
    for(const frame of frames){const {width:w,height:h,data}=frame,cx=w/2,cy=h/2,rx=w*38/1200,ry=h*38/675;
      for(let y=Math.max(0,Math.floor(cy-ry));y<Math.min(h,Math.ceil(cy+ry));y++)for(let x=Math.max(0,Math.floor(cx-rx));x<Math.min(w,Math.ceil(cx+rx));x++){
        const distance=Math.hypot((x+.5-cx)/rx,(y+.5-cy)/ry);if(distance>1)continue;
        const k=(y*w+x)*4,[hue,sat,value]=hsv(data[k],data[k+1],data[k+2]);
        if(sat<.40||value<.18)continue;
        fn(hue,sat,value,Math.exp(-10*distance*distance)*sat*sat);
      }
    }
  };
  visit((h,_s,_v,weight)=>{bins[Math.floor(h/5)%72]+=weight;eligible++;});
  if(eligible<frames.length*4)return null;
  // Sum neighbouring bins with circular indexing, including the red wrap.
  let peak=0,peakScore=0,total=0;for(let i=0;i<72;i++){total+=bins[i];let score=0;for(let j=-2;j<=2;j++)score+=bins[(i+j+72)%72];if(score>peakScore){peakScore=score;peak=i;}}
  if(!total||peakScore/total<.45)return null;
  const target=peak*5+2.5;let sx=0,sy=0,weightSum=0,ss=0,sv=0,count=0;
  visit((h,s,v,weight)=>{if(hueDistance(h,target)>15)return;sx+=Math.cos(h*Math.PI/180)*weight;sy+=Math.sin(h*Math.PI/180)*weight;ss+=s*weight;sv+=v*weight;weightSum+=weight;count++;});
  if(!weightSum||count<frames.length*4)return null;
  return {hue:(Math.atan2(sy,sx)*180/Math.PI+360)%360,saturation:ss/weightSum,value:sv/weightSum,size:Math.max(6,count/frames.length)};
}
type Candidate=Observation & {angle:number; cx:number;cy:number};
/** Constant-velocity Kalman filter, one independent covariance matrix per axis. */
class AxisFilter {x=0;v=0;p00=1;p01=0;p10=0;p11=1; predict(dt:number){this.x+=this.v*dt;const q=.012;this.p00+=dt*(this.p10+this.p01)+dt*dt*this.p11+q*dt*dt;this.p01+=dt*this.p11;this.p10+=dt*this.p11;this.p11+=q*dt;}correct(z:number){const r=.00025,k0=this.p00/(this.p00+r),k1=this.p10/(this.p00+r),res=z-this.x,p00=this.p00,p01=this.p01;this.x+=k0*res;this.v+=k1*res;this.p00-=k0*p00;this.p01-=k0*p01;this.p10-=k1*p00;this.p11-=k1*p01;}}
type Track={x:AxisFilter;y:AxisFilter;active:boolean;last:number;size:number;angle:number};
const makeTrack=():Track=>({x:new AxisFilter(),y:new AxisFilter(),active:false,last:0,size:0,angle:0});
/** One colour mask and connected-component pass serve both tracks. Association is global for two candidates, with a gated prediction and no synthetic observations during occlusion. */
export class MultiColourTracker {
 private mask:Uint8Array; private stack:Int32Array; private tracks:Track[]=[makeTrack(),makeTrack()]; private previousTime=0; candidateCount=0;
 constructor(private width:number,private height:number){this.mask=new Uint8Array(width*height);this.stack=new Int32Array(width*height);}
 reset(){this.tracks=[makeTrack(),makeTrack()];this.previousTime=0;}
 find(image:ImageData,profile:ColourProfile,now:number,tolerance=25,flipTip=false): (Observation|null)[]{
  const w=this.width,h=this.height,d=image.data,m=this.mask;m.fill(0);const dt=this.previousTime?Math.min(.1,Math.max(.008,(now-this.previousTime)/1000)):.033;this.previousTime=now;
  for(const t of this.tracks)if(t.active){t.x.predict(dt);t.y.predict(dt);if(now-t.last>350)t.active=false;}
  for(let i=0;i<w*h;i++){const k=i*4,r=d[k],g=d[k+1],b=d[k+2],max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;if(max<Math.max(40,profile.value*255*.45)||delta<max*Math.max(.4,profile.saturation*.72))continue;const hue=((max===r?((g-b)/delta)%6:max===g?(b-r)/delta+2:(r-g)/delta+4)*60+360)%360;if(hueDistance(hue,profile.hue)<tolerance)m[i]=1;}
  const candidates:Candidate[]=[];
  for(let i=0;i<m.length;i++){if(!m[i])continue;let top=0,area=0,sx=0,sy=0,sxx=0,syy=0,sxy=0,saturationSum=0,minX=w,maxX=0,minY=h,maxY=0;this.stack[top++]=i;m[i]=0;while(top){const k=this.stack[--top],x=k%w,y=(k/w)|0;area++;const pixel=k*4,hi=Math.max(d[pixel],d[pixel+1],d[pixel+2]),lo=Math.min(d[pixel],d[pixel+1],d[pixel+2]);saturationSum+=(hi-lo)/Math.max(1,hi);sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<0||nx>=w||ny<0||ny>=h)continue;const n=ny*w+nx;if(m[n]){m[n]=0;this.stack[top++]=n;}}}
   if(area<6||area>w*h*.035)continue;const cx=sx/area,cy=sy/area,xx=sxx/area-cx*cx,yy=syy/area-cy*cy,xy=sxy/area-cx*cy,angle=.5*Math.atan2(2*xy,xx-yy),ux=Math.cos(angle),uy=Math.sin(angle),major=Math.sqrt(Math.max(0,(xx+yy)/2+Math.hypot((xx-yy)/2,xy))),minor=Math.sqrt(Math.max(.01,(xx+yy)/2-Math.hypot((xx-yy)/2,xy))),length=Math.min(major*1.65,Math.hypot(maxX-minX,maxY-minY)/2),fill=area/((maxX-minX+1)*(maxY-minY+1));
   // Only use an endpoint when a warmer, less saturated shaft is visible on one side.
   const shaft=(sign:number)=>{let score=0,count=0;for(let j=2;j<=8;j++){const x=Math.round(cx+ux*(length+j)*sign),y=Math.round(cy+uy*(length+j)*sign);if(x<0||x>=w||y<0||y>=h)continue;const k=(y*w+x)*4,[hue,s,v]=hsv(d[k],d[k+1],d[k+2]);const warmth=hue>=10&&hue<=65&&s>=.15&&s<=.75;score+=warmth?v*s:0;count++;}return count?score/count:0;};
   const plus=shaft(1),minus=shaft(-1),endpointCertain=major/minor>1.35&&Math.max(plus,minus)>.16&&Math.abs(plus-minus)>.1;let sign=plus>minus?-1:1;if(flipTip)sign*=-1;const offset=endpointCertain?length*sign:0;const x=(cx+ux*offset)/w,y=(cy+uy*offset)/h;const meanSaturation=saturationSum/area,colourQuality=Math.max(0,1-Math.abs(meanSaturation-profile.saturation)*1.7),sizeQuality=Math.exp(-Math.abs(Math.log(area/Math.max(6,profile.size)))*.3);const confidence=Math.min(.98,.24+fill*.14+colourQuality*.36+sizeQuality*.16+(endpointCertain?.06:0));if(confidence>=.48)candidates.push({x,y,cx:cx/w,cy:cy/h,size:area,angle,confidence});
  }
  this.candidateCount=candidates.length;
  const active=this.tracks.filter(t=>t.active);if(candidates.length===1&&active.length===2){const c=candidates[0],a=active[0],b=active[1];if(Math.hypot(a.x.x-b.x.x,a.y.x-b.y.x)<.16 && c.size>Math.max(a.size,b.size)*1.35)return [null,null];}
  // Bound the global association search in cluttered scenes. Preserve both the
  // strongest colour matches and candidates near established tracks so a large
  // red background cannot turn this two-stick problem into quadratic frame lag.
  let pool=candidates;
  if(candidates.length>16){
    const byQuality=[...candidates].sort((a,b)=>b.confidence-a.confidence);
    if(active.length){
      const distance=(candidate:Candidate)=>Math.min(...active.map(t=>Math.hypot(t.x.x-candidate.cx,t.y.x-candidate.cy)));
      const byProximity=[...candidates].sort((a,b)=>distance(a)-distance(b));
      pool=Array.from(new Set([...byQuality.slice(0,8),...byProximity.slice(0,8)]));
    }else pool=byQuality.slice(0,16);
  }
  const cost=(t:Track,c:Candidate)=>{if(!t.active)return .1+(1-c.confidence)*.25;const dist=Math.hypot(t.x.x-c.cx,t.y.x-c.cy);if(dist>.24)return 10;const angle=Math.abs(Math.sin(t.angle-c.angle));return dist+Math.min(.12,Math.abs(Math.log(c.size/Math.max(1,t.size)))*.025)+angle*.025;};
  let best=[-1,-1],bestCost=Infinity;for(let a=-1;a<pool.length;a++)for(let b=-1;b<pool.length;b++){if(a>=0&&a===b)continue;const total=(a<0?.26:cost(this.tracks[0],pool[a]))+(b<0?.26:cost(this.tracks[1],pool[b]));if(total<bestCost){bestCost=total;best=[a,b];}}
  return this.tracks.map((t,i)=>{const c=pool[best[i]];if(!c)return null;if(!t.active){t.x=new AxisFilter();t.y=new AxisFilter();t.x.x=c.cx;t.y.x=c.cy;t.active=true;}else{t.x.correct(c.cx);t.y.correct(c.cy);}t.last=now;t.size=c.size;t.angle=c.angle;return {x:c.x,y:c.y,size:c.size,confidence:c.confidence};});
 }
}
