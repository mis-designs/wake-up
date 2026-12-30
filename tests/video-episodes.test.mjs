import test from 'node:test';
import assert from 'node:assert/strict';
import videoApi from '../lib/quiz-video.cjs';
import figures from '../lib/figure-video.cjs';
import index from '../lib/video-series.cjs';
import fixture from './fixtures/video-r2.cjs';
import {divide,embeddedIndex,importedIndex,parseTopics,partition,pictureBounds,seconds,subtitleCues,validate} from '../video-episodes.mjs';
import {createVideoProgress} from '../video-progress.mjs';
import {speechTopics} from '../video-speech-topics.mjs';

const draft={title:'Le curve',parts:divide(720,3),topics:parseTopics('4:57 বাঁক\n0:03 Introduzione',720)};
function session(row=figures.resolveFigureVideoRow('fv_1')){
  const f=fixture.storageFixture();
  const service=videoApi.makeService({storage:f.storage,bucket:'fixture',secret:'test',sign:f.sign});
  const run=(action,data={},master=true)=>service({action,row,master,allowFigureRead:true,owner:'admin',data});
  const create=(data={})=>run('createQuizVideoUpload',{bytes:64,mime:'video/mp4',duration:720,series:draft,...data});
  async function upload(){
    const ticket=await create(), buffer=Buffer.alloc(64);
    buffer.write('ftyp',4);
    f.put(new URL(ticket.uploadUrl).pathname.slice('/r2/'.length),buffer);
    return series=>run('confirmQuizVideoUpload',{uploadToken:ticket.uploadToken,series});
  }
  return {run,create,upload,f};
}

test('the glass index covers only the film in portrait, landscape and letterboxed players',()=>{
  const phone={left:15,top:60,width:360,height:640};
  assert.deepEqual(pictureBounds(phone,1080,1920),{x:15,y:60,width:360,height:640});
  assert.deepEqual(pictureBounds(phone,1920,1080),{x:15,y:278.75,width:360,height:202.5});
  assert.deepEqual(pictureBounds({left:0,top:0,width:1280,height:720},1080,1920),{x:437.5,y:0,width:405,height:720});
  assert.equal(pictureBounds(phone,0,0),null);
  assert.equal(pictureBounds({...phone,height:0},1920,1080),null);
});

test('editable time points, bilingual tags and optional local subtitle selection',()=>{
  assert.deepEqual(draft.parts.map(p=>p.start),[0,240,480]);
  assert.equal(seconds('03:59'),239);
  assert.equal(parseTopics('০৩:৫৯ বাম দিকে',720)[0].start,239);
  assert.ok(Number.isNaN(seconds('2:60')));
  assert.equal(draft.topics[1].start,297);
  assert.deepEqual(subtitleCues('WEBVTT\n\n00:04.231 --> 00:07.600\n<b>La curva</b>\n\na\n00:15:00.010 --> 00:16:00.010\nFuori',720),[{start:4.231,label:'La curva'}]);
  assert.deepEqual(subtitleCues('1\r\n00:01:35,123 --> 00:01:41,456\r\nডান দিকে\r\nবাঁক',720),[{start:95.123,label:'ডান দিকে বাঁক'}]);
  assert.throws(()=>parseTopics('1:02 Uno\n01:02 Due',720));
  assert.throws(()=>parseTopics('12:00 Fine',720));
  assert.throws(()=>validate([{start:0},{start:719}],720));
  assert.throws(()=>divide(720,25));
  for (const parts of [[{start:1},{start:5}],[{start:0},{start:4}],[{start:0},{start:716}]])assert.throws(()=>index.normalize({...draft,parts},720));
  assert.throws(()=>index.normalize({...draft,topics:[{start:-9,label:'No'}]},720));
  assert.throws(()=>index.normalize({...draft,topics:Array.from({length:64},(_,start)=>({start,label:'ব'.repeat(100)}))},720));
  assert.deepEqual(index.normalize({...draft,parts:[{start:0}]},720).parts,[{start:0,label:''}]);
  assert.deepEqual(index.playback({series:{},uploadId:'broken'}),{});
});

test('importing bilingual chapter data keeps the original timing through a save',()=>{
  const chapters=[{start:0,end:71.8,title:'Prima'},{start:71.8,end:89.76,title:'Seconda'},{start:89.76,end:720,title:'Curva • বাঁক'}];
  const value=importedIndex({chapters},720,'Le curve');
  assert.equal(seconds('১:২৯,৭৬'),89.76);
  assert.equal(parseTopics('1:29,760 Curva',720)[0].start,89.76);
  assert.equal(value.topics[2].start,89.76);
  value.parts=[{start:0,label:'Prima'},{start:89.76,label:'Seconda'}];
  assert.deepEqual(index.normalize(importedIndex(value,720),720),value);
  assert.throws(()=>importedIndex({chapters},700,'Errore'));
  assert.throws(()=>importedIndex({...value,duration:50},720));
  assert.throws(()=>importedIndex({...value,topics:[{start:-5,label:'No'}]},720));
  assert.throws(()=>index.normalize({...value,topics:[{start:89.76543,label:'No'}]},720));
  assert.throws(()=>index.normalize({...value,topics:[{start:'0',label:'No'}]},720));
});

