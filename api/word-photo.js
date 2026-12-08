import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {verifySignedToken} from './quiz.js';
import bridge from '../lib/classroom-bridge.cjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  try {
    if (Number(req.headers['content-length']) > 12000) return res.status(413).end();
    const data = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    if (!verifySignedToken(data.accessToken,{phone:data.phone,deviceId:data.deviceId,purpose:'access'}).ok) return res.status(401).end();
    const {action, wordKey = '', italian = '', concept = false} = data;
    if (!['photo','catalogue'].includes(action) || typeof wordKey !== 'string' || wordKey.length > 180 ||
        typeof italian !== 'string' || italian.length > 240 || typeof concept !== 'boolean' || (action === 'photo' && !wordKey)) return res.status(400).end();
    const result = await bridge.fetchWordPhoto({action,wordKey,italian,concept},AbortSignal.timeout(15000));
    if (!result.ok) return res.status(result.status).end();
    const type = action === 'photo' ? 'image/webp' : 'application/json';
    if (!result.headers.get('content-type')?.startsWith(type)) return res.status(502).end();
    res.setHeader('Content-Type',type);
    await pipeline(Readable.fromWeb(result.body), res);
  } catch (error) {
    if (!res.headersSent) res.status(error instanceof SyntaxError ? 400 : 503).end();
  }
}
