import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../quiz-help.js", import.meta.url), "utf8");
function element() {
  const classes = new Set();
  return {
    children: [], attributes: {}, textContent: "", focusCount: 0,
    classList: {
      add(...values) { values.forEach(value => classes.add(value)); },
      remove(...values) { values.forEach(value => classes.delete(value)); },
      contains(value) { return classes.has(value); },
      toggle(value, on) { on ? classes.add(value) : classes.delete(value); }
    },
    setAttribute(key, value) { this.attributes[key] = value; },
    getAttribute(key) { return this.attributes[key]; },
    append(...items) { this.children.push(...items); },
    appendChild(item) { this.children.push(item); },
    replaceChildren(...items) { this.children = items; },
    querySelectorAll() { return this.children; },
    contains(item) { return this.children.includes(item); },
    addEventListener(event, fn) { this[event] = fn; },
    focus() { this.focusCount += 1; },
    scrollIntoView(options) { this.scrollOptions = options; }
  };
}
function renderer() {
  let question = { id: "first", question: "Prima domanda" };
  const pending = new Map();
  const nodes = Object.fromEntries(["workspace", "wordDetail", "wordsList", "allWordsButton", "translationText", "translationStatus", "questionText", "questionArea", "questionScroller"].map(key => [key, element()]));
  nodes.questionScroller.scrollTop = 0;
  nodes.questionScroller.clientHeight = 400;
  nodes.questionScroller.scrollHeight = 400;
  nodes.questionScroller.getBoundingClientRect = () => ({ top: 100 });
  nodes.workspace.getBoundingClientRect = () => ({ top: 200 });
  nodes.workspace.querySelector = () => ({ focus() {} });
  const context = vm.createContext({
    ...nodes, el:element, toggles:[element(),element()], matchMedia:()=>({matches:false}), document: { activeElement: null,createElement:element,querySelector:()=>nodes.questionScroller },

    window: { matchMedia: () => ({ matches: false }) },
    getComputedStyle:()=>({lineHeight:"40px"}),
    normalize: s => s.toLowerCase(), currentQuestion: () => question,
    getQuestionHelp: row => new Promise((resolve, reject) => pending.set(row.id, { resolve, reject })),
    usableBanglaTranslation: value => value || "",

    stopWordAudio() {}, console: { warn() {} }
  });
  const start = source.indexOf("  function getShortKeywordBangla(");
  const end = source.indexOf('  questionText.addEventListener("click"', start);
  const speech = source.slice(source.indexOf("  function keywordSpeech("), source.indexOf("  async function playKeyword("));
  vm.runInContext("let requestId = 0;\n" + speech + source.slice(start, end), context);
  return { context, nodes, pending, select(id) { question = { id, question: id }; } };
}

test("the group player reads the displayed keywords and clears on question change", async () => {
  const { context, nodes, pending, select } = renderer();
  const group = nodes.allWordsButton;
  const spoken = [];
  context.playKeyword = (word, button) => {
    assert.equal(button, group);
    spoken.push(word.ttsBn);
  };
  const first = context.render();
  const words = [{italian:"non", bangla:"না"}, {italian:"strada", bangla:"রাস্তা"}];
  pending.get("first").resolve({ words });
  await first;
  assert.equal(group.classList.contains("hidden"), false);
  group.onclick();
  context.renderWords(words, "রেকর্ড");
  group.onclick();
  assert.deepEqual(spoken, ["না রাস্তা", "রেকর্ড"]);
  select("second");
  const next = context.render();
  assert.equal(group.onclick, null);
  assert.equal(group.classList.contains("hidden"), true);
  pending.get("second").resolve({ words: [] });
  await next;
  assert.equal(group.classList.contains("hidden"), true);
  assert.equal(group.onclick, null);
});

test("long keyword audio fits the TTS limit without losing words", () => {
  const { context } = renderer();
  const text = "রাস্তা ".repeat(170).trim();
  const parts = context.speechParts(text);
  assert.ok(parts.length > 1 && parts.every(part => part.length <= 500));
  assert.equal(parts.join(" "), text);
});

