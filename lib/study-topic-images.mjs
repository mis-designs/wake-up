import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { getFigureDetail } from "../figure-catalog.mjs";
import { createWorkCache } from "./bounded-work-cache.mjs";
import bridge from "./classroom-bridge.cjs";

const require = createRequire(import.meta.url);
const { classroomTopics } = require("../api/_all-study-theory.json");
const lessonNames = new Map();
for (const [lesson, topic] of Object.entries(classroomTopics)) {
  const names = lessonNames.get(topic) || [];
  names.push(lesson.replace(/^m\d+-/, "").replaceAll("-", " "));
  lessonNames.set(topic, names);
}

// Keep qualified names distinct, e.g. "banchina" and "banchina cedevole".
// Never infer a topic from individual words in a true/false question.
function normalize(text) {
  return String(text || "").toLocaleLowerCase("it").normalize("NFD")
    .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/^(?:il|lo|la|le|gli|i|l) /, "");
}

const variants = [
  ["passaggio a livello", "passaggi a livello", "passaggio livello"],
  ["passaggio a livello senza barriere", "passaggi a livello senza barriere"],
  ["passaggio a livello con barriere", "passaggi a livello con barriere"],
  ["binario", "binari"], ["barriera", "barriere"], ["semibarriera", "semibarriere"],
  ["attraversamento pedonale", "attraversamenti pedonali"],
  ["pista ciclabile", "piste ciclabili"], ["marciapiede", "marciapiedi"],
  ["banchina", "banchine"], ["carreggiata", "carreggiate"], ["strada", "strade"],
  ["corsia di accelerazione", "corsia accelerazione", "corsie di accelerazione"],
  ["corsia di decelerazione", "corsia decelerazione", "corsie di decelerazione"],
  ["isola di traffico", "isola traffico", "isole di traffico"],
  ["zona a traffico limitato", "zona traffico limitato", "ztl"],
  ["passo carrabile", "passi carrabili"], ["autostrada", "autostrade"],
  ["area pedonale", "aree pedonali"], ["corsia", "corsie"],
  ["strada extraurbana principale", "strade extraurbane principali"],
  ["ciclomotore", "ciclomotori"], ["motociclo", "motocicli"], ["triciclo a motore", "tricicli a motore"],
  ["quadriciclo", "quadricicli"], ["autoveicolo", "autoveicoli"], ["autovettura", "autovetture"],
  ["macchina agricola", "macchine agricole"], ["rimorchio", "rimorchi"],
  ["autocaravan camper", "autocaravan", "camper"], ["catadiottro", "catadiottri"],
  ["cintura sicurezza", "cintura di sicurezza", "cinture di sicurezza"],
  ["ciclista", "ciclisti"], ["pedone", "pedoni"], ["semaforo", "semafori"],
  ["aquaplanning", "aquaplaning"], ["barriera normale", "barriere normali"],
  ["distanza sicurezza", "distanza di sicurezza"], ["piazzola sosta", "piazzola di sosta"],
  ["pneumatico", "pneumatici"], ["specchietto retrovisore", "specchietti retrovisori"]
];
const canonical = new Map(variants.flatMap(group => group.map(term => [term, group[0]])));
function concept(label) {
  const key = normalize(label);
  const sign = key.match(/^(?:segnali|segnale|cartello|cartelli) di (.+)$/);
  if (sign) return "segnale di " + (canonical.get(sign[1]) || sign[1]);
  return canonical.get(key) || key;
}

// Extra dictionary subjects specifically tied to the lesson.
const related = new Map([
  ["passaggio livello", ["segnale di passaggio a livello", "passaggio a livello con barriere",
    "passaggio a livello senza barriere", "barriera", "semibarriera", "binario"]],
  ["passaggio livello barriere", ["passaggio a livello con barriere", "passaggio a livello con semibarriere", "semibarriera"]],
  ["pannelli passaggio livello", ["passaggio a livello"]],
  ["comportamenti passaggio livello", ["passaggio a livello"]],
  ["segnaletica passaggio livello", ["passaggio a livello"]],
  ["luci passaggio livello", ["passaggio a livello"]],
  ["vicinanze passaggio livello", ["passaggio a livello"]],
  ["attraversamento pedonale", ["strisce pedonali"]],
  ["strisce pedonali", ["attraversamento pedonale"]],
  ["attraversamento pedoni", ["attraversamento pedonale", "strisce pedonali"]],
  ["ciclisti pedoni", ["ciclista", "pedone"]],
  ["parti carreggiata", ["carreggiata", "corsia"]],
  ["carreggiata doppio senso", ["carreggiata", "doppio senso"]],
  ["pista ciclabile marciapiede", ["pista ciclabile", "marciapiede"]],
  ["obbligo catene", ["catene da neve"]],
  ["semaforo verticale", ["semaforo"]], ["semaforo orizzontale", ["semaforo"]],
  ["veicoli airbag", ["airbag"]], ["caratteristiche airbag", ["airbag"]],
  ["casco obbligatorio", ["casco"]], ["utilizzo casco", ["casco"]],
  ["utilizzo specchi retrovisori", ["specchietto retrovisore"]],
  ["posizione degli specchi retrovisori", ["specchietto retrovisore"]],
  ["condizioni pneumatici", ["pneumatico"]], ["pneumatici neve", ["pneumatici invernali"]],
  ["sterzo servosterzo", ["sterzo", "servosterzo"]]
]);

const catalogue = createWorkCache({maxEntries: 1, ttlMs: 300_000});
const source = { ...bridge.materials, target: new URL("/api/word-photo", bridge.materials.target).href };
async function loadImages() {
  const {images} = await bridge.forward(source, {
    resource: "dictionary-photo", action: "catalogue", wordKey: "", italian: "", concept: false
  }, AbortSignal.timeout(9000));
  if (!Array.isArray(images)) throw new Error("invalid_photo_catalogue");
  const index = new Map();
  for (const {wordKey, italian, bangla, alt, updatedAt} of images) {
    if (!wordKey || !italian) continue;
    const key = concept(italian);
    const entries = index.get(key) || [];
    const id = createHash("sha256").update(wordKey).digest("hex").slice(0, 24);
    entries.push({id, italian, bangla, alt, wordKey, updatedAt});
    index.set(key, entries);
  }
  return index;
}

export async function topicImages(selection) {
  const index = await catalogue.run("dictionary", loadImages);
  const title = normalize(selection.title);
  const names = [title, ...(lessonNames.get(selection.id) || [])];
  const figure = selection.figure && getFigureDetail(selection.figure)?.italian;
  if (figure) names.push(figure, "segnale di " + figure);
  names.push(...(related.get(title) || []));
  const keys = new Set(names.filter(Boolean).map(concept));
  return [...keys].flatMap(key => index.get(key) || []);
}

export async function serveTopicPhoto(photo, res) {
  const url = new URL("/api/dictionary-images", source.target);
  url.search = new URLSearchParams({action: "serve", wordKey: photo.wordKey, v: String(photo.updatedAt)});
  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.once?.("close", cancel);
  try {
    const response = await fetch(url, {
      redirect: "error", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    });
    if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "image/webp") {
      await response.body?.cancel();
      return res.status(response.status === 404 ? 404 : 503).end();
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    res.setHeader("Content-Type", "image/webp");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    return res.status(200).end(bytes);
  } finally {
    res.removeListener?.("close", cancel);
  }
}

export async function quizDictionaryPhotos() {
  const index = await catalogue.run("dictionary", loadImages);
  return [...index.values()].flat();
}
