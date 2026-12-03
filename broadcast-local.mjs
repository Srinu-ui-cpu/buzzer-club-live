import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { hostLines } from './dist/dialogue.mjs';
import { puzzleAt } from './dist/game.mjs';

const root = fileURLToPath(new URL('dist', import.meta.url));
const port = 4201;
const host = `127.0.0.1:${port}`;
const actor = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', fileURLToPath(new URL('voice-windows.ps1', import.meta.url))], {
  windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'],
});
const inbox = createInterface({ input: actor.stdout })[Symbol.asyncIterator]();
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript', '.jpg': 'image/jpeg' };
let queued = 0;
let serial = Promise.resolve();

function synthesize(round, phase) {
  if (queued >= 12) return Promise.reject(new Error('Voice queue is full'));
  queued++;
  const job = serial.then(async () => {
    const { text } = hostLines(puzzleAt(round))[phase];
    actor.stdin.write(JSON.stringify({ text, gender: phase === 'ask' ? 'Male' : 'Female' }) + '\n');
    const line = await inbox.next();
    if (line.done || line.value === 'error') throw new Error('Windows voice could not produce the line');
    return Buffer.from(line.value, 'base64');
  }).finally(() => queued--);
  serial = job.catch(() => {});
  return job;
}

actor.stdin.on('error', () => {});
actor.once('error', error => { console.error(error.message); process.exit(1); });
const startup = await inbox.next();
if (startup.value !== 'ready') process.exit(1);

const server = createServer(async (request, response) => {
  if (request.headers.host !== host || request.headers['sec-fetch-site'] === 'cross-site') {
    response.writeHead(403).end();
    return;
  }
  try {
    const url = new URL(request.url, `http://${host}`);
    if (request.method !== 'GET') { response.writeHead(405).end(); return; }
    if (url.pathname === '/voice') {
      const phase = url.searchParams.get('phase');
      const raw = url.searchParams.get('round');
      const round = Number(raw);
      if (!raw || !Number.isSafeInteger(round) || round < 0 || !['ask', 'reveal'].includes(phase)) { response.writeHead(400).end(); return; }
      const audio = await synthesize(round, phase);
      response.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': audio.length }).end(audio);
      return;
    }
    const path = resolve(root, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
    if (!path.startsWith(root + sep)) { response.writeHead(404).end(); return; }
    const file = await stat(path).catch(() => undefined);
    if (!file?.isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream', 'Content-Length': file.size });
    createReadStream(path).on('error', () => response.destroy()).pipe(response);
  } catch { response.writeHead(503).end(); }
});
server.on('error', error => { console.error(error.message); actor.kill(); process.exit(1); });
actor.once('exit', () => { console.error('The Windows voice process stopped.'); process.exit(1); });
process.once('exit', () => actor.kill());
server.listen(port, '127.0.0.1', () => console.log(`Broadcast and Windows voices ready at http://${host}/?broadcast=1&native=1`));
