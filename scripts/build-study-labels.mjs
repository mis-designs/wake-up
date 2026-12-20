// Build display-only labels from the same public quiz runtime used by the app's dictionary.
// node scripts/build-study-labels.mjs <path to quiz-help-runtime-v3.json>
import fs from "node:fs";
import {studyChapters, studySelection} from "../lib/all-study.mjs";
import {studyWordCounts} from "../lib/study-word-counts.mjs";
const {entries, quizzes} = JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
const {questions} = JSON.parse(fs.readFileSync("api/_all-study.json","utf8"));
const normal = value => String(value||"").toLocaleLowerCase("it").trim().normalize("NFC");
const votes = new Map(), fallback = new Map();
const add = (pool,word,bn) => {
  if (!pool.has(word)) pool.set(word,new Map());
  const choices=pool.get(word);
  choices.set(bn,(choices.get(bn)||0)+1);
};
const best = choices => choices && [...choices].sort((a,b)=>b[1]-a[1])[0][0];
const forms = item => [...new Set([item.canonical_italian,...item.forms,...item.aliases_it].map(normal).filter(Boolean))];
const valid = item => item && /[\u0980-\u09ff]/.test(item.bn) && !/[\n<>]/.test(item.bn);
for (const item of Object.values(entries)) {
  if (valid(item)) for (const word of forms(item)) add(fallback,word,item.bn.trim());
}
const words=new Set(), chapters=studyChapters(), scopes={};
for (const chapter of chapters) {
  const local=new Map(), topics=new Map();
  const {rows}=studySelection(chapter.id,"");
  const frequent=new Set(studyWordCounts(rows).words.map(r=>r.word));
  for (const word of frequent) words.add(word);
  for (const row of rows) {
    const [qid,topic]=questions[row.id];
    const quiz=quizzes[qid];
    if(!quiz || normal(quiz.question)!==normal(row.question)) continue;
    if(!topics.has(topic)) topics.set(topic,new Map());
    for(const id of quiz.entry_ids) {
      const item=entries[id];
      if(!valid(item)) continue;
      for(const word of forms(item)) if(frequent.has(word)) {
        for(const pool of [votes,local,topics.get(topic)]) add(pool,word,item.bn.trim());
      }
    }
  }
  scopes[chapter.id]=local;
  for(const [key,pool] of topics) scopes[chapter.id+"/"+key]=pool;
}
const fixed={
  "igienico-sanitari":"স্বাস্থ্য ও স্যানিটেশন সংক্রান্ত","3,5t":"৩,৫ টন","0,1kw":"০,১ কিলোওয়াট",
  carrelli:"ছোট ট্রলি","mezz'ora":"আধা ঘণ্টা","air-bag":"এয়ারব্যাগ",a2:"এ২",a1:"এ১",b1:"বি১"
};
const general={},specific={};
for (const word of [...words].sort()) {
  const bn=fixed[word]||best(votes.get(word))||best(fallback.get(word));
  if(!bn) throw Error("No Bangla label for "+word);
  general[word]=bn;
}
for(const [scope,pool] of Object.entries(scopes)){
  const parent=specific[scope.split("/")[0]];
  for(const [word,choices] of pool){
    const bn=best(choices);
    if(bn!==(parent?.[word]||general[word])) (specific[scope]??={})[word]=bn;
  }
}
fs.writeFileSync("api/_study-labels.json",JSON.stringify({general,specific})+"\n");
