import { Field } from './battle/field.js';
import { Game } from './game.js';
import { SourceTree } from './ide/code.js';
import { Shell } from './ide/shell.js';
import { TextField, UI } from './ide/ui.js';

/** 화면, 키보드, 마우스를 잇는다. */

const CHARGE_MILLIS = 1700;

const canvas = document.getElementById('ide');
const ctx = canvas.getContext('2d');
const ui = new UI(ctx);
const game = new Game();
const source = new SourceTree();
const field = new Field(game, source);
const input = new TextField(document.getElementById('line'));
const held = new Set();
let chargeStart = 0, moving = 0, angleAt = 0, sentAim = '', sentAt = 0, down = null;

const shell = new Shell(ui, game, field, source, input, { join, charge, release });

function join() {
  const name = input.element.value.trim();
  if (!name) return;
  localStorage.setItem('breakpoint.name', name);
  input.close();
  game.join(name, shell.dialogs.room);
}

/** 누르고 있던 것을 모두 놓는다. 모으던 힘은 쏘지 않고 버린다. */
function release() {
  held.clear();
  down = null;
  if (!chargeStart) return;
  chargeStart = 0;
  field.charging = false;
  game.mine.power = field.lastPower;
  game.mine.chargedAt = 0;
  game.send(`aim ${game.mine.angle} ${game.mine.power}`);
}

function charge(on) {
  if (on && game.myTurn && !chargeStart) {
    chargeStart = performance.now();
    field.charging = true;
  } else if (!on && chargeStart) {
    const me = game.mine;
    chargeStart = 0;
    field.charging = false;
    if (game.myTurn && me.power >= 3) game.send(`fire ${me.angle} ${me.power}`);
  }
}

// ---------------------------------------------------------------- 조종

function control(now) {
  const me = game.mine, typing = input.owner !== null, ok = game.canDrive && !typing && shell.inArena && !shell.dialogs.open;
  const want = ok && !chargeStart ? Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')) : 0;
  if (want !== moving) {
    moving = want;
    game.send(`move ${want}`);
  }
  if (!ok) {
    if (chargeStart && !game.myTurn) {
      chargeStart = 0;
      field.charging = false;
    }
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
    me.chargedAt = now;
    if (me.power >= 100) charge(false);
  }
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
      if (input.is('name')) join();
      else input.submit(input.element.value);
    }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Enter') {
    e.preventDefault();
    if (shell.dialogs.open) shell.dialogs.apply();
    else shell.openTerminal();
  } else if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat && shell.inArena && !shell.dialogs.open) charge(true);
  } else if (/^Digit[123]$/.test(e.code)) game.send(`weapon ${Number(e.code[5]) - 1}`);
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

addEventListener('blur', () => {
  held.clear();
  charge(false);
});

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
  game.update(now);
  control(now);
  field.update(now);
  ui.mouse.still = (ui.mouse.still || 0) + 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  shell.draw(w, h, now, dpr);
  document.title = game.myTurn && !shell.hidden ? '● breakpoint – Arena.java' : 'breakpoint – Arena.java';
  requestAnimationFrame(frame);
}

// 다른 탭을 보는 동안에도 판은 흘러가야 한다.
setInterval(() => { if (document.hidden) game.update(performance.now()); }, 500);

input.open('name', localStorage.getItem('breakpoint.name') || '', 12, null);
source.load(() => {});
Promise.race([document.fonts.ready, new Promise((ok) => setTimeout(ok, 1500))]).then(() => requestAnimationFrame(frame));
