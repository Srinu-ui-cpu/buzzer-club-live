function readWave(buffer) {
  const view = new DataView(buffer);
  let rate;
  let bytes;
  for (let start = 12; start + 8 <= view.byteLength;) {
    const type = view.getUint32(start);
    const size = view.getUint32(start + 4, true);
    const offset = start + 8;
    if (offset + size > view.byteLength) throw Error('Incomplete voice recording');
    if (type === 0x666d7420) {
      if (view.getUint16(offset, true) !== 1 || view.getUint16(offset + 2, true) !== 1 || view.getUint16(offset + 14, true) !== 16) {
        throw Error('Windows voices must return 16-bit mono PCM');
      }
      rate = view.getUint32(offset + 4, true);
    }
    if (type === 0x64617461) bytes = { offset, size };
    start = offset + size + size % 2;
  }
  if (!rate || !bytes) throw Error('Voice recording contains no samples');
  const audio = new Float32Array(Math.floor(bytes.size / 2));
  for (let i = 0; i < audio.length; i++) audio[i] = view.getInt16(bytes.offset + i * 2, true) / 32768;
  return { audio, rate };
}

postMessage({ ready: true });
self.onmessage = async ({ data: { id, phase } }) => {
  try {
    const url = new URL('./voice', location.href);
    url.searchParams.set('round', id.split(':', 1)[0]);
    url.searchParams.set('phase', phase);
    const response = await fetch(url);
    if (!response.ok) throw Error('Windows voice server is unavailable');
    const { audio, rate } = readWave(await response.arrayBuffer());
    postMessage({ id, audio, rate }, [audio.buffer]);
  } catch (error) { postMessage({ id, error: error.message }); }
};
