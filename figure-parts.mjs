import {createVideoProgress,createWatchTracker} from './video-progress.mjs?v=4';

async function progressFor(phone) {
  let storage=null, scope='memory';
  try {
    const digits=String(phone||'').replace(/\D/g,'');
    if(digits && crypto.subtle){
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('magic-figure-parts:'+digits));
      scope=Array.from(new Uint8Array(hash).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
      storage=window.localStorage;
    }
  } catch { /* Private browsing can disable storage. */ }
  return createVideoProgress(storage,'episodes.parts.'+scope,{has:id=>/^[a-f0-9-]{36}$/.test(id)});
}

function element(tag,text) {
  const node=document.createElement(tag);
  if(text) node.textContent=text;
  return node;
}

export async function mountParts({video,dialog,playlist,phone,signal,onChoose}) {
  const progress=await progressFor(phone);
  signal.throwIfAborted();
  const panel=element('section'), heading=element('strong'), list=element('div');
  panel.className='fvp-parts';
  panel.setAttribute('aria-label','Parti della lezione');
  panel.append(heading,list);
  dialog.classList.add('fvp-with-parts');
  dialog.append(panel);
  const rows=new Map();
  let selected, done=0, resumeId, latest=0;
  function paint(row) {
    const percent=progress.fraction(row.id);
    const complete=percent>=90;
    if(complete!==row.complete)done+=complete?1:-1;
    row.complete=complete;
    const value=complete?100:Math.floor(percent*10)/10;
    if(row.bar.value!==value)row.bar.value=value;
    const status=complete?'Visto':percent>=1?Math.floor(percent)+'%':percent>0?'<1%':'Da vedere';
    if(row.status.textContent!==status)row.status.textContent=status;
    const label=(playlist.length===1?'1 parte':playlist.length+' parti')+(done?' · '+done+(done===1?' vista':' viste'):'');
    if(heading.textContent!==label)heading.textContent=label;
  }
  for(const [index,part] of playlist.entries()){
    const button=element('button'), number=element('b','Parte '+(index+1)), name=element('span',part.title);
    const bar=element('progress'), status=element('small');
    button.type='button';
    bar.max=100; bar.value=0; bar.setAttribute('aria-hidden','true');
    button.append(number,name,status,bar);
    button.onclick=()=>{if(part.id!==selected)onChoose(part.id);};
    list.append(button);
    const row={...part,button,status,bar,complete:false};
    rows.set(part.id,row);
    paint(row);
    const time=progress.resumeUpdatedAt(part.id);
    if(!row.complete && progress.fraction(part.id)>0 && time>latest){
      latest=time; resumeId=part.id;
    }
  }
  if(!progress.durable)panel.append(element('small','Il progresso resta disponibile solo finché il lettore è aperto.'));
  function select(id){
    rows.get(selected)?.button.removeAttribute('aria-current');
    selected=id;
    const button=rows.get(id).button;
    button.setAttribute('aria-current','true');
    if(button.offsetTop<list.scrollTop || button.offsetTop+button.offsetHeight>list.scrollTop+list.clientHeight){
      list.scrollTop=button.offsetTop;
    }
  }
  function track(id,playback){
    const row=rows.get(id), duration=row.duration;
    const tracker=createWatchTracker((a,b,d)=>progress.add(id,a,b,d));
    let lastFlush=performance.now(), started=false;
    const sample=(settle=false)=>{
      if(!started || video.seeking || video.readyState<1)return;
      const time=Math.min(duration,video.currentTime);
      tracker.sample({time,duration,rate:video.playbackRate,playing:!video.paused&&!video.ended,settle,visible:!document.hidden});
      if(time>0 && progress.fraction(id)>0)progress.checkpoint(id,time,duration);
      if(settle || performance.now()-lastFlush>6000){progress.flush();lastFlush=performance.now();}
      paint(row);
    };
    const opts={signal:playback};
    video.addEventListener('loadedmetadata',()=>{
      const resume=progress.resume(id);
      if(!row.complete && resume>0 && resume<duration-.5)video.currentTime=resume;
    },{...opts,once:true});
    video.addEventListener('playing',()=>{started=true;sample()},opts);
    for(const name of ['timeupdate','seeked'])video.addEventListener(name,()=>sample(),opts);
    for(const name of ['seeking','ratechange','waiting'])video.addEventListener(name,tracker.reset,opts);
    for(const name of ['pause','ended'])video.addEventListener(name,()=>sample(true),opts);
    document.addEventListener('visibilitychange',()=>{tracker.reset();progress.flush()},opts);
    window.addEventListener('pagehide',()=>sample(true),opts);
    playback.addEventListener('abort',()=>{sample(true);progress.flush()},{once:true});
  }
  return {select,track,resumeId};
}
