import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
registerHooks({ resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !/\.[a-z]+$/i.test(specifier)) {
    try { return nextResolve(`${specifier}.ts`, context); } catch {}
  }
  return nextResolve(specifier, context);
} });
const { reviewMushafRecitation, feedbackIsVisible } = await import("../src/lib/mushafRecitation.ts");
const quran = await import("../src/lib/quran.ts");
const ts = await import("typescript");
const asrSource = await readFile(resolve(process.cwd(), "src/lib/quranAsr.ts"), "utf8");
const asrJs = ts.transpileModule(asrSource, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext } }).outputText;
const { createSession, checkLocalAsr } = await import(`data:text/javascript;base64,${Buffer.from(asrJs).toString("base64")}`);
globalThis.fetch = async (url) => {
  const name = String(url).split("/").at(-1).replace(/\.json(?:\?.*)?$/, "");
  const data = JSON.parse(await readFile(resolve(process.cwd(), `public/data/${name}.json`), "utf8"));
  return { ok: true, json: async () => data };
};
await quran.loadCore();
const { words } = quran;

test("completed speech segments align to the selected Mushaf Ayah without changing its text", () => {
  const expected = words(1, 1);
  const result = reviewMushafRecitation([[1, 1]], [
    { id: 1, text: expected.slice(2).join(" ") },
    { id: 0, text: expected.slice(0, 2).join(" ") },
  ]);
  assert.equal(result.heardCount, expected.length);
  assert.equal(result.summary.correct, expected.length);
  assert.equal(result.summary.missing + result.summary.incorrect, 0);
  assert.equal(result.expected.map((w) => w.txt).join(" "), expected.join(" "));
});

test("unrecited tail remains pending and is not counted as a skipped mistake", () => {
  const result = reviewMushafRecitation([[1, 1], [1, 2]], [{ id: 0, text: words(1, 1).join(" ") }]);
  assert.ok(result.alignment.exp.some((x) => x === "pending"));
  assert.equal(result.summary.missing, 0);
});

test("Recall and Revise never expose transcript word feedback", () => {
  assert.equal(feedbackIsVisible("recall"), false);
  assert.equal(feedbackIsVisible("revise"), false);
  assert.equal(feedbackIsVisible("read"), true);
  assert.equal(feedbackIsVisible("learn"), true);
});

test("recognition findings remain advisory and incomplete recordings produce no false clean result", () => {
  const result = reviewMushafRecitation([[1, 1]], [{ id: 0, text: "غير موجود" }]);
  assert.equal(result.expected.length, words(1, 1).length);
  assert.ok(result.summary.incorrect + result.summary.missing + result.summary.uncertain + result.summary.extra > 0);
  assert.equal(result.summary.confirmed, 0);
});

test("browser/Android speech session requests mic on start and flushes final words on stop", async () => {
  let stoppedTracks = 0;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => stoppedTracks++ }] }) } } });
  class FakeSpeechRecognition {
    start() { this.started = true; }
    stop() {
      this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "الحمد لله" } }] });
      this.onend?.();
    }
  }
  globalThis.window = { SpeechRecognition: FakeSpeechRecognition };
  const finals = []; const errors = [];
  const session = createSession("browser", { onPartial() {}, onFinal: (x) => finals.push(x), onError: (c) => errors.push(c) }, { keepAudio: false });
  await session.start();
  await session.stop();
  assert.deepEqual(errors, []);
  assert.equal(finals[0]?.text, "الحمد لله");
  assert.equal(stoppedTracks, 1);
});

test("microphone denial is surfaced and an unavailable local server is not treated as ready", async () => {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaDevices: { getUserMedia: async () => { throw new DOMException("denied", "NotAllowedError"); } } } });
  globalThis.window = { SpeechRecognition: class { start() {} stop() {} } };
  const errors = [];
  const session = createSession("browser", { onPartial() {}, onFinal() {}, onError: (c, m) => errors.push([c, m]) }, { keepAudio: false });
  await assert.rejects(() => session.start());
  assert.equal(errors[0]?.[0], "not-allowed");
  globalThis.fetch = async () => { throw new Error("server unavailable"); };
  assert.equal(await checkLocalAsr("http://127.0.0.1:8765"), null);
});

test("phone/browser recognition: a word lost between two recognizer segments is unclear, not a skipped word", () => {
  const w = words(2, 255);
  const seg = (id, from, to) => ({ id, text: w.slice(from, to).join(" ") });
  // Word 5 falls in the restart gap between segment 0 and segment 1.
  const gap = [seg(0, 0, 5), seg(1, 6, 14)];
  assert.equal(reviewMushafRecitation([[2, 255]], gap, "local").alignment.exp[5], "missing", "the Quran model keeps reporting it");
  const soft = reviewMushafRecitation([[2, 255]], gap, "browser");
  assert.equal(soft.alignment.exp[5], "uncertain");
  assert.equal(soft.summary.missing, 0);
  // A word skipped inside one continuous segment is still a possible skipped word.
  const inside = reviewMushafRecitation([[2, 255]], [{ id: 0, text: [...w.slice(0, 5), ...w.slice(6, 14)].join(" ") }], "browser");
  assert.equal(inside.alignment.exp[5], "missing");
  // Three or more words missing at a segment break are more than a restart gap.
  const big = reviewMushafRecitation([[2, 255]], [seg(0, 0, 5), seg(1, 8, 16)], "browser");
  assert.deepEqual(big.alignment.exp.slice(5, 8), ["missing", "missing", "missing"]);
});

test("phone/browser recognition is given the passage's plain words as hints", async () => {
  const { mushafHints } = await import("../src/lib/mushafRecitation.ts");
  const hints = mushafHints([[1, 1], [1, 2], [1, 3]]);
  assert.ok(hints.length > 0 && hints.length <= 150);
  assert.equal(new Set(hints).size, hints.length, "no duplicates");
  assert.ok(hints.every((h) => !/[ً-ٰٟۖ-ۭ]/.test(h)), "no harakat or Quranic marks");
  assert.ok(hints.includes("الرحمان") || hints.includes("الرحمن"), hints.join(" "));
  // The browser engine hands the hints to the recognizer object (the Android bridge forwards them natively).
  let made = null;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } } });
  globalThis.window = { SpeechRecognition: class { constructor() { made = this; } start() {} stop() {} } };
  const s = createSession("browser", { onPartial() {}, onFinal() {}, onError() {} }, { keepAudio: false, hints });
  await s.start();
  assert.deepEqual(made.hints, hints);
  delete globalThis.window;
});
