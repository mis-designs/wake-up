import { createHash } from 'node:crypto';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getMagicBookStorage } from '../api/magicbook-storage.mjs';
import { createWorkCache } from './bounded-work-cache.mjs';

// This object is executable. A new export must be reviewed before updating this pin
// and its scene hooks. Never accept a key, HTML or script from the request.
const objectKey = 'xyz3d/treD/PIAL_SIR_La_Strada_3D.html';
const digest = 'ee65c34d1febaedd3b56a34a4f2b32e01a859c60794099a44be477d80bd9113f';
const bytes = 3618972;
const source = createWorkCache({
  maxEntries: 1, maxPending: 1, maxBytes: bytes, ttlMs: 300_000,
  sizeOf: html => Buffer.byteLength(html)
});

async function readSource() {
  const { client, bucket } = getMagicBookStorage();
  const result = await client.send(new GetObjectCommand({
    Bucket: bucket, Key: objectKey, Range: 'bytes=0-' + bytes
  }), { abortSignal: AbortSignal.timeout(15000) });
  if (result.ContentLength !== bytes) {
    result.Body?.destroy?.();
    throw new Error('road_size');
  }
  const buffer = Buffer.from(await result.Body.transformToByteArray());
  if (createHash('sha256').update(buffer).digest('hex') !== digest) throw new Error('road_version');
  return buffer.toString('utf8');
}

const isolation = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">`;
const bridge = `<script>
  const roadEvent = name => parent.postMessage('pial-road:' + name, '*');
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !document.fullscreenElement && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      roadEvent('exit');
    }
  }, true);
  document.addEventListener('webglcontextlost', () => roadEvent('failed'), true);
</script>`;

// One instance of the reviewed export, including its original raycast, pins,
// camera and teaching controls. Only the presentation changes on entry to the lab.
function preview(html) {
  return html
    .replace('<html lang="it">', '<html lang="it" data-road-preview>')
    .replace('</head>', `<style>
      html[data-road-preview], [data-road-preview] body, [data-road-preview] main {background:transparent!important}
      [data-road-preview] :is(#viewer>header, #viewer>footer, #detail, #rail>div+div) {display:none!important}
      [data-road-preview] main::before {display:none}
      [data-road-preview] #rail {
        right:max(10px,env(safe-area-inset-right)); top:50%; bottom:auto;
        transform:translateY(-50%); flex-direction:column;
      }
      [data-road-preview] #rail>div:first-child {display:grid; padding:3px}
      [data-road-preview] #rail button {width:44px;height:44px}
      [data-road-preview] #rail button[aria-pressed=true] {background:#d9f3ea;color:#075345}
      [data-road-preview] .pin {width:44px;height:44px}
      [data-road-preview] .pin::before, [data-road-preview] .pin::after {inset:13px}
      @media (max-width:560px) {
        [data-road-preview] #rail {top:8px;transform:none}
      }
    </style></head>`)
    .replace('async function S2(){', 'let previewing=true;async function S2(){')
    .replace('O=Cg(()=>R,K,F,N)', `panel=Cg(()=>R,K,F,N),O=part=>{
      panel(part);
      if (previewing) {
        const label = Pi[part];
        parent.postMessage({type:'pial-road:part',it:label?.[0],bn:label?.[1]},'*');
      }
    }`)
    .replace('Math.max(111,62/T):Math.max(94,117/T)', '(previewing?Math.max(118,86/T):Math.max(128,87/T)):Math.max(108,126/T)')
    .replace('X&&v<796&&S>550', '!previewing&&X&&v<796&&S>550')
    .replace('c.mapSize.set(2048,2048)', 'c.mapSize.set(1024,1024)')
    .replace('Math.min(2,devicePixelRatio,Math.sqrt(185e4/(v*S)))', 'Math.min(1.75,devicePixelRatio,Math.sqrt(115e4/(v*S)))')
    // Keep the original marker locations. Add a few distinct surfaces and
    // reserve space for the two view buttons, not the hidden lesson panels.
    .replace('city:["walk","dog","zebra","cycle","shops"]',
      'city:["zebra","cycle","shops","walk","dog","lane","bench","tree","lamp","kerb","sign","solid","dashed"]')
    .replace('me.id==="walk"&&A', '!previewing&&me.id==="walk"&&A')
    .replace('Xe<(v<795?130:82)||Xe>S-97', `(previewing
      ? Xe<22 || Xe>S-22 || (He>v-84 && (v<=560 ? Xe<130 : Math.abs(Xe-S/2)<74))
      : Xe<(v<795?130:82)||Xe>S-97)`)
    .replace('function se(){xe||y.unlock()', 'function se(){if(previewing)return;xe||y.unlock()')
    .replace('function ye(ue){y.tap(ue)}', 'function ye(ue){if(!previewing)y.tap(ue)}')
    .replace('function Cn(ue,me=ue){', `
      let orbit = !Rr, elapsed = 0;
      const canvasLabel=Rn.getAttribute('aria-label');
      Rn.setAttribute('aria-label','Tocca un punto per ingrandire o trascina per ruotare la strada.');
      const topView=Ke('top'), homeView=Ke('home');
      const originalTop=topView.onclick;
      const syncViews=()=>{
        topView.setAttribute('aria-label','Vista dall’alto');
        topView.title='Vista dall’alto';
        homeView.setAttribute('aria-label','Vista 3D');
        homeView.title='Vista 3D';
        topView.setAttribute('aria-pressed',String(ge));
        homeView.setAttribute('aria-pressed',String(!ge&&!X));
      };
      topView.onclick=()=>{F();J(true)};
      syncViews();
      // Quiet clock, unlocked by a real gesture only, disposed with this frame.
      let clock;
      document.addEventListener('pointerdown', () => {
        if (!previewing || !window.AudioContext) return;
        try {
          clock = new AudioContext();
          clock.resume().catch(()=>{});
        } catch {}
      }, {capture:true,once:true});
      window.addEventListener('message', event => {
        if (event.source !== parent || event.data !== 'pial-road:tick' || clock?.state !== 'running') return;
        const time = clock.currentTime, tone = clock.createOscillator(), volume = clock.createGain();
        tone.frequency.setValueAtTime(1160,time);
        tone.frequency.exponentialRampToValueAtTime(630,time+.024);
        volume.gain.setValueAtTime(0,time);
        volume.gain.linearRampToValueAtTime(.032,time+.002);
        volume.gain.exponentialRampToValueAtTime(.0001,time+.034);
        tone.connect(volume).connect(clock.destination);
        tone.start(time);
        tone.stop(time+.035);
      });
      const takeControl = () => {
        orbit = false;
        roadEvent('control');
        for (const name of inputs) document.removeEventListener(name, takeControl, true);
      };
      const inputs = ['pointerdown','wheel','keydown'];
      for (const name of inputs) document.addEventListener(name, takeControl, true);
      window.addEventListener('message', event => {
        if (!previewing || event.source!==parent || event.data!=='pial-road:studio') return;
        takeControl();
        previewing=false;
        document.documentElement.removeAttribute('data-road-preview');
        clock?.close().catch(()=>{});
        Rn.setAttribute('aria-label',canvasLabel);
        topView.onclick=originalTop;
        homeView.removeAttribute('aria-pressed');
        homeView.setAttribute('aria-label','Torna al plastico');
        homeView.title='Torna al plastico';
        topView.removeAttribute('aria-pressed');
        $(ge);
        dt='';
        M();
      });
      let viewKey='';
      function Cn(ue,me=ue) {
        if (previewing && viewKey!==ge+':'+X) {
          viewKey=ge+':'+X;
          syncViews();
        }
        if (orbit) {
          elapsed += me;
          // The long sides of the street must stay in view on portrait screens.
          I.a = B.a = A ? .30*Math.cos(elapsed*.42) : .93+elapsed*.19;
        }`);
}

