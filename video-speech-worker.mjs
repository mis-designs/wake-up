// The selected MP4 is a local File, never a URL. Decode one window at a time.
import {Input, MP4, BlobSource, AudioSampleSink} from './vendor/quiz-video/mediabunny-1.65.2/mediabunny.min.mjs';

import {speechTopics} from './video-speech-topics.mjs?v=1';

const rate=16000,windowSeconds=15;
const base=new URL('./vendor/quiz-video/speech-1/',self.location).href;
async function asset(name){
  const res=await fetch(base+'bn/'+name,{cache:'force-cache',credentials:'omit',redirect:'error'});
  if(!res.ok)throw Error('resource');
  return name.endsWith('.json')?res.json():new Uint8Array(await res.arrayBuffer());
}
async function recognizer(){
  const [ort,config,vocab,model]=await Promise.all([
    import('./vendor/quiz-video/speech-1/bn/ort.wasm.min.mjs'),
    asset('preprocessor_config.json'),asset('vocab.json'),asset('model_int8.onnx')
  ]);
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=base+'bn/';
  const session=await ort.InferenceSession.create(model,{executionProviders:['wasm']});
  const {FFT,window_function,mel_filter_bank}=await import('./vendor/quiz-video/speech-1/transformers.min.js');
  const {n_fft:width,feature_size:bands,hop_length:hop}=config;
  const fft=new FFT(width),hann=window_function(width,'hann');
  const wave=new Float64Array(width),power=new Float64Array(width/2+1),freq=new Float64Array(fft.outputBufferSize);
  // Only a few bins contribute to each triangular band. This avoids a second WASM backend.
  const filters=mel_filter_bank(power.length,bands,0,rate/2,rate,'slaney','slaney')
    .map(row=>Array.from(row,(weight,i)=>[i,weight]).filter(([,w])=>w>0));
  function features(samples,frames){
    const mel=new Float32Array(frames*bands),size=frames*hop;
    let peak=-Infinity;
    for(let i=0;i<frames;i++){
      for(let j=0;j<width;j++){
        const pos=Math.abs(i*hop-width/2+j);
        const index=pos<size?pos:2*(size-1)-pos;
        wave[j]=(samples[index]||0)*hann[j];
      }
      fft.realTransform(freq,wave);
      for(let j=0;j<power.length;j++)power[j]=freq[2*j]**2+freq[2*j+1]**2;
      for(let j=0;j<bands;j++){
        let sum=0;
        for(const [bin,w] of filters[j])sum+=power[bin]*w;
        const log=Math.log10(Math.max(1e-10,sum));
        mel[j*frames+i]=log;
        if(log>peak)peak=log;
      }
    }
    for(let i=0;i<mel.length;i++)mel[i]=(Math.max(mel[i],peak-8)+4)/4;
    return new ort.Tensor('float32',mel,[1,bands,frames]);
  }
  return async samples=>{
    // CTC emits a character distribution every 20 ms. A blank separates repeated letters.
    const frames=Math.ceil(samples.length/320);
    const mel=features(samples,frames*2);
    const logits=(await session.run({mel}))[session.outputNames[0]];
    mel.dispose();
    const [batch,n,size]=logits.dims;
    if(batch!==1||size!==vocab.length||n>frames+1)throw Error('shape');
    const chunks=[];
    let previous=0,start=0,text='';
    for(let i=0;i<n;i++){
      let symbol=0;
      for(let j=1;j<size;j++)if(logits.data[i*size+j]>logits.data[i*size+symbol])symbol=j;
      if(symbol!==0&&symbol!==previous){
        const c=vocab[symbol];
        if(!text&&c!==' ')start=i;
        if(text||c!==' ')text+=c;
        if(/[।?!]/u.test(c)||c===' '&&i-start>210){
          chunks.push({timestamp:[start/50],text});text='';
        }
      }
      previous=symbol;
    }
    if(text)chunks.push({timestamp:[start/50],text});
    logits.dispose();return {chunks};
  };
}

async function* windows(track,duration){
  const sink=new AudioSampleSink(track);
  let start=0,samples=new Float32Array(windowSeconds*rate);
  for await (const audio of sink.samples(0,duration)){
    try{
      const channels=Math.min(2,audio.numberOfChannels),frames=audio.numberOfFrames;
      if(!channels||!frames||frames>192000||audio.sampleRate<=0)throw Error('audio');
      const data=[];
      for(let c=0;c<channels;c++){
        const plane=new Float32Array(frames);
        audio.copyTo(plane,{planeIndex:c,format:'f32-planar'});
        data.push(plane);
      }
      const ratio=audio.sampleRate/rate,first=Math.round(audio.timestamp*rate);
      const end=Math.min(Math.round(duration*rate),Math.round(audio.timestamp*rate+frames/ratio));
      for(let i=Math.max(first,start);i<end;i++){
        if(i>=start+samples.length){
          yield {start:start/rate,samples};
          start+=samples.length;samples=new Float32Array(windowSeconds*rate);
          if(i>=start+samples.length)start=Math.floor(i/samples.length)*samples.length;
        }
        const from=Math.min(frames-1,Math.floor((i-first)*ratio));
        const to=Math.min(frames,Math.max(from+1,Math.floor((i-first+1)*ratio)));
        let total=0;
        for(let j=from;j<to;j++)total+=channels===2?(data[0][j]+data[1][j])*.5:data[0][j];
        samples[i-start]=total/(to-from);
      }
    }finally{audio.close()}
  }
  const left=Math.round(duration*rate)-start;
  if(left>0)yield {start:start/rate,samples:samples.subarray(0,left)};
}

self.onmessage=async({data:{file,duration}})=>{
  if(!(file instanceof Blob)||file.size>512*1024*1024||!(duration>=10&&duration<=3600))return postMessage({error:'file'});
  const input=new Input({source:new BlobSource(file),formats:[MP4]});
  try{
    const track=await input.getPrimaryAudioTrack();
    if(!track||!await track.canDecode())return postMessage({error:'audio'});
    const cues=[];
    let recognize;
    for await(const {start,samples} of windows(track,duration)){
      let energy=0;
      for(const value of samples)energy+=value*value;
      if(energy>samples.length*1e-6){
        recognize??=await recognizer();
        const result=await recognize(samples);
        for(const chunk of result.chunks||[]){
          const offset=chunk.timestamp?.[0];
          if(!Number.isFinite(offset)||offset<0||offset>=samples.length/rate)continue;
          const label=chunk.text?.trim();
          if(label)cues.push({start:Math.round((start+offset)*1000)/1000,label});
        }
      }
      postMessage({through:Math.min(duration,start+samples.length/rate)});
    }
    postMessage({done:true,topics:speechTopics(cues,duration)});
  }catch{postMessage({error:'analysis'})}
  finally{input.dispose()}
};
