"use client";
// The Quran speech model (tarteel-ai/whisper-base-ar-quran, Apache-2.0) run on this phone or computer itself.
// The ONNX copy is downloaded once from Hugging Face (free, no account), kept in the browser's cache and then
// works offline. Recognition runs in a Web Worker so the page stays smooth; audio never leaves the device.

export const DEVICE_MODEL_ID = process.env.NEXT_PUBLIC_QURAN_DEVICE_MODEL || "yaltaieh/whisper-base-ar-quran-onnx";
/** Download size of the 8-bit encoder + decoder, in MB (as listed on the model page). */
export const DEVICE_MODEL_MB = 76;
const READY_KEY = "hifz-device-quran-model";
const CACHE_NAME = "transformers-cache"; // @huggingface/transformers' default browser cache
const RATE = 16000;
const MAX_SECONDS = 28; // Whisper's window is 30 s (same limit as speech-server/server.py)

export type ModelProgress = { loaded: number; total: number; percent: number };
export type DeviceTranscript = { text: string; ms?: number; seconds: number; skipped?: "too-short" | "silence" };

export function deviceModelSupported(): boolean {
  return typeof window !== "undefined" && typeof Worker !== "undefined" && typeof WebAssembly === "object" && "caches" in window;
}
/** True once the model finished loading on this device at least once (it is then in the browser cache). */
export function deviceModelDownloaded(): boolean {
  try { return localStorage.getItem(READY_KEY) === DEVICE_MODEL_ID; } catch { return false; }
}
/** Remove the downloaded model to free its space. It downloads again the next time it is used. */
export async function forgetDeviceModel(): Promise<void> {
  try { localStorage.removeItem(READY_KEY); } catch { /* storage blocked */ }
  worker?.terminate(); worker = null; loading = null;
  try { await caches.delete(CACHE_NAME); } catch { /* cache unavailable */ }
}

// ---------------------------------------------------------------- audio preparation (same rules as the server)
/** Convert a PCM16 piece for the model; null when it is too short or near silence (Whisper invents text on silence). */
export function prepareDeviceAudio(pcm: Int16Array): { audio: Float32Array | null; seconds: number; skipped?: "too-short" | "silence" } {
  const seconds = pcm.length / RATE;
  if (seconds < 0.3) return { audio: null, seconds, skipped: "too-short" };
  const n = Math.min(pcm.length, MAX_SECONDS * RATE), audio = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) { const v = pcm[i] / 32768; sum += v * v; if (i < n) audio[i] = v; }
  if (Math.sqrt(sum / pcm.length) < 0.004) return { audio: null, seconds, skipped: "silence" };
  return { audio, seconds };
}

/** Whisper sometimes loops on one word. No word occurs three times in a row in the Quran, so keep one copy
 *  of a run of 3+ identical words (and drop the cut-off fragment a loop usually ends with). */
export function collapseLoops(text: string): string {
  const words = text.split(/\s+/).filter(Boolean), out: string[] = [];
  for (let i = 0; i < words.length;) {
    let j = i; while (j + 1 < words.length && words[j + 1] === words[i]) j++;
    out.push(...words.slice(i, i + (j - i >= 2 ? 1 : j - i + 1)));
    i = j + 1;
  }
  if (words.length !== out.length && out.length >= 2 && out[out.length - 2].startsWith(out[out.length - 1])) out.pop();
  return out.join(" ");
}

// ---------------------------------------------------------------- worker plumbing
type FromWorker =
  | { type: "progress"; loaded: number; total: number; percent: number }
  | { type: "ready"; id: number }
  | { type: "result"; id: number; text: string; ms: number }
  | { type: "error"; id: number; message: string };

let worker: Worker | null = null;
let loading: Promise<void> | null = null;
let nextId = 1;
const waiting = new Map<number, { resolve: (v: { text: string; ms: number } | void) => void; reject: (e: Error) => void }>();
const progressListeners = new Set<(p: ModelProgress) => void>();

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker("/quran-model-worker.js", { type: "module" }); // see public/quran-model-worker.js
  w.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    if (m.type === "progress") { progressListeners.forEach((f) => f({ loaded: m.loaded, total: m.total, percent: m.percent })); return; }
    const p = waiting.get(m.id); if (!p) return;
    waiting.delete(m.id);
    if (m.type === "error") p.reject(new Error(m.message));
    else if (m.type === "result") p.resolve({ text: m.text, ms: m.ms });
    else p.resolve();
  };
  w.onerror = () => { waiting.forEach((p) => p.reject(new Error("The Quran model stopped unexpectedly."))); waiting.clear(); worker = null; loading = null; };
  worker = w;
  return w;
}
function ask<T>(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
    getWorker().postMessage({ ...msg, id, model: DEVICE_MODEL_ID }, transfer);
  });
}

/** Download (first time) or open (later) the model. `onProgress` reports the download. */
export function loadDeviceModel(onProgress?: (p: ModelProgress) => void): Promise<void> {
  if (onProgress) progressListeners.add(onProgress);
  if (!loading) {
    loading = ask<void>({ type: "load" }).then(() => { try { localStorage.setItem(READY_KEY, DEVICE_MODEL_ID); } catch { /* storage blocked */ } })
      .catch((e: Error) => { loading = null; throw e; });
  }
  return loading.finally(() => { if (onProgress) progressListeners.delete(onProgress); });
}

/** Recognize one PCM16 (16 kHz mono) piece on this device. */
export async function transcribeOnDevice(pcm: Int16Array): Promise<DeviceTranscript> {
  const { audio, seconds, skipped } = prepareDeviceAudio(pcm);
  if (!audio) return { text: "", seconds, ms: 0, skipped };
  await loadDeviceModel();
  const r = await ask<{ text: string; ms: number }>({ type: "transcribe", audio }, [audio.buffer]);
  return { text: collapseLoops(r.text.trim()), ms: r.ms, seconds };
}
