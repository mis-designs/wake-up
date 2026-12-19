import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const load = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const script = load('study-quiz.js');
const html = load('study-quiz.html');

function reader() {
  const sandbox = {module:{exports:{}}, URL};
  runInNewContext(load('app-routes.js'), sandbox);
  const routes = sandbox.module.exports;
  const nav = {
    links: [],
    get childElementCount() { return this.links.length; },
    replaceChildren() { this.links = []; },
    append(link) { this.links.push(link); }
  };
  const document = {
    getElementById(id) { assert.equal(id, 'study-pagination'); return nav; },
    createElement(tag) {
      assert.equal(tag, 'a');
      return {setAttribute(key, value) { this[key] = value; }};
    }
  };
  const functions = script.slice(script.indexOf('  function studyUrl('), script.indexOf('  // Chapter IDs'))
    + script.slice(script.indexOf('  function showStudyPagination('), script.indexOf('  function showStudyPractice('));
  const show = runInNewContext(functions + 'showStudyPagination', {
    document, URLSearchParams, fromLibrary:true, publicLink:routes.link
  });
  return {nav, show, routes};
}

test('study practice stays above questions and the only page controls follow the list and empty state', () => {
  const section = html.match(/<section id="study-reader"[\s\S]*?<\/section>/)[0];
  assert.deepEqual([...section.matchAll(/id="(study-practice|study-question-list|study-empty-search|study-pagination)"/g)].map(m=>m[1]),
    ['study-practice','study-question-list','study-empty-search','study-pagination']);
  assert.match(section, /<nav id="study-pagination" hidden aria-label="Pagine delle domande">/);
  const practice = script.slice(script.indexOf('  function showStudyPractice('), script.indexOf('  function renderStudyRoute('));
  assert.match(practice, /bar\.replaceChildren\(studyLink\("Fai il quiz"/);
  assert.doesNotMatch(practice, /Pagina (precedente|successiva)/);
  assert.match(practice, /showStudyPagination\(base, Number\(studyPageNumber\), data.pages\)/);
});

test('the first, middle and last pages provide only available arrows and reset for single-page topics', () => {
  const {nav,show} = reader();
  const base = {chapter:'2', read:'1'};
  for (const [page,pages,expected] of [
    [1,27,['next']], [2,27,['prev','next']], [27,27,['prev']], [1,1,[]], [2,1,[]]
  ]) {
    show(base,page,pages);
    assert.deepEqual(nav.links.map(a=>a.rel),expected);
    assert.equal(nav.hidden, expected.length===0);
    for (const a of nav.links) {
      const prev = a.rel==='prev';
      const target = page + (prev ? -1 : 1);
      assert.equal(a.href, '/quiz-book/capitolo-2/tutto' + (target===1 ? '' : '/pagina-'+target));
      assert.equal(a['aria-label'], (prev ? 'Pagina precedente' : 'Pagina successiva') + ', '+target+' di '+pages);
      assert.equal(a.textContent, undefined);
      assert.match(a.className, /study-page-arrow/);
    }
  }
});

test('page links preserve the topic, library origin and selection without exposing them as query parameters', () => {
  const {nav,show,routes} = reader();
  const base = {chapter:'1', topic:'tp0014_carreggiata', picked:'tp0014_carreggiata,tp0016_corsia', read:'1'};
  show(base,1,2);
  const [next] = nav.links;
  assert.equal(next.href, '/quiz-book/carreggiata/pagina-2');
  const target = routes.original(next);
  for (const [key,value] of Object.entries({...base,bank:'all',from:'libreria',page:'2'})) {
    assert.equal(target.searchParams.get(key),value,key);
  }
});
