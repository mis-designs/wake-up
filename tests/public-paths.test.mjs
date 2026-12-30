import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {studyChapters} from '../lib/all-study.mjs';
import {figureStudyPath, FIGURE_STUDY_CATEGORIES} from '../figure-study-catalog.mjs';
import {videoPath} from '../video-class-model.mjs';

const load = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source = load('app-routes.js');
const sandbox = {module:{exports:{}},URL};
runInNewContext(source,sandbox);
const {clean,read} = sandbox.module.exports;
const library = studyChapters();
function verify(old,short,path,params) {
  assert.equal(clean(old),short,old);
  assert.equal(clean(short),short);
  assert.doesNotMatch(short,/[?&=]|tp\d+_/);
  const target=read(short);
  assert.equal(target.pathname,path,short);
  for (const [k,v] of Object.entries(params)) assert.equal(target.searchParams.get(k),v,short+' / '+k);
}

test('All Quiz reader and exercises preserve every topic, chapter and page',()=>{
  const paths=new Set();
  for(const {id:chapter,topics} of library) {
    const prefix='/studia-quiz?bank=all&from=libreria&chapter='+chapter;
    const dest='/quiz-book/capitolo-'+chapter;
    verify(prefix,dest,'/studia-quiz',{bank:'all',chapter});
    verify(prefix+'&read=1&page=2',dest+'/tutto/pagina-2','/studia-quiz',{bank:'all',chapter,read:'1',page:'2'});
    for(const {id:topic} of topics) {
      const slug='/quiz-book/'+topic.slice(7);
      assert.ok(!paths.has(slug),slug);
      paths.add(slug);
      verify(prefix+'&topic='+topic+'&read=1',slug,'/studia-quiz',{bank:'all',chapter,topic,read:'1'});
      verify('/quiz?source=all&study=1&chapters='+chapter+'&topic='+topic,slug+'/quiz','/quiz',{source:'all',study:'1',chapters:chapter,topic});
    }
  }
  assert.ok(paths.size>=656);
});

test('selection ranges stay short, bounded and reusable after reload',()=>{
  const ids = library[0].topics.slice(1,5).map(t=>t.id).join(',');
  verify('/quiz?source=all&study=1&chapters=1&topics='+encodeURIComponent(ids),'/quiz-book/capitolo-1/argomenti-2-5/quiz','/quiz',{study:'1',source:'all',topics:ids,chapters:'1'});
  verify('/quiz?source=all&chapters=1,2,3,6','/quiz-book/quiz/capitoli-1-3,6','/quiz',{source:'all',chapters:'1,2,3,6'});
  verify('/quiz/multi?chapters=4%2C5%2C7','/quiz/multi/capitoli-4-5,7','/quiz/multi',{chapters:'4,5,7'});
  assert.equal(read('/quiz/multi/capitoli-1-999999').searchParams.has('chapters'),false);
});

test('each QuizBank sheet maps to both reading and practice',()=>{
  for(let n=1;n<=50;n++){
    const scheda=String(n), path='/quizbank/'+scheda.padStart(2,'0');
    verify('/quizbank?scheda='+n,path,'/quizbank',{scheda});
    verify('/quiz?source=quizbank&scheda='+n,path+'/quiz','/quiz',{source:'quizbank',scheda});
  }
});

test('Magic Book, trials, reviews and admin pages',()=>{
  verify('/home?libro=all','/quiz-book','/home',{libro:'all'});
  verify('/home?libro=magic','/magic-book/copertina','/home',{libro:'magic'});
  verify('/studia-quiz?chapter=1','/magic-book/studia/capitolo-1','/studia-quiz/capitolo-01',{});
  verify('/studia-quiz/capitolo-01?from=libreria','/magic-book/studia/capitolo-1','/studia-quiz/capitolo-01',{});
  verify('/studia-quiz?view=chapters&bank=magic','/magic-book/studia','/studia-quiz',{bank:'magic',view:'chapters'});
  verify('/quiz?chapters=2','/quiz/capitolo-02','/quiz/capitolo-02',{});
  verify('/quiz?mode=exam80','/quiz/esame-80','/quiz/esame-80',{});
  verify('/quiz/prova-gratis?chapter=1&mix=1','/quiz/prova-gratis/capitolo-1/misto','/quiz/prova-gratis',{chapter:'1',mix:'1'});
  verify('/errori?tipo=quiz&capitolo=2','/errori/quiz/capitolo-2','/errori',{tipo:'quiz',capitolo:'2'});
  verify('/aula#lezione','/admin/aula#lezione','/admin/aula',{});
  verify('/aggiungi-spiegazioni?capitolo=13','/admin/audio/capitolo-13','/aggiungi-spiegazioni',{capitolo:'13'});
  verify('/aggiungi-spiegazioni?controllo-audio=1','/admin/audio/controllo','/aggiungi-spiegazioni',{'controllo-audio':'1'});
  for(const path of ['/home','/statistiche','/dizionario','/quiz','/admin','/magic-book','/login','/join','/quizbank']) verify(path,path,path,{});
  for(const view of ['studenti','promo','in-scadenza','scaduti','duplicati']) assert.equal(read('/admin/'+view).pathname,'/admin');
});

