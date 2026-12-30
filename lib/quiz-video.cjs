'use strict';
const crypto = require('node:crypto');
const { getQuizAudioIdentity } = require('../quiz-audio-identity.cjs');
const { S3Client, GetObjectCommand, HeadObjectCommand, PutObjectCommand, CopyObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const protectedVideo = require('./classroom-video-record.cjs');
const { CHUNK_BYTES, createRelay } = require('./quiz-video-relay.cjs');
const { makeRecords } = require('./quiz-video-record.cjs');
const { makeThumbnails } = require('./quiz-video-thumbnail.cjs');
const cuts = require('./study-topic-cut.cjs');
const series = require('./video-series.cjs');
const parts = require('./figure-parts.cjs');
const ACTIONS = new Set(['getQuizVideo', 'saveVideoSeries', 'createQuizVideoUpload', 'uploadQuizVideoChunk', 'confirmQuizVideoUpload', 'deleteQuizVideo', 'cleanupQuizVideo', 'saveQuizVideoThumbnail', 'deleteQuizVideoThumbnail']);
const MAX_BYTES = 128 * 1024 * 1024;
const EDIT_PART = 'editFigurePart';
ACTIONS.add(EDIT_PART);
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
function identity(row) {
  if (row?.mediaType === 'studyTopic') {
    if (!/^[1-9]\d?$/.test(row.chapter) || !/^tp\d+_[a-z0-9-]+$/.test(row.topicId) || row.id !== 'topic_' + row.chapter + '_' + row.topicId) throw fail('invalid_study_selection', 404);
    return {key: crypto.createHash('sha256').update('study-topic-video-v1\x1f' + row.id).digest('hex'),
      prefix: 'xyz3d/study-topic-v1/' + row.id};
  }
  if (row?.mediaType === 'theory') {
    const match = /^tv_([1-9][0-9]*)_([a-z0-9]+(?:-[a-z0-9]+)*)(?:~([a-f0-9]{24}))?$/.exec(row.id);
    if (!match || row.id.length > 128) throw fail('lesson_not_found', 404);
    const key = crypto.createHash('sha256').update('theory-video-v1\x1f' + row.id).digest('hex');
    return {key, prefix:'xyz3d/theory-v1/' + match[1] + '/' + match[2] + (match[3] ? '/clips/' + match[3] : '')};
  }
  if (row?.mediaType === 'figure') {
    if (!/^fig[1-9][0-9]{0,4}$/.test(row.figure || '')) throw fail('video_question_unavailable',404);
    const key = crypto.createHash('sha256').update('figure-video-v1\x1f'+row.figure).digest('hex');
    return {key, prefix:`xyz3d/figure-v1/${row.figure}`};
  }
  if (!row || typeof (row.question ?? row.q) !== 'string') throw fail('video_question_unavailable', 404);
  const raw = row.correct ?? row.a;
  const answer = [true, 1, '1'].includes(raw) ? 1 : [false, 0, '0'].includes(raw) ? 0 : null;
  if (answer === null) throw fail('video_answer_unavailable', 409);
  const audio = getQuizAudioIdentity(row.question ?? row.q, row.figure ?? row.img ?? '');
  const key = crypto.createHash('sha256').update(`quiz-video-v1\x1f${audio.quizKey}\x1f${answer}`).digest('hex');
  return { key, prefix: `xyz3d/quiz-v1/${key}` };
}
function uploadMetadata(data, indexed = false, allowLarge = indexed) {
  const size = Number(data.bytes), duration = Number(data.duration);
  if (!Number.isSafeInteger(size) || size < 32 || size > (allowLarge ? series.MAX_SERIES_BYTES : MAX_BYTES)) throw fail('video_size_invalid');
  if (!Number.isFinite(duration) || duration <= 0 || duration > (indexed ? 3600 : 600)) throw fail('video_duration_invalid');
  if (data.mime !== 'video/mp4') throw fail('video_mp4_required');
  return { bytes: size, duration, mime: 'video/mp4' };
}
function makeService({ storage, bucket, secret, sign = getSignedUrl, now = Date.now, uuid = crypto.randomUUID, theoryRecords }) {
  const send = (Command, params, signal) => storage.send(new Command({ Bucket: bucket, ...params }), { abortSignal: signal });
  const relay = createRelay(send, fail), originals = makeRecords(send, fail, theoryRecords);
  const thumbnails = makeThumbnails({ send, records:originals, fail, now, uuid });
  const signToken = value => {
    const body = Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
  };
  function readToken(token, key, owner, allowLarge, figure) {
    if (typeof token !== 'string' || token.length > 8192) throw fail('video_upload_invalid');
    const [body, sig, extra] = token.split('.');
    const expected = crypto.createHmac('sha256', secret).update(body || '').digest('base64url');
    if (extra || !sig || Buffer.byteLength(sig) !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) throw fail('video_upload_invalid');
    let value;
    try { value = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { throw fail('video_upload_invalid'); }
    if (value.key !== key || value.owner !== owner || !/^[a-f0-9-]{36}$/.test(value.id)) throw fail('video_upload_invalid');
    if (!Number.isSafeInteger(value.expires) || value.expires <= now()) throw fail('video_upload_expired', 409);
    uploadMetadata(value.protection ? {...value,bytes:value.protection.plainBytes} : value, figure || Boolean(value.seriesHash), allowLarge);
    return value;
  }
  return async function handle({ action, row, master = false, allowFigureRead = false, allowTheoryRead = false, owner = '', data = {}, signal, streamCut }) {
    const figure = row?.mediaType === 'figure';
    const seriesAllowed = figure || !row.mediaType || row.mediaType === 'quiz';
    const supportsCut = figure || row?.mediaType === 'studyTopic';
    const saveCut = supportsCut && action === (figure ? 'saveFigureCut' : 'saveStudyTopicCut');
    const playCut = supportsCut && action === (figure ? 'playFigureCut' : 'playStudyTopicCut') && typeof streamCut === 'function';
    const reelRead = allowTheoryRead === true && row?.mediaType === 'theory' &&
      (action === 'getQuizVideo' || action === 'getTheoryVideoPart');
    if (row?.mediaType === 'theory' && ((!master && !reelRead) || action.includes('Thumbnail'))) throw fail('master_admin_required', 403);
    if (!saveCut && !playCut && !ACTIONS.has(action) && !(row?.mediaType === 'theory' && action === 'getTheoryVideoPart')) throw fail('invalid_action');
    if (figure && ((!master && !(allowFigureRead && (action==='getQuizVideo' || playCut))) || action.includes('Thumbnail'))) throw fail('master_admin_required',403);
    if (action !== 'getQuizVideo' && !playCut && !master && !reelRead) throw fail('master_admin_required', 403);
    if (row?.mediaType === 'studyTopic' && action.includes('Thumbnail')) throw fail('invalid_action');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw fail('video_upload_invalid');
    signal?.throwIfAborted();
    if (action===EDIT_PART && !figure) throw fail('invalid_action');
    const id = identity(row);
    const ticket = ['confirmQuizVideoUpload','uploadQuizVideoChunk'].includes(action)
      ? readToken(data.uploadToken,id.key,owner,seriesAllowed,figure) : null;
    const selection = figure ? parts.target(ticket ? ticket.selection || {} : playCut ? {partId:data.cutId} : data) : {};
    if (selection.addTitle && !ticket && !saveCut && action!=='createQuizVideoUpload') throw fail('invalid_action');
    const original = await originals.read(id,signal);
    const shelf = figure && parts.shelf(originals,id,original,selection,ticket?.id,master);
    const records = shelf ? makeRecords(send,fail,shelf.store) : originals;
    const stored = shelf ? shelf.selected : original;
    const active = record => record && record.value.deleted !== true && !record.value.detached;
    const linked = record => supportsCut && active(record) && record.value.cut;
    if (reelRead && (!active(stored) || stored.value.mediaType !== 'theory' || !stored.value.uploadId)) {
      if (action === 'getQuizVideo') return {available:false,canUpload:false};
      throw fail('video_changed',409);
    }
    if (playCut) {
      if (!linked(stored) || !stored.value.cutId || data.cutId !== stored.value.cutId) throw fail('video_changed',409);
      const source = await cuts.resolve(stored.value.cut,records,stored,signal);
      if (figure && data.block!==undefined) {
        // The client chooses an ordinal, never an offset in the original file.
        const {start,end}=source.cut;
        if(!Number.isSafeInteger(data.block) || data.block<0 || end-start<=600)throw fail('invalid_clip',400);
        const from=start+data.block*120;
        if(from>=end)throw fail('invalid_clip',400);
        source.cut={...source.cut,start:from,end:Math.min(end,from+120)};
      }
      return streamCut(source, (params, abortSignal) => send(GetObjectCommand,params,abortSignal), signal);
    }
    const describe = async (record, extra = {}) => {
      if (shelf) extra={...extra,...shelf.info()};
      if (linked(record)) {
        const {cut,cutId} = record.value;
        let available = true;
        if (!extra.saved) {
          try { await cuts.resolve(cut,records,record,signal); }
          catch (error) {
            if (error.message !== 'scene_source_changed') throw error;
            available = false;
          }
        }
        return {...extra, available, canUpload:master === true,
          ...(available ? {cutId,duration:cut.end-cut.start} : {}),
          ...(master ? {cut,revision:record.etag,sourceChanged:!available} : {})};
      }
      const chapters = seriesAllowed && active(record) ? series.playback(record.value) : {};
      const lifetime = chapters.series || (figure && active(record)) ? Math.max(900, Math.ceil(record.value.duration) + 300) : 900;
      const result = active(record) ? { available: true, ...chapters, url: await sign(storage, new GetObjectCommand({ Bucket: bucket, Key: record.value.objectKey }), { expiresIn: lifetime }), bytes: record.value.protection?.plainBytes || record.value.bytes, ...(record.value.protection ? {protection:record.value.protection} : {}), duration: record.value.duration } : { available: false };
      if (active(record) && record.value.thumbnail) {
        const { objectKey, width, height, bytes, mime } = record.value.thumbnail;
        result.thumbnail = { url: await sign(storage, new GetObjectCommand({ Bucket: bucket, Key: objectKey }), { expiresIn: 15 * 60 }), width, height, bytes, mime };
      }
      return { ...result, ...extra, ...(row.mediaType==='theory' && active(record) ? {sourceVersion:record.value.uploadId} : {}), canUpload: master === true, ...(master ? {
        revision: record?.etag || null, cleanupPending: Boolean(record?.value.retiredObjectKey || record?.value.retiredThumbnailKey),
        archive: { bucket, prefix: id.prefix + '/', metadataKey: row.mediaType === 'theory' ? null : id.prefix + '/current.json', objectKey: active(record) ? record.value.objectKey : null, thumbnailKey: active(record) ? record.value.thumbnail?.objectKey || null : null },
        fileName: active(record) ? record.value.fileName || '' : '', originalBytes: record?.value.originalBytes,
        compression: record?.value.compression, updatedAt: record?.value.updatedAt || record?.value.createdAt
      } : {}) };
    };
    const assertRevision = record => { if (data.expectedRevision !== (record?.etag || null)) throw fail('video_changed', 409); };
    if (action === 'getTheoryVideoPart') {
      if (!active(stored) || !stored.value.protection || stored.etag !== data.revision) throw fail('video_changed',409);
      const size = 2 * protectedVideo.BLOCK, index = data.index;
      if (!Number.isSafeInteger(index) || index < 0 || index >= Math.ceil(stored.value.bytes / size)) throw fail('video_chunk_invalid');
      const start = size * index, end = Math.min(start + size,stored.value.bytes) - 1;
      const part = await send(GetObjectCommand,{Key:stored.value.objectKey,Range:'bytes='+start+'-'+end},signal);
      return {base64:Buffer.from(await part.Body.transformToByteArray()).toString('base64')};
    }
    if (action === 'getQuizVideo' && reelRead) {
      const {available,url,bytes,duration,protection} = await describe(stored);
      return {available,url,bytes,duration,canUpload:false,...(protection ? {protection,revision:stored.etag} : {})};
    }
    if (action === 'getQuizVideo') return describe(stored);
    if (action === EDIT_PART) return describe(await shelf.edit(data,signal),{saved:true});
    if (action === 'saveVideoSeries') {
      assertRevision(stored);
      if (!seriesAllowed || !active(stored) || linked(stored) || !stored.value.uploadId ||
          stored.value.retiredObjectKey || stored.value.retiredThumbnailKey) throw fail('video_changed',409);
      const next = {...stored.value, updatedAt:new Date(now()).toISOString()};
      if (data.series === null && (figure || next.duration <= 600)) delete next.series;
      else next.series = series.normalize(data.series,next.duration);
      try {
        const updated = await records.write(id,next,stored.etag,signal);
        return describe(updated,{saved:true});
      } catch (error) {
        if ([409,412].includes(error.$metadata?.httpStatusCode)) throw fail('video_changed',409);
        throw error;
      }
    }
    if (saveCut) {
      const updated = await cuts.update({stored,records,id,row,data,now,uuid,signal});
      return describe(updated,{saved:true});
    }
    if (['saveQuizVideoThumbnail', 'deleteQuizVideoThumbnail'].includes(action)) {
      const updated = await thumbnails({ action, id, stored, data, signal });
      return describe(updated, { thumbnailSaved: action === 'saveQuizVideoThumbnail', thumbnailRemoved: action === 'deleteQuizVideoThumbnail' });
    }
    if (action === 'cleanupQuizVideo') {
      assertRevision(stored);
      return describe(await records.cleanup(id, stored, signal), { cleaned: true });
    }
    if (action === 'deleteQuizVideo') {
      if (!/^[a-f0-9-]{36}$/.test(data.operationId || '')) throw fail('video_upload_invalid');
      if (linked(stored) || stored?.value.detached) {
        const updated = await cuts.update({stored,records,id,row,data,now,uuid,signal,remove:true});
        return describe(updated,{removed:true});
      }
      let tombstone = stored;
      if (stored?.value.deleted !== true || stored.value.deleteId !== data.operationId) {
        assertRevision(stored);
        if (!active(stored)) return describe(stored, { removed: true });
        if (stored.value.retiredObjectKey || stored.value.retiredThumbnailKey) throw fail('video_cleanup_required', 409);
        const value = { ...stored.value, deleted: true, deleteId: data.operationId, deletedAt: new Date(now()).toISOString(), retiredObjectKey: stored.value.objectKey, ...(stored.value.thumbnail ? { retiredThumbnailKey: stored.value.thumbnail.objectKey } : {}) };
        try { tombstone = await records.write(id, value, stored.etag, signal); }
        catch (error) {
          if (![409, 412].includes(error.$metadata?.httpStatusCode)) throw error;
          tombstone = await records.read(id, signal);
          if (!tombstone?.value.deleted || tombstone.value.deleteId !== data.operationId) throw fail('video_changed', 409);
        }
      }
      tombstone = await records.cleanup(id, tombstone, signal);
      return describe(tombstone, { removed: true });
    }
    if (action === 'createQuizVideoUpload') {
      if (row.clipId && active(stored)) throw fail('video_already_exists',409);
      if (stored?.value.retiredObjectKey || stored?.value.retiredThumbnailKey) throw fail('video_cleanup_required', 409);
      if (active(stored) && data.expectedRevision == null) throw fail('video_already_exists', 409);
      if (data.expectedRevision != null || active(stored) || selection.addTitle) assertRevision(stored);
      if (data.series != null && !seriesAllowed) throw fail('video_series_invalid');
      const indexed = data.series != null;
      const meta = uploadMetadata(data, indexed || figure, seriesAllowed);
      // Bind the index to the upload without repeating its labels in every relay chunk.
      const seriesHash = indexed ? series.digest(series.normalize(data.series,meta.duration)) : null;
      const fileName = String(data.fileName || '').replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim().slice(0, 160);
      const originalBytes = Number(data.originalBytes ?? meta.bytes);
      if (!Number.isSafeInteger(originalBytes) || originalBytes < meta.bytes || originalBytes > (seriesAllowed ? series.MAX_SERIES_BYTES : MAX_BYTES)) throw fail('video_size_invalid');
      const compression = ['compressed', 'lossless', 'original_better', 'compression_unavailable', 'compression_timeout', 'original_selected'].includes(data.compression) ? data.compression : 'unspecified';
      const protection = row.mediaType === 'theory' ? protectedVideo.checkEnvelope(data.protection, meta.bytes) : null;
      // Large lesson uploads can outlive the normal 15 minute transfer window.
      const uploadSeconds = meta.bytes > MAX_BYTES ? 45 * 60 : 15 * 60;
      const value = { ...meta, ...(seriesHash ? {seriesHash} : {}), ...(protection ? {protection, bytes:protectedVideo.storedBytes(meta.bytes)} : {}), fileName, originalBytes, compression, key: id.key, owner, id: uuid(), baseRevision: stored?.etag || null, expires: now() + uploadSeconds * 1000 };
      if (figure) value.selection = selection;
      const pendingKey = `xyz3d/pending/${id.key}/${value.id}.mp4`;
      if (data.transport === 'relay') {
        value.relayUploadId = await relay.begin(pendingKey, signal);
        return { transport: 'relay', chunkBytes: CHUNK_BYTES, uploadToken: signToken(value), mime: meta.mime };
      }
      return { uploadUrl: await sign(storage, new PutObjectCommand({ Bucket: bucket, Key: pendingKey, ContentType: meta.mime, ContentLength: value.bytes }), { expiresIn: uploadSeconds }), uploadToken: signToken(value), mime: meta.mime, relaySupported: true };
    }
    const value = ticket;
    if (active(stored) && stored.value.uploadId === value.id) {
      if (action === 'uploadQuizVideoChunk') throw fail('video_already_exists', 409);
      // A repeated confirmation also finishes a previously interrupted cleanup.
      let result = stored;
      if (stored.value.retiredObjectKey || stored.value.retiredThumbnailKey) result = await records.cleanup(id, stored, signal).catch(() => stored);
      return describe(result, { saved: true });
    }
    if ((value.baseRevision || null) !== (stored?.etag || null)) throw fail('video_changed', 409);
    const pendingKey = `xyz3d/pending/${id.key}/${value.id}.mp4`;
    if (action === 'uploadQuizVideoChunk') {
      if (!value.relayUploadId) throw fail('video_upload_invalid');
      return relay.chunk(value, pendingKey, data, signal);
    }
    const index = value.seriesHash ? series.normalize(data.series,value.duration) : undefined;
    if (index && (!seriesAllowed || series.digest(index) !== value.seriesHash)) throw fail('video_series_invalid');
    let head;
    try { head = await send(HeadObjectCommand, { Key: pendingKey }, signal); }
    catch (error) {
      if (error.name === 'NoSuchBucket' || !(error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404)) throw error;
      if (!value.relayUploadId) throw fail('video_upload_not_received', 404);
      await relay.complete(value, pendingKey, signal); head = await send(HeadObjectCommand, { Key: pendingKey }, signal);
    }
    if (Number(head.ContentLength) !== value.bytes || head.ContentType !== 'video/mp4' || !head.ETag) throw fail('video_file_mismatch', 409);
    const firstLength = value.protection ? Math.min(value.protection.plainBytes,protectedVideo.BLOCK) + protectedVideo.TAG : 32;
    const first = await send(GetObjectCommand, { Key: pendingKey, Range: 'bytes=0-' + (firstLength-1), IfMatch: head.ETag }, signal);
    const storedBytes = Buffer.from(await first.Body.transformToByteArray());
    const bytes = value.protection ? protectedVideo.openFirst(storedBytes,value.protection) : storedBytes;
    if (bytes.length < 12 || bytes.toString('ascii', 4, 8) !== 'ftyp') throw fail('video_file_invalid');
    signal?.throwIfAborted();
    const objectKey = `${id.prefix}/${value.id}.mp4`;
    await send(CopyObjectCommand, { Key: objectKey, CopySource: `${bucket}/${pendingKey}`, CopySourceIfMatch: head.ETag,
      ContentType: 'video/mp4', CacheControl: ['theory','studyTopic'].includes(row.mediaType) ? 'private, no-store' : 'public, max-age=31536000, immutable', MetadataDirective: 'REPLACE' }, signal);
    const record = { key: id.key, objectKey, ...(index ? {series:index} : {}), uploadId: value.id, bytes: value.bytes, duration: value.duration,
      question: row.question ?? row.q, ...(row.mediaType==='figure' || row.mediaType==='theory' || row.mediaType==='studyTopic'?{}:{answer:[true, 1, '1'].includes(row.correct ?? row.a)}), figure: row.figure ?? row.img ?? '',
      ...(row.mediaType === 'studyTopic' ? {mediaType:row.mediaType, chapter:row.chapter, topicId:row.topicId} : {}),
      ...(row.mediaType === 'figure' ? {mediaType:'figure',figureNumber:Number(row.figure.slice(3))} : {}),
      ...(row.mediaType === 'theory' ? {mediaType:'theory', lessonId:row.lessonId, chapter:row.chapter, ...(row.clipId ? {clipId:row.clipId} : {}), protection:value.protection} : {}),
      questionId: String(row.id ?? ''), fileName: value.fileName || '', originalBytes: value.originalBytes || value.bytes,
      compression: value.compression || 'unspecified', createdAt: stored?.value.createdAt || new Date(now()).toISOString(), updatedAt: new Date(now()).toISOString(),
      ...(stored?.value.objectKey && !stored.value.deleted ? { retiredObjectKey: stored.value.objectKey, ...(stored.value.thumbnail ? { thumbnail: stored.value.thumbnail } : {}) } : {}) };
    let published;
    try { published = await records.write(id, record, value.baseRevision, signal); }
    catch (error) {
      if (![409, 412].includes(error.$metadata?.httpStatusCode)) throw error;
      const winner = await records.read(id, signal);
      if (winner?.value.objectKey !== objectKey) await send(DeleteObjectCommand, { Key: objectKey }, signal).catch(() => {});
      if (!active(winner) || winner.value.uploadId !== value.id) throw fail('video_changed', 409);
      return describe(winner, { saved: true });
    }
    await send(DeleteObjectCommand, { Key: pendingKey }, signal).catch(() => {});
    if (value.relayUploadId) await relay.cleanup(value, pendingKey, signal).catch(() => {});
    if (published.value.retiredObjectKey) published = await records.cleanup(id, published, signal).catch(() => published);
    return describe(published, { saved: true });
  };
}

function storageConfig(env = process.env) {
  const bucket = String(env.QUIZ_VIDEO_R2_BUCKET || 'magicbook-assets').trim();
  const group = prefix => ({
    account: String(env[prefix + '_ACCOUNT_ID'] || '').trim(),
    accessKeyId: String(env[prefix + '_ACCESS_KEY_ID'] || '').trim(),
    secretAccessKey: String(env[prefix + '_SECRET_ACCESS_KEY'] || '').trim()
  });
  const complete = value => value.account && value.accessKeyId && value.secretAccessKey;
  const dedicated = group('QUIZ_VIDEO_R2');
  if (Object.values(dedicated).some(Boolean)) {
    if (!complete(dedicated)) throw fail('video_storage_not_configured', 503);
    return { ...dedicated, bucket };
  }
  // Reuse credentials as complete groups, never mix keys from different accounts.
  for (const prefix of ['EXPLANATION_R2', 'R2', 'BOOK_R2', 'QUIZ_AUDIO_R2']) {
    const value = group(prefix);
    const declaredBucket = env[prefix + '_BUCKET'] || (prefix === 'R2' ? env.R2_BUCKET_NAME : '');
    if (declaredBucket && String(declaredBucket).trim() !== bucket) continue;
    if (prefix === 'BOOK_R2' && !declaredBucket) continue;
    if (complete(value)) return { ...value, bucket };
  }
  throw fail('video_storage_not_configured', 503);
}
async function runRequest(input, serviceFactory = module.exports.configuredService) {
  identity(input.row);
  try { return await serviceFactory(input.row?.mediaType === 'theory' ? 'theory' : 'quiz')(input); }
  catch (error) {
    if (input.signal?.aborted || error.name === 'AbortError') throw error;
    if (input.action !== 'getQuizVideo') {
      // An upstream storage refusal is a configuration conflict, not a revoked
      // student session. Preserve the specific code without triggering logout.
      if (['InvalidAccessKeyId', 'SignatureDoesNotMatch'].includes(error.name)) throw fail('video_storage_credentials_invalid', 409);
      if (error.name === 'AccessDenied' || error.$metadata?.httpStatusCode === 403) throw fail('video_storage_denied', 409);
      if (error.name === 'NoSuchUpload') throw fail('video_upload_expired', 409);
      throw error;
    }
    if (input.master !== true) throw error;
    const code = error.message === 'theory_storage_not_configured' ? error.message
      : error.message === 'video_storage_not_configured' ? 'video_storage_not_configured'
      : error.name === 'NoSuchBucket' ? 'video_storage_bucket_missing'
      : error.name === 'AccessDenied' || error.$metadata?.httpStatusCode === 403 ? 'video_storage_denied'
      : 'video_storage_unavailable';
    // Permission was checked by the caller. A failed lookup is not proof of absence.
    return { available: false, availability: 'unknown', canUpload: true, error: code };
  }
}
const services = new Map();
function configuredService(kind = 'quiz') {
  if (services.has(kind)) return services.get(kind);
  const { account, accessKeyId, secretAccessKey, bucket } = storageConfig();
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw fail('video_storage_not_configured', 503);
  const storage = new S3Client({ region: 'auto', endpoint: `https://${account}.r2.cloudflarestorage.com`, credentials: { accessKeyId, secretAccessKey }, requestChecksumCalculation: 'WHEN_REQUIRED', maxAttempts: 1 });
  const service = makeService({ storage, bucket, secret, theoryRecords:kind === 'theory' ? protectedVideo : undefined });
  services.set(kind,service);
  return service;
}
module.exports = { ACTIONS, MAX_BYTES, identity, uploadMetadata, makeService, configuredService, storageConfig, runRequest };
