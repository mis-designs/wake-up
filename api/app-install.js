import { createHash, createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import videoStorage from '../lib/quiz-video.cjs';
import { masterPreviewStatus } from './getPages.js';
import { setPrivateBookResponseHeaders } from './magicbook-storage.mjs';

// Fixed, signed release only. Each binary request fits below the function payload limit.
// No filename, object key, bucket or digest is accepted from a browser.
const release = 'magic-book-1.5-6';
const parts = [
  { size: 4194304, sha: '44265f5d2223ee8d3ac60c7616adbb300ab3d35977dcf79d2fb2de9e39b23f6c' },
  { size: 4184825, sha: 'f0a40fa30e745c79a0c37dd14e1a1ed5f849994463f9420bf0ecf22f463a240b' }
];
function matches(bytes, part) {
  return Buffer.isBuffer(bytes) && bytes.length === part.size &&
    createHash('sha256').update(bytes).digest('hex') === part.sha;
}

let storage;
function connection() {
  if (storage) return storage;
  const {account, accessKeyId, secretAccessKey, bucket} = videoStorage.storageConfig();
  const client = new S3Client({
    region: 'auto', endpoint: 'https://' + account + '.r2.cloudflarestorage.com',
    credentials: {accessKeyId, secretAccessKey}, requestChecksumCalculation: 'WHEN_REQUIRED', maxAttempts: 1
  });
  return storage = {client, bucket};
}

export default async function handler(req, res) {
  setPrivateBookResponseHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({error:'method_not_allowed'});
  }
  const status = masterPreviewStatus(req, req.headers['x-app-phone'], req.headers['x-app-device']);
  if (status !== 200) return res.status(status).json({error:'master_admin_required'});
  const index = req.headers['x-app-part'];
  const action = req.headers['x-app-operation'];
  if (!['0','1'].includes(index) || !['read','prepare'].includes(action)) {
    return res.status(400).json({error:'invalid_request'});
  }
  const part = parts[index];
  if (action === 'prepare' && !matches(req.body, part)) {
    return res.status(422).json({error:'release_mismatch'});
  }

  try {
    const {client, bucket} = connection();
    const target = {Bucket:bucket, Key:'private-app-preview/' + release + '/' + index + '.bin'};
    // The shared media archive only receives ciphertext. No public or signed URLs.
    const key = hkdfSync('sha256', process.env.SESSION_SECRET, release, 'app-preview/' + part.sha, 32);
    const options = {abortSignal:AbortSignal.timeout(18000)};
    if (action === 'prepare') {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([iv, cipher.update(req.body), cipher.final(), cipher.getAuthTag()]);
      await client.send(new PutObjectCommand({...target, Body:encrypted,
        ContentType:'application/octet-stream', CacheControl:'private, no-store'}), options);
      return res.status(200).json({success:true});
    }

    const object = await client.send(new GetObjectCommand(target), options);
    if (object.ContentLength !== part.size + 28) {
      object.Body?.destroy?.();
      return res.status(409).json({error:'release_mismatch'});
    }
    const data = Buffer.from(await object.Body.transformToByteArray());
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0,12));
    decipher.setAuthTag(data.subarray(-16));
    const bytes = Buffer.concat([decipher.update(data.subarray(12,-16)), decipher.final()]);
    if (!matches(bytes, part)) return res.status(409).json({error:'release_mismatch'});
    res.setHeader('Content-Type','application/octet-stream');
    res.setHeader('Content-Length',String(bytes.length));
    res.setHeader('X-Content-Type-Options','nosniff');
    res.status(200).end(bytes);
  } catch (error) {
    if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
      return res.status(404).json({error:'not_prepared'});
    }
    return res.status(503).json({error:'release_unavailable'});
  }
}
