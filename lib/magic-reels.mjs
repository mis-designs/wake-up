import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { studyChapters } from './all-study.mjs';
import { getFigureDetail } from '../figure-catalog.mjs';
import { topicImages } from './study-topic-images.mjs';
import figures from './figure-video.cjs';
import archive from './video-archive.cjs';
import theory from './classroom-video-record.cjs';

const { classroomTopics } = createRequire(import.meta.url)('../api/_all-study-theory.json');
const upper = (title='') => title.charAt(0).toUpperCase() + title.slice(1);
const fingerprint = data => createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,24);

// Read metadata only after the caller has checked the signed master session.
// A cut stays a reference. Playback still resolves the current source and enforces the interval.
export async function reelCatalogue(signal) {
  const chapters = studyChapters();
  const byTopic = new Map(), byFigure = new Map();
  for (const chapter of chapters) for (const topic of chapter.topics) {
    byTopic.set(topic.id,{topic,ch:chapter.id});
    const number = /^\/img_sign\/(\d+)\.png$/.exec(topic.figure || topic.referenceFigure)?.[1];
    if (number && !byFigure.has(number)) byFigure.set(number,topic);
  }
  const sources = await Promise.allSettled([
    archive.snapshot('figure',signal), archive.snapshot('studyTopic',signal), theory.sources(signal)
  ]);
  signal.throwIfAborted();
  const missing = ['Cartelli','Argomenti','Teoria'].filter((_,i)=>sources[i].status==='rejected');
  if (missing.length === sources.length) throw Object.assign(Error('video_storage_unavailable'),{statusCode:503});

  const available = new Map(), books = new Map(chapters.map(c=>[c.id,c]));
  function add(record,item) {
    if (!record || record.deleted || record.detached) return;
    const cut = record.cut;
    const duration = Number(cut ? cut.end - cut.start : record.duration);
    const key = fingerprint(cut ? [cut.source,cut.sourceVersion,cut.start,cut.end,cut.audio]
      : [record.objectKey || item.id, record.uploadId || record.version]);
    const old = available.get(key);
    if (old) {
      old.chapters = [...new Set([...old.chapters,...item.chapters])];
      return;
    }
    available.set(key,{...item,key,duration:Number.isFinite(duration) && duration > 0 ? duration : 0});
  }
  for (const [id,record] of sources[0].value || []) {
    const row = figures.resolveFigureVideoRow(id);
    if (!row) continue;
    const refs = figures.figureReferences(row).map(r=>String(r.chapter)).filter(ch=>books.has(ch));
    const figure = '/img_sign/'+row.number+'.png';
    const detail = getFigureDetail(figure), topic = byFigure.get(String(row.number));
    add(record,{id,type:'sign',figure,title:upper(topic?.title || detail?.italian || row.question),
      bn:topic?.titleBn || detail?.bangla || '',chapters:refs.length ? refs : ['other']});
  }
  for (const [id,record] of sources[1].value || []) {
    const match = /^topic_(\d+)_(tp\d+_[a-z0-9-]+)$/.exec(id);
    const meta = match && byTopic.get(match[2]);
    if (!meta || meta.ch !== match[1]) continue;
    const {topic,ch} = meta;
    add(record,{id,topic:topic.id,type:'photo',title:upper(topic.title),bn:topic.titleBn,
      figure:topic.figure || topic.referenceFigure || '',chapters:[ch]});
  }
  for (const record of sources[2].value || []) {
    const match = /^tv_([1-9]\d*)_([a-z0-9-]+)(?:~[a-f0-9]{24})?$/.exec(record.id);
    if (!match) continue;
    const mapped = byTopic.get(classroomTopics[match[2]]);
    const ch = mapped?.ch || (books.has(match[1]) ? match[1] : 'other');
    const name = String(record.title || '').replace(/\.mp4$/i,'').trim();
    add(record,{id:record.id,type:'book',chapters:[ch],title:upper(name || mapped?.topic.title || match[2].replaceAll('-',' ')),
      bn:mapped?.topic.titleBn || books.get(ch)?.titleBn || ''});
  }
  const items = [...available.values()].sort((a,b)=>(Number(a.chapters[0]) || 100)-(Number(b.chapters[0]) || 100));
  // topicImages shares one dictionary index across all lookups, never the pictures.
  await Promise.all(items.filter(r=>r.type==='photo' && !r.figure).map(async item=>{
    try {
      const images = await topicImages({id:item.topic,title:item.title});
      if (images.length) item.photo = images[0].id;
    } catch { /* The local chapter cover remains available without the optional dictionary. */ }
  }));
  signal.throwIfAborted();
  const used = new Set(items.flatMap(item=>item.chapters));
  const sections = chapters.filter(c=>used.has(c.id)).map(c=>({id:c.id,title:c.title,bn:c.titleBn}));
  if (used.has('other')) sections.push({id:'other',title:'Altri video',bn:'অন্যান্য ভিডিও'});
  return {items,sections,missing};
}
