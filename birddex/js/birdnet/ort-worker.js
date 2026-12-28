/**
 * Inference worker: one single-threaded ONNX Runtime Web (WASM) session, with
 * BirdNET V3.0 (the detection's windows, and the audio of BirdBox's boxes) or
 * its geomodel. The pools in ort-pool.js run it.
 * Ported from the BirdNET website (birdnet-team/birdnet-website, dev branch):
 * public/js/demo/ort-worker.js, box scoring only; 'run' is new.
 *
 * Messages in:
 *   { type: 'init', ortModule, wasmPaths, model: ArrayBuffer, config }
 *   { type: 'run', id, data: Float32Array, dims }   the whole output for one input
 * Messages out: { type: 'ready', ms } | { type: 'result', id, ... } | { type: 'error', id, error }
 */


let ort = null;
let session = null;
let config = {};

const post = (msg, transfer) => self.postMessage(msg, transfer || []);

async function init(msg) {
  const t0 = performance.now();
  ort = await import(msg.ortModule);
  ort.env.wasm.wasmPaths = msg.wasmPaths;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  config = msg.config || {};
  session = await ort.InferenceSession.create(new Uint8Array(msg.model), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: config.graphOptimizationLevel || 'all',
    ...config.sessionOptions,
    // Session config entries of the model's (manifest), such as the geomodel's
    // session.disable_quant_qdq
    ...(config.sessionConfig && { extra: config.sessionConfig }),
  });
  post({ type: 'ready', ms: performance.now() - t0 });
}

/** The model on one input tensor: its whole output, such as all classes' scores. */
async function run(msg) {
  const input = new ort.Tensor('float32', msg.data, msg.dims);
  const out = await session.run({ [config.input]: input }, [config.output]);
  const scores = Float32Array.from(out[config.output].data);
  return [{ scores }, [scores.buffer]];
}

const handlers = { run };

self.onmessage = async ({ data: msg }) => {
  if (msg.type === 'init') {
    try {
      await init(msg);
    } catch (err) {
      post({ type: 'error', error: String(err?.message || err) });
    }
    return;
  }
  try {
    const t0 = performance.now();
    const [result, transfer] = await handlers[msg.type](msg);
    post({ type: 'result', id: msg.id, ms: performance.now() - t0, ...result }, transfer);
  } catch (err) {
    post({ type: 'error', id: msg.id, error: String(err?.message || err) });
  }
};
