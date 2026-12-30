'use strict';
const theory = require('./classroom-video-record.cjs');
const fail = (message, statusCode = 409) => Object.assign(Error(message), { statusCode });
function selection(data) {
  const {source, sourceVersion, start, end, audio} = data || {};
  if (typeof source !== 'string' || source.length > 150 || typeof sourceVersion !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(sourceVersion) || typeof audio !== 'boolean' ||
      !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end-start > 3600) {
    throw fail('invalid_clip',400);
  }
  return {source, sourceVersion, start, end, audio};
}

// Only resolve real, immutable upload versions. Never traverse another lesson's
// playback settings or accept a path / playback URL supplied by the browser.
async function resolve(input, records, current, signal) {
  const cut = selection(input);
  if(cut.source.startsWith('fv_') && cut.source.includes('~') && cut.source.split('~')[1]!==cut.sourceVersion)throw fail('scene_source_changed');
  const isTheory = cut.source.startsWith('tv_');
  const id = isTheory
    ? require('./quiz-video.cjs').identity({mediaType:'theory',id:cut.source})
    : require('./video-archive.cjs').location(cut.source);
  const row = !isTheory && records.readSource ? await records.readSource(id,signal)
    : current?.value.key === id.key ? current : await (isTheory ? theory : records).read(id,signal);
  const file = require('./figure-parts.cjs').entries(row?.value).find(v=>v.objectKey===id.prefix+'/'+cut.sourceVersion+'.mp4');
  if (!file || file.deleted || file.key !== id.key ||
      file.objectKey !== id.prefix + '/' + cut.sourceVersion + '.mp4' ||
      (file.uploadId && file.uploadId !== cut.sourceVersion)) {
    throw fail('scene_source_changed');
  }
  if (!Number.isFinite(file.duration) || cut.end > file.duration) throw fail('invalid_clip',400);
  const bytes = file.protection?.plainBytes ?? file.bytes;
  if (!Number.isSafeInteger(bytes) || bytes < 32 || bytes > 512*1024*1024 ||
      (file.protection && theory.storedBytes(bytes) !== file.bytes)) throw fail('video_file_invalid');
  if (file.protection) theory.checkEnvelope(file.protection,bytes);
  return {cut,file,bytes};
}

async function update({stored, records, id, row, data, now, uuid, signal, remove}) {
  const old = stored?.value;
  if (remove && old?.detached && old.deleteId === data.operationId) return stored;
  if (data.expectedRevision !== (stored?.etag || null)) throw fail('video_changed');
  if (old?.retiredObjectKey || old?.retiredThumbnailKey) throw fail('video_cleanup_required');
  const stamp = new Date(now()).toISOString();
  // An existing upload in this topic can itself be a source for other topics.
  // Editing or detaching a link must never retire that upload.
  const value = old && !old.deleted && old.objectKey ? {...old} : {
    key:id.key,mediaType:row.mediaType,
    ...(row.mediaType==='figure' ? {figure:row.figure,figureNumber:row.number} : {chapter:row.chapter,topicId:row.topicId}),
    question:row.question,questionId:row.id,createdAt:stamp
  };
  delete value.deleteId;
  delete value.detached;
  if (remove) {
    delete value.cut;
    delete value.cutId;
    value.detached = true;
    value.deleteId = data.operationId;
  } else {
    if (row.mediaType!=='figure' && data.end-data.start>600) throw fail('invalid_clip',400);
    const {cut} = await resolve(data, records, stored, signal);
    if (old?.cut && Object.keys(cut).every(k => cut[k] === old.cut[k])) return stored;
    value.cut = cut;
    value.cutId = uuid();
  }
  value.updatedAt = stamp;
  signal?.throwIfAborted();
  try { return await records.write(id,value,stored?.etag,signal); }
  catch (error) {
    if ([409,412].includes(error.$metadata?.httpStatusCode)) throw fail('video_changed');
    throw error;
  }
}
module.exports = {resolve,update};
