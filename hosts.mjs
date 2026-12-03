import { REVEAL_MS } from './game.mjs';

const pi = Math.PI;

function pill(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.7;
    ctx.stroke();
  }
}

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, 2 * pi);
  ctx.fillStyle = fill;
  ctx.fill();
}

function streak(ctx, x, y, xx, yy, color, weight) {
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(xx, yy);
  ctx.lineCap = 'round'; ctx.lineWidth = weight; ctx.strokeStyle = color; ctx.stroke();
}

function star(ctx, x, y, length, tint) {
  ctx.beginPath();
  ctx.moveTo(x, y - length);
  ctx.quadraticCurveTo(x + length * .12, y - length * .15, x + length * .77, y);
  ctx.quadraticCurveTo(x + length * .12, y + length * .15, x, y + length);
  ctx.quadraticCurveTo(x - length * .12, y + length * .15, x - length * .77, y);
  ctx.quadraticCurveTo(x - length * .12, y - length * .15, x, y - length);
  ctx.fillStyle = tint; ctx.fill();
}

const cast = [
  { name: 'PIP', x: 103, y: 468, body: '#ad94ff', edge: '#5d479b', light: '#efe6ff', dark: '#392768', glove: '#dcfa70', box: false },
  { name: 'DOT', x: 1177, y: 473, body: '#ff9f78', edge: '#9b4b58', light: '#ffe1af', dark: '#65304a', glove: '#d7c3ff', box: true },
];

function host(ctx, actor, index, time, clock, reduced) {
  const reveal = clock?.phase === 'reveal';
  const urgency = clock?.phase === 'guess' && clock.seconds <= 5;
  const seconds = time / 1000;
  const sway = reduced ? 0 : Math.sin(seconds * 3.8 + index * 1.4);
  const revealTime = reveal ? Math.max(0, (clock.offset - REVEAL_MS) / 1000) : Infinity;
  const pop = reduced || revealTime > .8 ? 0 : Math.sin(pi * revealTime / .8);
  const anticipation = reduced || !urgency ? 0 : Math.max(0, 1 - (REVEAL_MS - clock.offset) / 470);
  const glance = reveal ? -index + .5 : index === 0 ? 1.7 : -1.7;
  const blink = !reduced && (seconds + index * 1.6) % 4.5 > 4.35;

  ellipse(ctx, actor.x, 599, 84 - pop * 13, 17, '#07061495');
  ctx.save();
  ctx.translate(actor.x, actor.y - sway * 6 - pop * 24);
  ctx.rotate(sway * (urgency ? .085 : .038) + pop * (index ? .1 : -.1));
  ctx.scale(1 + .08 * anticipation - .045 * pop, 1 - .13 * anticipation + .11 * pop);
  const wave = reveal ? -27 - pop * 26 : urgency ? sway * 9 : sway * 4;
  const waveSign = index ? -1 : 1;
  streak(ctx, -48, 45, -75, 62 + wave * (waveSign < 0 ? 1 : .17), actor.edge, 16);
  streak(ctx, 48, 45, 75, 62 + wave * (waveSign > 0 ? 1 : .17), actor.edge, 16);
  ellipse(ctx, -75, 62 + wave * (waveSign < 0 ? 1 : .17), 12, 11, actor.glove);
  ellipse(ctx, 75, 62 + wave * (waveSign > 0 ? 1 : .17), 12, 11, actor.glove);
  pill(ctx, -35, 73, 21, 39, 8, actor.edge);
  pill(ctx, 13, 73, 21, 39, 8, actor.edge);
  pill(ctx, -47, 97, 39, 20, 9, actor.body, actor.edge);
  pill(ctx, 9, 97, 39, 20, 9, actor.body, actor.edge);
  pill(ctx, -54, 22, 108, 68, 24, actor.body, actor.edge);
  star(ctx, 0, 65, 12, actor.light);

  if (!actor.box) {
    ctx.save();
    ctx.rotate(-.20 + sway * .04);
    pill(ctx, -49, -79, 22, 39, 9, actor.body, actor.edge);
    ctx.restore();
    ctx.save();
    ctx.rotate(.34 - sway * .04);
    pill(ctx, 27, -79, 22, 39, 9, actor.body, actor.edge);
    ctx.restore();
  } else {
    streak(ctx, 23, -46, 36 + sway * 4, -77, actor.edge, 8);
    ellipse(ctx, 36 + sway * 4, -79, 10, 10, actor.glove);
    ellipse(ctx, 36 + sway * 4, -81, 3, 3, actor.light);
  }

  const finish = ctx.createLinearGradient(0, -55, 0, 51);
  finish.addColorStop(0, actor.light); finish.addColorStop(.31, actor.body); finish.addColorStop(1, actor.edge);
  pill(ctx, -66, -49, 132, 95, actor.box ? 25 : 45, finish, actor.edge);
  pill(ctx, -53, -34, 106, 62, actor.box ? 16 : 30, actor.dark);
  pill(ctx, -50, -32, 100, 55, actor.box ? 14 : 26, '#211c36');
  if (blink) {
    streak(ctx, -29, -7, -10, -7, actor.light, 3.5);
    streak(ctx, 10, -7, 29, -7, actor.light, 3.5);
  } else {
    for (const x of [-20, 20]) {
      ellipse(ctx, x + glance, -7, 10, reveal ? 12 : 10 - (urgency ? 2 : 0), actor.light);
      ellipse(ctx, x + glance * 2, -7, 4, reveal ? 6 : 5, actor.dark);
      ellipse(ctx, x + glance * 2 + 1, -9, 1.4, 1.4, '#fff');
    }
  }
  if (reveal) ellipse(ctx, 0, 11, 7, 5 + pop * 5, actor.light);
  else {
    ctx.beginPath(); ctx.moveTo(-8, 10); ctx.quadraticCurveTo(0, 19 + sway, 8, 10);
    ctx.strokeStyle = actor.light; ctx.lineWidth = 2.3; ctx.stroke();
  }
  ctx.restore();

  pill(ctx, actor.x - 36, 611, 72, 28, 10, '#18132a', actor.body);
  ctx.font = '600 15px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center'; ctx.fillStyle = actor.light; ctx.fillText(actor.name, actor.x, 630);
  if (revealTime < 1.45 && !reduced) {
    for (let i = 0; i < 5; i++) {
      const direction = (i % 2 ? -1 : 1) * (i + 2);
      ctx.globalAlpha = 1 - revealTime / 1.45;
      star(ctx, actor.x + 12 * direction * (revealTime + .25), actor.y - 97 - (25 + i * 9) * revealTime, 9 + i % 3, i % 2 ? actor.light : actor.glove);
    }
    ctx.globalAlpha = 1;
  }
}

export function animateHosts(canvas, getClock) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let previous = -Infinity;
  requestAnimationFrame(function draw(time) {
    if (time - previous >= 31) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      const clock = getClock();
      cast.forEach((actor, index) => host(context, actor, index, time, clock, motion.matches));
      previous = time;
    }
    requestAnimationFrame(draw);
  });
}
