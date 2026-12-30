'use strict';
const { GetObjectCommand, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
function makeRecords(send, fail, store) {
  // Only figure manifests carry a collection of independently uploaded films.
  const maxBytes = id => id.prefix.startsWith('xyz3d/figure-v1/') ? 2 * 1024 * 1024 : 16384;
  async function read(id, signal) {
    if (store) return store.read(id, signal);
    try {
      const result = await send(GetObjectCommand, { Key: `${id.prefix}/current.json` }, signal);
      if (result.ContentLength > maxBytes(id)) throw fail('video_record_invalid', 503);
      const value = JSON.parse(await result.Body.transformToString());
      const validKey = key => typeof key === 'string' && new RegExp(`^${id.prefix}/[a-f0-9-]{36}\\.mp4$`).test(key);
      if (value.moreParts !== undefined) {
        if (!id.prefix.startsWith('xyz3d/figure-v1/') || !Array.isArray(value.moreParts)) throw fail('video_record_invalid',503);
        for (const part of value.moreParts) {
          if (!part || part.key!==id.key || part.mediaType!=='figure' || part.moreParts || part.thumbnail || part.retiredThumbnailKey ||
              (part.objectKey!==undefined ? !validKey(part.objectKey) : !part.cut) ||
              (part.retiredObjectKey && (!validKey(part.retiredObjectKey) || (part.retiredObjectKey===part.objectKey && !part.deleted)))) {
            throw fail('video_record_invalid',503);
          }
        }
      }
      const validThumbnail = key => typeof key === 'string' && new RegExp(`^${id.prefix}/cover-[a-f0-9-]{36}\\.jpg$`).test(key);
      if (value.thumbnail && (!validThumbnail(value.thumbnail.objectKey) || value.thumbnail.mime !== 'image/jpeg' || !Number.isSafeInteger(value.thumbnail.width) || value.thumbnail.width < 1 || value.thumbnail.width > 1600 || !Number.isSafeInteger(value.thumbnail.height) || value.thumbnail.height < 1 || value.thumbnail.height > 1600 || !Number.isSafeInteger(value.thumbnail.bytes) || value.thumbnail.bytes < 1 || value.thumbnail.bytes > 1048576)) throw fail('video_record_invalid', 503);
      if (value.retiredThumbnailKey && (!validThumbnail(value.retiredThumbnailKey) || (value.retiredThumbnailKey === value.thumbnail?.objectKey && !value.deleted))) throw fail('video_record_invalid', 503);
      const supportsCut = (id.prefix.startsWith('xyz3d/study-topic-v1/') && value.mediaType === 'studyTopic')
        || (id.prefix.startsWith('xyz3d/figure-v1/') && value.mediaType === 'figure');
      const linkOnly = supportsCut && (value.cut || value.detached === true) && value.objectKey === undefined;
      if (value.key !== id.key || !(linkOnly || validKey(value.objectKey)) || !result.ETag
        || (value.retiredObjectKey && (!validKey(value.retiredObjectKey) || (value.retiredObjectKey === value.objectKey && value.deleted !== true)))) throw fail('video_record_invalid', 503);
      return { value, etag: result.ETag };
    } catch (error) {
      if (error.name !== 'NoSuchBucket' && (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404)) return null;
      throw error;
    }
  }
  async function write(id, value, etag, signal) {
    if (store) return store.write(id, value, etag, signal);
    const Body = JSON.stringify(value);
    if (Buffer.byteLength(Body) > maxBytes(id)) throw fail('video_record_invalid', 503);
    const result = await send(PutObjectCommand, { Key: `${id.prefix}/current.json`, Body, ContentType: 'application/json', CacheControl: 'no-store', ...(etag ? { IfMatch: etag } : { IfNoneMatch: '*' }) }, signal);
    return result.ETag ? { value, etag: result.ETag } : read(id, signal);
  }
  async function cleanup(id, record, signal) {
    if (!record?.value.retiredObjectKey && !record?.value.retiredThumbnailKey) return record;
    for (const key of [record.value.retiredObjectKey, record.value.retiredThumbnailKey].filter(Boolean)) await send(DeleteObjectCommand, { Key: key }, signal);
    const { retiredObjectKey, retiredThumbnailKey, ...value } = record.value;
    try { return await write(id, value, record.etag, signal); }
    catch (error) {
      if (![409, 412].includes(error.$metadata?.httpStatusCode)) throw error;
      const latest = await read(id, signal);
      if (latest && !latest.value.retiredObjectKey && !latest.value.retiredThumbnailKey && latest.value.thumbnail?.objectKey === value.thumbnail?.objectKey && latest.value.objectKey === value.objectKey && latest.value.deleted === value.deleted) return latest;
      throw fail('video_changed', 409);
    }
  }
  return { read, write, cleanup, readSource:store?.readSource };
}
module.exports = { makeRecords };
