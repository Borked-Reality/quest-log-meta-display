/* BirdNET V3.0 in one worker. Cut down from BirdBox Live's v3-service.js (MIT, BirdNET-Team). */
import { fetchAsset, getManifest } from './model-store.js';
import { OrtPool } from './ort-pool.js';

export const SR = 32000;
const LOSS_WINDOW_MS = 120000, LOSS_MAX = 3;

class V3Service {
  constructor() { this.ready = null; this.pool = null; this.losses = []; this.onDead = null; this.onStart = null; }

  ensure(onProgress) {
    if (!this.ready) {
      this.ready = (async () => {
        const m = (await getManifest()).v3;
        const model = await fetchAsset(m.model, onProgress);
        this.onStart?.();
        const pool = new OrtPool({ name: 'birdnet-v3', size: 1, retireOnError: true });
        pool.addEventListener('lost', () => this._replace());
        await pool.start(model, { input: m.input, output: m.output, graphOptimizationLevel: m.graphOptimizationLevel, sessionOptions: m.sessionOptions });
        this.pool = pool;
      })();
      this.ready.catch(() => { this.ready = null; });
    }
    return this.ready;
  }

  async scoreWindow(audio, opts) {
    return (await this.pool.run('run', { data: audio, dims: [1, audio.length] }, [audio.buffer], opts)).scores;
  }

  /* A worker died, most likely out of memory: start another unless they keep dying. */
  _replace() {
    const now = performance.now();
    this.losses = this.losses.filter(t => now - t < LOSS_WINDOW_MS).concat(now);
    if (this.losses.length > LOSS_MAX) { this.onDead?.(); return; }
    this.pool?.grow(async () => fetchAsset((await getManifest()).v3.model)).catch(() => {});
  }

  cancel(tag) { this.pool?.cancel(tag); }
}
export const v3 = new V3Service();
