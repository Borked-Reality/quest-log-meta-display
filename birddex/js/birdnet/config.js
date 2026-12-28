/* Where the bird sound models and the engine that runs them come from.
   MODELS is the folder BirdNET's own web app serves (about 75 MB, downloaded once, checked by
   SHA-256, then kept on the phone). To host them yourself, copy that folder and change this line. */
const MODELS = window.BIRDDEX_MODELS || 'https://birdnet-team.github.io/BirdBox-Live/models/';
const ORT = window.BIRDDEX_ORT || 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';
const abs = u => new URL(u, location.href).href;
export const CONFIG = {
  models: abs(MODELS),
  workerUrl: new URL('ort-worker.js', import.meta.url).href,
  ortModule: abs(ORT + 'ort.wasm.min.mjs'),
  ortWasm: abs(ORT),
};