test('MP4 auto-detection reads a bounded chapter box, never the film payload',async()=>{
  const box=(name,...payload)=>{
    const data=Buffer.concat([Buffer.alloc(4),Buffer.from(name),...payload]);
    data.writeUInt32BE(data.length);return data;
  };
  const entry=(t,name)=>{
    const bytes=Buffer.from(name);
    const header=Buffer.alloc(9);header.writeBigUInt64BE(BigInt(t)*10000n);header[8]=bytes.length;
    return Buffer.concat([header,bytes]);
  };
  const table=box('chpl',Buffer.from([1,0,0,0,0,0,0,0,2]),entry(0,'Ciao'),entry(89760,'Curva • বাঁক'));
  const media=box('mdat',Buffer.alloc(750000));
  const file=new Blob([media,box('moov',box('udta',table))]);
  let size=0;
  const wrapped={size:file.size,slice(a,b){size+=b-a;return file.slice(a,b)}};
  const parsed=await embeddedIndex(wrapped,120,'Test');
  assert.equal(parsed.topics[1].start,89.76);
  assert.equal(parsed.topics[1].label,'Curva • বাঁক');
  assert.ok(size<200);
  assert.equal(await embeddedIndex(new Blob([media]),120,'Test'),undefined);
  assert.equal(await embeddedIndex(file.slice(0,-1),120,'Test'),undefined);
  await assert.rejects(embeddedIndex(file,120,'Test',AbortSignal.abort()),{name:'AbortError'});
});

test('one upload, one student lookup, no private upload data, index-only changes use revision checks',async()=>{
  for(const row of [undefined,{id:'quiz-1',question:'Il veicolo può transitare?',correct:true,figure:'fig1.png'}]){
    const {run,upload,f}=session(row);
    await assert.rejects(run('saveVideoSeries',{series:draft},false),/master_admin_required/);
    assert.equal(f.calls.length,0);
    const confirm=await upload();
    await assert.rejects(confirm({...draft,title:'Alterato'}),/video_series_invalid/);
    const saved=await confirm(draft);
    const before=f.calls.length;
    const viewed=await run('getQuizVideo',{},false);
    assert.equal(f.calls.length-before,1);
    assert.deepEqual(viewed.series,saved.series);
    assert.equal(viewed.series.topics[1].label,'বাঁক');
    assert.equal(viewed.revision,undefined);
    assert.equal(viewed.archive,undefined);
    assert.equal(viewed.canUpload,false);
    const change=async(expectedRevision,series)=>run('saveVideoSeries',{expectedRevision,series});
    const edited=await change(saved.revision,{...draft,topics:[]});
    assert.equal(edited.series.id,viewed.series.id);
    assert.equal(edited.url,viewed.url);
    await assert.rejects(change(saved.revision,draft),/video_changed/);
    if(row)await assert.rejects(change(edited.revision,null),/video_series_invalid/);
    const split=await change(edited.revision,{...draft,parts:divide(720,4)});
    assert.notEqual(split.series.id,viewed.series.id);
    if(!row)assert.equal((await change(split.revision,null)).series,undefined);
    assert.equal(f.calls.slice(before).filter(c=>c.name==='CopyObjectCommand').length,0);
  }
});

test('long figure lessons allow an optional index and preserve standard limits elsewhere',async()=>{
  const {create}=session();
  await create({series:null});
  await assert.rejects(session({id:'quiz-1',question:'Il veicolo può transitare?',correct:true,figure:'fig1.png'}).create({series:null}),/video_duration_invalid/);
  await assert.rejects(create({duration:3601}),/video_duration_invalid/);
  await assert.rejects(create({bytes:512*1024*1024+1}),/video_size_invalid/);
  await create({bytes:512*1024*1024,duration:3600});
});

test('a short heavy video remains a single file for questions and figures, with no made-up parts',async()=>{
  for(const row of [undefined,{id:'q1',question:'Questa strada è aperta?',correct:true,figure:'fig1.png'}]){
    const {create,run}=session(row);
    const data={bytes:378138185,duration:82,series:null};
    const ticket=await create(data);
    assert.ok(ticket.uploadUrl);
    await assert.rejects(run('createQuizVideoUpload',{...data,mime:'video/mp4'},false),/master_admin_required/);
    await assert.rejects(create({...data,bytes:512*1024*1024+1}),/video_size_invalid/);
    await assert.rejects(create({...data,originalBytes:512*1024*1024+1}),/video_size_invalid/);
    await assert.rejects(run('confirmQuizVideoUpload',{uploadToken:ticket.uploadToken}),/video_upload_not_received/);
    await assert.rejects(create({...data,mime:'video/webm'}),/video_mp4_required/);
  }
  assert.throws(()=>videoApi.uploadMetadata({bytes:378138185,duration:82,mime:'video/mp4'}),/video_size_invalid/);
  await assert.rejects(session({mediaType:'theory',id:'tv_1_lezione'}).create({bytes:378138185,duration:82,series:null}),/video_size_invalid/);
});

