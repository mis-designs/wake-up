'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {storageFixture} = require('./fixtures/video-r2.cjs');
const {makeService,identity} = require('../lib/quiz-video.cjs');
const {location} = require('../lib/video-archive.cjs');
const theory = require('../lib/classroom-video-record.cjs');
const {reader} = require('../lib/study-topic-stream.cjs');
const row = {mediaType:'studyTopic',chapter:'1',id:'topic_1_tp0019_banchina',topicId:'tp0019_banchina',question:'Banchina'};
const version = crypto.randomUUID();
const topic = row;
const figure = require('../lib/figure-video.cjs').resolveFigureVideoRow('fv_1');
function setup(t,source,row=topic) {
  const isFigure = row.mediaType==='figure';
  const f = storageFixture(), target = identity(row);
  const handle = makeService({...f,bucket:'test',secret:'test'});
  const isTheory = source.startsWith('tv_');
  const id = isTheory ? identity({mediaType:'theory',id:source}) : location(source);
  const value = {key:id.key,objectKey:id.prefix+'/'+version+'.mp4',duration:153.173333,bytes:1024,uploadId:version};
  if(isTheory) t.mock.method(theory,'read',async key=>{assert.equal(key.key,id.key);return {value,etag:'v'};});
  else f.put(id.prefix+'/current.json',JSON.stringify(value),'application/json');
  const cut = {source,sourceVersion:version,start:52.58,end:153.173333,audio:true};
  const revision = ()=>f.objects.get(target.prefix+'/current.json')?.etag ?? null;
  const save = (extra={},master=true)=>handle({row,action:isFigure?'saveFigureCut':'saveStudyTopicCut',master,data:{...cut,expectedRevision:revision(),...extra}});
  const view = (master=false)=>handle({row,action:'getQuizVideo',master,allowFigureRead:isFigure});
  const play = (cutId)=>handle({row,action:isFigure?'playFigureCut':'playStudyTopicCut',allowFigureRead:isFigure,data:{cutId,start:0,end:500,source:'fv_22'},streamCut:s=>s.cut});
  const remove = ()=>handle({row,action:'deleteQuizVideo',master:true,data:{expectedRevision:revision(),operationId:crypto.randomUUID()}});
  return {f,target,id,cut,save,view,play,remove};
}
for(const source of ['tv_1_marciapiede','fv_23','vg_'+'c'.repeat(64),'topic_1_tp0020_marciapiede',row.id]) {
  test('only metadata saved, only approved interval served for '+source,t=>{
    return checkSource(t,source);
  });
}
for(const source of ['tv_1_marciapiede','fv_23','vg_'+'c'.repeat(64),row.id,figure.id]) {
  test('figure editor saves a reference and streams the selected range from '+source,t=>checkSource(t,source,figure));
}
async function checkSource(t,source,row=topic) {
  const {f,target,cut,save,view,play,remove} = setup(t,source,row);
  await assert.rejects(save({},false),/master_admin_required/);
  assert.equal(f.calls.length,0);
  const result = await save();
  assert.deepEqual(result.cut,cut);
  assert.ok(result.saved && result.cutId && result.revision);
  assert.equal((await save()).cutId,result.cutId);
  assert.equal(f.calls.filter(c=>c.name==='PutObjectCommand').length,1);
  assert.deepEqual(await view(),{available:true,canUpload:false,duration:cut.end-cut.start,cutId:result.cutId});
  assert.deepEqual(await play(result.cutId),cut);
  await assert.rejects(save({expectedRevision:null}),/video_changed/);
  const changed = await save({audio:false,end:60});
  await assert.rejects(play(result.cutId),/video_changed/);
  assert.deepEqual(await play(changed.cutId),{...cut,audio:false,end:60});
  await remove();
  assert.equal((await view()).available,false);
  await assert.rejects(play(changed.cutId),/video_changed/);
  assert.ok(f.calls.every(c=>c.key.endsWith('/current.json') && (c.name==='GetObjectCommand' ||
    (c.name==='PutObjectCommand' && c.key===target.prefix+'/current.json'))));
  if(source===row.id)assert.ok(JSON.parse(f.objects.get(target.prefix+'/current.json').body).objectKey);
}
test('invalid ranges and stale sources cannot play or publish',async t=>{
  const {f,id,save,view,play} = setup(t,'fv_23');
  for (const edit of [{start:-1},{end:154},{end:5},{audio:'true'},{source:'https://invalid'},{sourceVersion:crypto.randomUUID()}]) {
    await assert.rejects(save(edit));
  }
  const result = await save();
  const key=id.prefix+'/current.json', record=JSON.parse(f.objects.get(key).body);
  f.put(key,JSON.stringify({...record,uploadId:crypto.randomUUID()}),'application/json');
  assert.deepEqual(await view(),{available:false,canUpload:false});
  assert.equal((await view(true)).sourceChanged,true);
  await assert.rejects(play(result.cutId),/scene_source_changed/);
  f.objects.delete(key);
  await assert.rejects(play(result.cutId),/scene_source_changed/);
});
test('protected random access verifies each tag including the partial final block',async()=>{
  const plain=crypto.randomBytes(2*theory.BLOCK+219);
  const key=crypto.randomBytes(32),nonce=crypto.randomBytes(8), encrypted=[];
  for(let i=0;i<3;i++){
    const iv=Buffer.alloc(12);nonce.copy(iv);iv.writeUInt32BE(i,8);
    const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
    encrypted.push(cipher.update(plain.subarray(i*theory.BLOCK,(i+1)*theory.BLOCK)),cipher.final(),cipher.getAuthTag());
  }
  const raw=Buffer.concat(encrypted), file={bytes:raw.length,objectKey:'private.mp4',
    protection:{version:1,key:key.toString('hex'),nonce:nonce.toString('hex'),plainBytes:plain.length}};
  const create = ()=>reader({file,bytes:plain.length},async({Range})=>{
    const [a,b]=Range.slice(6).split('-').map(Number);
    return {Body:{transformToByteArray:async()=>raw.subarray(a,b+1)}};
  },new AbortController().signal);
  const read=create();
  assert.deepEqual(await read(2*theory.BLOCK,plain.length-1),plain.subarray(2*theory.BLOCK));
  assert.deepEqual(await read(theory.BLOCK-24,theory.BLOCK+24),plain.subarray(theory.BLOCK-24,theory.BLOCK+25));
  raw[raw.length-1]^=1;
  await assert.rejects(create()(2*theory.BLOCK,plain.length-1),/video_file_invalid/);
});
