import {createVideoProgress, createWatchTracker} from './video-progress.mjs?v=4';

const minimum = 5, maxParts = 24;
export function clock(value) {
  const t = Math.max(0, Math.floor(value));
  return Math.floor(t/60) + ':' + String(t%60).padStart(2,'0');
}
const latinDigits = value => value.replace(/[০-৯]/g, ch=>String(ch.charCodeAt(0)-0x9e6));
export function seconds(value) {
  return stamp(latinDigits(value.trim()));
}
// MP4 chapter timestamps can fall between seconds. Store to the millisecond.
function accurate(value) {
  const ms=Math.round(value*1000);
  return clock(ms/1000)+(ms%1000?','+String(ms%1000).padStart(3,'0').replace(/0+$/,''):'');
}
function validTime(t){
  return Number.isFinite(t) && t>=0 && Math.round(t*1000)/1000===t;
}
function importedLabel(text,limit,empty=false) {
  if(typeof text!=='string'||(!empty&&!text.trim())||text.length>limit||/[\u0000-\u001f\u007f]/u.test(text))throw Error('Titolo mancante o troppo lungo.');
  return text.trim();
}
function topicLines(topics){
  return topics.map(t=>accurate(t.start)+' '+t.label).join('\n');
}

// Use nearby real chapter boundaries for the initial grouping, leaving every topic intact.
function groupTopics(topics,duration){
  const count=Math.ceil(duration/240), parts=[{start:0,label:''}];
  for(let i=1;i<count;i++){
    const goal=i*duration/count;
    const candidates=topics.filter(t=>t.start-parts.at(-1).start>=minimum && duration-t.start>=minimum && Math.abs(t.start-goal)<=duration/count*.45);
    const closest=candidates.sort((a,b)=>Math.abs(a.start-goal)-Math.abs(b.start-goal))[0];
    if(closest)parts.push({start:closest.start,label:''});
  }
  return parts;
}
export function importedIndex(data,duration,fallbackTitle){
  const invalid=()=>Error('Controlla gli orari e la durata del video associato all’indice.');
  if(!Number.isFinite(duration)||duration<10||duration>3600||!data||typeof data!=='object')throw invalid();
  if(data.duration!=null && (!Number.isFinite(data.duration)||Math.abs(duration-data.duration)>.25))throw invalid();
  const native=Array.isArray(data.chapters), source=native?data.chapters:data.topics;
  if(!Array.isArray(source)||source.length>64)throw invalid();
  const topics=source.map((t,i)=>{
    if(!validTime(t?.start)||t.start>=duration||(i&&t.start<=source[i-1].start))throw invalid();
    if(native&&t.end!=null&&(!Number.isFinite(t.end)||t.end<=t.start||Math.abs(t.end-(source[i+1]?.start??duration))>.25))throw invalid();
    return {start:t.start,label:importedLabel(native?t.title:t.label,100)};
  });
  const starts=native?groupTopics(topics,duration):data.parts;
  if(!Array.isArray(starts)||!starts.length||starts.length>maxParts||(starts.length===1&&!topics.length))throw invalid();
  const parts=starts.map(p=>({start:p?.start,label:importedLabel(p?.label??'',56,true)}));
  validate(parts,duration);
  const title=importedLabel(data.title??fallbackTitle,90);
  const parsed={title,parts,topics};
  if(new TextEncoder().encode(JSON.stringify(parsed)).length>9600)throw Error('Indice troppo lungo. Accorcia i titoli.');
  return parsed;
}

// Read only box headers and the Nero/FFmpeg chpl table. Never buffer the MP4 or scan its media payload.
export async function embeddedIndex(file,duration,title,signal){
  let budget=120;
  async function bytes(offset,n){
    signal?.throwIfAborted();
    if(--budget<0)throw Error('box_limit');
    const data=await file.slice(offset,offset+n).arrayBuffer();
    if(data.byteLength!==n)throw Error('incomplete_box');
    return new DataView(data);
  }
  try{
    let start=0,end=file.size;
    for(const target of ['moov','udta','chpl']){
      let found=false;
      while(start+8<=end){
        const header=await bytes(start,8);
        let length=header.getUint32(0),skip=8;
        if(length===1){
          if(start+16>end)return;
          length=Number((await bytes(start+8,8)).getBigUint64(0));skip=16;
        }
        if(!length)length=end-start;
        if(length<skip||length>end-start)return;
        if(String.fromCharCode(...new Uint8Array(header.buffer,4,4))===target){
          end=start+length;start+=skip;found=true;break;
        }
        start+=length;
      }
      if(!found)return;
    }
    if(end-start<5||end-start>18000)return;
    const table=await bytes(start,end-start),version=table.getUint8(0);
    if(version>1)return;
    let pos=version===1?8:4;
    const size=table.getUint8(pos++),decoder=new TextDecoder('utf-8',{fatal:true}),chapters=[];
    if(!size||size>64)return;
    for(let i=0;i<size;i++){
      const start=Math.round(Number(table.getBigUint64(pos))/10000)/1000;
      const n=table.getUint8(pos+8);pos+=9;
      const title=decoder.decode(new Uint8Array(table.buffer,pos,n));
      chapters.push({start,title});pos+=n;
    }
    return importedIndex({chapters},duration,title);
  }catch(error){
    if(signal?.aborted)throw error;
    return undefined;
  }
}

export function divide(duration, count) {
  if (!Number.isFinite(duration) || duration>3600 || !Number.isInteger(count) ||
      count<2 || count>maxParts || count*minimum>duration) throw Error('Scegli un numero di parti compatibile con la durata.');
  return Array.from({length:count}, (_,i)=>({start:Math.floor(i*duration/count),label:''}));
}
export function validate(parts,duration) {
  if (!parts.length) return;
  if (parts.length>maxParts || parts[0].start!==0) throw Error('La prima parte deve iniziare a 0:00.');
  for(let i=0;i<parts.length;i++){
    const start=parts[i].start;
    if (!validTime(start)) throw Error('Parte '+(i+1)+' · Usa minuti e secondi, per esempio 3:25.');
    if (start<0 || Math.round(((parts[i+1]?.start??duration)-start)*1000)<minimum*1000)
      throw Error('Parte '+(i+1)+' · Lascia almeno 5 secondi tra due punti consecutivi.');
  }
}
function el(tag,cls='',text=''){
  const n=document.createElement(tag); n.className=cls; n.textContent=text; return n;
}
function button(text,action,cls=''){
  const n=el('button',cls,text);n.type='button';n.onclick=action;return n;
}
function field(name,value,max){
  const n=el('input');n.type='text';n.maxLength=max;n.value=value;n.setAttribute('aria-label',name);n.placeholder=name;return n;
}
function jump(video,t,alert){
  try{
    video.currentTime=t;
    void video.play().catch(()=>{alert.textContent='Premi play per avviare il video.'});
  }catch{alert.textContent='Attendi che il video sia pronto.'}
}

