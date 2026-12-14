// The Quran model on the phone itself: audio preparation, loop clean-up, engine wiring and the worker files.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { resolve } from "node:path";

const dev = await import("../src/lib/deviceQuranModel.ts");
const ts = await import("typescript");
const asrJs = ts.transpileModule(await readFile(resolve(process.cwd(), "src/lib/quranAsr.ts"), "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext } }).outputText;
const { createSession } = await import(`data:text/javascript;base64,${Buffer.from(asrJs).toString("base64")}`);
const src = (p) => readFile(resolve(process.cwd(), p), "utf8");

test("audio is prepared like the speech server: too-short and silent pieces are skipped, long ones are capped", () => {
  assert.equal(dev.prepareDeviceAudio(new Int16Array(16000 * 0.2)).skipped, "too-short");
  assert.equal(dev.prepareDeviceAudio(new Int16Array(16000 * 2)).skipped, "silence");
  const tone = new Int16Array(16000 * 2).map((_, i) => Math.round(8000 * Math.sin(i / 8)));
  const r = dev.prepareDeviceAudio(tone);
  assert.ok(r.audio instanceof Float32Array && r.audio.length === tone.length);
  assert.ok(Math.abs(r.audio[100] - tone[100] / 32768) < 1e-6);
  const long = new Int16Array(16000 * 35).fill(6000);
  assert.equal(dev.prepareDeviceAudio(long).audio.length, 16000 * 28, "Whisper's 30 s window");
});

test("a decoding loop on one word is collapsed, normal repeats are kept", () => {
  assert.equal(dev.collapseLoops("فبأي آلاء ربكما تكذبان"), "فبأي آلاء ربكما تكذبان");
  assert.equal(dev.collapseLoops("سبع سبع سبع سبع سماوات"), "سبع سماوات");
  assert.equal(dev.collapseLoops("كلا كلا"), "كلا كلا", "two in a row can be real");
  assert.equal(dev.collapseLoops("الحمد لله لله لله لل"), "الحمد لله");
});

test("the device engine reuses the Quran-model session and is checked as strictly as the server model", async () => {
  const s = createSession("device", { onPartial() {}, onFinal() {}, onError() {} }, { keepAudio: false, transcribe: async () => ({ text: "" }) });
  assert.equal(s.kind, "device");
  assert.equal(createSession("local", { onPartial() {}, onFinal() {}, onError() {} }, { keepAudio: false, transcribe: async () => ({ text: "" }) }).kind, "local");
  const align = await src("src/lib/mushafRecitation.ts");
  assert.match(align, /gapTolerant: engine === "browser"/, "only the generic recognizer gets restart-gap tolerance");
});

test("without a browser the device model is reported unavailable, not downloaded", () => {
  assert.equal(dev.deviceModelSupported(), false);
  assert.equal(dev.deviceModelDownloaded(), false);
  assert.match(dev.DEVICE_MODEL_ID, /whisper-base-ar-quran/);
});

test("the worker runs Tarteel's model from the build-time copy of Transformers.js, in Arabic, 8-bit on WebAssembly", async () => {
  const w = await src("public/quran-model-worker.js");
  assert.match(w, /from "\.\/vendor\/transformers\.min\.js"/);
  assert.match(w, /device: "wasm"/);
  assert.match(w, /dtype: "q8"/);
  assert.match(w, /language: "arabic", task: "transcribe"/);
  const pkg = JSON.parse(await src("package.json"));
  assert.equal(pkg.scripts.prebuild, "node scripts/copy-transformers.mjs");
  assert.equal(pkg.scripts.predev, "node scripts/copy-transformers.mjs");
  assert.match(pkg.dependencies["@huggingface/transformers"], /^\d+\.\d+\.\d+$/, "pinned, so the worker and library stay in step");
  await access(resolve(process.cwd(), "node_modules/@huggingface/transformers/dist/transformers.min.js"));
});