test("changing question clears old content and late translations cannot replace the current one", async () => {
  const { context, nodes, pending, select } = renderer();
  nodes.translationText.textContent = "Old text";
  const first = context.render();
  assert.equal(nodes.translationText.textContent, "");
  assert.equal(nodes.workspace.attributes["aria-busy"], "true");
  select("second");
  const second = context.render();
  pending.get("second").resolve({ translation: "Second translation" });
  await second;
  pending.get("first").resolve({ translation: "Stale translation" });
  await first;
  assert.equal(nodes.translationText.textContent, "Second translation");
  assert.equal(nodes.workspace.attributes["aria-busy"], "false");
});

test("closing inline help invalidates loading and only restores focus from inside its panel", async () => {
  const { context, nodes, pending } = renderer();
  const loading = context.render();
  context.close();
  pending.get("first").resolve({ translation: "Late text" });
  await loading;
  assert.equal(nodes.translationText.textContent, "");
  assert.equal(nodes.workspace.classList.contains("hidden"), true);
  assert.equal(nodes.workspace.attributes["aria-busy"], "false");
  assert.equal(nodes.questionText.attributes["aria-expanded"], "false");
  assert.equal(nodes.questionText.focusCount, 0);
  const child = element();
  nodes.workspace.append(child);
  context.document.activeElement = child;
  context.close();
  assert.equal(nodes.questionText.focusCount, 1);
});

test("failed help can be retried and does not strand the inline panel in loading", async () => {
  const { context, nodes, pending } = renderer();
  const failed = context.render();
  pending.get("first").reject(new Error("offline"));
  await failed;
  assert.equal(nodes.workspace.attributes["aria-busy"], "false");
  assert.equal(nodes.translationStatus.textContent, "Traduzione non disponibile al momento.");
  const retry = context.render();
  pending.get("first").resolve({ translation: "Available translation" });
  await retry;
  assert.equal(nodes.translationText.textContent, "Available translation");
});

test("opening twice doesn't close the reader or start another request", async () => {
  const {context,nodes,pending} = renderer();
  nodes.workspace.classList.add("hidden");
  context.open();
  const first = pending.get("first");
  context.open();
  assert.ok(first);
  assert.equal(first,pending.get("first"));
  assert.equal(nodes.workspace.attributes["aria-hidden"],"false");
  assert.ok(context.toggles.every(t=>t.attributes["aria-expanded"]==="true"));
  first.resolve({translation:"ভাষা",words:[{italian:"strada",bangla:"রাস্তা"}]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(nodes.translationText.textContent,"ভাষা");
  assert.equal(nodes.wordsList.children.length,1);
  assert.equal(nodes.wordsList.children[0].children[1].textContent,"রাস্তা");
});

test("in short windows the reading pane scrolls without moving the answer bar", () => {
  const {context,nodes}=renderer();
  nodes.questionScroller.clientHeight=145;
  nodes.translationText.getBoundingClientRect=()=>({top:260});
  nodes.questionScroller.getBoundingClientRect=()=>({top:100,bottom:245});
  nodes.workspace.classList.add("hidden");
  context.open();
  assert.equal(nodes.questionScroller.scrollTop,100);
  context.close();
  assert.equal(nodes.questionScroller.scrollTop,0);
});

test("the short landscape reader reveals three lines at large size, and stays put when they fit",()=>{
  const {context,nodes}=renderer();
  const area=nodes.questionScroller;
  area.clientHeight=395;
  area.scrollHeight=850;
  area.getBoundingClientRect=()=>({top:105,bottom:500});
  nodes.workspace.getBoundingClientRect=()=>({top:357});
  nodes.translationText.getBoundingClientRect=()=>({top:410});
  context.getComputedStyle=()=>({lineHeight:"63.36px"});
  context.revealHelp();
  assert.equal(area.scrollTop,101);
  area.scrollTop=0;
  nodes.translationText.getBoundingClientRect=()=>({top:278});
  context.revealHelp();
  assert.equal(area.scrollTop,0);
});
