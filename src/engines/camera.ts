export class Camera {
  stream:MediaStream|null=null;
  async start(video:HTMLVideoElement,deviceId?:string,preferFrameRate=true){
    this.stop();
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera access requires HTTPS or localhost and a supported browser.');
    // Request a smaller feed when responsiveness is preferred; the browser and
    // camera still negotiate the actual resolution and rate, which we display.
    const width=preferFrameRate?640:1280,height=preferFrameRate?360:720;
    this.stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...(deviceId?{deviceId:{exact:deviceId}}:{}),width:{ideal:width},height:{ideal:height},frameRate:{ideal:60}}});
    video.srcObject=this.stream;await video.play();return this.stream.getVideoTracks()[0].getSettings();
  }
  stop(){this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;}
}
