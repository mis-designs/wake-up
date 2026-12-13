'use strict';
const http = require('node:http');
const {randomUUID} = require('node:crypto');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {BLOCK,TAG,openBlock} = require('./classroom-video-record.cjs');

// Keep seeking private and bounded. The decoder can seek to the MP4 index at
// the end of a file without downloading the whole original first.
function reader({file,bytes},read,signal) {
  const windows = new Map();
  const stride = file.protection ? BLOCK + TAG : BLOCK;
  async function load(first) {
    const start = first * stride, end = Math.min(file.bytes, start + 2*stride) - 1;
    const {Body} = await read({Key:file.objectKey,Range:'bytes='+start+'-'+end},signal);
    const part = Buffer.from(await Body.transformToByteArray());
    if (part.length !== end-start+1) throw Error('video_file_invalid');
    if (!file.protection) return part;
    const blocks = [];
    for (let i=0; i*stride<part.length; i++) {
      blocks.push(openBlock(part.subarray(i*stride,(i+1)*stride),file.protection,first+i));
    }
    return Buffer.concat(blocks);
  }
  return async (start,end) => {
    signal.throwIfAborted();
    const first = 2*Math.floor(start/(2*BLOCK));
    if (!windows.has(first)) {
      if (windows.size >= 3) windows.delete(windows.keys().next().value);
      windows.set(first,load(first));
    }
    const buffer = await windows.get(first);
    return buffer.subarray(start-first*BLOCK, Math.min(end+1,bytes)-first*BLOCK);
  };
}

function input(source,read,signal,path) {
  const {bytes} = source, slice = reader(source,read,signal);
  return http.createServer(async (req,res) => {
    if (req.method !== 'GET' || req.url !== path) return res.writeHead(404).end();
    const range = req.headers.range;
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    let start = Number(match?.[1] || 0);
    const end = Math.min(bytes-1,Number(match?.[2] || bytes-1));
    if ((range && !match) || start>end) return res.writeHead(416).end();
    res.writeHead(range ? 206 : 200,{'Content-Type':'video/mp4','Accept-Ranges':'bytes',
      'Content-Length':end-start+1,...(range ? {'Content-Range':'bytes '+start+'-'+end+'/'+bytes} : {})});
    const connection = new AbortController();
    res.once('close',()=>connection.abort());
    try {
      while (start<=end && !res.destroyed) {
        const part = await slice(start,end);
        if (res.destroyed || !part.length) return res.destroy();
        start += part.length;
        if (!res.write(part)) await once(res,'drain',{signal:connection.signal});
      }
      res.end();
    } catch { res.destroy(); }
  });
}

// Re-encode at the exact requested time, including non-keyframe boundaries.
// No original URL, encryption material or adjacent GOP goes to the learner.
async function stream(source,read,signal,res) {
  signal.throwIfAborted();
  const lifetime = new AbortController(), {cut} = source;
  const path = '/'+randomUUID(), server = input(source,read,lifetime.signal,path);
  let proc;
  function stop() {
    lifetime.abort();
    if (proc && proc.exitCode===null && !proc.killed) proc.kill('SIGKILL');
    server.close();
    server.closeAllConnections();
  }
  try {
    server.listen(0,'127.0.0.1');
    await once(server,'listening',{signal});
    signal.throwIfAborted();
    signal.addEventListener('abort',stop,{once:true});
    const url = 'http://127.0.0.1:'+server.address().port+path;
    const win = process.platform==='win32';
    const binary = win ? 'ffmpeg' : require('ffmpeg-static');
    proc = spawn(binary,[
      '-nostdin','-v','error','-protocol_whitelist','http,tcp','-f','mov',
      '-threads','2','-ss',String(cut.start),'-i',url,'-t',String(cut.end-cut.start),
      '-map','0:v:0',...(cut.audio ? ['-map','0:a:0?','-c:a','aac','-b:a','128k'] : ['-an']),
      '-map_metadata','-1','-map_chapters','-1','-c:v','libx264','-preset','veryfast',
      '-profile:v','baseline','-level','4.0','-crf','21','-threads','2','-pix_fmt','yuv420p',
      '-tune','zerolatency','-vf',"scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-g','45','-movflags','+empty_moov+default_base_moof+frag_keyframe',
      '-frag_duration','1000000','-f','mp4','pipe:1'
    ],{windowsHide:true,stdio:['ignore','pipe','ignore'],env:win ? {PATH:process.env.PATH,SystemRoot:process.env.SystemRoot} : {}});
    const exit = once(proc,'close').then(([code])=>code,()=>-1);
    let written = false;
    for await (const chunk of proc.stdout) {
      signal.throwIfAborted();
      if (!written) {
        res.setHeader('Content-Type','video/mp4');
        res.setHeader('Cache-Control','private, no-store');
        res.setHeader('X-Content-Type-Options','nosniff');
        res.setHeader('Cross-Origin-Resource-Policy','same-origin');
        written = true;
      }
      if (!res.write(chunk)) await once(res,'drain',{signal});
    }
    if (await exit !== 0 || !written) throw Error('video_stream_failed');
    res.end();
  } catch {
    throw Object.assign(Error('video_stream_failed'),{statusCode:503});
  } finally {
    signal.removeEventListener('abort',stop);
    stop();
  }
}
module.exports = {stream,reader};
