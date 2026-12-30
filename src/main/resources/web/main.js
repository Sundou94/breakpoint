import { Field } from './canvas/surface.js';
import { Game } from './client.js';
import { SourceTree } from './ide/code.js';
import { Shell } from './ide/shell.js';
import { TextField, UI } from './ide/ui.js';

/** 화면, 키보드, 마우스를 잇는다. */

const CHARGE_MILLIS = 1500;

const canvas = document.getElementById('ide');
const ctx = canvas.getContext('2d');
const ui = new UI(ctx);
const game = new Game();
const source = new SourceTree();
const field = new Field(game);
const input = new TextField(document.getElementById('line'));
const held = new Set();
let chargeStart = 0, waiting = 0, moving = 0, angleAt = 0, sentAim = '', sentAt = 0, down = null, away = false;

const shell = new Shell(ui, game, field, source, input, { charge, release });

/** 누르고 있던 것을 모두 놓는다. 모으던 힘은 쓰지 않고 버린다. */
function release() {
  held.clear();
  down = null;
  waiting = 0;
  if (!chargeStart) return;
  chargeStart = 0;
  field.charging = false;
  if (game.mine) game.mine.power = field.lastPower;
}

/** 재장전이 덜 끝났을 때 놓으면 끝나는 순간 나간다. */
function charge(on) {
  if (on && game.free && !chargeStart) {
    chargeStart = performance.now();
    waiting = 0;
    field.charging = true;
  } else if (!on && chargeStart) {
    chargeStart = 0;
    field.charging = false;
    if (game.free && game.mine.power >= 3) waiting = game.mine.power;
  }
}

function fire() {
  const me = game.mine;
  if (!waiting || game.reload > 0) return;
  game.send(`fire ${me.angle} ${waiting}`);
  field.lastPower = waiting;
  shell.learn();
  waiting = 0;
}

// ---------------------------------------------------------------- 조종

/** 숨기거나 구성을 고치거나 다른 탭을 보는 동안에는 자리를 비운 것으로 알린다. */
function report() {
  const now = shell.hidden || shell.dialogs.open || document.hidden === true;
  if (now === away || !game.online) return;
  away = now;
  game.send(`away ${Number(away)}`);
}

function control(now) {
  const me = game.mine, ok = game.free && input.owner === null && shell.inArena && !shell.dialogs.open;
  const want = ok ? Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')) : 0;
  if (want !== moving) {
    moving = want;
    game.send(`move ${want}`);
  }
  if (!ok) {
    if (chargeStart || waiting) release();
    return;
  }
  const lift = Number(held.has('ArrowUp')) - Number(held.has('ArrowDown'));
  if (!lift) angleAt = 0;
  else if (now >= angleAt) {
    me.angle = Math.max(5, Math.min(89, me.angle + lift));
    angleAt = now + (angleAt ? 26 : 190);
  }
  if (chargeStart) {
    me.power = Math.min(100, Math.round(((now - chargeStart) / CHARGE_MILLIS) * 100));
    if (me.power >= 100) charge(false);
  }
  fire();
  const aim = `aim ${me.angle} ${me.power}`;
  if (aim !== sentAim && now - sentAt > 45) {
    sentAim = aim;
    sentAt = now;
    game.send(aim);
  }
}

addEventListener('keydown', (e) => {
  // 숨기기 키는 글을 쓰던 중이든 창이 떠 있든 가장 먼저 듣는다.
  if (e.code === 'Escape' || e.key === 'Escape') {
    e.preventDefault();
    if (!e.repeat) shell.toggleGame();
    return;
  }
  if (e.isComposing || shell.hidden) return;
  if (input.owner !== null) {
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      input.submit(input.element.value);
    }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Enter') {
    e.preventDefault();
    shell.openTerminal();
  } else if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat && shell.inArena) charge(true);
  } else if (e.code === 'KeyW') game.send('jump');
  else if (e.code === 'KeyQ' || e.code === 'KeyE') game.send(`hop ${e.code === 'KeyQ' ? -1 : 1}`);
  else if (e.code === 'KeyH') shell.keymap = !shell.keymap;
  else if (/^Digit[123]$/.test(e.code)) game.send(`weapon ${Number(e.code[5]) - 1}`);
  else if (/^Digit[45]$/.test(e.code)) game.send(`item ${Number(e.code[5]) - 4}`);
  else if (e.code.startsWith('Arrow')) {
    e.preventDefault();
    held.add(e.code);
  }
});

addEventListener('keyup', (e) => {
  held.delete(e.code);
  if (e.code === 'Space') charge(false);
});

addEventListener('blur', () => release());

// ---------------------------------------------------------------- 마우스

function track(e) {
  ui.mouse.x = e.clientX;
  ui.mouse.y = e.clientY;
  ui.mouse.still = 0;
}

addEventListener('mousemove', (e) => {
  const dx = e.clientX - ui.mouse.x, dy = e.clientY - ui.mouse.y;
  track(e);
  if (down?.onDrag) down.onDrag(dx, dy);
  const hit = ui.at(e.clientX, e.clientY);
  canvas.style.cursor = hit?.cursor || 'default';
});

addEventListener('mousedown', (e) => {
  track(e);
  if (e.button !== 0) return;
  down = ui.at(e.clientX, e.clientY);
  if (down?.onDown) down.onDown();
  // 글을 쓰는 중에 다른 곳을 눌러도 입력칸이 초점을 잃지 않게 한다.
  if (input.owner !== null) e.preventDefault();
});

addEventListener('mouseup', (e) => {
  track(e);
  const up = ui.at(e.clientX, e.clientY);
  charge(false);
  if (down && up && down.x === up.x && down.y === up.y && up.onClick) up.onClick();
  down = null;
});

addEventListener('wheel', (e) => {
  for (let i = ui.hits.length - 1; i >= 0; i--) {
    const h = ui.hits[i];
    if (e.clientX < h.x || e.clientY < h.y || e.clientX >= h.x + h.w || e.clientY >= h.y + h.h) continue;
    if (h.onWheel) {
      e.preventDefault();
      h.onWheel(e.deltaY, e.deltaX);
    }
    if (h.onWheel || h.solid) return;
  }
}, { passive: false });

// ---------------------------------------------------------------- 매 프레임

function frame() {
  const now = performance.now(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  report();
  game.update(now);
  control(now);
  field.update(now);
  ui.mouse.still = (ui.mouse.still || 0) + 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  shell.draw(w, h, now, dpr);
  requestAnimationFrame(frame);
}

// 다른 탭을 보면 그리기가 멈추므로 자리를 비운 것도 여기서 알린다.
setInterval(() => { if (document.hidden) { release(); report(); } }, 400);
// 끊겼다 돌아오면 서버는 자리에 있는 것으로 여긴다.
game.on('welcome', () => { away = false; sentAim = ''; moving = 0; });

source.load(() => {});
game.join(localStorage.getItem('breakpoint.name') || '', shell.dialogs.setup);
Promise.race([document.fonts.ready, new Promise((ok) => setTimeout(ok, 1500))]).then(() => requestAnimationFrame(frame));
