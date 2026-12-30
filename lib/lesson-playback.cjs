'use strict';
// A playback reference contains only the approved file and a deadline.
// It never replaces the same-site media cookies, even when copied verbatim.
const { createCipheriv, createDecipheriv, randomBytes, hkdfSync } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { S3Client, HeadObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const check = require('./media-check.cjs');
const media = require('./media-access.cjs');
const endpoint = '/api/asset';
const object = /^xyz3d\/(?:figure-v1\/fig[1-9]\d{0,4}|quiz-v1\/[a-f0-9]{64}|study-topic-v1\/topic_[1-9]\d?_tp\d+_[a-z0-9-]+)\/(?:[a-f0-9-]{36}\.mp4|cover-[a-f0-9-]{36}\.jpg)$/;
function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('missing_config');
  return hkdfSync('sha256', secret, 'tmm/lesson/v1', endpoint, 32);
}

function delivery(res, token) {
  if (!check.restricted()) return undefined;
  let issued = false;
  return path => {
    const grant = media.permission(token);
    if (!grant || grant.scope === 'basic' || !object.test(path) || path.length > 420) {
      throw Object.assign(new Error('video_unavailable'), {statusCode:403});
    }
    if (!issued && !media.issue(res, token)) throw Object.assign(new Error('unauthorized'), {statusCode:401});
    issued = true;
    const until = Math.min(grant.until, Date.now() + 900000);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(), iv);
    const bytes = cipher.update(JSON.stringify([path, grant.scope, until]));
    const ref = Buffer.concat([iv, bytes, cipher.final(), cipher.getAuthTag()]).toString('base64url');
    return endpoint + '?kind=lesson&ref=' + ref;
  };
}

function resolve(ref, grant) {
  if (!check.restricted() || !grant || grant.scope === 'basic' ||
      typeof ref !== 'string' || !/^[a-zA-Z0-9_-]{64,760}$/.test(ref)) return null;
  try {
    const data = Buffer.from(ref, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0,12));
    decipher.setAuthTag(data.subarray(-16));
    const text = Buffer.concat([decipher.update(data.subarray(12,-16)), decipher.final()]);
    const [path, scope, until] = JSON.parse(text.toString());
    if (!object.test(path) || grant.scope !== scope || !Number.isSafeInteger(until) || until <= Date.now()) return null;
    return path;
  } catch { return null; }
}

let storage;
function getStorage() {
  if (!storage) {
    const {account, accessKeyId, secretAccessKey, bucket} = require('./quiz-video.cjs').storageConfig();
    storage = {bucket, client: new S3Client({region:'auto', endpoint:'https://' + account + '.r2.cloudflarestorage.com',
      credentials:{accessKeyId,secretAccessKey}, maxAttempts:1})};
  }
  return storage;
}

// Only one R2 read per accepted range. No public redirect or shared cache.
async function stream(req, res) {
  media.protect(res);
  const stop = status => { res.statusCode = status; res.end(); };
  if (!['GET','HEAD'].includes(req.method)) return stop(405);
  const path = resolve(req.query?.ref, media.allowed(req));
  if (!path) return stop(403);
  const head = req.method === 'HEAD';
  const video = path.endsWith('.mp4');
  const range = req.headers?.range;
  if (range != null && (!video || typeof range !== 'string' || !/^bytes=(?:\d{1,14}-\d{0,14}|-\d{1,14})$/.test(range))) return stop(416);
  const controller = new AbortController();
  const close = () => { if (!res.writableEnded) controller.abort(); };
  req.once?.('aborted',close);
  res.once('close',close);
  try {
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]);
    const {bucket, client} = getStorage();
    const Command = head ? HeadObjectCommand : GetObjectCommand;
    const result = await client.send(new Command({Bucket:bucket,Key:path,...(range && !head ? {Range:range} : {})}), {abortSignal:signal});
    res.statusCode = result.ContentRange ? 206 : 200;
    res.setHeader('Content-Type', video ? 'video/mp4' : 'image/jpeg');
    if (video) res.setHeader('Accept-Ranges','bytes');
    if (result.ContentRange) res.setHeader('Content-Range',result.ContentRange);
    if (Number.isSafeInteger(result.ContentLength)) res.setHeader('Content-Length',result.ContentLength);
    if (head) return res.end();
    await pipeline(result.Body, res, {signal});
  } catch (error) {
    if (res.destroyed || controller.signal.aborted) return;
    if (res.headersSent) return res.destroy();
    res.removeHeader?.('Content-Length');
    res.removeHeader?.('Content-Range');
    const status = error.$metadata?.httpStatusCode;
    return stop(status === 416 || status === 404 ? status : 503);
  } finally {
    req.off?.('aborted',close);
    res.off('close',close);
  }
}
module.exports = { delivery, stream };