test('figure identities and saved lesson groups survive a shared link',()=>{
  for(const item of FIGURE_STUDY_CATEGORIES) for(const figure of item.figures) {
    const query=figureStudyPath({category:item.id,figure});
    verify(query,'/figure/'+item.id+'/figura-'+figure.slice(3),'/studia-quiz',{view:'figures',category:item.id,figure});
  }
  const options={group:'03',kind:'teoria',saved:true,lesson:'_1234567890'};
  verify(videoPath(options),'/video/preferiti/capitolo-3/tipo-teoria/lezione-_1234567890','/studia-quiz',{...options,view:'videos',saved:'1'});
  verify(videoPath({group:'trucchi',from:'chapters'}),'/video/trucchi','/studia-quiz',{view:'videos',group:'trucchi'});
});

test('old links replace in place, private UI state survives reload and stays out of the address',()=>{
  let path=new URL('https://tmmmagic.eu/quizbank?scheda=2&q=una+frase&token=secret');
  const storage=new Map();
  const window={get location(){return path},document:{addEventListener(){}},
    sessionStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)},
    history:{state:{existing:1},replaceState(state,title,to){this.state=state;path=new URL(to,path)}}};
  const reload=()=>runInNewContext(source,{URL,window});
  reload();
  assert.equal(path.pathname+path.search,'/quizbank/02');
  assert.equal(window.history.state.existing,1);
  assert.doesNotMatch(JSON.stringify(window.history.state),/secret|token/);
  reload();
  assert.equal(window.MagicRoutes.current().searchParams.get('q'),'una frase');
  const next=window.MagicRoutes.visit('/studia-quiz?bank=all&from=libreria&chapter=1&topic=tp0014_carreggiata&read=1');
  path=new URL(next,path);
  reload();
  assert.equal(path.pathname+path.search,'/quiz-book/carreggiata');
  assert.equal(window.MagicRoutes.current().searchParams.get('from'),'libreria');
  assert.equal(storage.size,0);
  assert.throws(()=>window.MagicRoutes.replace({},'','https://other.invalid/admin'));
});

test('all route entry documents load the same parser before their apps',()=>{
  for(const name of ['index','study-quiz','quiz','quizbank','aula','aggiungi-spiegazioni']){
    const html=load(name+'.html');
    // The entry pages may insert styles and metadata after <base>. Check actual
    // execution order including the deferred homepage and classroom scripts.
    const app = ({index:'script', quizbank:'quizbank-sheet', aula:'classroom'})[name] || name;
    const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="\/?([^"?]+)([^"]*)"[^>]*>/g)];
    const routes = scripts.filter(s => s[1] === 'app-routes.js');
    assert.equal(routes.length, 1, name);
    const [parser] = routes;
    const entry = scripts.find(s => s[1] === app + '.js');
    const base = html.indexOf('<base href="/">');
    assert.ok(entry && base >= 0 && base < parser.index, name);
    assert.equal(parser[2], '?v=1', name);
    assert.doesNotMatch(parser[0] + entry[0], /\basync\b/);
    const deferred = s => /\bdefer\b/.test(s[0]);
    assert.ok(deferred(parser) === deferred(entry) ? parser.index < entry.index : deferred(entry), name);
  }
  const rules=JSON.parse(load('vercel.json')).rewrites;
  const position=src=>rules.findIndex(r=>r.source===src);
  assert.ok(position('/quiz-book/:topic/quiz')>=0 && position('/quiz-book/:topic/quiz')<position('/quiz-book/:path+'));
  assert.ok(position('/quizbank/:sheet/quiz')>=0 && position('/quizbank/:sheet/quiz')<position('/quizbank/:sheet'));
  assert.match(load('service-worker.js'),/app-routes\.js\?v=1/);
});
