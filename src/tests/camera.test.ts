import {afterEach,describe,expect,it,vi} from 'vitest';
import {Camera} from '../engines/camera';
afterEach(()=>vi.unstubAllGlobals());
describe('camera setup',()=>{
  it('prefers frame rate by default and releases the old stream when switching to detail mode',async()=>{
    const stop=vi.fn(),stream={getTracks:()=>[{stop}],getVideoTracks:()=>[{getSettings:()=>({width:640,height:360,frameRate:30})}]};
    const getUserMedia=vi.fn(async(_constraints:MediaStreamConstraints)=>stream);vi.stubGlobal('navigator',{mediaDevices:{getUserMedia}});
    const video={srcObject:null,play:vi.fn(async()=>{})} as unknown as HTMLVideoElement;
    const camera=new Camera();const settings=await camera.start(video);
    expect(settings.frameRate).toBe(30);expect(getUserMedia.mock.calls[0][0]).toMatchObject({audio:false,video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:60}}});
    await camera.start(video,'external',false);
    expect(stop).toHaveBeenCalledOnce();expect(getUserMedia.mock.calls[1][0]).toMatchObject({video:{deviceId:{exact:'external'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60}}});
    camera.stop();expect(stop).toHaveBeenCalledTimes(2);
  });
});