test('labels come from different spoken topics, never a placeholder or the transcript',()=>{
  const question=[{start:1.75,label:'Adesso parliamo della frenata'},{start:3,label:'Il freno'},{start:42.33,label:'এবার ওভারটেক নিয়ে কথা বলব।'}];
  assert.deepEqual(speechTopics(question,60),[
    {start:1.75,label:'Frenata • ব্রেক করা'},{start:42.33,label:'Sorpasso • ওভারটেক'}]);
  assert.deepEqual(speechTopics(question.slice(0,2),90),[]);
  assert.deepEqual(speechTopics(question,32),[]);
  assert.deepEqual(speechTopics([{start:0,label:'Non è ancora ora.'}],80),[]);
  const chapter=importedIndex({chapters:speechTopics(question,90).map(({start,label})=>({start,title:label}))},90,'Esempio');
  assert.equal(chapter.parts.length,1);
  assert.deepEqual(index.normalize(chapter,90),chapter);
});

test('Bengali sign cues combine opposite directions and keep the sustained explanation',()=>{
  const cues=[
    {start:24,label:'সামনে ডানদিকে বিপদজনক মোড়।'},
    {start:33,label:'এবার বাম দিকে বিপদজনক মোড়।'},
    {start:59,label:'বৃষ্টি নেই।'},
    {start:123,label:'একটা মোটরসাইকেল চলছে।'},
    {start:127,label:'ওভারটেক করা যাবে?'},
    {start:132,label:'ওভারটেক নিয়ে প্রশ্ন।'},
    {start:210,label:'সামনে কম দেখা যায়।'}
  ];
  const tags=speechTopics(cues,260);
  assert.deepEqual(tags.map(t=>t.start),[24,127,210]);
  assert.match(tags[0].label,/^Curva a destra e a sinistra • /);
  assert.match(tags[1].label,/^Sorpasso • /);
  assert.match(tags[2].label,/^Visibilità • /);
  assert.ok(tags.every(t=>!/[|{}]/.test(t.label)));
});

test('speech timestamps respect separated topics and repeated mentions',()=>{
  const inOrder=speechTopics([{start:2,label:'Il sorpasso'},{start:3,label:'Un limite di velocità'},
    {start:98.1,label:'Prima del sorpasso'},{start:99.5,label:'Controlla il sorpasso'},{start:170,label:'Distanza di sicurezza'}],195);
  assert.deepEqual(inOrder.map(c=>c.start),[3,98.1,170]);
  assert.match(inOrder[0].label,/^Limiti di velocità/);
});

test('reopening resumes the latest incomplete part even after going backwards',()=>{
  let now=100;
  const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const open=()=>createVideoProgress(storage,'account',new Set(['lesson-0','lesson-1','lesson-2']),()=>++now);
  const progress=open(),lesson={...draft,id:'lesson'};
  const {record}=partition(lesson,720,progress);
  record(0,3);progress.checkpoint('lesson-0',3,240);
  record(319,323);progress.checkpoint('lesson-1',83,240);
  progress.flush();
  assert.equal(partition(lesson,720,open()).resumeChapter().index,1);
  progress.checkpoint('lesson-0',1,240);
  progress.flush();
  assert.equal(partition(lesson,720,open()).resumeChapter().index,0);
});

test('only covered seconds count as watched, repeated intervals and jumps are not double counted',()=>{
  const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const lesson={...draft,id:'episode'};
  const create=scope=>createVideoProgress(storage,scope,new Set(['episode-0','episode-1','episode-2']));
  const progress=create('account1');
  const {chapters,record,state}=partition(lesson,720,progress);
  progress.checkpoint(chapters[2].id,239,240);
  assert.deepEqual(state(chapters[2]),{complete:false,resume:0,seconds:0});
  record(0,20);record(0,20);record(235,246);
  assert.equal(state(chapters[0]).seconds,25);
  assert.equal(state(chapters[1]).seconds,6);
  progress.checkpoint(chapters[1].id,6,240);
  record(20,216);progress.flush();
  assert.ok(state(chapters[0]).complete);
  assert.equal(partition(lesson,720,create('account1')).state(chapters[1]).resume,6);
  assert.equal(partition(lesson,720,create('account2')).state(chapters[1]).resume,0);
});
