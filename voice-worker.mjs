import { InferenceSession, Tensor, env } from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.mjs';
import { createPiperPhonemize } from 'https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/dist/piper-DeOu3H9E.js';

const modelHost = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/';
const phonemeHost = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
env.wasm.numThreads = 1;
env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';

async function download(url) {
  const cache = await caches.open('buzzer-piper-v1').catch(() => undefined);
  const saved = await cache?.match(url);
  if (saved) return saved;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Voice asset returned ${response.status}`);
  if (cache) cache.put(url, response.clone()).catch(() => {});
  return response;
}

async function loadVoice(name) {
  const path = `${modelHost}${name}/medium/en_US-${name}-medium.onnx`;
  const [config, model] = await Promise.all([
    download(`${path}.json`).then(response => response.json()),
    download(path).then(response => response.arrayBuffer()),
  ]);
  const session = await InferenceSession.create(model, { executionProviders: ['wasm'] });
  return { config, session };
}

async function loadPhonemizer(file) {
  const url = `${phonemeHost}.${file}`;
  const response = await download(url).catch(() => download(url.replace('cdn.jsdelivr.net/npm/', 'unpkg.com/')));
  return response.arrayBuffer();
}

const phonemizer = Promise.all([loadPhonemizer('wasm'), loadPhonemizer('data')]);

async function phonemes(text, language) {
  const [wasmBinary, data] = await phonemizer;
  let ids;
  const engine = await createPiperPhonemize({
    wasmBinary,
    getPreloadedPackage: () => data,
    print(line) { ids = JSON.parse(line).phoneme_ids; },
  });
  engine.callMain(['-l', language, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  if (!ids?.length) throw new Error('The line could not be pronounced');
  return ids;
}

const voices = Promise.all([loadVoice('joe'), loadVoice('ljspeech')]);
Promise.all([voices, phonemizer]).then(() => postMessage({ ready: true }), error => postMessage({ error: error.message }));

self.onmessage = async ({ data: { id, phase, text } }) => {
  try {
    const { config, session } = (await voices)[phase === 'ask' ? 0 : 1];
    const ids = await phonemes(text, config.espeak.voice);
    const { noise_scale, length_scale, noise_w } = config.inference;
    const { output } = await session.run({
      input: new Tensor('int64', ids, [1, ids.length]),
      input_lengths: new Tensor('int64', [ids.length]),
      scales: new Tensor('float32', [noise_scale, length_scale, noise_w]),
    });
    const audio = output.data;
    postMessage({ id, audio, rate: config.audio.sample_rate }, [audio.buffer]);
  } catch (error) {
    postMessage({ id, error: error.message });
  }
};
