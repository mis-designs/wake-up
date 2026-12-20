import archive from "./video-archive.cjs";
import {studyChapters} from "./all-study.mjs";

// Membership is checked by the caller. Only names of catalogue entries are returned.
// File paths, cuts, upload data and playback grants stay with the existing players.
export async function studyVideoIndex(id, signal, snapshot = archive.snapshot) {
  const chapter = studyChapters().find(ch => ch.id === id);
  if (!chapter) throw Object.assign(new Error("invalid_study_selection"), {statusCode:400});
  const figures = new Map();
  for (const topic of chapter.topics) {
    const number = /^\/img_sign\/(\d+)\.png$/.exec(topic.figure || topic.referenceFigure)?.[1];
    if (number) figures.set(topic.id, Number(number));
  }
  const [topics, signs] = await Promise.all([
    snapshot("studyTopic",signal),
    figures.size ? snapshot("figure",signal) : new Map()
  ]);
  signal?.throwIfAborted();
  const videos = [], seen = new Set();
  function add(record, entry) {
    if (!record || record.deleted || record.detached || (!record.objectKey && !record.cut)) return;
    const cut = record.cut;
    const key = cut ? JSON.stringify([cut.source,cut.sourceVersion,cut.start,cut.end,cut.audio]) : record.objectKey;
    if (seen.has(key)) return;
    seen.add(key);
    videos.push(entry);
  }
  for (const {id:topic} of chapter.topics) {
    add(topics.get("topic_"+id+"_"+topic), {topic});
    const number = figures.get(topic);
    if (number) add(signs.get("fv_"+number), {topic,figure:"fig"+number});
  }
  return videos;
}
