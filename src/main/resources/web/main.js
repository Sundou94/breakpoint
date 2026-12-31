import { Field } from './canvas/surface.js';
import { Game } from './client.js';
import { SourceTree } from './ide/code.js';
import { Shell } from './ide/shell.js';
import { TextField, UI } from './ide/ui.js';

/** 화면, 키보드, 마우스를 잇는다. */

const canvas = document.getElementById('ide');
const ctx = canvas.getContext('2d');
const ui = new UI(ctx);
const game = new Game();
const source = new SourceTree();
const field = new Field(game);
const input = new TextField(document.getElementById('line'));
const held = new Set();
let pressed = false, using = false, sentMove = '0 0', sentAim = '', sentAt = 0, down = null, away = false;

const shell = new Shell(ui, game, field, source, input, { press, release });

/** 누르고 있던 것을 모두 놓는다. */
function release() {
  held.clear();
  down = null;
  press(false);
  use(false);
}

/** 팀전에서 설치하거나 해제하는 키. */
function use(on) {
  if (on === using || (on && !steering())) return;
  using = on;
  game.send(`use ${Number(on)}`);
}

/** 누르고 있는 동안 서버가 알아서 이어 쏜다. */
function press(on) {
  if (on === pressed || (on && !steering())) return;
  pressed = on;
  if (on) aim(true);
  game.send(`fire ${Number(on)}`);
}

/** 고른 무기를 바꾸지 않고 수류탄만 던진다. */
function toss() {
  if (!steering()) return;
  aim(true);
  game.send('toss');
}

// ---------------------------------------------------------------- 조종

/** 숨기거나 구성을 고치거나 다른 탭을 보는 동안에는 자리를 비운 것으로 알린다. */
function report() {
  const now = shell.hidden || shell.dialogs.open || document.hidden === true;
  if (now === away || !game.online || !game.room) return;
  away = now;
  game.send(`away ${Number(away)}`);
}

/** 살아 있고, 글을 쓰거나 창을 열어 둔 것이 아닌가. */
function steering() {
  return game.free && input.owner === null && shell.inArena && !shell.dialogs.open;
}

/** 마우스가 있는 쪽을 본다. 화면이 넘어가도 맞도록 매번 다시 잰다. */
function aim(force) {
  const me = game.mine, to = field.aimAt(ui.mouse.x, ui.mouse.y), now = performance.now();
  if (!to) return;
  me.angle = to.angle;
  me.aimed = to.distance;
  const text = `aim ${to.angle} ${to.distance}`;
  if (text === sentAim || (!force && now - sentAt < 33)) return;
  sentAim = text;
  sentAt = now;
  game.send(text);
}

const holds = (...codes) => Number(codes.some((code) => held.has(code)));

function control() {
  const ok = steering();
  const want = ok ? `${holds('ArrowRight', 'KeyD') - holds('ArrowLeft', 'KeyA')} ${holds('ArrowDown', 'KeyS') - holds('ArrowUp', 'KeyW')}` : '0 0';
  if (game.room && want !== sentMove) {
    sentMove = want;
    game.send(`move ${want}`);
  }
  if (ok) aim(false);
  else {
    if (pressed) press(false);
    if (using) use(false);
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
  if (e.ctrlKey || e.metaKey || e.altKey || !game.room) return;
  if (shell.dialogs.open) {
    e.preventDefault();
    if (!e.repeat) shell.dialogs.key(e.code);
    return;
  }
  if (shell.report && /^(Enter|Digit[1-3])$/.test(e.code)) {
    e.preventDefault();
    if (shell.report.decided) {
      if (e.code === 'Enter') shell.comeBack();
    } else if (e.code === 'Enter') shell.report = null;
    else shell.dialogs.swap(Number(e.code[5]) - 1);
    return;
  }
  if (e.code === 'Enter') {
    e.preventDefault();
    shell.openTerminal();
  } else if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) press(true);
  } else if (e.code === 'KeyG') {
    if (!e.repeat) toss();
  } else if (e.code === 'KeyE') use(true);
  else if (/^Digit[1-4]$/.test(e.code)) game.send(`weapon ${Number(e.code[5]) - 1}`);
  else if (/^Digit[56]$/.test(e.code)) game.send(`item ${Number(e.code[5]) - 5}`);
  else if (/^(Arrow|Key[WASD]$)/.test(e.code)) {
    e.preventDefault();
    // 쓰러져 지켜보는 동안에는 좌우로 볼 사람을 바꾼다.
    if (!e.repeat && field.watching && /^(ArrowLeft|ArrowRight|KeyA|KeyD)$/.test(e.code)) field.turn(/Left|KeyA/.test(e.code) ? -1 : 1);
    held.add(e.code);
  }
});

addEventListener('keyup', (e) => {
  held.delete(e.code);
  if (e.code === 'Space') press(false);
  if (e.code === 'KeyE') use(false);
});

addEventListener('blur', () => release());

// ---------------------------------------------------------------- 마우스

function track(e) {
  ui.mouse.x = e.clientX;
  ui.mouse.y = e.clientY;
  ui.mouse.still = 0;
}

addEventListener('mousemove', (e) => {
  track(e);
  const hit = ui.at(e.clientX, e.clientY);
  canvas.style.cursor = hit?.cursor || 'default';
});

addEventListener('mousedown', (e) => {
  track(e);
  if (e.button === 2 && ui.at(e.clientX, e.clientY)?.arena) toss();
  if (e.button !== 0) return;
  down = ui.at(e.clientX, e.clientY);
  if (down?.onDown) down.onDown();
  // 글을 쓰는 중에 다른 곳을 눌러도 입력칸이 초점을 잃지 않게 한다.
  if (input.owner !== null) e.preventDefault();
});

addEventListener('mouseup', (e) => {
  track(e);
  const up = ui.at(e.clientX, e.clientY);
  if (e.button !== 0) return;
  press(false);
  if (down && up && down.x === up.x && down.y === up.y && up.onClick) up.onClick();
  down = null;
});

// 전장 위 오른쪽 클릭은 수류탄이다. 브라우저 메뉴가 뜨지 않게 한다.
addEventListener('contextmenu', (e) => e.preventDefault());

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
  control();
  field.update(now);
  ui.mouse.still = (ui.mouse.still || 0) + 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  shell.draw(w, h, now, dpr);
  requestAnimationFrame(frame);
}

// 다른 탭을 보면 그리기가 멈추므로 자리를 비운 것도 여기서 알린다.
setInterval(() => { if (document.hidden) { release(); report(); } }, 400);
// 끊겼다 돌아오면 서버는 자리에 있는 것으로 여긴다.
game.on('welcome', (m) => { away = m.fresh; sentAim = ''; sentMove = '0 0'; pressed = using = false; });
// 새로 서면 누르고 있던 것을 다시 알린다.
game.on('place', (e) => { if (e.id === game.me) { sentAim = ''; sentMove = ''; } });

source.load(() => {});
game.connect(localStorage.getItem('breakpoint.name') || '', shell.dialogs.setup);
Promise.race([document.fonts.ready, new Promise((ok) => setTimeout(ok, 1500))]).then(() => requestAnimationFrame(frame));