// The export routes both the logo and Help to the same dialog. Keep the
// original attributions under the logo and leave only instructions in Help.
function separateCredits(html) {
  return html
    .replace(/<details><summary>Riferimenti e limiti didattici<\/summary>[\s\S]*?<\/details>/, '')
    .replace(/<details><summary>Modelli, suono e licenze<\/summary>([\s\S]*?)<\/details>\s*<\/div><\/dialog>/,
      `</div></dialog>
<dialog id="credits" aria-labelledby="credits-title">
  <div class="line"><h2 id="credits-title">Crediti e licenze</h2><button aria-label="Chiudi" data-exit></button></div>
  <div class="scroll">$1</div>
</dialog>`)
    .replace('#guide p{', '#guide p:last-child{margin-bottom:0}#guide p,#credits p{')
    .replace('aria-label="Guida e crediti"', 'aria-label="Crediti e licenze" title="Crediti e licenze"')
    .replace('for(let u of[i,s])', 'for(let u of[i,s,Ke("credits")])')
    .replace('Ke("info").onclick=Ke("help").onclick=', 'Ke("info").onclick=()=>Ke("credits").showModal(),Ke("help").onclick=');
}

export async function roadDocument(studio) {
  const html = await source.run(digest, readSource);
  // Leave room for the original lab's top and bottom toolbars in portrait.
  const scene = studio ? html.replace('Math.max(111,62/T)', 'Math.max(128,87/T)') : preview(html);
  return separateCredits(scene)
    // Use Three's native image path for embedded textures. Blob fetches are
    // blocked by the application CSP in an opaque-origin frame.
    .replace('typeof createImageBitmap>"u"||n&&i<17||s&&o<98?this.textureLoader', 'true?this.textureLoader')
    .replace('<head>', '<head>' + isolation + bridge)
    .replace('document.body.dataset.ready="true",', 'document.body.dataset.ready="true",roadEvent("ready"),')
    .replace('S2().catch(b2)', 'S2().catch(()=>roadEvent("failed"))');
}