function stamp(text) {
  const match=/^(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(latinDigits(text));
  if(!match || (match[1] && +match[2]>59))return NaN;
  return (Number(match[1]||0)*3600000 + Number(match[2])*60000 + Number(match[3])*1000 + Number((match[4]||'').padEnd(3,'0')))/1000;
}
export function parseTopics(text,duration) {
  const entries=[];
  for(const [i,raw] of text.split(/\r?\n/).entries()){
    const row=raw.trim();
    if(!row)continue;
    const match=/^(\S+)\s+(?:[-–—|]\s+)?(.+)$/u.exec(row);
    const start=match?stamp(match[1]):NaN,label=match?.[2].trim();
    if(!Number.isFinite(start)||start>=duration||!label||label.length>100||/[\u0000-\u001f\u007f]/u.test(label))
      throw Error('Riga '+(i+1)+' · Usa un orario nel video e un titolo di massimo 100 caratteri.');
    if(entries.length>=64)throw Error('Scegli al massimo 64 argomenti.');
    entries.push({start,label});
  }
  entries.sort((a,b)=>a.start-b.start);
  for(let i=1;i<entries.length;i++) if(entries[i].start===entries[i-1].start)
    throw Error('Ci sono due argomenti a '+clock(entries[i].start)+'. Cambia un orario.');
  return entries;
}
export function subtitleCues(text,duration) {
  const cues=[];
  for(const block of text.replace(/\r/g,'').split(/\n[ \t]*\n/)){
    const lines=block.trim().split('\n'),i=lines.findIndex(l=>l.includes('-->'));
    if(i<0)continue;
    const start=stamp(lines[i].split('-->')[0].trim());
    const label=lines.slice(i+1).join(' ').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
    if(!Number.isFinite(start)||start>=duration||!label)continue;
    cues.push({start,label});
  }
  return cues;
}
function topicsEditor(video,duration,initial,update,suggest) {
  const details=el('details','ep-topics'),summary=el('summary','tmm-disclosure');
  const help=el('p','ep-hint','Incolla una riga per argomento, anche in বাংলা. Oppure ferma il video e aggiungi il titolo al punto attuale.');
  const text=el('textarea');
  text.rows=4;text.placeholder='0:00 Introduzione\n1:35 Curva a destra\n4:20 Curva a sinistra';
  text.setAttribute('aria-label','Orari e titoli degli argomenti');
  text.maxLength=10000;
  text.value=topicLines(initial?.topics||[]);
  const preview=el('nav','ep-tags'),alert=el('p','ep-note');alert.setAttribute('role','status');
  const input=field('Titolo al punto attuale','',100),box=el('div','ep-tools');
  const add=(start,label)=>{
    if(!label.trim() || start>=duration){alert.textContent='Ferma il video e scrivi un titolo.';return false}
    const next=[text.value.trim(),accurate(start)+' '+label.trim()].filter(Boolean).join('\n');
    try{parseTopics(next,duration)}catch(e){alert.textContent=e.message;return false}
    text.value=next;alert.textContent='';update();return true;
  };
  box.append(input,button('Aggiungi qui',()=>{
    video.pause();
    if(add(Math.floor(video.currentTime),input.value))input.value='';
    else input.focus();
  },'ep-primary'));
  const load=el('label','ep-label','Scegli i punti dai sottotitoli · SRT o VTT');
  const file=el('input');file.type='file';file.accept='.srt,.vtt';load.append(file);
  const picker=el('div','ep-picker'),search=field('Cerca nei sottotitoli','',100);
  const results=el('div','ep-cues');picker.hidden=true;picker.append(search,results);
  let cues=[];
  function filter(){
    const match=search.value.toLowerCase().trim();
    results.replaceChildren();
    for(const cue of cues.filter(c=>(clock(c.start)+' '+c.label).toLowerCase().includes(match)).slice(0,60)){
      const opt=button(clock(cue.start)+' · '+cue.label,()=>{
        if(add(cue.start,Array.from(cue.label).slice(0,100).join('')))alert.textContent='Punto aggiunto. Puoi riscrivere il titolo sopra.';
      });
      results.append(opt);
    }
    if(!results.childElementCount)results.append(el('span','ep-hint','Nessun punto trovato.'));
  }
  search.oninput=filter;
  file.onchange=async()=>{
    const source=file.files[0];if(!source)return;
    picker.hidden=true;alert.textContent='';
    try{
      if(source.size>2*1024*1024)throw Error();
      const raw=await source.text();
      if(source!==file.files[0]||!details.isConnected)return;
      cues=subtitleCues(raw,duration);
      if(!cues.length)throw Error();
      search.value='';filter();picker.hidden=false;
      alert.textContent='Tocca le frasi da aggiungere. Cerca per testo o minuto. Il file rimane sul dispositivo.';
      if(!text.value.trim() && location.protocol!=='file:'){
        const mod=await import('./video-speech-topics.mjs?v=1').catch(()=>null);
        if(mod&&source===file.files[0]&&details.isConnected&&!text.value.trim()&&!file.matches(':disabled')){
          const entries=mod.speechTopics(cues,duration);
          if(entries.length){
            suggest(entries,false);
            alert.textContent=entries.length+' tag dai sottotitoli. Verifica gli orari o annulla la proposta.';
          }
        }
      }
    }catch{alert.textContent='Scegli un file SRT o VTT valido, fino a 2 MB, con tempi riferiti al video.'}
  };
  details.append(summary,help,text,box,preview,load,alert,picker);
  text.oninput=()=>{alert.textContent='';update()};
  let last;
  return {details,
    current:()=>text.value,
    restore(raw){text.value=raw;alert.textContent='';details.open=true},
    replace(entries){this.restore(topicLines(entries))},
    read(){
    const entries=parseTopics(text.value,duration);
    summary.textContent='Argomenti nel video'+(entries.length?' · '+entries.length:'');
    if(last!==text.value){
      preview.replaceChildren();
      for(const {start,label} of entries)preview.append(tag(start,label,()=>jump(video,start,alert)));
      last=text.value;
    }
    return entries;
  }};
}
function bilingual(label){
  const pair=label.split(/\s*•\s*/u);
  const text=el('b','',label);
  if(pair.length===2 && /[\u0980-\u09ff]/u.test(pair[1])){
    const bn=el('span','ep-bn',pair[1]);bn.lang='bn';
    text.textContent=pair[0];text.append(bn);
  }
  return text;
}
function tag(start,label,action) {
  const node=button('',action,'ep-tag');
  node.append(el('span','ep-stamp',clock(start)),bilingual(label));
  node.title=accurate(start)+' · '+label;
  return node;
}

// The audio stays in a disposable worker. Only vetted bilingual labels and start times enter the draft.
function speechControls({root,source,duration,signal,apply,pending,canStart}){
  const area=el('div','ep-auto'),info=el('div'),title=el('strong','','Tag automatici'),status=el('small');
  const progress=el('progress');progress.hidden=true;progress.max=duration;
  status.setAttribute('role','status');
  progress.setAttribute('aria-label','Analisi del parlato');
  info.append(title,status,progress);
  const control=button('Attiva',start,'ep-primary');
  area.append(info,control);
  const key='magic-lesson-speech-v1';
  let enabled=false,worker,timer;
  try{enabled=localStorage.getItem(key)==='yes'}catch{}
  function remember(value){
    enabled=value;
    try{localStorage.setItem(key,value?'yes':'no')}catch{}
  }
  function stop(){
    clearTimeout(timer);
    if(worker){worker.onmessage=worker.onerror=null;worker.terminate();worker=null}
    progress.hidden=true;progress.removeAttribute('value');
  }
  function finish(message,topics){
    stop();
    if(signal?.aborted||!root.isConnected)return;
    pending(false);
    status.textContent=message;
    control.classList.remove('ep-primary');
    control.textContent=enabled?'Disattiva':'Attiva';
    control.onclick=()=>{
      if(!enabled)return start();
      remember(false);status.textContent='Analisi disattivata per i prossimi video.';
      control.textContent='Attiva';control.classList.add('ep-primary');
    };
    if(topics?.length)apply(topics);
  }
  function failed(){
    finish('Analisi non disponibile. Puoi caricare il video o aggiungere i punti a mano.');
  }
  function watchdog(){
    clearTimeout(timer);timer=setTimeout(failed,150000);
  }
  function start(){
    if(worker||signal?.aborted||root.disabled)return;
    if(!canStart()){status.textContent='Conservo le modifiche che hai già fatto.';return}
    remember(true);
    pending(true);
    status.textContent='Preparo il riconoscimento su questo dispositivo…';
    progress.hidden=false;
    control.textContent='Salta';control.onclick=()=>finish('Analisi saltata per questo video.');
    try{
      worker=new Worker('/video-speech-worker.mjs?v=1',{type:'module'});
      worker.onerror=e=>{e.preventDefault();failed()};
      worker.onmessage=({data})=>{
        if(!worker)return;
        if(data.error)return failed();
        if(data.done){
          if(!Array.isArray(data.topics))return failed();
          const n=data.topics.length;
          return finish(n?n+' tag proposti. Controlla i punti prima di caricare.':'Nessun cambio di argomento riconosciuto con certezza.',data.topics);
        }
        progress.value=data.through;
        status.textContent='Ascolto la lezione · '+Math.floor(100*data.through/duration)+'%';
        watchdog();
      };
      watchdog();worker.postMessage({file:source,duration});
    }catch{failed()}
  }
  signal?.addEventListener('abort',stop,{once:true});
  status.textContent='Riconosce il parlato in bangla su questo dispositivo. Circa 69 MB al primo uso, poi parte in automatico.';
  if(enabled)start();
  return area;
}

// One timeline. Editing a boundary changes both adjacent parts, so no frame is lost.
export function editor({host,video,duration,required,initial,defaultTitle,onChange,split=false,source,signal}){
  style();
  const root=el('fieldset','ep ep-edit');
  const top=el('div','ep-top'), name=el('strong','','Parti e argomenti'), badge=el('span','ep-badge');
  const toggle=button('',()=>{
    if(parts.length){draft=parts;parts=[]}
    else parts=draft||divide(duration,suggested);
    previous=null;render();
  },'ep-switch');
  top.append(name,badge,toggle);
  const title=field('Titolo della lezione',(initial?.title||defaultTitle||'').trim().slice(0,90),90);
  const body=el('div','ep-body'), titleLabel=el('label','ep-label','Titolo della lezione');
  titleLabel.append(title);
  const tools=el('div','ep-tools'), count=el('input','ep-count');
  const max=Math.min(maxParts,Math.floor(duration/minimum));
  const suggested=Math.min(max,Math.max(2,Math.ceil(duration/240)));
  count.type='number';count.min=2;count.max=max;count.step=1;count.setAttribute('aria-label','Numero di parti');
  const hint=el('p','ep-hint','Scegli parti uguali o ferma il video e aggiungi un punto. Puoi cambiare gli orari a mano.');
  const warn=el('p','ep-note');warn.setAttribute('role','status');
  const list=el('div','ep-list'), track=el('div','ep-track');
  let parts=initial?.parts.map(p=>({...p})) || (required||split?divide(duration,suggested):[]);
  const topics=topicsEditor(video,duration,initial,update,suggest);
  let listening=false;
  function suggest(entries,regroup=true){
    if(!entries.length||root.disabled||topics.current().trim())return;
    const grouped=groupTopics(entries,duration);
    before={title:title.value,parts,text:topics.current()};
    if(regroup||parts.length<2)parts=grouped;
    previous=null;
    topics.replace(entries);
    feedback.textContent='Tag proposti';undoImport.textContent='Annulla proposta';undoImport.hidden=false;
    render();
  }
  let draft,previous;
  const importBox=el('div','ep-import');
  const json=el('input');json.type='file';json.accept='.json,application/json';json.hidden=true;
  const feedback=el('small');feedback.setAttribute('role','status');
  const browse=button('Importa indice',()=>json.click());
  const undoImport=button('Annulla importazione',()=>{});
  undoImport.hidden=true;
  let before;
  undoImport.onclick=()=>{
    if(!before)return;
    title.value=before.title;parts=before.parts;topics.restore(before.text);previous=null;
    before=null;undoImport.hidden=true;feedback.textContent='';render();
  };
  json.onchange=async()=>{
    const file=json.files[0];if(!file)return;
    try{
      if(file.size>128*1024)throw Error('Scegli un indice JSON fino a 128 KB.');
      const raw=await file.text();
      if(file!==json.files[0]||!host.isConnected||root.disabled)return;
      const next=importedIndex(JSON.parse(raw),duration,title.value||defaultTitle);
      before={title:title.value,parts,text:topics.current()};
      title.value=next.title;parts=next.parts;topics.replace(next.topics);previous=null;
      feedback.textContent='Indice importato';undoImport.textContent='Annulla importazione';undoImport.hidden=false;render();
    }catch(error){
      feedback.textContent=error instanceof SyntaxError?'File JSON non leggibile.':error.message;
    }finally{if(file===json.files[0])json.value=''}
  };
  importBox.append(json,browse,feedback,undoImport);
  const topicsOnly=button('Solo argomenti',()=>{
    previous=parts;parts=[{start:0,label:''}];topics.details.open=true;render();
  });
  const switchMode=button('Dividi in parti',()=>{count.value=String(suggested);equal()});
  tools.append(topicsOnly);
  const read=()=>{
    if(!parts.length)return null;
    validate(parts,duration);
    const entries=topics.read();
    if(!title.value.trim())throw Error('Scrivi il titolo della lezione.');
    if(parts.length===1&&!entries.length)throw Error('Aggiungi almeno un argomento o dividi il video in parti.');
    const data={title:title.value.trim(),parts:parts.map(p=>({start:p.start,label:p.label.trim()})),topics:entries};
    if(new TextEncoder().encode(JSON.stringify(data)).length>9600)throw Error('Indice troppo lungo. Accorcia i titoli.');
    return data;
  };
  function update(){
    warn.textContent='';
    let valid=true;
    try{read()}catch(e){warn.textContent=e.message;valid=false}
    track.replaceChildren();
    for(const [i,p] of parts.entries()){
      const end=parts[i+1]?.start??duration;
      const durationText=Number.isFinite(end-p.start)&&end-p.start>0?clock(end-p.start):'—';
      list.children[i].querySelector('small').textContent=durationText;
      const segment=el('span');
      segment.style.flexGrow=String(Math.max(0,end-p.start)||0);
      track.append(segment);
    }
    onChange?.(valid&&!listening,parts.length);
  }
  function equal(){
    try{
      const next=divide(duration,count.valueAsNumber);
      next.forEach((p,i)=>{p.label=parts[i]?.label||''});previous=parts;parts=next;render();
    }catch(error){warn.textContent=error.message}
  }
  const insert=button('Taglia qui',()=>{
    const start=Math.round(video.currentTime*1000)/1000;
    const next=[...parts,{start,label:''}].sort((a,b)=>a.start-b.start);
    try{validate(next,duration)}catch{warn.textContent='Sposta il video ad almeno 5 secondi dagli altri punti.';return}
    video.pause();previous=parts;parts=next;render();
    list.children[parts.findIndex(p=>p.start===start)].querySelector('.ep-topic').focus();
  },'ep-primary');
  tools.append(count,button('Parti uguali',equal),insert);
  const undo=button('Annulla divisione',()=>{parts=previous;previous=null;render()},'ep-undo');
  function render(){
    list.replaceChildren();
    const enabled=parts.length>0;
    const solo=parts.length===1;
    badge.textContent=enabled&&!solo?parts.length+' parti · '+clock(duration):clock(duration);
    hint.hidden=tools.hidden=list.hidden=track.hidden=solo;
    switchMode.hidden=!solo;
    toggle.hidden=required;
    toggle.textContent=enabled?'Senza indice':'Organizza';
    toggle.setAttribute('aria-expanded',String(enabled));
    body.hidden=!enabled;
    insert.disabled=parts.length>=max;
    count.value=String(parts.length||suggested);
    for(const [i,p] of parts.entries()){
      const line=el('div','ep-line');
      const mark=button('Parte '+(i+1),()=>{if(Number.isFinite(p.start))jump(video,p.start,warn)},'ep-preview');
      mark.setAttribute('aria-label','Guarda dalla parte '+(i+1));
      mark.append(el('small'));
      const time=field('Inizio parte '+(i+1),Number.isFinite(p.start)?accurate(p.start):'',9);
      time.className='ep-time';time.readOnly=i===0;time.spellcheck=false;
      time.oninput=()=>{p.start=seconds(time.value);update()};
      const topic=field('Titolo parte '+(i+1),p.label,56);topic.placeholder='Sottotitolo facoltativo';topic.className='ep-topic';
      topic.oninput=()=>{p.label=topic.value;update()};
      line.append(mark,time,topic);
      if(i){
        const remove=button('×',()=>{parts.splice(i,1);render()},'ep-remove');
        remove.setAttribute('aria-label','Unisci la parte '+(i+1)+' alla precedente');
        remove.title='Unisci alla precedente';remove.disabled=parts.length===2;line.append(remove);
      }
      list.append(line);
    }
    undo.hidden=!previous;
    update();
  }
  title.oninput=update;
  body.append(titleLabel,importBox,hint,tools,track,list,undo,switchMode,topics.details);
  root.append(top,body,warn);host.replaceChildren(root);render();
  if(source&&!initial&&typeof Worker!=='undefined'&&typeof AudioDecoder!=='undefined'){
    let edited=false;
    body.addEventListener('input',()=>{edited=true});
    body.addEventListener('click',e=>{if(e.target.closest('button'))edited=true});
    const area=speechControls({root,source,duration,signal,apply:suggest,
      canStart:()=>!edited&&!topics.current().trim(),
      pending(value){
        listening=value;toggle.disabled=value;body.inert=value;body.hidden=value||!parts.length;update();
      }});
    top.after(area);
  }else if(source&&!initial){
    const note=el('div','ep-auto','Questo dispositivo non supporta l’analisi vocale. Puoi usare sottotitoli o aggiungere i punti a mano.');
    top.after(note);
  }
  return {read,disable(value){root.disabled=value}};
}

// Playback checkpoints are local to this account and device. No URL or credential is persisted.
export async function progressFor(phone) {
  let storage=null, key='memory';
  try {
    const digits=String(phone||'').replace(/\D/g,'');
    if(digits && crypto.subtle){
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('magic-episodes:'+digits));
      key=Array.from(new Uint8Array(hash).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
      storage=window.localStorage;
    }
  } catch { /* The same controls work with private storage disabled. */ }
  return createVideoProgress(storage,'episodes.'+key,{has:id=>/^[a-f0-9]{24}-\d{1,2}$/.test(id)});
}
export function partition(series,duration,progress) {
  const chapters=series.parts.map(({start,label},i)=>({
    start,label,index:i,id:series.id+'-'+i,end:series.parts[i+1]?.start??duration,length:(series.parts[i+1]?.start??duration)-start
  }));
  function record(a,b){
    for(const c of chapters) {
      const start=Math.max(0,a-c.start),end=Math.min(c.length,b-c.start);
      if(end>start)progress.add(c.id,start,end,c.length);
    }
  }
  function state(c) {
    const seconds=progress.summary(c.id).seconds;
    const complete=seconds>=c.length*.9;
    const position=progress.resume(c.id);
    // A seek straight to the end alone must never count as a completed lesson.
    const resume=!complete && seconds>0 && position>0 && position<c.length-.5 ? position : 0;
    return {complete,resume,seconds};
  }
  function resumeChapter(){
    let latest,stamp=-1;
    for(const c of chapters){
      if(!state(c).resume)continue;
      const updated=progress.resumeUpdatedAt(c.id);
      if(updated>stamp){latest=c;stamp=updated}
    }
    return latest||chapters.find(c=>!state(c).complete);
  }
  return {chapters,record,state,resumeChapter};
}
// Match object-fit: contain without painting the letterbox or the separate control bar.
export function pictureBounds(box,sourceWidth,sourceHeight){
  if(!(sourceWidth>0 && sourceHeight>0 && box.width>0 && box.height>0))return null;
  const scale=Math.min(box.width/sourceWidth,box.height/sourceHeight);
  const width=sourceWidth*scale,height=sourceHeight*scale;
  return {width,height,x:box.left+(box.width-width)/2,y:box.top+(box.height-height)/2};
}

// The index sits over the visible frame, independent of the controls and any letterboxing.
// A modal dialog keeps taps, focus and scrolling inside the index, including in fullscreen.
function topicSheet({video,root,list,search,signal}){
  const host=video.parentElement;
  const frame=el('div','ep-frame');
  const dialog=el('dialog','ep-glass');
  // Match Impara parole even in the stand-alone player, which has no study reader.
  const toggle=window.MagicStudyTopic?.toolButton?.('', 'highlight', 'ep-eye') || button('',null,'ep-eye');
  if(!toggle.firstElementChild)toggle.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><g class="topic-eye-off" stroke-width="2"><path d="M10.7429 5.09232C11.1494 5.03223 11.5686 5 12.0004 5C17.1054 5 20.4553 9.50484 21.5807 11.2868C21.7169 11.5025 21.785 11.6103 21.8231 11.7767C21.8518 11.9016 21.8517 12.0987 21.8231 12.2236C21.7849 12.3899 21.7164 12.4985 21.5792 12.7156C21.2793 13.1901 20.8222 13.8571 20.2165 14.5805M6.72432 6.71504C4.56225 8.1817 3.09445 10.2194 2.42111 11.2853C2.28428 11.5019 2.21587 11.6102 2.17774 11.7765C2.1491 11.9014 2.14909 12.0984 2.17771 12.2234C2.21583 12.3897 2.28393 12.4975 2.42013 12.7132C3.54554 14.4952 6.89541 19 12.0004 19C14.0588 19 15.8319 18.2676 17.2888 17.2766M3.00042 3L21.0004 21M9.8791 9.87868C9.3362 10.4216 9.00042 11.1716 9.00042 12C9.00042 13.6569 10.3436 15 12.0004 15C12.8288 15 13.5788 14.6642 14.1217 14.1213"/></g><g class="topic-eye-on" stroke-width="2"><path d="M2.42012 12.7132C2.28394 12.4975 2.21584 12.3897 2.17772 12.2234C2.14909 12.0985 2.14909 11.9015 2.17772 11.7766C2.21584 11.6103 2.28394 11.5025 2.42012 11.2868C3.54553 9.50484 6.8954 5 12.0004 5C17.1054 5 20.4553 9.50484 21.5807 11.2868C21.7169 11.5025 21.785 11.6103 21.8231 11.7766C21.8517 11.9015 21.8517 12.0985 21.8231 12.2234C21.785 12.3897 21.7169 12.4975 21.5807 12.7132C20.4553 14.4952 17.1054 19 12.0004 19C6.8954 19 3.54553 14.4952 2.42012 12.7132Z"/><path d="M12.0004 15C13.6573 15 15.0004 13.6569 15.0004 12C15.0004 10.3431 13.6573 9 12.0004 9C10.3435 9 9.0004 10.3431 9.0004 12C9.0004 13.6569 10.3435 15 12.0004 15Z"/></g></svg>';
  toggle.onclick=()=>dialog.open?close():open();
  const label=opened=>{
    const text=opened?'Chiudi argomenti · বন্ধ করুন':'Apri argomenti · বিষয় দেখুন';
    toggle.setAttribute('aria-label',text);
    toggle.title=text;
    toggle.setAttribute('aria-expanded',String(opened));
  };
  label(false);
  toggle.setAttribute('aria-haspopup','dialog');
  dialog.setAttribute('aria-label','Argomenti della lezione · পাঠের বিষয়');
  dialog.append(root);
  document.body.append(dialog);
  host.classList.add('ep-host');
  frame.append(toggle);
  host.append(frame);
  let nativeControls=false,raf=0;
  let previousTop=0;
  function geometry(){
    const box=video.getBoundingClientRect();
    const parent=host.getBoundingClientRect();
    const picture=pictureBounds(box,video.videoWidth,video.videoHeight);
    if(!picture||video.hidden||video.error){
      frame.hidden=true;
      if(dialog.open)close();
      return;
    }
    const {x,y,width,height}=picture;
    const css=getComputedStyle(video);
    const radius=css.borderTopLeftRadius;
    const controls=host.querySelector('.mb-film-controls');
    const full=document.fullscreenElement===host;
    const reserve=full&&controls&&!host.classList.contains('mb-film-idle')?Math.max(0,y+height-controls.getBoundingClientRect().top-26):0;
    frame.hidden=false;
    Object.assign(frame.style,{
      width:width+'px',height:height+'px',
      left:(x-parent.left+host.scrollLeft-host.clientLeft)+'px',
      top:(y-parent.top+host.scrollTop-host.clientTop)+'px'
    });
    frame.style.setProperty('--ep-bottom',Math.max(8,video.controls?Math.min(height*.32,52):reserve)+'px');
    if(dialog.open){
      Object.assign(dialog.style,{width:width+'px',height:height+'px',left:x+'px',top:y+'px',borderRadius:radius});
      dialog.classList.toggle('ep-low',height<300);
    }
  }
  function queueGeometry(){
    if(!raf)raf=requestAnimationFrame(()=>{raf=0;geometry()});
  }
  function open(){
    if(signal.aborted||dialog.open||frame.hidden)return;
    // Only the controls are modal. Leave playback and audio entirely to the video.
    nativeControls=video.controls;
    if(nativeControls)video.controls=false;
    dialog.append(toggle);label(true);
    try{dialog.showModal()}catch{restore();return}
    geometry();
    if(!dialog.open)return;
    host.classList.add('ep-reading');
    toggle.focus({preventScroll:true});
    list.scrollTop=previousTop;
    const active=list.querySelector('[aria-current=time]')||list.querySelector('[aria-current=true]');
    if(active){
      const bounds=active.getBoundingClientRect(),area=list.getBoundingClientRect();
      if(bounds.top<area.top||bounds.bottom>area.bottom)list.scrollTop+=bounds.top-area.top-(area.height-bounds.height)/2;
    }
  }
  function restore(){
    host.classList.remove('ep-reading');
    if(search.value){search.value='';search.oninput();previousTop=0}
    label(false);
    frame.append(toggle);
    if(nativeControls)video.controls=true;
    if(signal.aborted)return;
    geometry();
    toggle.focus({preventScroll:true});
  }
  function close(){
    if(!dialog.open)return;
    previousTop=list.scrollTop;
    dialog.close();
    restore();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
  dialog.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();close()}
  });
  // A native back gesture may dismiss the dialog directly.
  dialog.addEventListener('close',()=>{if(!dialog.open&&dialog.contains(toggle))restore()});
  const observer=new ResizeObserver(queueGeometry);
  observer.observe(video);observer.observe(host);
  const changes=new MutationObserver(()=>{
    if(!host.classList.contains('ep-host'))host.classList.add('ep-host');
    queueGeometry();
  });
  changes.observe(host,{attributes:true,attributeFilter:['class'],childList:true});
  for(const name of ['resize','loadedmetadata','error','emptied'])video.addEventListener(name,queueGeometry,{signal});
  window.addEventListener('resize',queueGeometry,{signal});
  window.visualViewport?.addEventListener('resize',queueGeometry,{signal});
  document.addEventListener('fullscreenchange',queueGeometry,{signal});
  host.addEventListener('scroll',queueGeometry,{signal,passive:true});
  window.addEventListener('scroll',queueGeometry,{signal,passive:true});
  signal.addEventListener('abort',()=>{
    observer.disconnect();changes.disconnect();cancelAnimationFrame(raf);
    close();dialog.remove();frame.remove();host.classList.remove('ep-host','ep-reading');
  },{once:true});
  geometry();
  return close;
}
export async function mountPlayer({video,container,series,duration,phone,signal,preview=false,onSelect,glass}){
  const overlay=(glass??Boolean(video.closest('.fvp-card,.quiz-video-dialog'))) && typeof HTMLDialogElement!=='undefined' && !!HTMLDialogElement.prototype.showModal;
  let dismiss;
  style();
  if(!preview && !phone)try{
    const session=JSON.parse(localStorage.getItem('user_session')||localStorage.getItem('session')||'{}');
    phone=session.phone||localStorage.getItem('phone');
  }catch{ /* no storage */ }
  const progress=await progressFor(preview?'':phone);
  if(signal.aborted || !video.isConnected)return;
  const {chapters,record,state,resumeChapter}=partition(series,duration,progress);
  const tracker=createWatchTracker(record);
  const root=el('section',overlay?'ep ep-play ep-drawer':'ep ep-play');
  root.setAttribute('aria-label','Parti della lezione');
  const top=el('div','ep-top');
  const heading=el('strong','ep-now'),badge=el('span','ep-badge');
  const list=el('div','ep-list'), note=el('p','ep-note');note.setAttribute('role','status');
  top.append(heading,badge);root.append(top,list,note);
  if (!preview && !progress.durable)note.textContent='Progresso disponibile solo finché questo video resta aperto.';
  const search=field('Cerca argomento · বিষয় খুঁজুন','',100);
  const tags=series.topics||[], links=[];
  const empty=el('p','ep-hint','Nessun argomento trovato.');
  empty.hidden=true;empty.setAttribute('role','status');
  if(tags.length>=6){
    search.type='search';search.className='ep-search';
    if(overlay)search.placeholder='Cerca · খুঁজুন';
    top.after(search);
    root.append(empty);root.classList.add('ep-filter');
  }
  const rows=chapters.map(c=>{
    const row=button('',()=>{
      const resume=state(c).resume;
      dismiss?.();onSelect?.();note.textContent='';
      jump(video,c.start+resume,note);
    },'ep-row');
    const label=chapters.length===1?'Video completo':'Parte '+(c.index+1);
    const copy=el('span','ep-copy');
    const partTitle=el('strong');
    partTitle.append(bilingual(label+(c.label?' · '+c.label:'')));
    copy.append(partTitle);
    if(!overlay)copy.append(el('small','',clock(c.start)+' – '+clock(c.end)));
    const status=el('span','ep-state');
    const rail=el('span','ep-meter'),fill=el('span');rail.append(fill);
    row.append(el('span','ep-index',String(c.index+1).padStart(2,'0')),copy,status,rail);
    const group=el('div','ep-group'),nav=el('nav','ep-tags');
    nav.setAttribute('aria-label','Argomenti · '+label);
    group.dataset.title=c.label||'';
    group.append(row);list.append(group);
    for(const cue of tags.filter(t=>t.start>=c.start&&t.start<c.end)){
      const link=tag(cue.start,cue.label,()=>{
        dismiss?.();onSelect?.();note.textContent='';jump(video,cue.start,note);
      });
      if(overlay){link.removeAttribute('title');link.querySelector('.ep-stamp').remove()}
      links.push({...cue,link});nav.append(link);
    }
    if(nav.childElementCount){
      group.append(nav);
      if(overlay){
        row.classList.add('ep-group-line');
        partTitle.textContent=label;
        if(chapters.length===1)row.hidden=true;
      }
    }
    return {row,status,fill,label,group,nav};
  });
  search.oninput=()=>{
    const query=search.value.toLowerCase().trim();
    for(const {group,nav,label,row} of rows){
      const inTitle=(row.querySelector('strong').textContent+' '+group.dataset.title).toLowerCase().includes(query);
      for(const link of nav.children)link.hidden=!inTitle&&!link.textContent.toLowerCase().includes(query);
      group.hidden=!inTitle&&!nav.querySelector('button:not([hidden])');
    }
    empty.hidden=rows.some(item=>!item.group.hidden);
    list.scrollTop=0;
  };
  const here=()=>chapters.findLast(c=>c.start<=video.currentTime)||chapters[0];
  let selected=-1,lastPaint=-Infinity,lastFlush=0,highlight;
  function highlightTime(){
    const next=links.findLast(t=>t.start<=video.currentTime);
    if(next===highlight)return;
    highlight?.link.removeAttribute('aria-current');
    next?.link.setAttribute('aria-current','time');highlight=next;
  }
  function paint(){
    let done=0;
    const active=here().index;
    for(const c of chapters){
      const {complete,resume,seconds}=state(c), {row,status,fill,label}=rows[c.index];
      if(complete)done++;
      const text=complete?'Visto':resume?(overlay?'Riprendi':'Riprendi '+clock(c.start+resume)):seconds>0?'Iniziato':'Da vedere';
      if(status.textContent!==text){
        row.dataset.seen=String(complete);
        status.textContent=text;
        row.setAttribute('aria-label',[series.title,label,c.label,text].filter(Boolean).join(' · '));
      }
      fill.style.width=(complete?100:Math.floor(100*seconds/c.length))+'%';
    }
    const summary=chapters.length===1?clock(duration):done+' di '+chapters.length+' viste';
    if(badge.textContent!==summary)badge.textContent=summary;
    if(active!==selected){
      rows[selected]?.row.removeAttribute('aria-current');
      const current=rows[active];current.row.setAttribute('aria-current','true');
      heading.textContent=series.title+(chapters.length===1?'':' · '+current.label);
      if(!overlay&&!list.contains(document.activeElement)&&!search.value)list.scrollTop=current.group.offsetTop;
      selected=active;
    }
  }
  function checkpoint(){
    const c=here();
    if(!video.seeking && video.currentTime>c.start)progress.checkpoint(c.id,Math.min(c.length,video.currentTime-c.start),c.length);
  }
  function sample(settle=false){
    if(video.seeking){tracker.reset();return}
    tracker.sample({time:Math.min(duration,video.currentTime),duration,rate:video.playbackRate,
      playing:!video.paused&&!settle,settle,visible:!document.hidden});
    checkpoint();
    highlightTime();
    const now=performance.now();
    if(settle||selected!==here().index||now-lastPaint>1000){paint();lastPaint=now}
    if(settle||now-lastFlush>5000){progress.flush();lastFlush=now}
  }
  function restore(){
    const first=resumeChapter();
    if(!preview && first && video.currentTime<1 && !video.seeking && (first.start||state(first).resume)){
      video.currentTime=first.start+state(first).resume;
    }
    paint();highlightTime();
  }
  const setOrientation=()=>root.classList.toggle('ep-portrait',video.videoHeight>video.videoWidth);
  setOrientation();video.addEventListener('loadedmetadata',setOrientation,{signal});
  if(overlay)dismiss=topicSheet({video,root,list,search,signal});
  else container.append(root);
  for(const name of ['playing','timeupdate','seeked'])video.addEventListener(name,()=>sample(),{signal});
  for(const name of ['seeking','ratechange','waiting'])video.addEventListener(name,tracker.reset,{signal});
  for(const name of ['pause','ended'])video.addEventListener(name,()=>sample(true),{signal});
  document.addEventListener('visibilitychange',()=>{tracker.reset();progress.flush()},{signal});
  window.addEventListener('pagehide',()=>sample(true),{signal});
  signal.addEventListener('abort',()=>{sample(true);root.remove()},{once:true});
  if(video.readyState>=1)restore();
  else {paint();video.addEventListener('loadedmetadata',restore,{once:true,signal})}
}

