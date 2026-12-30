import { ITEMS, push, shellAt } from '../game.js';
import { digits, flat, hash, Pixels, TONE } from './pixels.js';
import { Particles } from './particles.js';
import { drawTank, MUZZLE, PIVOT } from './tanks.js';
import { WeatherFx } from './weather.js';
import { World } from './world.js';

/** 편집기 안의 전장. 뒤에는 진짜 소스가 비치고, 그 위에서 싸운다. */

const SKY = 176;
const GRAVITY = 0.0488;
const MAX_SPEED = 6.7;
const GUTTER = 58;
const COLUMN = 258;
const BACKDROP = ['Arena.java', 'Ballistics.java', 'WebServer.java'];
const HINT_FONT = '12px Inter, Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
const CODE_FONT = '"JetBrains Mono", D2Coding, Consolas, monospace';

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Field {
  constructor(game, source) {
    this.game = game;
    this.source = source;
    this.fx = new Particles();
    this.sky = new WeatherFx();
    this.views = new Map();
    this.cam = { x: 180, y: 40, vx: 0, vy: 0 };
    this.shake = 0;
    this.clock = 0;
    this.last = 0;
    this.grabbedUntil = 0;
    this.focus = null;
    this.marks = [];
    this.motes = Array.from({ length: 46 }, (_, i) => ({ x: hash(i, 1) * 760, y: hash(i, 2) * 420 - 150, z: 0.4 + hash(i, 3) * 0.9 }));
    this.charging = false;
    this.lastPower = 0;
    this.erased = new Set();
    game.on('terrain', (m) => this.enter(m));
    game.on('fire', (shot) => this.onFire(shot));
    game.on('boom', (e) => this.onBoom(e));
    game.on('bore', (e) => this.onBore(e));
    game.on('fork', (e) => this.onFork(e));
    game.on('item', (e) => this.onItem(e));
    game.on('result', () => { this.partyUntil = this.clock + 5200; });
  }

  enter(message) {
    this.world = new World(message);
    this.game.world = this.world;
    this.fx = new Particles();
    this.views.clear();
    this.marks = [];
    this.erased.clear();
    this.sheet = null;
    this.focus = null;
  }

  // ---------------------------------------------------------------- 사건

  onFire(shot) {
    const view = this.views.get(shot.id), shell = shot.shells[0];
    const [x, y, , ] = shell.path, dx = x - shot.x, dy = y - shot.y, d = Math.hypot(dx, dy) || 1;
    const p = this.game.players.find((each) => each.id === shot.id);
    this.fx.muzzle(x, y, dx / d, dy / d, p ? p.power : 60);
    if (p && p.id === this.game.me) this.lastPower = p.power;
    if (view) {
      view.recoil = 1;
      view.kickX = (-dx / d) * 3.4;
      this.fx.dust(view.x, view.y, -Math.sign(dx), 7);
    }
    this.shake = Math.max(this.shake, 0.34);
  }

  onBoom(e) {
    const now = this.clock, { fx, world } = this;
    world.carve(e.x, e.y, e.r, now);
    fx.explosion(e.x, e.y, e.r, world, e.weapon);
    this.shake = Math.min(1, this.shake + e.r / 27);
    this.focus = { x: e.x, y: e.y };
    this.shatter(e.x, e.y, e.r + 9);
    for (const hit of e.hits) {
      const view = this.views.get(hit.id);
      if (!view) continue;
      view.hurt = 5;
      view.kickX = clamp((view.x - e.x) * 0.3, -5, 5);
      fx.word(`-${hit.damage}`, view.x, view.y - 46, TONE.WARM);
      if (hit.blocked) this.fx.rings.push({ x: view.x, y: view.y - 7, r: 15, speed: 1.6, life: 22, age: 0, width: 2.4 });
      if (hit.hp <= 0) this.wreck(view, 16);
    }
  }

  /** 아이템마다 다른 신호를 남겨서 남이 무엇을 썼는지 보이게 한다. */
  onItem(e) {
    const { fx } = this, view = this.views.get(e.id), name = ITEMS[e.item].name;
    if (!view) return;
    const y = view.y - 8, ring = (r, speed, age = 0) => fx.rings.push({ x: view.x, y: view.y - 8, r, speed, life: 20, age, width: 1.8 });
    fx.light(view.x, y, 46, 0.7, 16);
    if (name === 'Move Refactor') {
      for (let i = 0; i < 60; i++) fx.spark(view.x + (Math.random() - 0.5) * 24, view.y - Math.random() * 18, { vx: (Math.random() - 0.5) * 0.8, vy: -0.6 - Math.random() * 1.8, g: -0.01, life: 40, tail: 1 });
      ring(16, -0.8);
      Object.assign(view, { x: e.x, y: e.y, vy: 0, squash: 0.9 });
      const p = this.game.players.find((each) => each.id === e.id);
      if (p) Object.assign(p, { x: e.x, y: e.y });
      ring(3, 1.7);
      fx.light(e.x, e.y - 8, 50, 0.9, 18);
      fx.dust(e.x - 8, e.y, -1, 5);
      fx.dust(e.x + 8, e.y, 1, 5);
    } else if (name === 'HotSwap') {
      fx.word('+35', view.x, view.y - 46, TONE.GRAY);
      for (let i = 0; i < 26; i++) fx.spark(view.x + (Math.random() - 0.5) * 28, view.y - Math.random() * 6, { vx: 0, vy: -0.5 - Math.random() * 1.3, g: 0, life: 34, tail: 1 });
    } else if (name === 'Rerun') {
      ring(5, 1.1);
      ring(5, 1.1, -9);
    } else ring(4, name === '@Override' ? 2.2 : 0.9);
  }

  /** 태풍이 배경의 글자를 하나씩 뜯어 간다. */
  pluck(x, y) {
    if (!this.sheet || this.fx.glyphs.length > 70) return;
    this.shatter(x, y, 5, 0.5);
  }

  onBore(e) {
    this.world.carve(e.x, e.y, e.r, this.clock);
    this.shake = Math.max(this.shake, 0.24);
    for (let i = 0; i < 9; i++) this.fx.chunk(e.x, e.y - 3, { vx: (Math.random() - 0.5) * 3, vy: -1 - Math.random() * 2.6 });
    this.fx.light(e.x, e.y, 26, 0.6, 7);
  }

  onFork(e) {
    this.fx.rings.push({ x: e.x, y: e.y, r: 2, speed: 1.3, life: 14, age: 0, width: 1.6 });
    this.fx.light(e.x, e.y, 40, 0.8, 9);
    for (let i = 0; i < 18; i++) this.fx.spark(e.x, e.y);
  }

  wreck(view, delay) {
    view.wreckIn = delay;
    this.marks.push(view.y - 6);
  }

  /** 폭발에 휩쓸린 코드 글자를 배경에서 지우고 날려 보낸다. */
  shatter(cx, cy, r, power = 1.9) {
    if (!this.sheet) return;
    const { cell, line, scale } = this.sheet, cw = cell / scale, wipe = this.sheet.canvas.getContext('2d');
    BACKDROP.forEach((name, col) => {
      const lines = this.linesOf(name);
      const from = Math.floor((cy - r + SKY) / line), to = Math.ceil((cy + r + SKY) / line);
      for (let row = Math.max(0, from); row <= to && row < lines.length; row++) {
        let at = 0;
        for (const [text, color] of lines[row]) {
          for (const ch of text) {
            const x = col * COLUMN + 6 + (at + 0.5) * cw, y = row * line - SKY + line / 2, key = `${col}:${row}:${at}`;
            at++;
            if (ch === ' ' || Math.hypot(x - cx, y - cy) > r || this.erased.has(key) || x > (col + 1) * COLUMN - 8) continue;
            this.erased.add(key);
            wipe.clearRect((x - cw / 2) * scale, (y + SKY - line / 2) * scale, cell, line * scale);
            if (!this.world.isSolid(x, y)) this.fx.glyph(ch, color, x, y, cx, cy + 5, power);
          }
        }
      }
    });
  }

  /** 편집기 맨 위에 걸린 줄. 게임을 숨길 때 소스가 같은 자리에서 이어진다. */
  topRow() {
    return this.world && this.scale ? Math.max(0, Math.floor((this.cam.y + SKY) / Math.round(22 / this.scale))) : 0;
  }

  linesOf(name) {
    return this.source.lines(`src/main/java/breakpoint/${name}`, () => { this.sheet = null; });
  }

  // ---------------------------------------------------------------- 시간

  update(now, control) {
    this.clock = now;
    this.control = control;
    let steps = Math.min(5, Math.round((now - (this.last || now - 16.7)) / 16.67));
    if (steps < 1) return;
    this.last = now;
    if (!this.world) return;
    while (steps-- > 0) this.step(now);
  }

  step(now) {
    const { game, world, fx } = this;
    fx.step(world, game.wind);
    this.shake = Math.max(0, this.shake - 0.026);
    const alive = new Set();
    for (const p of game.players) {
      if (!p.playing) continue;
      alive.add(p.id);
      this.follow(p, now);
    }
    for (const id of this.views.keys()) {
      if (alive.has(id)) continue;
      const view = this.views.get(id);
      fx.explosion(view.x, view.y - 7, 12, world, 0);
      this.views.delete(id);
    }
    if (game.shot) this.trails(game.shot);
    this.sky.step(this);
    for (const m of this.motes) {
      m.x += (game.wind * 0.17 + Math.sin(now * 0.0004 + m.z * 9) * 0.05) * m.z;
      m.y += 0.05 * m.z + Math.sin(now * 0.001 + m.z * 20) * 0.03;
      if (m.x < -10) m.x = world.w + 9;
      if (m.x > world.w + 10) m.x = -9;
      if (m.y > world.h) m.y = -SKY;
    }
    if (this.partyUntil > now && game.result?.winner) this.celebrate();
    this.steer(now);
  }

  /** 서버가 알려 준 자리로 부드럽게 옮기면서 걸음, 착지, 반동을 만든다. */
  follow(p, now) {
    let v = this.views.get(p.id);
    if (!v) {
      v = { x: p.x, y: p.y, tilt: p.tilt, angle: p.angle, walk: 0, vy: 0, recoil: 0, squash: 0, hurt: 0, kickX: 0, still: 99, dead: !p.alive };
      this.views.set(p.id, v);
    }
    const dx = p.x - v.x, step = Math.abs(dx) > 40 ? dx : clamp(dx * 0.3, -1.6, 1.6);
    v.x += step;
    v.walk += Math.abs(step);
    v.still = Math.abs(step) > 0.12 ? 0 : v.still + 1;
    if (v.still < 5 && Math.random() < 0.3) this.fx.dust(v.x - p.facing * 9, v.y, -p.facing);
    if (p.y > v.y + 2.5) {
      v.vy = Math.min(6.5, v.vy + 0.2);
      v.y = Math.min(p.y, v.y + v.vy);
      if (v.y >= p.y && v.vy > 1.2 && p.y < this.world.h) {
        v.squash = Math.min(1, v.vy / 3.4);
        this.fx.dust(v.x - 7, v.y, -1, 5);
        this.fx.dust(v.x + 7, v.y, 1, 5);
        this.shake = Math.max(this.shake, v.vy * 0.05);
      }
    } else {
      v.vy = 0;
      v.y = mix(v.y, p.y, 0.4);
    }
    v.tilt = mix(v.tilt, p.tilt, 0.22);
    v.angle = p.id === this.game.me ? p.angle : mix(v.angle, p.angle, 0.35);
    v.recoil *= 0.86;
    v.squash *= 0.85;
    v.kickX *= 0.82;
    if (v.hurt > 0) v.hurt--;
    if (v.wreckIn > 0 && --v.wreckIn === 0) {
      v.dead = true;
      this.fx.explosion(v.x, v.y - 7, 15, this.world, 0);
      this.shake = Math.max(this.shake, 0.6);
    }
    if (p.alive && v.dead) v.dead = false;
    if (!p.alive && !v.wreckIn && !v.dead) this.wreck(v, 1);
    if (v.dead && Math.random() < 0.16) this.fx.smoke(v.x + Math.random() * 8 - 4, v.y - 9, { light: 0.24, life: 80, r: 1.6 });
    else if (p.alive && p.hp < p.maxHp * 0.45 && Math.random() < 0.06) this.fx.smoke(v.x - p.facing * 4, v.y - 12, { light: 0.3, r: 1.2 });
    if (!v.dead && p.chassis === 2 && Math.random() < (v.still < 5 ? 0.3 : 0.05)) {
      const a = v.tilt, lx = -8 * p.facing;
      this.fx.smoke(v.x + lx * Math.cos(a) + 20 * Math.sin(a), v.y - 20 * Math.cos(a) + lx * Math.sin(a), { r: 1.1, light: 0.5, vy: -0.4 });
    }
    if (p.id === this.game.active && now - (p.chargedAt || -9999) < 160 && p.power > 0) this.charge(p, v);
  }

  charge(p, v) {
    const m = this.muzzleOf(p, v), a = Math.random() * 6.28, d = 9 + Math.random() * 9;
    this.fx.spark(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, { vx: -Math.cos(a) * d * 0.09, vy: -Math.sin(a) * d * 0.09, g: 0, life: 11 });
    v.kickX = (Math.random() - 0.5) * p.power * 0.014;
  }

  trails(shot) {
    shot.shells.forEach((shell) => {
      const at = shellAt(shell, shot.tick);
      if (at) this.fx.trail(at.x, at.y, at.vx, at.vy, shot.weapon, 1);
    });
  }

  celebrate() {
    const view = this.views.get(this.game.result.winner);
    if (!view || Math.random() > 0.35) return;
    const x = view.x + (Math.random() - 0.5) * 50;
    this.fx.add({ kind: 'spark', x, y: view.y - 6, vx: (Math.random() - 0.5) * 1.4, vy: -2.2 - Math.random() * 2, g: 0.045, life: 80, tail: 1 });
    if (view.still > 30 && view.squash < 0.05) view.squash = 0.7;
  }

  // ---------------------------------------------------------------- 카메라

  target() {
    const { game } = this, shot = game.shot;
    if (shot) {
      const flying = shot.shells.map((s) => shellAt(s, shot.tick)).filter(Boolean);
      if (flying.length) {
        const s = flying[0];
        return { x: s.x + s.vx * 22, y: s.y + s.vy * 12, quick: 0.12, drop: 0.3 };
      }
      if (this.focus) return { ...this.focus, quick: 0.09 };
    }
    const id = game.phase === 'LOBBY' ? (game.result?.winner || game.me) : game.active;
    const view = this.views.get(id) || [...this.views.values()][0];
    if (!view) return { x: this.world.w / 2, y: 180, quick: 0.05 };
    const facing = game.players.find((p) => p.id === id)?.facing || 1;
    return { x: view.x + facing * 74, y: view.y - (game.weather === 'TYPHOON' ? 62 : 30), quick: 0.055 };
  }

  limits() {
    const { w, h } = this.px || { w: 560, h: 280 }, world = this.world;
    return {
      x0: w >= world.w ? (world.w - w) / 2 : -14, x1: w >= world.w ? (world.w - w) / 2 : world.w - w + 14,
      y0: h >= world.h + SKY ? world.h - h : -SKY, y1: world.h - h,
    };
  }

  steer(now) {
    if (now < this.grabbedUntil || !this.px) return;
    const t = this.target(), l = this.limits();
    this.cam.x = mix(this.cam.x, clamp(t.x - this.px.w / 2, l.x0, l.x1), t.quick);
    this.cam.y = mix(this.cam.y, clamp(t.y - this.px.h * (t.drop || 0.52), l.y0, l.y1), t.quick);
  }

  pan(dx, dy) {
    if (!this.world) return;
    const l = this.limits();
    this.grabbedUntil = this.clock + 2600;
    this.cam.x = clamp(this.cam.x - dx / this.scale, l.x0, l.x1);
    this.cam.y = clamp(this.cam.y - dy / this.scale, l.y0, l.y1);
  }

  muzzleOf(p, v) {
    const a = (v.angle * Math.PI) / 180;
    const px = v.x + Math.sin(v.tilt) * PIVOT, py = v.y - Math.cos(v.tilt) * PIVOT;
    return { x: px + Math.cos(a) * p.facing * MUZZLE, y: py - Math.sin(a) * MUZZLE, dx: Math.cos(a) * p.facing, dy: -Math.sin(a) };
  }

  // ---------------------------------------------------------------- 그리기

  draw(ctx, area, dpr) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.w, area.h);
    ctx.clip();
    ctx.fillStyle = '#1e1f22';
    ctx.fillRect(area.x, area.y, area.w, area.h);
    if (this.world) this.scene(ctx, { x: area.x + GUTTER, y: area.y, w: area.w - GUTTER, h: area.h }, area, dpr);
    ctx.restore();
  }

  scene(ctx, view, area, dpr) {
    const scale = Math.max(2, Math.ceil(view.w / this.world.w), Math.ceil(view.h / (this.world.h + SKY)));
    const w = Math.ceil(view.w / scale) + 1, h = Math.ceil(view.h / scale) + 1;
    this.scale = scale;
    if (!this.px) this.px = new Pixels(w, h);
    else if (this.px.w !== w || this.px.h !== h) this.px.resize(w, h);
    const jolt = this.shake * this.shake * 7;
    const cx = Math.round(this.cam.x + Math.sin(this.clock * 0.071) * jolt), cy = Math.round(this.cam.y + Math.sin(this.clock * 0.093 + 2) * jolt);
    this.paint(cx, cy);
    this.px.present(((cx % 4) + 4) % 4, ((cy % 4) + 4) % 4);

    const line = Math.round(22 / scale), toX = (x) => view.x + (x - cx) * scale, toY = (y) => view.y + (y - cy) * scale;
    this.executionLine(ctx, area, line, toY);
    this.backdrop(ctx, line, scale, dpr, toX, toY);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.px.canvas, view.x, view.y, w * scale, h * scale);
    ctx.imageSmoothingEnabled = true;
    this.flyingCode(ctx, toX, toY);
    this.labels(ctx, view, toX, toY);
    this.gutter(ctx, area, line, scale, toY);
  }

  paint(cx, cy) {
    const { px, world, fx, game } = this, now = this.clock;
    px.clear();
    for (const m of this.motes) {
      const x = m.x - cx, y = m.y - cy, len = 1 + Math.round(Math.abs(game.wind) * 0.55 * m.z);
      if (!world.isSolid(m.x, m.y)) for (let i = 0; i < len; i++) px.set(x - i * Math.sign(game.wind), y, flat(m.z > 1 ? 4 : 2));
    }
    this.sky.drawBack(px, cx, cy);
    world.draw(px, cx, cy, now, game.wind);
    for (const p of game.players) {
      const v = this.views.get(p.id);
      if (!p.playing || !v) continue;
      const hop = this.partyUntil > now && game.result?.winner === p.id ? Math.abs(Math.sin(now * 0.007)) * 7 : 0;
      drawTank(px, { x: v.x + v.kickX - cx, y: v.y - hop - cy }, {
        chassis: p.chassis, facing: p.facing, tilt: v.tilt, angle: v.angle, walk: v.walk, moving: v.still < 5, time: now + p.id * 700,
        recoil: v.recoil, squash: v.squash, active: p.id === game.active, dead: v.dead, hurt: v.hurt > 2 ? 1 : 0,
      });
      if (p.shield && p.alive) this.dome(v.x - cx, v.y - cy - 7);
    }
    fx.drawBack(px, cx, cy);
    this.sky.drawFront(px, cx, cy, game.wind, world);
    if (this.sky.flash > 0.05) this.lit(this.sky.flash);
    if (game.shot) this.shells(game.shot, cx, cy);
    if (game.myTurn) this.aimGuide(cx, cy);
    const turn = game.turn;
    if (turn && !game.shot && game.phase === 'AIMING' && now - (turn.chargedAt || -9999) < 700 && turn.power > 0) this.gauge(turn, cx, cy);
    fx.drawFront(px, cx, cy);
    for (const word of fx.words) digits(px, word.text, word.x - cx, word.y - cy, flat(word.age < 6 ? 11 : word.age > 66 ? 5 : 8), word.tone);
  }

  /** Firewall을 두른 탱크. 끊어진 테두리가 천천히 돈다. */
  dome(x, y) {
    for (let a = 0; a < 72; a++) {
      const t = (a / 72) * Math.PI * 2, gap = (a + ((this.clock * 0.012) | 0)) % 12;
      if (gap > 8) continue;
      this.px.set(x + Math.cos(t) * 18, y + Math.sin(t) * 18, flat(gap < 4 ? 10 : 6));
      if (gap === 0) this.px.set(x + Math.cos(t) * 16, y + Math.sin(t) * 16, flat(5));
    }
  }

  /** 번개가 치는 순간 땅과 탱크가 함께 밝아진다. */
  lit(power) {
    const { light, tone } = this.px;
    for (let i = 0; i < light.length; i++) if (light[i] > 0 && tone[i] !== TONE.OUTLINE) light[i] = Math.min(1, light[i] * (1 + power * 0.9));
  }

  shells(shot, cx, cy) {
    const { px } = this;
    for (const shell of shot.shells) {
      const at = shellAt(shell, shot.tick);
      if (!at) continue;
      const x = at.x - cx, y = at.y - cy, d = Math.hypot(at.vx, at.vy) || 1, ux = at.vx / d, uy = at.vy / d;
      const long = shot.weapon === 2 ? 5 : 3, fat = shot.weapon === 1 ? 1 : 1.6;
      for (const pass of [1.1, 0]) {
        for (let i = -long; i <= long; i += 0.5) {
          const r = fat * (i > 0 ? 1 - i / (long + 1.2) * 0.75 : 1) + pass;
          for (let k = -r; k <= r; k += 0.5) {
            const spin = shot.weapon === 2 && ((i * 2 + shot.tick) | 0) % 4 < 2;
            px.set(x + ux * i - uy * k, y + uy * i + ux * k, pass ? 1 : flat(spin ? 5 : k < 0 ? 11 : 8), pass ? TONE.OUTLINE : TONE.GRAY);
          }
        }
      }
      px.glow(x - ux * 4, y - uy * 4, 20, 0.75);
    }
  }

  /** 앞부분만 보이는 점선. 어디 떨어질지는 바람을 보고 짐작해야 한다. */
  aimGuide(cx, cy) {
    const p = this.game.mine, v = this.views.get(p.id);
    if (!v) return;
    const m = this.muzzleOf(p, v), power = this.charging ? p.power : this.lastPower || 60, speed = (MAX_SPEED * power) / 100;
    const at = { x: m.x, y: m.y, vx: m.dx * speed, vy: m.dy * speed };
    if (p.profiling) {
      this.forecast(p, at, cx, cy);
      return;
    }
    let { x, y, vy } = at;
    const reach = this.game.weather === 'FOG' ? 4 : 9;
    const spacing = Math.max(3, Math.round(15 / Math.max(1, speed)));
    for (let i = 1; i <= spacing * reach; i++) {
      vy += GRAVITY;
      x += m.dx * speed;
      y += vy;
      if (this.world.isSolid(x, y)) break;
      const dot = i / spacing;
      if (i % spacing === 0 && ((this.clock * 0.006 + dot) | 0) % 9 !== 0) {
        const size = dot < 5 ? 2 : 1;
        this.px.rect(x - cx, y - cy, size, size, flat(Math.max(4, 9 - dot * 0.5)), TONE.WARM);
      }
    }
  }

  /** Profiler를 켠 차례에는 날씨까지 넣어 떨어질 곳을 끝까지 그린다. */
  forecast(p, at, cx, cy) {
    const drift = p.calm ? 0 : p.chassis === 3 ? 0.6 : 1;
    for (let tick = 1; tick < 700; tick++) {
      at.vy += GRAVITY;
      push(at, this.game, drift, tick);
      at.x += at.vx;
      at.y += at.vy;
      if (at.y > this.world.h || this.world.isSolid(at.x, at.y)) break;
      if (tick % 6 === 0) this.px.rect(at.x - cx, at.y - cy, 1, 1, flat(((tick / 6 + this.clock * 0.01) | 0) % 6 ? 6 : 9), TONE.WARM);
    }
    for (let i = -4; i <= 4; i++) {
      this.px.set(at.x - cx + i, at.y - cy + i, flat(9), TONE.WARM);
      this.px.set(at.x - cx + i, at.y - cy - i, flat(9), TONE.WARM);
    }
  }

  gauge(p, cx, cy) {
    const v = this.views.get(p.id);
    if (!v) return;
    const w = 40, x = Math.round(v.x - cx - w / 2), y = Math.round(v.y - cy + 6), { px } = this;
    px.rect(x - 1, y - 1, w + 2, 6, 1, TONE.OUTLINE);
    px.rect(x, y, w, 4, flat(2));
    const full = Math.round((p.power / 100) * w);
    for (let i = 0; i < full; i++) {
      const hot = i / w;
      px.rect(x + i, y, 1, 4, flat(5 + Math.round(hot * 4)), TONE.WARM);
      px.set(x + i, y, flat(Math.min(11, 7 + Math.round(hot * 4))), TONE.WARM);
    }
    for (let i = 1; i < 4; i++) px.set(x + (i * w) / 4, y + 3, 1, TONE.OUTLINE);
    if (p.id === this.game.me && this.lastPower) px.rect(x + (this.lastPower / 100) * w - 1, y - 2, 1, 8, flat(11));
  }

  /** 지금 차례인 탱크가 선 줄. 디버거가 멈춘 줄처럼 보인다. */
  executionLine(ctx, area, line, toY) {
    const v = this.views.get(this.game.active);
    if (!v || this.game.phase === 'LOBBY') return;
    const row = Math.floor((v.y - 8 + SKY) / line), y = toY(row * line - SKY);
    ctx.fillStyle = '#26344f';
    ctx.fillRect(area.x, y, area.w, line * this.scale);
    this.execution = row;
  }

  backdrop(ctx, line, scale, dpr, toX, toY) {
    if (!this.sheet || this.sheet.scale !== scale || this.sheet.dpr !== dpr) {
      const canvas = document.createElement('canvas');
      canvas.width = this.world.w * scale * dpr;
      canvas.height = (this.world.h + SKY) * scale * dpr;
      this.sheet = { canvas, scale, dpr, line, dirty: true, cell: 0 };
    }
    const sheet = this.sheet;
    if (sheet.dirty) this.typeset(sheet);
    ctx.globalAlpha = 0.4 + this.sky.flash * 0.45;
    ctx.drawImage(sheet.canvas, toX(0), toY(-SKY), this.world.w * scale, (this.world.h + SKY) * scale);
    ctx.globalAlpha = 1;
  }

  typeset(sheet) {
    const ctx = sheet.canvas.getContext('2d'), { scale, dpr, line } = sheet;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, sheet.canvas.width, sheet.canvas.height);
    ctx.font = `13px ${CODE_FONT}`;
    ctx.textBaseline = 'middle';
    sheet.cell = ctx.measureText('0').width;
    sheet.dirty = false;
    BACKDROP.forEach((name, col) => {
      this.linesOf(name).slice(0, Math.ceil((this.world.h + SKY) / line)).forEach((tokens, row) => {
        let at = 0;
        const y = (row + 0.5) * line * scale, left = (col * COLUMN + 6) * scale, most = Math.floor(((COLUMN - 14) * scale) / sheet.cell);
        for (const [text, color] of tokens) {
          // 옆 칸을 침범하는 긴 줄은 낱말 단위로 끊는다.
          if (at + text.length > most) break;
          ctx.fillStyle = color;
          let run = '', start = at;
          const flush = () => {
            if (run.trim()) ctx.fillText(run, left + start * sheet.cell, y);
            run = '';
          };
          for (const ch of text) {
            if (!this.erased.has(`${col}:${row}:${at}`)) {
              if (!run) start = at;
              run += ch;
            } else flush();
            at++;
          }
          flush();
        }
      });
    });
  }

  flyingCode(ctx, toX, toY) {
    ctx.font = `13px ${CODE_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (const g of this.fx.glyphs) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (g.life - g.age) / 40);
      ctx.fillStyle = g.color;
      ctx.translate(toX(g.x), toY(g.y));
      ctx.rotate(g.turn);
      ctx.fillText(g.ch, 0, 0);
      ctx.restore();
    }
    ctx.textAlign = 'left';
  }

  gutter(ctx, area, line, scale, toY) {
    ctx.fillStyle = '#1e1f22';
    ctx.fillRect(area.x, area.y, GUTTER - 6, area.h);
    ctx.fillStyle = '#313438';
    ctx.fillRect(area.x + GUTTER - 7, area.y, 1, area.h);
    ctx.font = `12px ${CODE_FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const now = this.game.phase !== 'LOBBY' && this.views.has(this.game.active) ? this.execution : -1;
    const first = Math.floor((this.cam.y + SKY) / line) - 1, dead = new Set(this.marks.map((y) => Math.floor((y + SKY) / line)));
    for (let row = Math.max(0, first); row < first + area.h / (line * scale) + 3; row++) {
      const y = toY((row + 0.5) * line - SKY);
      if (row === now) {
        ctx.fillStyle = '#26344f';
        ctx.fillRect(area.x, y - (line * scale) / 2, GUTTER - 7, line * scale);
      }
      if (dead.has(row)) {
        ctx.fillStyle = '#db5c5c';
        ctx.beginPath();
        ctx.arc(area.x + GUTTER - 21, y, 5.5, 0, 7);
        ctx.fill();
      } else {
        ctx.fillStyle = row === now ? '#a1a3ab' : '#4b5059';
        ctx.fillText(String(row + 1), area.x + GUTTER - 16, y);
      }
    }
    ctx.textAlign = 'left';
  }

  /** 이름과 체력은 편집기의 힌트(inlay) 모양으로 띄운다. */
  labels(ctx, view, toX, toY) {
    const { game } = this, now = performance.now();
    ctx.textBaseline = 'middle';
    for (const p of game.players) {
      const v = this.views.get(p.id);
      if (!p.playing || !v || v.y > this.world.h) continue;
      const x = toX(v.x), y = toY(v.y) - 33 * this.scale;
      const chat = game.chats.findLast((c) => c.id === p.id);
      if (chat && now - chat.at < 5000) this.bubble(ctx, view, `// ${chat.text}`, x, y - 27);
      const text = !p.alive ? `${p.name}: null` : !p.online ? `${p.name}: 다시 접속 대기` : `${p.name}: ${p.hp}`;
      ctx.font = HINT_FONT;
      const w = ctx.measureText(text).width + 14, left = Math.round(x - w / 2), mine = p.id === game.me;
      ctx.globalAlpha = p.alive ? 1 : 0.55;
      ctx.fillStyle = mine ? '#2e436e' : '#33353a';
      ctx.beginPath();
      ctx.roundRect(left, y - 10, w, 20, 4);
      ctx.fill();
      if (p.alive) {
        ctx.fillStyle = '#1e1f22';
        ctx.fillRect(left + 6, y + 6, w - 12, 2);
        ctx.fillStyle = p.hp > p.maxHp * 0.4 ? '#9da0a8' : '#cf8e6d';
        ctx.fillRect(left + 6, y + 6, ((w - 12) * p.hp) / p.maxHp, 2);
      }
      ctx.fillStyle = mine ? '#dfe1e5' : '#a8adb8';
      ctx.fillText(text, left + 7, y - 1.5);
      ctx.globalAlpha = 1;
    }
    if (game.myTurn) {
      const p = game.mine, v = this.views.get(p.id);
      if (!v) return;
      const m = this.muzzleOf(p, v);
      ctx.font = HINT_FONT;
      ctx.fillStyle = '#cf8e6d';
      ctx.fillText(`${p.angle}°`, toX(m.x + m.dx * 10) - 10, toY(m.y + m.dy * 10));
    }
  }

  bubble(ctx, view, text, x, y) {
    ctx.font = `13px ${CODE_FONT}`;
    const w = Math.min(320, ctx.measureText(text).width) + 18, left = clamp(x - w / 2, view.x + 6, view.x + view.w - w - 6);
    ctx.fillStyle = '#2b2d30';
    ctx.strokeStyle = '#43454a';
    ctx.beginPath();
    ctx.roundRect(left + 0.5, y - 12.5, w, 25, 5);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#6aab73';
    ctx.fillText(text, left + 9, y);
    ctx.restore();
  }
}
