import { ASK_MS, REVEAL_MS } from './game.mjs';

const portraits = [
  { role: 'ask', from: 0, to: 570, x: 258, y: 368, mouth: [255, 396, 33, 0], eyes: [[220, 294, 22, 7], [314, 301, 21, 7]], skin: '#ab6f54' },
  { role: 'reveal', from: 970, to: 1536, x: 1290, y: 365, mouth: [1294, 427, 38, -.15], eyes: [[1233, 339, 22, 8], [1337, 324, 22, 8]], skin: '#895239' },
];

function blink(context, eyes, skin, amount) {
  if (amount < .1) return;
  for (const [x, y, width, height] of eyes) {
    context.fillStyle = skin;
    context.globalAlpha = amount * .95;
    context.beginPath();
    context.ellipse(x, y - height / 3, width, height * amount, -.06, 0, Math.PI * 2);
    context.fill();
    if (amount < .72) continue;
    context.strokeStyle = '#34211e';
    context.lineWidth = 1.4;
    context.beginPath();
    context.moveTo(x - width * .92, y + height * .38);
    context.quadraticCurveTo(x, y + height * 1.15, x + width * .92, y + height * .18);
    context.stroke();
  }
  context.globalAlpha = 1;
}

function moveLips(context, photo, mouth, amount) {
  if (amount < .025) return;
  const [x, y, width, angle] = mouth;
  const opening = amount * 12;
  const bottom = y + 41;
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.beginPath();
  context.ellipse(0, 15, width + 10, 29, 0, 0, Math.PI * 2);
  context.clip();
  context.rotate(-angle);
  context.translate(-x, -y);
  for (let row = y; row < bottom; row += 2) {
    const relative = (row - y) / (bottom - y);
    const shift = (1 - relative) ** 2 * opening;
    context.drawImage(photo, x - width - 12, row, 2 * width + 24, 2,
      x - width - 12, row + shift, 2 * width + 24, 2.7);
  }
  context.translate(x, y);
  context.rotate(angle);
  context.beginPath();
  context.moveTo(-width, 1);
  context.quadraticCurveTo(-width * .27, -opening * .15, width, -.5);
  context.quadraticCurveTo(width * .24, opening * 1.18, -width, 1);
  context.fillStyle = '#32161a';
  context.fill();
  if (amount > .44) {
    context.clip();
    context.fillStyle = '#d9b9a1';
    context.fillRect(-width * .55, 0, width * 1.1, .75 + amount * 1.75);
  }
  context.restore();
}

export function animateHosts(canvas, clockAtFrame, voices, onFrame) {
  const ctx = canvas.getContext('2d');
  const photo = new Image();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const states = portraits.map(() => ({ lean: 0, jaw: 0 }));
  let lastFrame = -Infinity;
  photo.src = new URL('./assets/hosts.jpg', import.meta.url);

  function draw(time) {
    requestAnimationFrame(draw);
    if (time - lastFrame < 31) return;
    lastFrame = time;
    const clock = clockAtFrame();
    const active = voices.active;
    const level = voices.level();
    const loaded = Boolean(photo.naturalWidth);
    onFrame(time, active);
    if (clock && loaded) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(0, -47);
      ctx.drawImage(photo, 0, 0);
      portraits.forEach((host, index) => {
        const state = states[index];
        const speaking = active?.phase === host.role;
        const presenting = clock.phase === host.role;
        const inCue = clock.offset - (index === 0 ? REVEAL_MS : ASK_MS);
        const nod = inCue >= 0 && inCue < 820 ? Math.sin(inCue / 820 * Math.PI) ** 2 : 0;
        state.lean += ((presenting ? 1 : 0) - state.lean) * .074;
        state.jaw += ((speaking ? level : 0) - state.jaw) * .41;
        if (reducedMotion.matches) return;
        const blinkPoint = (time + (index ? 1570 : 410)) % (index ? 5210 : 4530);
        const close = blinkPoint < 160 ? Math.sin(blinkPoint / 160 * Math.PI) ** 2 : 0;
        ctx.save();
        ctx.beginPath();
        ctx.rect(host.from, 0, host.to - host.from, photo.height);
        ctx.clip();
        ctx.translate(host.x + state.lean * (index ? -5 : 5), host.y + nod * 8 + state.jaw * 1.8);
        ctx.rotate((index ? -.006 : .006) * state.lean + (index ? .009 : -.009) * nod);
        const zoom = 1.025 + .021 * state.lean + .005 * state.jaw;
        ctx.scale(zoom, zoom);
        ctx.translate(-host.x, -host.y);
        ctx.drawImage(photo, 0, 0);
        moveLips(ctx, photo, host.mouth, state.jaw);
        blink(ctx, host.eyes, host.skin, close);
        ctx.restore();
      });
      ctx.restore();
    }
  }
  requestAnimationFrame(draw);
}
