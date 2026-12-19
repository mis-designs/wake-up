// Only the selected MP4 reaches the client. Start at the first fragment when supported.
export async function playClip(response, duration, signal, attach) {
  signal.throwIfAborted();
  if (!response.ok || !response.headers.get('content-type')?.startsWith('video/mp4')) throw Error('video_unavailable');
  const withAudio = 'video/mp4; codecs="avc1.42C028, mp4a.40.2"';
  if (!response.body || !globalThis.MediaSource?.isTypeSupported(withAudio)) {
    attach(await response.blob());
    return;
  }
  // The upload itself can be silent even when "Mantieni l'audio" is set.
  // Inspect the MP4 initialization segment before declaring the tracks.
  const reader = response.body.getReader(), initial = [];
  let header = '';
  while (!header.includes('moof') && header.length<65536) {
    const {value,done} = await reader.read();
    if (done) break;
    initial.push(value);
    header += new TextDecoder('latin1').decode(value.subarray(0,65536));
  }
  const mime = header.split('moof')[0].includes('soun') ? withAudio : 'video/mp4; codecs="avc1.42C028"';
  const source = new MediaSource();
  const wait = (target,event) => new Promise((resolve,reject)=>{
    function finish(e) {
      target.removeEventListener(event,finish);
      target.removeEventListener('error',finish);
      signal.removeEventListener('abort',finish);
      if(e.type===event)resolve();else reject(Error('video_unavailable'));
    }
    target.addEventListener(event,finish);
    target.addEventListener('error',finish);
    signal.addEventListener('abort',finish,{once:true});
  });
  attach(source);
  await wait(source,'sourceopen');
  const buffer = source.addSourceBuffer(mime);
  source.duration = duration;
  for (;;) {
    const {value,done} = initial.length ? {value:initial.shift()} : await reader.read();
    signal.throwIfAborted();
    if(done)break;
    buffer.appendBuffer(value);
    await wait(buffer,'updateend');
  }
  source.endOfStream();
}
