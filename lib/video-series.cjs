'use strict';
const {createHash} = require('node:crypto');
const MAX_SERIES_BYTES = 512 * 1024 * 1024;
const invalid = () => Object.assign(new Error('video_series_invalid'), {statusCode:400});

function label(value, max) {
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) throw invalid();
  return value.trim();
}

const validTime = n => Number.isFinite(n) && n>=0 && Math.round(n*1000)/1000===n;
// Only starts are stored. Each end is the next start or the duration of the file.
function normalize(input, duration) {
  if (!input || typeof input !== 'object' || !Number.isFinite(duration) || duration > 3600 ||
      !Array.isArray(input.parts) || input.parts.length < 1 || input.parts.length > 24) throw invalid();
  const title = label(input.title, 90);
  if (!title) throw invalid();
  const parts = input.parts.map((part, i) => {
    const start = part?.start;
    if (!validTime(start) || (i === 0 ? start !== 0 : Math.round((start - input.parts[i-1].start)*1000) < 5000) ||
        Math.round((duration - start)*1000) < 5000) throw invalid();
    return {start,label:label(part.label ?? '', 56)};
  });
  const topics = input.topics ?? [];
  if (!Array.isArray(topics) || topics.length > 64 || (!topics.length && parts.length < 2)) throw invalid();
  const normalized = {title,parts,topics:topics.map((entry,i)=>{
    const start=entry?.start, text=label(entry?.label,100);
    if (!text || !validTime(start) || start>=duration ||
        (i && start<=topics[i-1].start)) throw invalid();
    return {start,label:text};
  })};
  if (Buffer.byteLength(JSON.stringify(normalized))>9600) throw invalid();
  return normalized;
}
function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
function playback(record) {
  if (!record?.series || !record.uploadId) return {};
  try {
    const {title,parts,topics} = normalize(record.series,record.duration);
    const id = digest([record.uploadId,parts.map(p=>p.start)]).slice(0,24);
    return {series:{id,title,parts,topics}};
  } catch {
    // A bad index must never block playback of an existing MP4.
    return {};
  }
}
module.exports = {normalize,digest,playback,MAX_SERIES_BYTES};
