import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {studyChapters, studyPage} from '../lib/all-study.mjs';
import theory from '../lib/study-theory.cjs';
const require = createRequire(import.meta.url);
const catalog = require('../api/_all-study-theory.json');
const bank = require('../api/_video-gallery-allbooks.json');
const topicTheory = (chapter, topic) => studyPage(chapter, topic, 1, 'reader').sharedTopic;

test('every subject has an identified bilingual source; examples are true questions of that subject', () => {
  for (const chapter of studyChapters()) {
    for (const topic of chapter.topics) {
      const {sharedTopic, quiz} = studyPage(chapter.id,topic.id,1,'reader');
      const note = sharedTopic.theory;
      assert.ok(note?.it && /[\u0980-\u09ff]/u.test(note.bn), topic.id);
      assert.ok(note.source.url.startsWith('https://'), topic.id);
      assert.ok(!note.source.url.includes('undefined'), topic.id);
      if (!note.example) continue;
      for (const ex of [note,...note.others]) {
        assert.ok(quiz.some(q=>q.correct===true && q.question===ex.it && q.question_bd===ex.bn && (!q.figure || q.figure===sharedTopic.figure)),topic.id);
        assert.match(ex.source.label,/Quesito ministeriale \d+ · Vero/);
        assert.match(ex.source.url,/#page=\d+$/);
      }
    }
    assert.equal(topicTheory(chapter.id,'').theory,null);
  }
});

test('the same illustration cannot turn the road definition into the carriageway definition', () => {
  const street = topicTheory('1','tp0012_strada-definizione');
  const carriageway = topicTheory('1','tp0014_carreggiata');
  assert.equal(street.figure,carriageway.figure);
  assert.notEqual(street.theory.it,carriageway.theory.it);
  assert.match(street.theory.source.label,/art\. 2$/);
  assert.match(carriageway.theory.source.label,/art\. 3$/);
  assert.ok(street.illustrationOnly && carriageway.illustrationOnly);
  for (const [id,figure] of [['tp0051_strada-dissestata','fig1'],['tp0052_dosso','fig2'],['tp0053_cunetta','fig3']]) {
    assert.equal(topicTheory('2',id).figureId,figure);
    assert.equal(topicTheory('2',id).theory.pdfPage,id.includes('dissestata')?6:7);
  }
});

test('both study views open the original rough road lesson including its continuation on the next page', () => {
  const note = topicTheory('2','tp0051_strada-dissestata').theory;
  assert.equal(note.fromManual, true);
  assert.deepEqual([note.pdfPage,note.pdfEnd], [6,7]);
  assert.match(note.it, /^Indica a 150 metri una strada in cattivo stato/);
  assert.match(note.it, /non indica una forte variazione di pendenza della strada\.$/);
  assert.match(note.bn.split('।')[0], /^এই সাইন পার হয়ে ১৫০ মিটার.*শুরু হয়$/);
  assert.match(note.bn, /ঢাল হঠাৎ অনেকটা বদলে যাওয়া বোঝায় না।$/);
  assert.match(note.source.label, /artt\. 81, 84, 85$/);
  assert.match(note.source.url, /#page=62$/);
  const chapter = {lessons: [{id: 'm2-strada-deformata', pdfPage: 6}]};
  theory.attachClassroomTheory(chapter);
  assert.deepEqual(chapter.lessons[0].reviewedTheory, note);
});

test('a different weight on a quiz sign or an outdated licence rule cannot be presented as matching manual text', () => {
  for (const [chapter,topic] of [['3','tp0114_massa-per-asse'],['20','tp0564_validita-delle-patenti-guida']]) {
    assert.ok(!topicTheory(chapter,topic).theory.fromManual);
  }
});

test('an edited question, figure or verdict cannot inherit an old official citation', () => {
  const topic = Object.keys(catalog.examples)[0];
  const [ref] = catalog.examples[topic];
  const row = {...bank.find(q=>q.id===ref.id), question_bd:'প্রশ্ন'};
  assert.ok(theory.examplesForTopic(topic,[row]));
  for (const mutation of [{question:row.question+' non'},{figure:'/other.png'},{correct:false},{question_bd:''}]) {
    assert.equal(theory.examplesForTopic(topic,[{...row,...mutation}]),null);
  }
});

test('classroom notes attach to the exact manual entry and leave the historical text available separately', () => {
  const chapter={lessons:[{id:'carreggiata',pdfPage:4,sourceText:['historical']},{id:'carreggiata',pdfPage:48},{id:'unrelated',pdfPage:4}]};
  theory.attachClassroomTheory(chapter);
  assert.equal(chapter.lessons[0].reviewedTheory.it,topicTheory('1','tp0014_carreggiata').theory.it);
  assert.deepEqual(chapter.lessons[0].sourceText,['historical']);
  assert.equal(chapter.lessons[1].reviewedTheory,undefined);
  assert.equal(chapter.lessons[2].reviewedTheory,undefined);
});