function style(){
  if(document.getElementById('tmm-episode-style'))return;
  const css=el('style');css.id='tmm-episode-style';
  css.textContent=`
.ep,.ep *{box-sizing:border-box}
.ep{--accent:#075e50;--muted:#516963;--line:#d5e5de;color:#13392f;background:#fff;margin:12px 0 0;padding:0;border:1px solid var(--line);border-radius:16px;min-width:0;font:500 14px/1.35 Inter,"Anek Bangla",system-ui,sans-serif;overflow:hidden;text-align:left;container-type:inline-size}
.ep [hidden],.ep .ep-note:empty{display:none!important}
.ep .ep-top{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#eef7f2;color:#123e34}
.ep .ep-top strong{flex:1;min-width:0;font-size:15px;line-height:1.28;overflow-wrap:anywhere}
.ep .ep-badge{font:600 12px/1.4 Inter,system-ui,sans-serif;color:var(--accent);white-space:nowrap;font-variant-numeric:tabular-nums}
.ep .ep-body{padding:10px 12px}
.ep .ep-auto{display:flex;align-items:center;gap:12px;padding:10px 12px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.ep .ep-auto div{flex:1;min-width:0}
.ep .ep-auto strong{font-size:14px;color:var(--accent)}
.ep .ep-auto small{display:block;color:var(--muted);font:500 13px/1.35 Inter,system-ui,sans-serif;margin-top:3px}
.ep .ep-auto progress{display:block;accent-color:var(--accent);height:6px;width:100%;margin-top:7px}
.ep .ep-tools,.ep .ep-line{display:flex;align-items:center;gap:6px}
.ep .ep-tools{flex-wrap:wrap}
.ep .ep-import{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px}
.ep .ep-import small{flex:1;min-width:80px;color:var(--muted);font-size:13px}
.ep.ep .ep-import button{padding-inline:7px;min-height:38px}
.ep .ep-label{display:grid;gap:4px;font-size:13px;font-weight:650}
.ep .ep-hint,.ep .ep-note{margin:8px 0;color:var(--muted);font-size:13px;line-height:1.4}
.ep .ep-note{margin:4px 12px 12px;color:#913412}
.ep.ep input,.ep.ep button{margin:0;min-height:44px;height:auto;width:auto;border:1px solid var(--line);border-radius:10px;box-shadow:none;background:#fff;color:var(--accent);font:600 13px/1.3 Inter,"Anek Bangla",system-ui,sans-serif;letter-spacing:normal;padding:7px 10px;touch-action:manipulation;transform:none;text-transform:none}
.ep.ep input{width:100%;min-width:0;color:#142f29;font-size:16px;font-weight:500;cursor:text}
.ep.ep button{cursor:pointer;white-space:normal}
.ep.ep button:hover{background:#edf6f1}
.ep.ep :is(input,button):focus-visible{outline:2px solid #197056;outline-offset:-3px}
.ep.ep button:disabled{opacity:.5;cursor:default}
.ep.ep .ep-tools button{flex:1}
.ep.ep .ep-primary,.ep.ep .ep-primary:hover{color:white;background:var(--accent);border-color:var(--accent)}
.ep.ep .ep-count{width:54px}
.ep.ep .ep-time{width:96px;font-size:14px;font-variant-numeric:tabular-nums;text-align:center;padding:6px}
.ep.ep .ep-time[readonly]{border-color:transparent;background:#f5f8f6}
.ep.ep .ep-preview{padding:4px 0;text-align:left;min-width:62px;border:0}
.ep.ep .ep-preview:before{content:'';display:inline-block;border:5px solid transparent;border-left:7px solid currentColor;border-right-width:0;margin-right:5px}
.ep.ep .ep-remove{width:44px;font-size:20px;align-self:center}
.ep .ep-line{padding:6px 0;border-top:1px solid var(--line)}
.ep .ep-preview small,.ep .ep-copy small{display:block;color:var(--muted);font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;margin-top:3px}
.ep.ep .ep-topic{flex:1;font-size:14px}
.ep .ep-track{display:flex;gap:3px;margin:12px 0 8px;overflow:hidden;border-radius:4px}
.ep .ep-track span{height:6px;background:#08715a}
.ep .ep-track span:nth-child(even){background:#89baad}
.ep .ep-list{position:relative;max-height:min(32dvh,270px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
.ep-play .ep-list{max-height:min(29dvh,188px)}
.ep.ep .ep-row{display:flex;align-items:center;position:relative;gap:10px;padding:10px 12px;width:100%;border:0;border-radius:0;text-align:left;color:#16372e}
.ep.ep .ep-row[aria-current]{background:#f2faf6}
.ep .ep-index{background:#edf2f0;color:#526960;border-radius:50%;display:grid;place-items:center;flex:none;width:32px;height:32px;font-size:12px}
.ep [aria-current] .ep-index{background:var(--accent);color:white}
.ep .ep-copy{flex:1;overflow-wrap:anywhere}
.ep .ep-state{font-size:12px;color:#536760;font-weight:500;text-align:right;font-variant-numeric:tabular-nums}
.ep [aria-current] .ep-state,.ep [data-seen=true] .ep-state{color:var(--accent);font-weight:700}
.ep [data-seen=true] .ep-state:before{content:'';display:inline-block;border:solid currentColor;border-width:0 2px 2px 0;width:4px;height:8px;transform:rotate(45deg);margin-right:6px}
.ep .ep-meter{position:absolute;bottom:0;left:0;right:0;height:3px}
.ep .ep-meter span{display:block;background:#1f946e;height:100%}
:is(.fvp-card,.quiz-video-dialog).mb-film-view[role=dialog]:has(.ep-play){--reserved:clamp(246px,42dvh,376px)}
.fvp-card:not(.mb-film-view):has(.ep-play) video{max-height:48dvh;aspect-ratio:auto}
.ep .ep-group+.ep-group{border-top:1px solid var(--line)}
.ep .ep-topics{margin-top:10px;border-top:1px solid var(--line)}
.ep .ep-topics summary{cursor:pointer;min-height:44px;padding:12px 0;font-weight:700;color:var(--accent)}
.ep .ep-topics textarea{display:block;width:100%;margin-bottom:8px;resize:vertical;min-height:90px;padding:9px;border:1px solid #aacfc0;border-radius:10px;background:white;color:#13392f;font:500 16px/1.5 Inter,"Anek Bangla",system-ui,sans-serif}
.ep .ep-topics .ep-tools input{flex:2;min-width:120px}
.ep .ep-topics .ep-label{margin-top:10px}
.ep.ep .ep-tags{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,213px),1fr));gap:7px;align-content:start;margin:0;padding:8px 10px 12px}
.ep.ep .ep-topics .ep-tags{max-height:160px;overflow:auto;padding:8px 0 0}
.ep.ep .ep-topics .ep-tags:empty{display:none}
.ep.ep .ep-tag{display:flex;align-items:center;gap:8px;text-align:left;padding:6px 8px;min-width:0;font:500 14px/1.4 Inter,"Anek Bangla",system-ui,sans-serif;color:#193e35;border-radius:12px}
.ep .ep-tag .ep-stamp{flex:none;padding:4px;width:54px;text-align:center;border-radius:7px;font:650 13px/1.4 Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums;background:#eaf5f1;color:#096552}
.ep .ep-tag b{overflow-wrap:anywhere;font-weight:600;min-width:0}
.ep .ep-bn{display:block;color:#386654;font:500 15px/1.35 "Anek Bangla",system-ui,sans-serif}
.ep .ep-copy .ep-bn{font-weight:600}
.ep .ep-copy b{font-weight:inherit}
.ep.ep .ep-tag[aria-current]{background:#edf9f5;border-color:#15806c;color:#075646}
.ep .ep-tag[aria-current] .ep-stamp{background:#096552;color:#fff}
.ep.ep .ep-search{width:calc(100% - 20px);margin:7px 10px 4px;min-height:40px}
.ep.ep .ep-cues{display:grid;gap:4px;max-height:170px;overflow:auto;margin-top:8px}
.ep.ep .ep-cues button{text-align:left;overflow-wrap:anywhere}
.ep.ep .ep-tools{gap:5px}
.ep.ep .ep-tools button{min-width:82px;padding-inline:5px}
.ep .ep-hint{text-align:left}
.ep-play.ep .ep-hint{margin-inline:12px}
.ep.ep .ep-copy strong{font-size:14px}
.ep .ep-topics .ep-note{margin-inline:0}
:is(.fvp-card,.quiz-video-dialog).mb-film-view[role=dialog]:has(.ep-filter){--reserved:clamp(300px,50dvh,444px)}
@media(min-width:780px) and (min-height:521px){
 :is(.fvp-card,.quiz-video-dialog)[role=dialog]:has(.ep-portrait):not(:has(.quiz-video-management>*)):not(:has(video[hidden])){
   width:min(100%,1080px);display:grid;grid-template-columns:minmax(0, .8fr) minmax(0,1.2fr);align-items:center;column-gap:20px;
   --reserved:148px;
   &>*{grid-column:1/-1}
   &>.mb-cinema,&>video{grid-area:2/1/3/2;max-height:calc(100dvh - 182px);object-fit:contain}
   &>video{width:100%;margin:0 auto}
   &>div:has(>.ep-portrait){grid-area:2/2/3/3;min-width:0}
   &>.quiz-video-question{grid-row:3}
   &>[role=status]:empty{display:none}
   & .ep-portrait{margin-top:0}
   & .ep-portrait .ep-list{max-height:calc(100dvh - 266px)}
 }
}
@media(max-width:779px) and (min-height:521px){
 :is(.fvp-card,.quiz-video-dialog).mb-film-view[role=dialog]:has(.ep-portrait){
   width:min(100%,510px);--reserved:348px
 }
 :is(.fvp-card,.quiz-video-dialog).mb-film-view[role=dialog]:has(.ep-portrait.ep-filter){--reserved:404px}
 .mb-film-view[role=dialog]:has(.ep-portrait)>.mb-cinema:not(:fullscreen) .mb-film-controls{padding-block:0}
 .mb-film-view[role=dialog]:has(.ep-portrait)>.mb-cinema:not(:fullscreen) button[data-key=play]{width:46px;height:46px}
 .mb-film-view[role=dialog]:has(.ep-portrait)>[role=status]:empty{display:none}
 .mb-film-view[role=dialog] .ep-portrait{margin-top:5px}
 .mb-film-view[role=dialog] .ep-portrait .ep-list{max-height:min(23dvh,184px)}
 :is(.fvp-card,.quiz-video-dialog):not(.mb-film-view):has(.ep-portrait)>video{max-height:42dvh;object-fit:contain}
}
/* Use the unused width on a phone held sideways. The player and index can both stay in view. */
@media(max-height:520px) and (min-width:680px){
 :is(.fvp-card,.quiz-video-dialog)[role=dialog]:not(.mb-film-view):has(>video:not([hidden])):has(.ep-play):not(:has(.quiz-video-management>*)){
   display:grid;grid-template-columns:minmax(0,1.35fr) minmax(265px,1fr);
   width:min(100%,1080px);align-items:start;gap:6px 12px;padding:10px;
   &>*{grid-column:1/-1;margin:0}
   &>video{grid-area:2/1/3/2;max-height:calc(100dvh - 112px)}
   &>.quiz-video-question{grid-area:3/1/4/2;max-height:3em;overflow:auto}
   &>div:has(>.ep-play){grid-area:2/2/4/3;min-width:0}
   &>.quiz-video-status:empty,&>[role=status]:empty{display:none}
   & .ep-play{margin-top:0}
   & .ep-play .ep-list{max-height:max(85px,calc(100dvh - 178px))}
   & .ep-filter .ep-list{max-height:max(85px,calc(100dvh - 222px))}
 }
 :is(.fvp-card,.quiz-video-dialog).mb-film-view[role=dialog]:has(.ep-play){
   display:grid;grid-template-columns:minmax(0,1.35fr) minmax(265px,1fr);
   width:min(100%,1080px);align-items:center;column-gap:12px;--reserved:74px
 }
 .mb-film-view[role=dialog]:has(.ep-play)>*{grid-column:1/-1}
 .mb-film-view[role=dialog]:has(.ep-play)>.mb-cinema{grid-area:2/1/3/2}
 .mb-film-view[role=dialog]>div:has(>.ep-play){grid-area:2/2/3/3;min-width:0}
 .mb-film-view[role=dialog] .ep-play{margin-top:0}
 .mb-film-view[role=dialog] .ep-play .ep-list{max-height:max(90px,calc(var(--room) - 138px))}
 .mb-film-view[role=dialog] .ep-filter .ep-list{max-height:max(90px,calc(var(--room) - 192px))}
}
@container(max-width:400px){
 .ep .ep-line{display:grid;grid-template-columns:1fr 98px 44px}
 .ep.ep .ep-topic{grid-row:2;grid-column:1/-1;width:100%;font-size:16px}
 .ep.ep .ep-tools button{padding-inline:4px}
 .ep .ep-top{flex-wrap:wrap}
 .ep.ep .ep-row{padding:9px 8px;gap:7px}
 .ep .ep-state{max-width:80px}
}

@font-face{font-family:"Anek Bangla";src:url("/assets/fonts/anek-bangla/bengali-600.woff2?v=1") format("woff2");font-weight:600;font-display:swap;unicode-range:U+0980-09FF}
/* Keep the glass on the picture. The height of the controls never belongs to the index. */
.ep-host:not(.mb-cinema){position:relative}
.fvp-card.ep-host:not(.mb-film-view)>video{width:auto;max-width:100%;height:auto;aspect-ratio:auto;margin-inline:auto}
.quiz-video-dialog.ep-host:not(.mb-film-view)>video{width:auto;max-width:100%;margin-inline:auto}
.quiz-video-dialog.ep-host:not(:has(.quiz-video-management>*))>video{max-height:calc(100dvh - 214px)}
.ep-host:not(.mb-cinema):has(>.ep-frame)>video[hidden]~.ep-frame{display:none!important}
.ep-frame{position:absolute;z-index:4;pointer-events:none;box-sizing:border-box}
.ep-frame[hidden],dialog.ep-glass:not([open]){display:none!important}
.ep-frame .ep-eye,.ep-glass .ep-eye,.ep-host .ep-frame .ep-eye{
  position:absolute;z-index:2;inset:auto 9px var(--ep-bottom,8px) auto;
  box-sizing:border-box;display:grid;place-items:center;pointer-events:auto;
  width:44px;height:44px;min-height:44px;min-width:44px;margin:0;padding:0;
  color:#fff;cursor:pointer;touch-action:manipulation;transform:none;
  border-radius:50%;border:0;background:transparent;box-shadow:none;
}
.ep-frame .ep-eye::before,.ep-glass .ep-eye::before{
  content:"";position:absolute;inset:5px;border-radius:50%;pointer-events:none;
  background:rgb(4 24 23 / 18%);border:1px solid #ffffff30;transition:background .16s ease
}
.ep-eye svg{position:relative;display:block;width:24px;height:24px;pointer-events:none;filter:drop-shadow(0 1px 1.5px #031918ed)}
.ep-eye[aria-expanded="false"] .topic-eye-off,.ep-eye[aria-expanded="true"] .topic-eye-on{display:none}
.ep-frame .ep-eye:focus-visible,.ep-glass .ep-eye:focus-visible{outline:2px solid white;outline-offset:-4px}
.ep-host.ep-reading>video{filter:blur(11px) saturate(1.18);clip-path:inset(0 round 14px)}
.ep-host.ep-reading>.mb-film-controls,.ep-host.ep-reading:fullscreen>.mb-film-controls{pointer-events:none;opacity:.38}
.ep-host.ep-reading:fullscreen>.mb-film-controls{opacity:0}
dialog.ep-glass{
  position:fixed;inset:auto;max-width:none;max-height:none;min-width:0;min-height:0;
  box-sizing:border-box;margin:0;padding:0;overflow:hidden;border:0;border-radius:14px;
  color:white;isolation:isolate;color-scheme:dark;overscroll-behavior:contain;
  background:linear-gradient(165deg,rgba(8,41,33,.61),rgba(4,26,25,.54) 52%,rgba(1,21,23,.78));
  box-shadow:inset 0 0 0 1px #ffffff38;
}
.ep-glass::backdrop{background:transparent;touch-action:none;overscroll-behavior:contain}
.ep-glass .ep-drawer{width:100%;height:100%;margin:0;padding:0;border:0;position:relative;background:none;color:white;overflow:hidden;border-radius:inherit}
.ep-glass .ep-drawer .ep-top{display:none}
.ep-glass .ep-drawer .ep-list{
  position:absolute;inset:0 0 58px;max-height:none;overflow-y:auto;overflow-x:hidden;
  padding:7px 12px 18px;scroll-padding:14px;touch-action:pan-y;
  scrollbar-color:#ffffff6b transparent;overscroll-behavior:contain;
  mask-image:linear-gradient(transparent,black 10px,black calc(100% - 16px),transparent);
  -webkit-mask-image:linear-gradient(transparent,black 10px,black calc(100% - 16px),transparent)
}
.ep-glass .ep-drawer .ep-group{border:0}
.ep-glass .ep-drawer .ep-group+.ep-group{margin-top:7px}
.ep-glass .ep-drawer .ep-tags{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;padding:0}
.ep-glass .ep-drawer .ep-tag,.ep-glass .ep-drawer .ep-row:not(.ep-group-line){
  padding:10px 7px;min-height:60px;display:flex;justify-content:center;align-items:center;
  text-align:center;gap:4px;border-radius:21px;border:1px solid #ffffff5e;color:#fff;
  background:linear-gradient(155deg,#ffffff24,#ffffff0c),#071e1c4d;
  box-shadow:inset 0 1px 0 #ffffff14,0 2px 4px #031b1514;
  transition:background .16s ease,color .16s ease;
}
.ep-glass .ep-drawer .ep-tag b{display:flex;flex-direction:column;justify-content:center;gap:3px;line-height:1.26;font-size:14px;text-wrap:balance;font-weight:600;letter-spacing:0}
.ep-glass .ep-drawer .ep-tag b:has(.ep-bn){font-size:12px;font-weight:500;color:#e3f3ed}
.ep-glass .ep-drawer .ep-tag .ep-bn{order:-1;color:#fff;font:600 17px/1.2 "Anek Bangla",system-ui,sans-serif}
.ep-glass .ep-drawer .ep-tag[aria-current],.ep-glass .ep-drawer .ep-row:not(.ep-group-line)[aria-current]{
  color:#062e23;background:linear-gradient(140deg,#e1fff1fa,#aff2dada);border-color:#e4ffef;box-shadow:0 3px 14px #0932272e
}
.ep-glass .ep-drawer .ep-tag[aria-current] b,.ep-glass .ep-drawer .ep-tag[aria-current] .ep-bn,.ep-glass .ep-drawer .ep-row:not(.ep-group-line)[aria-current] :is(.ep-state,.ep-bn){color:inherit}
.ep-glass .ep-drawer .ep-row{width:100%;font-size:12px;min-height:40px;padding:5px 3px;color:#f5fff9;background:transparent;gap:7px;overflow:hidden}
.ep-glass .ep-drawer .ep-row .ep-state{color:#e1f4ef;font-size:11.5px;font-weight:600;max-width:none}
.ep-glass .ep-drawer .ep-row.ep-group-line,.ep-glass .ep-drawer .ep-row.ep-group-line:hover{background:transparent;color:#f4fffb}
.ep-glass .ep-drawer .ep-group-line .ep-index{display:none}
.ep-glass .ep-drawer .ep-row.ep-group-line[aria-current] .ep-copy{color:#b4ffdc}
.ep-glass .ep-drawer .ep-row.ep-group-line[aria-current] .ep-copy:before{
  content:'';width:6px;height:6px;border-radius:50%;background:#a2efca
}
.ep-glass .ep-drawer .ep-tag b:has(.ep-bn),.ep-glass .ep-drawer .ep-row .ep-state,.ep-glass .ep-drawer .ep-copy strong{font-family:Inter,system-ui,sans-serif}
.ep-glass .ep-drawer .ep-tag b:has(.ep-bn){font-size:11.5px;font-weight:550;letter-spacing:0}
:is(.fvp-card,.quiz-video-dialog):has(.ep-reading)>header button{opacity:.42}
@container(min-width:266px) and (max-width:539px){
 .ep-glass .ep-drawer .ep-tag:last-child:nth-child(odd){grid-column:1/-1}
}
.ep-glass .ep-drawer .ep-group-line .ep-copy{display:flex;align-items:center;gap:9px}
.ep-glass .ep-drawer .ep-group-line .ep-copy:after{content:'';flex:1;background:#ffffff42;height:1px}
.ep-glass .ep-drawer .ep-copy strong{font-size:12px;letter-spacing:.025em}
.ep-glass .ep-drawer .ep-copy .ep-bn{color:#fff;font-size:16px}
.ep-glass .ep-drawer .ep-group-line .ep-meter{display:none}
.ep-glass .ep-drawer .ep-meter span{background:#54d9ae}
.ep-glass .ep-drawer .ep-search{
  position:absolute;left:12px;bottom:10px;margin:0;padding:7px 13px;
  width:calc(100% - 78px);height:40px;min-height:40px;border-radius:24px;
  background:#041f2042;border:1px solid #ffffff57;
  font:500 16px/1.2 "Anek Bangla",system-ui,sans-serif;color:white
}
.ep-glass .ep-search::placeholder{color:#edfff9;opacity:.84;font-size:14px}
.ep-glass .ep-drawer .ep-hint{position:absolute;inset:12% 4% auto;color:white;text-align:center;pointer-events:none}
.ep-glass .ep-drawer .ep-note:not(:empty){position:absolute;bottom:55px;left:0;right:0;font-size:12px;background:#082e28;color:white;border-radius:12px;padding:6px;pointer-events:none}
.ep-glass .ep-drawer :is(input,button):focus-visible{outline:2px solid #fff;outline-offset:1px}
.ep-glass.ep-low .ep-drawer .ep-list{inset:0 59px 0 0;padding-block:6px 12px}
.ep-glass.ep-low .ep-filter .ep-list{top:44px}
.ep-glass.ep-low .ep-drawer .ep-search{bottom:auto;top:5px;height:36px;min-height:36px}
.ep-glass.ep-low .ep-drawer .ep-tag{padding-block:6px;min-height:48px}
.ep-glass.ep-low .ep-drawer .ep-group-line{min-height:28px;padding-block:2px}
@container(max-width:235px){
 .ep-glass.ep-low .ep-drawer .ep-list{inset:0 0 56px}
 .ep-glass.ep-low .ep-drawer .ep-search{bottom:11px;top:auto;left:6px;min-height:38px;width:calc(100% - 65px);padding-inline:7px}
 .ep-glass .ep-drawer .ep-tag .ep-bn{font-size:15px}
 .ep-glass .ep-drawer .ep-group-line .ep-state{font-size:10px}
 .ep-glass .ep-drawer .ep-copy strong{font-size:11px}
}
@container(max-width:265px){
 .ep-glass .ep-drawer .ep-tags{grid-template-columns:1fr}
 .ep-glass .ep-drawer .ep-list{padding-inline:7px}
}
@container(min-width:540px){
 .ep-glass .ep-drawer .ep-tags{grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:11px}
 .ep-glass .ep-drawer .ep-list{padding-inline:20px}
 .ep-glass .ep-drawer .ep-tag .ep-bn{font-size:18px}
 .ep-glass .ep-drawer .ep-tag b:has(.ep-bn){font-size:13px}
}
@media(hover:hover){
 .ep-glass .ep-drawer .ep-tag:not([aria-current]):hover{background:#ffffff30;border-color:#ffffffa8}
 .ep-glass .ep-eye:hover::before,.ep-frame .ep-eye:hover::before{background:rgb(4 24 23 / 34%)}
}
@media(prefers-reduced-motion:no-preference){
 .ep-glass[open] .ep-list{animation:ep-in .2s ease-out}
 @keyframes ep-in{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
}
@media(prefers-reduced-motion:reduce){
 .ep-frame .ep-eye::before,.ep-glass .ep-eye::before,.ep-glass .ep-drawer .ep-tag{transition:none}
}
`;
  document.head.append(css);
}
