// Web Worker: runs the Quran speech model (tarteel-ai/whisper-base-ar-quran, ONNX) on this device with
// Transformers.js (ONNX Runtime on WebAssembly), off the page's main thread. The library is copied into
// /vendor at build time (scripts/copy-transformers.mjs); the model downloads once and is then cached.
import { env, pipeline } from "./vendor/transformers.min.js";

env.allowLocalModels = false; // the model comes from the Hugging Face hub, then from the browser cache
let asr = null;

function load(model) {
  if (!asr) {
    asr = pipeline("automatic-speech-recognition", model, {
      device: "wasm",
      dtype: "q8", // 8-bit weights: about 76 MB, runs on WebAssembly in every browser and Android WebView
      progress_callback: (p) => {
        if (p.status === "progress_total") self.postMessage({ type: "progress", loaded: p.loaded || 0, total: p.total || 0, percent: p.progress || 0 });
      },
    }).catch((e) => { asr = null; throw e; });
  }
  return asr;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    const run = await load(m.model);
    if (m.type === "load") { self.postMessage({ type: "ready", id: m.id }); return; }
    const t0 = performance.now();
    const out = await run(m.audio, { language: "arabic", task: "transcribe", max_new_tokens: 200 });
    const text = Array.isArray(out) ? out.map((o) => o.text).join(" ") : out.text;
    self.postMessage({ type: "result", id: m.id, text: text || "", ms: Math.round(performance.now() - t0) });
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, message: err instanceof Error ? err.message : String(err) });
  }
};
