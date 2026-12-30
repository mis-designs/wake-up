import {playClip} from './video-cut-playback.mjs?v=1';

const span=120;
const av='video/mp4; codecs="avc1.42C028, mp4a.40.2"';
const silent='video/mp4; codecs="avc1.42C028"';

function event(target,name,signal) {
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const finish=e=>{
      target.removeEventListener(name,finish);
      target.removeEventListener('error',finish);
      signal.removeEventListener('abort',finish);
      if(e.type===name)resolve();else reject(Error('video_unavailable'));
    };
    target.addEventListener(name,finish);
    target.addEventListener('error',finish);
    signal.addEventListener('abort',finish,{once:true});
  });
}

// Keep one timeline. Only request the next private window near a boundary.
// A seek to a distant window cancels work on the old one.
export async function playLongCut({video,duration,read,signal,attach}) {
  signal.throwIfAborted();
  const Media=globalThis.MediaSource || globalThis.ManagedMediaSource;
  if(!Media?.isTypeSupported(av)){
    return playClip(await read(undefined,signal),duration,signal,attach);
  }
  const source=new Media();
  const opened=event(source,'sourceopen',signal);
  if(!globalThis.MediaSource)video.disableRemotePlayback=true;
  attach(source);
  await opened;
  source.duration=duration;
  const last=Math.ceil(duration/span)-1;
  let buffer, request, pending=-1;
  const index=()=>Math.min(last,Math.floor(video.currentTime/span));
  const has=time=>{
    if(!buffer)return false;
    const ranges=buffer.buffered;
    for(let i=0;i<ranges.length;i++)if(ranges.start(i)<=time+.06 && ranges.end(i)>time)return true;
    return false;
  };
  async function load(block,controller){
    const task=AbortSignal.any([signal,controller.signal]);
    const response=await read(block,task);
    if(!response.ok || !response.headers.get('content-type')?.startsWith('video/mp4'))throw Error('video_unavailable');
    const reader=response.body.getReader();
    let init='', first=true, chunks=[];
    try {
      for(;;){
        const {value,done}=await reader.read();
        task.throwIfAborted();
        if(done)break;
        let payload=value;
        if(!buffer){
          chunks.push(value);
          init+=new TextDecoder('latin1').decode(value.subarray(0,65536));
          if(!init.includes('moof') && init.length<65536)continue;
          buffer=source.addSourceBuffer(init.split('moof')[0].includes('soun')?av:silent);
          payload=await new Blob(chunks).arrayBuffer();
          chunks=[];
        }
        if(first){
          if(buffer.updating)await event(buffer,'updateend',signal);
          task.throwIfAborted();
          // A backward seek after endOfStream must reopen the media source.
          if(source.readyState==='ended')buffer.timestampOffset=block*span;
          buffer.abort();
          // Bound memory on phones. Seeking outside this window fetches just that block.
          const left=Math.max(0,block*span-30), right=(block+1)*span;
          if(left>0 && buffer.buffered.length && buffer.buffered.start(0)<left){
            buffer.remove(0,left);
            await event(buffer,'updateend',signal);
          }
          if(right<duration && buffer.buffered.length && buffer.buffered.end(buffer.buffered.length-1)>right){
            buffer.remove(right,Infinity);
            await event(buffer,'updateend',signal);
          }
          task.throwIfAborted();
          if(source.duration<duration)source.duration=duration;
          buffer.timestampOffset=block*span;
          first=false;
        }
        buffer.appendBuffer(payload);
        await event(buffer,'updateend',signal);
      }
      if(first)throw Error('video_unavailable');
      if(block===last && source.readyState==='open')source.endOfStream();
    } finally {reader.releaseLock();}
  }
  return new Promise((resolve,reject)=>{
    function schedule(){
      if(signal.aborted || video.ended)return;
      const now=index();
      if(request){
        if(now!==pending && (!has(video.currentTime) || now>pending || now<pending-1))request.abort();
        return;
      }
      const next=has(video.currentTime)?now+1:now;
      if(next>last || (next>now && (video.paused || next*span-video.currentTime>15 || has(next*span+.1))))return;
      pending=next;
      const controller=request=new AbortController();
      load(next,controller).then(()=>{
        request=null;
      },error=>{
        request=null;
        if(signal.aborted)return;
        if(controller.signal.aborted)schedule();
        else reject(error);
      });
    }
    for(const name of ['playing','timeupdate','seeking','waiting','play'])video.addEventListener(name,schedule,{signal});
    signal.addEventListener('abort',()=>resolve(),{once:true});
    schedule();
  });
}
