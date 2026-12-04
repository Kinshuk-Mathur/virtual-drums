export class Camera {
  stream:MediaStream|null=null;
  async start(video:HTMLVideoElement,deviceId?:string){this.stop();if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera access requires HTTPS or localhost and a supported browser.');this.stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{...(deviceId?{deviceId:{exact:deviceId}}:{}),width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60}}});video.srcObject=this.stream;await video.play();return this.stream.getVideoTracks()[0].getSettings();}
  stop(){this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;}
}
