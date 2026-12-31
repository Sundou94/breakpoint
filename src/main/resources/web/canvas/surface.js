import { gear, ITEMS, LOOT } from '../client.js';
import { drawLoot, drawPerson, tint } from './marks.js';
import { CELL_H, CELL_W, World } from './document.js';

/**
 * 편집기 안의 미로. 첫째 목표는 눈에 띄지 않는 것이다.
 * 화면은 흔들리지 않고, 빛나는 것도 큰 움직임도 없다. 알려야 할 일은 편집기에 원래 있는 표시로 알린다.
 *   커서가 있는 줄 = 내가 선 줄, 같은 낱말 표시 = 나, 줄 끝 작성자 = 이름과 체력, 변경 막대 = 지워진 줄
 */

const SCALE = 2;
const GUTTER = 62;
const LINE = CELL_H * SCALE;
const CELL = CELL_W * SCALE;
/** 레이더: 원이 퍼지는 횟수, 간격, 끝까지 퍼지는 시간과 거리, 찾은 자리가 남는 시간. */
const SWEEP = { times: 3, every: 1700, lasts: 1500, reach: 760, stays: 1600 };
const RADAR = 4;
/** 터진 자리에서 맵 끝까지 오류가 번지는 시간. */
export const SPREAD_MILLIS = 1900;
const PACKAGE = 5;
const BLAST = 22;
const FONT = '13px "JetBrains Mono", D2Coding, Consolas, "Malgun Gothic", Pretendard, monospace';
const SMALL = '12px Inter, Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
const BOLD = '600 12px Inter, Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
/** 이보다 적게 남으면 빨강이다. */
export const LOW = 0.1;
export const health = (part) => (part < LOW ? '#e5484d' : '#5fad65');
const swing = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

export class Field {
  constructor(game) {
    this.game = game;
    this.views = new Map();
    this.cam = { x: 0, y: 0 };
    this.view = { w: 1050, h: 580 };
    this.area = { x: 0, y: 0, w: 1, h: 1 };
    this.bits = [];
    this.dust = [];
    this.flashes = [];
    /** 퍼지는 중인 원과, 찾아낸 자리. */
    this.sweeps = [];
    this.blips = [];
    this.glide = null;
    /** 코드에 오류가 번지기 시작한 때. */
    this.brokeAt = 0;
    /** 쓰러져 지켜볼 때 고른 우리 편. */
    this.watched = 0;
    /** 새 자리에 선 다음에 붙일 말. */
    this.pending = new Map();
    this.clock = 0;
    this.last = 0;
    this.grabbedUntil = 0;
    game.on('terrain', (m) => this.enter(m));
    game.on('leave', () => { this.world = null; });
    game.on('fire', (shot) => this.onFire(shot));
    game.on('end', (e) => this.onEnd(e));
    game.on('boom', (e) => this.onBoom(e));
    game.on('finish', (e) => {
      if (e.reason !== 'shipped' || !this.world || !game.rollout) return;
      this.world.breakAt(game.rollout.x, game.rollout.y);
      this.brokeAt = performance.now();
    });
    game.on('take', (e) => this.onTake(e));
    game.on('kill', (e) => { if (e.by) this.jot(e.by, '킬 +1'); });
    game.on('place', (e) => this.place(e));
    game.on('item', (e) => {
      this.jot(e.id, ITEMS[e.item].name);
      if (ITEMS[e.item].name === 'Move Refactor') this.place(e);
    });
  }

  enter(message) {
    this.world = new World(message);
    this.game.world = this.world;
    this.views.clear();
    this.glide = null;
    this.bits = [];
    this.dust = [];
    this.flashes = [];
    this.sweeps = [];
    this.blips = [];
    this.cam = { x: 0, y: 0 };
  }

  // ---------------------------------------------------------------- 사건

  onFire(shot) {
    const view = this.views.get(shot.by);
    if (!view) return;
    view.recoil = 1;
    view.shown = 1;
    if (shot.t === 'toss' || shot.kind === 3) return;
    // 탄피가 총 오른쪽으로 튄다.
    const a = Math.atan2(shot.vy, shot.vx);
    this.puff({ x: view.x + Math.cos(a) * 2, y: view.y + Math.sin(a) * 2, vx: -Math.sin(a) * rand(0.35, 0.7), vy: Math.cos(a) * rand(0.35, 0.7), life: 26, drag: 0.88, color: '#8d7f5c', size: 1.5 });
  }

  onEnd(e) {
    const { shell } = e, a = shell ? Math.atan2(shell.vy, shell.vx) : 0, color = shell ? tint(shell.gold) : '#9da0a8';
    for (let i = 0; i < (e.met ? 7 : 4); i++) {
      const way = a + (e.met ? rand(-0.7, 0.7) : Math.PI + rand(-1.1, 1.1)), speed = rand(0.3, 1.3);
      this.puff({ x: e.x, y: e.y, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed, life: rand(9, 18), drag: 0.86, color, size: i % 2 ? 1 : 2 });
    }
    for (const chip of e.chips) this.splinter(this.world.chip(...chip), a);
    this.hurt(e.hits);
  }

  /** 총알에 맞은 글자에서 조각이 튄다. 다 깎였으면 글자가 통째로 떨어진다. */
  splinter(g, a) {
    for (let i = 0; i < (g.gone ? 9 : 4); i++) {
      const way = a + Math.PI + rand(-1.2, 1.2), speed = rand(0.4, g.gone ? 1.9 : 1.4);
      this.puff({ x: g.x + rand(-1.5, 1.5), y: g.y + rand(-3, 3), vx: Math.cos(way) * speed, vy: Math.sin(way) * speed, life: rand(16, 34), drag: 0.9, color: g.color, size: i % 3 ? 1.5 : 2.5 });
    }
    if (!g.gone || this.bits.length > 60) return;
    const way = a + Math.PI + rand(-0.7, 0.7), speed = rand(0.5, 1.2);
    this.bits.push({ ...g, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed, age: 0 });
  }

  onBoom(e) {
    this.crumble(this.world.carve(e.x, e.y, e.r), e);
    this.flashes.push({ x: e.x, y: e.y, r: e.r, gold: e.gold, at: this.clock });
    if (this.flashes.length > 8) this.flashes.shift();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rand(-0.1, 0.1), speed = rand(1.2, 2.6);
      this.puff({ x: e.x, y: e.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: rand(14, 30), drag: 0.9, color: i % 3 ? '#6f737a' : tint(e.gold), size: i % 4 ? 1.5 : 2.5 });
    }
    this.hurt(e.hits);
  }

  /**
   * 황금똥을 먹은 자리에서는 금빛 점이 잠깐 튄다. 벽에 가려 안 보이던 상대도 이 점은 볼 수 있어 대강의 자리가 드러난다.
   * 사람은 그리지 않고, 놓여 있던 자리에 한 번만 튀므로 그 뒤 어디로 갔는지는 알 수 없다.
   */
  sparkle({ x, y }) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rand(-0.2, 0.2), speed = rand(0.35, 1.1);
      this.puff({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: rand(30, 58), drag: 0.94, color: i % 3 ? '#c79f45' : '#ecd08a', size: 2 });
    }
  }

  onTake(e) {
    for (const spot of e.spots || []) if (!spot.kind) this.sparkle(spot);
    const kind = e.kinds[e.kinds.length - 1];
    this.jot(e.id, LOOT[kind]);
    if (e.id !== this.game.me || !e.kinds.includes(RADAR)) return;
    this.sweeps = Array.from({ length: SWEEP.times }, (_, i) => ({ at: this.clock + i * SWEEP.every, found: new Set() }));
    this.game.log('info', 'find usages: scanning');
  }

  /** 잇달아 맞으면 줄 끝의 숫자가 늘어난다. */
  hurt(hits) {
    for (const hit of hits) {
      const view = this.views.get(hit.id);
      if (!view || !(hit.damage + hit.blocked)) continue;
      const total = this.clock - (view.hurtAt ?? -9999) < 1200 ? view.loss + hit.damage : hit.damage;
      Object.assign(view, { loss: total, hurtAt: this.clock });
      this.jot(hit.id, `-${total}`);
    }
  }

  puff(dot) {
    if (this.dust.length < 260) this.dust.push({ age: 0, ...dot });
  }

  jot(id, note) {
    const view = this.views.get(id);
    if (view) Object.assign(view, { note, noteAt: this.clock });
  }

  /** 걸어간 것이 아니라 새 자리에 바로 선다. */
  place(e) {
    const p = this.game.find(e.id);
    if (p) Object.assign(p, { x: e.x, y: e.y });
    this.views.delete(e.id);
    if (e.why) this.pending.set(e.id, e.why);
  }

  /** 지워진 글자 가운데 일부가 바깥으로 흩어진다. */
  crumble(gone, e) {
    for (const g of gone) {
      if (this.bits.length > 34 || Math.random() > 0.5) continue;
      const a = Math.atan2(g.y - e.y, g.x - e.x), speed = rand(0.5, 1.5);
      this.bits.push({ ...g, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, age: 0 });
    }
  }

  // ---------------------------------------------------------------- 시간

  update(now) {
    this.clock = now;
    let steps = Math.min(5, Math.round((now - (this.last || now - 16.7)) / 16.67));
    if (steps < 1) return;
    this.last = now;
    if (!this.world) return;
    while (steps-- > 0) this.step(now);
  }

  step(now) {
    const { game } = this, here = new Set();
    this.scan();
    for (const p of game.players) {
      if (!p.playing) continue;
      here.add(p.id);
      this.follow(p);
    }
    for (const id of this.views.keys()) if (!here.has(id)) this.views.delete(id);
    for (const list of [this.bits, this.dust]) {
      for (const b of list) {
        b.age++;
        b.vx *= b.drag || 0.92;
        b.vy *= b.drag || 0.92;
        b.x += b.vx;
        b.y += b.vy;
      }
    }
    this.bits = this.bits.filter((b) => b.age < 40);
    this.dust = this.dust.filter((d) => d.age < d.life);
    this.flashes = this.flashes.filter((f) => now - f.at < 700);
    if (now > this.grabbedUntil) this.scroll();
  }

  /** 원이 상대를 지나가는 순간 그 자리를 적어 둔다. 그 뒤로 움직인 것은 다음 원이 올 때까지 모른다. */
  scan() {
    const { game, clock } = this, mine = this.views.get(game.me);
    this.sweeps = this.sweeps.filter((s) => clock - s.at < SWEEP.lasts);
    this.blips = this.blips.filter((b) => clock - b.at < SWEEP.stays);
    if (!mine) return;
    for (const s of this.sweeps) {
      const r = this.radius(s);
      for (const p of game.players) {
        if (r <= 0 || !p.alive || game.friendly(p) || s.found.has(p.id) || Math.hypot(p.x - mine.x, p.y - mine.y) > r) continue;
        s.found.add(p.id);
        this.blips = this.blips.filter((b) => b.id !== p.id);
        this.blips.push({ id: p.id, x: p.x, y: p.y, at: clock });
      }
    }
  }

  radius(sweep) {
    return clamp((this.clock - sweep.at) / SWEEP.lasts, 0, 1) * SWEEP.reach;
  }

  follow(p) {
    let v = this.views.get(p.id);
    if (!v) {
      v = { x: p.x, y: p.y, angle: p.angle, walk: 0, recoil: 0, still: 99, shown: 0, note: this.pending.get(p.id), noteAt: this.clock };
      this.pending.delete(p.id);
      this.views.set(p.id, v);
    }
    const dx = (p.x - v.x) * 0.4, dy = (p.y - v.y) * 0.4, moved = Math.hypot(dx, dy);
    v.x += dx;
    v.y += dy;
    v.walk += moved * 1.6;
    v.still = moved > 0.1 ? 0 : v.still + 1;
    v.angle = p.id === this.game.me ? p.angle : v.angle + swing(v.angle, p.angle) * 0.35;
    v.recoil *= 0.8;
    v.shown = clamp(v.shown + (this.sees(p, v) ? 0.2 : -0.06), 0, 1);
  }

  /** 팀전에서 쓰러져 다음 라운드를 기다리는 동안인가. */
  get watching() {
    const me = this.game.mine;
    return Boolean(me?.team && !this.views.has(me.id));
  }

  /** 화면이 따라가는 사람. 보통은 나이고, 지켜보는 동안에는 살아 있는 우리 편이다. */
  get eye() {
    const { game } = this;
    if (!this.watching) return game.me;
    const mates = this.mates();
    return (mates.find((p) => p.id === this.watched) || mates[0])?.id ?? game.me;
  }

  mates() {
    return this.game.players.filter((p) => p.alive && this.game.friendly(p) && this.views.has(p.id)).sort((a, b) => a.id - b.id);
  }

  turn(way) {
    const mates = this.mates(), at = mates.findIndex((p) => p.id === this.eye);
    if (mates.length) this.watched = mates[(at + way + mates.length) % mates.length].id;
  }

  /** 벽 뒤에 있는 상대는 보이지 않는다. 몸의 양쪽 끝까지 살펴 모서리에서 깜빡이지 않게 한다. */
  sees(p, v) {
    const { game, world } = this, me = game.mine, mine = this.views.get(this.eye);
    if (game.friendly(p) || (me?.playing && me.profilingUntil > this.clock)) return true;
    // 팀전에서 지켜보는 동안에는 보고 있는 우리 편이 보는 만큼만 보인다.
    if (!mine || !me) return !me?.team;
    const dx = v.x - mine.x, dy = v.y - mine.y, gap = Math.hypot(dx, dy) || 1;
    return [0, 3.5, -3.5].some((off) => world.isOpen(mine.x, mine.y, v.x - (dy / gap) * off, v.y + (dx / gap) * off));
  }

  /**
   * 가장자리에 가까워졌을 때만 한 번에 몇 칸씩 넘기고 다시 멈춘다. 늘 글자 한 칸의 배수라 글자가 떨리지 않는다.
   * 걸음마다 화면이 따라가면 옆에서 보기에 눈에 띄고 코드처럼 보이지도 않는다.
   */
  scroll() {
    const { view, cam } = this, mine = this.views.get(this.eye);
    if (!mine) return;
    const wide = view.w / SCALE, high = view.h / SCALE, sideX = Math.min(80, wide * 0.24), sideY = Math.min(5 * CELL_H, high * 0.24);
    if (!this.glide) {
      let { x: gx, y: gy } = cam;
      if (mine.x < cam.x + sideX || mine.x > cam.x + wide - sideX) gx = mine.x - wide * 0.5;
      if (mine.y < cam.y + sideY || mine.y > cam.y + high - sideY) gy = mine.y - high * 0.5;
      this.glide = this.snap(gx, gy);
    }
    const { glide } = this, near = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
    cam.x = near(cam.x, glide.x, CELL_W * 4);
    cam.y = near(cam.y, glide.y, CELL_H);
    if (cam.x === glide.x && cam.y === glide.y) this.glide = null;
  }

  snap(x, y) {
    const { view, world } = this, wide = Math.max(0, world.w - view.w / SCALE), high = Math.max(0, world.h - view.h / SCALE + 6);
    return { x: Math.ceil(clamp(x, 0, wide) / CELL_W) * CELL_W, y: Math.ceil(clamp(y, 0, high) / CELL_H) * CELL_H };
  }

  pan(dx, dy) {
    if (!this.world) return;
    if (this.clock > this.grabbedUntil) this.grab = { ...this.cam };
    this.grabbedUntil = this.clock + 1600;
    this.glide = null;
    this.grab.x = clamp(this.grab.x - dx / SCALE, 0, Math.max(0, this.world.w - this.view.w / SCALE));
    this.grab.y = clamp(this.grab.y - dy / SCALE, 0, Math.max(0, this.world.h - this.view.h / SCALE + 6));
    Object.assign(this.cam, this.snap(this.grab.x, this.grab.y));
  }

  /** 화면의 한 점을 내 자리에서 본 각도와 거리로 바꾼다. */
  aimAt(x, y) {
    const mine = this.views.get(this.game.me);
    if (!mine) return null;
    const dx = (x - this.area.x - GUTTER) / SCALE + this.cam.x - mine.x, dy = (y - this.area.y - 4) / SCALE + this.cam.y - mine.y;
    if (Math.hypot(dx, dy) < 2) return null;
    return { angle: (Math.round((Math.atan2(dy, dx) * 180) / Math.PI) + 360) % 360, distance: Math.round(Math.hypot(dx, dy)) };
  }

  rowOf(v) {
    return Math.floor(v.y / CELL_H);
  }

  topRow() {
    return Math.max(0, Math.round(this.cam.y / CELL_H));
  }

  // ---------------------------------------------------------------- 그리기

  draw(ctx, area) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.w, area.h);
    ctx.clip();
    ctx.fillStyle = '#1e1f22';
    ctx.fillRect(area.x, area.y, area.w, area.h);
    this.area = area;
    this.view = { w: area.w - GUTTER - 14, h: area.h };
    if (this.world) this.scene(ctx, area);
    ctx.restore();
  }

  scene(ctx, area) {
    const { game, world, cam } = this, left = area.x + GUTTER;
    const toX = (x) => left + (x - cam.x) * SCALE, toY = (y) => area.y + 4 + (y - cam.y) * SCALE;
    const from = Math.floor(cam.y / CELL_H) - 1, to = from + Math.ceil(area.h / LINE) + 2;
    const mine = this.views.get(game.me), me = game.mine, caret = mine ? this.rowOf(mine) : -1;
    if (mine) {
      ctx.fillStyle = '#26282e';
      ctx.fillRect(area.x, toY(caret * CELL_H), area.w, LINE);
    }
    this.regions(ctx, toX, toY);
    this.outlook(ctx, area, toX, toY);
    for (const f of this.flashes) this.mark(ctx, f, toX, toY);
    if (mine && me?.alive && !this.blinks(me)) {
      ctx.fillStyle = this.clock - (mine.hurtAt ?? -9999) < 220 ? '#5a3a3a' : '#343843';
      ctx.beginPath();
      ctx.roundRect(toX(mine.x) - 11, toY(mine.y) - 11, 22, 22, 3);
      ctx.fill();
    }
    ctx.font = FONT;
    if (world.faults.length) world.fail((performance.now() - this.brokeAt) / SPREAD_MILLIS);
    world.draw(ctx, toX(0), toY(0), CELL, LINE, from, to);
    if (world.failed) world.waves(ctx, toX(0), toY(0), CELL, LINE, from, to);
    this.radar(ctx, area, toX, toY);
    this.loot(ctx, toX, toY);
    this.tags(ctx, area, toX, toY);
    this.parcel(ctx, toX, toY);
    if (game.free) this.aim(ctx, toX, toY);
    this.people(ctx, toX, toY);
    this.vitals(ctx, toX, toY);
    this.shells(ctx, toX, toY);
    this.scraps(ctx, toX, toY);
    this.authors(ctx, toX, toY);
    this.hint(ctx, toX, toY);
    this.gutter(ctx, area, from, to, caret, toY);
  }

  /** 막 선 사람은 3초 동안 깜빡인다. 그동안은 맞지 않는다. */
  blinks(p) {
    return p.guardUntil > this.clock && this.clock % 300 < 150;
  }

  /** 점으로 된 옅은 원이 나를 가운데 두고 퍼진다. 찾은 자리에는 찾기 결과 같은 네모가 남았다가 사라진다. */
  radar(ctx, area, toX, toY) {
    const mine = this.views.get(this.game.me);
    if (!mine) return;
    ctx.fillStyle = '#7a7e85';
    for (const sweep of this.sweeps) {
      const r = this.radius(sweep), dots = Math.round(r * 0.9);
      if (r < 6) continue;
      ctx.globalAlpha = 0.75 * (1 - r / SWEEP.reach) + 0.12;
      for (let i = 0; i < dots; i++) {
        const a = (i / dots) * Math.PI * 2;
        ctx.fillRect(Math.round(toX(mine.x + Math.cos(a) * r)), Math.round(toY(mine.y + Math.sin(a) * r)), 2, 2);
      }
    }
    for (const b of this.blips) {
      const t = 1 - (this.clock - b.at) / SWEEP.stays, left = area.x + GUTTER + 12, right = area.x + area.w - 26, low = area.y + area.h - 22;
      const x = toX(b.x), y = toY(b.y), px = clamp(x, left, right), py = clamp(y, area.y + 14, low);
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.strokeStyle = ctx.fillStyle = '#c9a26d';
      ctx.lineWidth = 1;
      if (px === x && py === y) {
        ctx.strokeRect(Math.round(x) - 10.5, Math.round(y) - 10.5, 21, 21);
        ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
      } else this.arrow(ctx, px, py, Math.atan2(y - py, x - px));
    }
    ctx.globalAlpha = 1;
  }

  /** 지금 볼 수 있는 범위. 안쪽은 바탕이 조금 밝고, 벽 모서리에서 뻗는 경계에는 옅은 선이 있다. 글자 밑에 깔려 글자색은 그대로다. */
  outlook(ctx, area, toX, toY) {
    const { game, world } = this, eye = game.find(this.eye), v = this.views.get(this.eye);
    if (!v || !eye?.alive || (eye.id === game.me && eye.profilingUntil > this.clock)) return;
    const key = `${v.x},${v.y},${world.version}`;
    if (this.seen?.key !== key || this.seen.world !== world) this.seen = { key, world, points: world.outlook(v.x, v.y) };
    const { points } = this.seen;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(toX(p.x), toY(p.y));
    ctx.closePath();
    ctx.fillStyle = 'rgba(160,190,230,.018)';
    ctx.fill();
    ctx.strokeStyle = '#2b2e33';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    points.forEach((p, i) => {
      if (!p.edge) return;
      ctx.moveTo(toX(points[i - 1].x), toY(points[i - 1].y));
      ctx.lineTo(toX(p.x), toY(p.y));
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** 설치 구역의 화면 자리. */
  box(site, toX, toY) {
    const { rollout } = this.game;
    return { x: toX(site.left * CELL_W), y: toY(site.top * CELL_H), w: (site.right - site.left) * CELL, h: (site.bottom - site.top) * LINE, live: rollout?.state === 'LIVE' && rollout.site === site.name };
  }

  /** 설치 구역은 접을 수 있는 영역처럼 바탕이 조금 다르다. */
  regions(ctx, toX, toY) {
    for (const site of this.world.sites) {
      const { x, y, w, h, live } = this.box(site, toX, toY);
      ctx.fillStyle = live ? '#33291f' : '#242b33';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = live ? '#6b5433' : '#3a4654';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }

  /** 구역 이름표. 화면 밖이면 가장자리에 이름과 방향이 나온다. */
  tags(ctx, area, toX, toY) {
    const left = area.x + GUTTER, right = area.x + area.w - 20, low = area.y + area.h - 14;
    ctx.textBaseline = 'middle';
    ctx.font = BOLD;
    for (const site of this.world.sites) {
      const { x, y, w, h, live } = this.box(site, toX, toY);
      if (x < right && x + w > left && y < low && y + h > area.y) {
        ctx.fillStyle = live ? '#8a6a3a' : '#4a5a6c';
        ctx.fillRect(Math.max(left, x), Math.max(area.y, y), 22, 18);
        ctx.fillStyle = '#dfe1e5';
        ctx.fillText(site.name, Math.max(left, x) + 7, Math.max(area.y, y) + 9.5);
        continue;
      }
      const px = clamp(x + w / 2, left + 26, right - 26), py = clamp(y + h / 2, area.y + 56, low - 18), a = Math.atan2(y + h / 2 - py, x + w / 2 - px);
      ctx.fillStyle = live ? '#c9a26d' : '#7f93a8';
      ctx.fillText(site.name, px - 4, py);
      this.arrow(ctx, px + Math.cos(a) * 15, py + Math.sin(a) * 15, a);
    }
  }

  /** 꾸러미. 떨어진 것은 공격팀에게만 늘 보이고, 설치된 것은 모두에게 보인다. */
  parcel(ctx, toX, toY) {
    const { game, world } = this, { rollout } = game;
    if (!rollout?.running || rollout.state === 'NONE') return;
    if (rollout.state === 'HELD') {
      const v = this.views.get(rollout.holder);
      if (v && game.attacking) drawLoot(ctx, PACKAGE, toX(v.x) + 15, toY(v.y) - 9, false);
      return;
    }
    const eye = this.views.get(this.eye), live = rollout.state === 'LIVE';
    if (!live && !game.attacking && !(eye && world.isOpen(eye.x, eye.y, rollout.x, rollout.y))) return;
    const x = toX(rollout.x), y = toY(rollout.y), left = rollout.endsAt - this.clock;
    drawLoot(ctx, PACKAGE, x, y, false);
    if (live) {
      // 끝날 때가 가까울수록 빨리 깜빡인다.
      if (left % (left < 10000 ? 300 : 900) > 130) return;
      ctx.fillStyle = '#db5c5c';
      ctx.fillRect(Math.round(x) - 1, Math.round(y), 3, 3);
    } else {
      ctx.strokeStyle = '#7f93a8';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(x) - 9.5, Math.round(y) - 9.5, 19, 19);
    }
  }

  /** 보이는 사람마다 몸 바로 아래에 체력 막대가 붙는다. 10% 아래면 빨강이다. 내 것은 조금 더 크다. 설치나 해제 중이면 위에 진행 막대도 나온다. */
  vitals(ctx, toX, toY) {
    const { game } = this, { rollout } = game;
    for (const p of game.players) {
      const v = this.views.get(p.id), own = p.id === game.me;
      if (!p.alive || !v || !(v.shown > 0)) continue;
      const w = own ? 30 : 24, h = own ? 4 : 3, part = clamp(p.hp / p.maxHp, 0, 1), x = Math.round(toX(v.x) - w / 2), y = Math.round(toY(v.y)) + 14;
      ctx.globalAlpha = v.shown;
      ctx.fillStyle = '#16171a';
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      // 얼마 안 남으면 채운 길이가 거의 없으니 빈 자리까지 붉게 해서 눈에 띄게 한다.
      ctx.fillStyle = part < LOW ? '#7a2f35' : '#43464c';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = health(part);
      ctx.fillRect(x, y, Math.max(3, Math.round(w * part)), h);
      if (rollout?.busy === p.id) {
        ctx.fillStyle = '#16171a';
        ctx.fillRect(x - 1, y - 36, w + 2, 6);
        ctx.fillStyle = '#548af7';
        ctx.fillRect(x, y - 35, Math.round(w * clamp((this.clock - rollout.busyAt) / rollout.need, 0, 1)), 4);
      }
      ctx.globalAlpha = 1;
    }
  }

  /** 화면 밖에 있는 쪽을 가리키는 작은 세모. */
  arrow(ctx, x, y, a) {
    ctx.beginPath();
    for (const [far, turn] of [[8, 0], [6, 2.4], [6, -2.4]]) ctx.lineTo(x + Math.cos(a + turn) * far, y + Math.sin(a + turn) * far);
    ctx.fill();
  }

  /** 터진 자리의 칸이 찾기 결과처럼 잠깐 칠해졌다가 사라진다. */
  mark(ctx, f, toX, toY) {
    ctx.globalAlpha = Math.max(0, 1 - (this.clock - f.at) / 700) * 0.5;
    ctx.fillStyle = f.gold > 9 ? '#5c4d25' : '#2d543f';
    for (let row = Math.floor((f.y - f.r) / CELL_H); row <= (f.y + f.r) / CELL_H; row++) {
      const dy = row * CELL_H + 6 - f.y, half = Math.sqrt(Math.max(0, f.r * f.r - dy * dy));
      if (half > 2) ctx.fillRect(toX(Math.round((f.x - half) / CELL_W) * CELL_W), toY(row * CELL_H) + 2, Math.round((half * 2) / CELL_W) * CELL, LINE - 4);
    }
    ctx.globalAlpha = 1;
  }

  loot(ctx, toX, toY) {
    for (const c of this.game.coins.values()) {
      let { x, y } = c;
      // 쓰러진 사람에게서 나온 것은 그 자리에서 튀어나와 흩어진다.
      const t = c.at ? clamp((this.clock - c.at) / 350, 0, 1) : 1, from = t < 1 && c.from && this.views.get(c.from);
      if (from) {
        x = mix(from.x, x, t);
        y = mix(from.y, y, t) - Math.sin(t * Math.PI) * 6;
      } else ctx.globalAlpha = t;
      drawLoot(ctx, c.kind, toX(x), toY(y), (this.clock / 90 + c.id * 7) % 40 < 2);
      ctx.globalAlpha = 1;
    }
  }

  /** 총알은 짧은 선, 수류탄은 떠올랐다 내려앉는 점. 금을 많이 들수록 금색이고 굵다. */
  shells(ctx, toX, toY) {
    for (const s of this.game.shells.values()) {
      ctx.fillStyle = ctx.strokeStyle = tint(s.gold);
      if (s.t === 'toss') {
        this.toss(ctx, s, toX, toY);
        continue;
      }
      if (s.stuck) continue;
      const speed = Math.hypot(s.vx, s.vy), tail = Math.min(s.age * speed, s.kind === 1 ? 26 + (speed > 12 ? 30 : 0) : s.kind === 3 ? 4 : 8);
      ctx.lineWidth = (s.kind === 1 ? 1.4 : 1.2) + Math.min(20, s.gold) / 14;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(toX(s.x), toY(s.y));
      ctx.lineTo(toX(s.x - (s.vx / speed) * tail), toY(s.y - (s.vy / speed) * tail));
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (s.kind === 3) ctx.strokeRect(Math.round(toX(s.x)) - 2.5, Math.round(toY(s.y)) - 2.5, 5, 5);
    }
  }

  toss(ctx, s, toX, toY) {
    const age = this.clock - s.start, t = clamp(age / s.fly, 0, 1), high = Math.sin(t * Math.PI) * 16;
    const x = toX(mix(s.x, s.toX, t)), y = toY(mix(s.y, s.toY, t)), size = 4 + Math.round(high / 8);
    ctx.globalAlpha = 0.25;
    ctx.fillRect(Math.round(x) - 2, Math.round(y) - 1, 4, 2);
    ctx.globalAlpha = 1;
    if (t < 1 || age % 120 < 70) ctx.fillRect(Math.round(x - size / 2), Math.round(y - high - size / 2), size, size);
    this.ring(ctx, toX(s.toX), toY(s.toY), s.r * SCALE, 0.25 + 0.4 * t);
  }

  /** 터질 넓이를 점으로 두른다. */
  ring(ctx, x, y, r, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#7a7e85';
    for (let i = 0; i < 24; i++) ctx.fillRect(Math.round(x + Math.cos((i / 12) * Math.PI) * r), Math.round(y + Math.sin((i / 12) * Math.PI) * r), 1.5, 1.5);
    ctx.globalAlpha = 1;
  }

  scraps(ctx, toX, toY) {
    for (const d of this.dust) {
      ctx.globalAlpha = 0.9 * (1 - d.age / d.life);
      ctx.fillStyle = d.color;
      ctx.fillRect(Math.round(toX(d.x)), Math.round(toY(d.y)), d.size, d.size);
    }
    ctx.font = FONT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (const b of this.bits) {
      ctx.globalAlpha = 0.7 * (1 - b.age / 40);
      ctx.fillStyle = b.color;
      ctx.fillText(b.ch, toX(b.x), toY(b.y));
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  people(ctx, toX, toY) {
    const { game } = this;
    for (const p of game.players) {
      const v = this.views.get(p.id);
      if (!p.playing || !v || v.shown <= 0) continue;
      if (p.alive && this.blinks(p)) continue;
      const own = p.id === game.me, a = (v.angle * Math.PI) / 180, back = v.recoil * 0.9, x = toX(v.x - Math.cos(a) * back), y = toY(v.y - Math.sin(a) * back);
      ctx.globalAlpha = p.alive ? v.shown : v.shown * 0.7;
      drawPerson(ctx, x, y, {
        chassis: p.chassis, weapon: p.weapon, angle: v.angle, walk: v.walk, moving: p.alive && v.still < 4, color: !p.alive ? '#565b64' : own ? '#eceef2' : !p.team ? '#a9b7c6' : game.friendly(p) ? '#7fb0dc' : '#d69a80',
      });
      if (v.recoil > 0.6 && p.alive && p.weapon < 2) {
        ctx.fillStyle = tint(p.gold);
        const end = p.weapon ? (p.chassis ? 16 : 18) : 13, side = 2.4;
        ctx.fillRect(Math.round(x + Math.cos(a) * end - Math.sin(a) * side) - 1, Math.round(y + Math.sin(a) * end + Math.cos(a) * side) - 1, 3, 3);
      }
      if (p.shield && p.alive) {
        ctx.strokeStyle = '#6f737a';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(toX(v.x)) - 11.5, Math.round(toY(v.y)) - 11.5, 23, 23);
      }
      ctx.globalAlpha = 1;
    }
    const v = this.views.get(game.me);
    if (v && game.free && this.clock % 1060 < 560) {
      ctx.fillStyle = '#ced0d6';
      ctx.fillRect(Math.round(toX(v.x)) - 14, toY(this.rowOf(v) * CELL_H) + 3, 1.5, LINE - 6);
    }
  }

  /** 공백 표시 점처럼 보이는 조준점. 벽에 닿으면 끊긴다. */
  aim(ctx, toX, toY) {
    const { game, world } = this, p = game.mine, v = this.views.get(p.id);
    if (!v) return;
    const a = (p.angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), { reach } = gear(p.chassis, p.weapon), lob = p.weapon === 2;
    const far = lob ? clamp(p.aimed || 60, 12, reach) : world.reach(v.x, v.y, a, Math.min(reach, p.weapon ? 760 : 90));
    ctx.fillStyle = '#6f737a';
    for (let d = 11; d < far - 1; d += 7) ctx.fillRect(Math.round(toX(v.x + dx * d)), Math.round(toY(v.y + dy * d)), 2, 2);
    if (lob) this.ring(ctx, toX(v.x + dx * far), toY(v.y + dy * far), BLAST * SCALE, p.rounds[2] ? 0.7 : 0.25);
    else if (p.weapon === 3) {
      ctx.strokeStyle = '#6f737a';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(toX(v.x + dx * far)) - 4.5, Math.round(toY(v.y + dy * far)) - 4.5, 9, 9);
    }
  }

  /** E를 누를 수 있는 자리에 서면 내 옆에만 뜨는 안내. 편집기의 인레이 힌트처럼 작고, 글자가 없는 쪽에 놓인다. */
  hint(ctx, toX, toY) {
    const { game, world } = this, v = this.views.get(game.me), { offer } = game;
    if (!offer || !v) return;
    const text = offer === 'install' ? '3초 누르면 설치' : '5초 누르면 해제';
    ctx.font = SMALL;
    ctx.textBaseline = 'middle';
    const w = Math.ceil(ctx.measureText(text).width) + 34, left = this.area.x + GUTTER, right = this.area.x + this.area.w - 14, mx = Math.round(toX(v.x)), my = Math.round(toY(v.y));
    // 오른쪽, 왼쪽, 위, 아래 가운데 가려지는 글자가 가장 적은 곳
    const covered = ([x, y]) => {
      let n = x < left || x + w > right ? 99 : 0;
      for (let r = Math.floor((y - 9 - toY(0)) / LINE); r <= Math.floor((y + 8 - toY(0)) / LINE); r++) {
        for (let c = Math.floor((x - toX(0)) / CELL); c <= Math.floor((x + w - toX(0)) / CELL); c++) if ((world.rows[r]?.[c] || ' ') !== ' ') n++;
      }
      return n;
    };
    const [x, y] = [[mx + 20, my], [mx - 20 - w, my], [mx - (w >> 1), my - 25], [mx - (w >> 1), my + 32]].reduce((a, b) => (covered(b) < covered(a) ? b : a));
    ctx.fillStyle = '#2b2d30';
    ctx.beginPath();
    ctx.roundRect(x, y - 9, w, 18, 4);
    ctx.fill();
    ctx.strokeStyle = '#5a5d63';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x + 5.5, y - 6.5, 15, 13, 3);
    ctx.stroke();
    ctx.fillStyle = '#ced0d6';
    ctx.fillText('E', x + 9.5, y + 0.5);
    ctx.fillStyle = '#9da0a8';
    ctx.fillText(text, x + 27, y + 0.5);
  }

  /** 줄 끝에 흐리게 붙는 작성자 표시. 이름, 체력, 든 금, 방금 있었던 일을 여기에만 적는다. */
  authors(ctx, toX, toY) {
    const { game, world } = this, rows = new Map(), now = performance.now();
    for (const p of game.players) {
      const v = this.views.get(p.id);
      if (!p.playing || !v || v.shown < 0.3 || (p.id === game.me && game.offer)) continue;
      const fresh = v.note && this.clock - v.noteAt < 2600, chat = game.chats.findLast((c) => c.id === p.id);
      let text = p.alive ? `${p.name}, ${p.hp}` : `${p.name}, deleted`;
      if (p.heldUntil > now) text += ' (suspended)';
      else if (fresh) text += ` (${v.note})`;
      if (chat && now - chat.at < 6000) text += ` · ${chat.text}`;
      const row = this.rowOf(v);
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push({ text, fresh, x: v.x, gold: p.gold, color: !p.team || p.id === game.me ? null : game.friendly(p) ? '#5f83a3' : '#a0745f' });
    }
    ctx.textBaseline = 'middle';
    for (const [row, list] of rows) {
      const end = Math.max(world.end(row) * CELL_W, ...list.map((l) => l.x + 9)), y = toY((row + 0.5) * CELL_H);
      // 줄이 화면보다 길면 화면 오른쪽 끝에 붙인다. 사람을 가리게 되면 그 왼쪽으로 옮긴다.
      ctx.font = SMALL;
      const wide = list.reduce((sum, l) => sum + ctx.measureText(l.text).width + (l.gold ? 32 : 16), -8), edge = this.area.x + this.area.w - 14;
      const body = list.map((l) => toX(l.x)).filter((at) => at < edge);
      let x = Math.min(toX(end) + 18, edge - wide);
      if (body.some((at) => at > x - 16 && at < x + wide + 16)) x = Math.min(...body) - 22 - wide;
      if (x < toX(end) + 18) {
        ctx.fillStyle = '#26282e';
        if (row !== (this.views.get(game.me) ? this.rowOf(this.views.get(game.me)) : -1)) ctx.fillStyle = '#1e1f22';
        ctx.fillRect(x - 10, y - 9, wide + 20, 18);
      }
      for (const l of list) {
        ctx.font = SMALL;
        ctx.fillStyle = l.color || (l.fresh ? '#9a9ea6' : '#6a6e75');
        ctx.fillText(l.text, x, y);
        x += ctx.measureText(l.text).width + 8;
        if (l.gold) {
          ctx.font = BOLD;
          ctx.fillStyle = '#b8944a';
          ctx.fillText(l.gold, x, y);
          x += ctx.measureText(l.gold).width + 8;
        }
        x += 8;
      }
    }
  }

  gutter(ctx, area, from, to, caret, toY) {
    const { game, world } = this, now = performance.now();
    // 멈춰 선 사람의 줄에는 진짜 중단점처럼 붉은 점이 붙는다.
    const held = new Set(game.players.filter((p) => p.alive && p.heldUntil > now && this.views.get(p.id)?.shown > 0.3).map((p) => this.rowOf(this.views.get(p.id))));
    ctx.fillStyle = '#1e1f22';
    ctx.fillRect(area.x, area.y, GUTTER - 6, area.h);
    ctx.font = FONT;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let row = Math.max(0, from); row <= to; row++) {
      const y = toY((row + 0.5) * CELL_H);
      if (row === caret) {
        ctx.fillStyle = '#26282e';
        ctx.fillRect(area.x, y - LINE / 2, GUTTER - 6, LINE);
      }
      ctx.fillStyle = row === caret ? '#a1a3ab' : '#4b5059';
      if (held.has(row)) {
        ctx.fillStyle = '#a35252';
        ctx.beginPath();
        ctx.arc(area.x + GUTTER - 27, y, 5, 0, 7);
        ctx.fill();
      } else ctx.fillText(String(row + world.firstLine), area.x + GUTTER - 20, y + 0.5);
      if (world.changed.has(row)) {
        ctx.fillStyle = '#4a6a8f';
        ctx.fillRect(area.x + GUTTER - 9, y - LINE / 2, 3, LINE);
      }
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#313438';
    ctx.fillRect(area.x + GUTTER - 6, area.y, 1, area.h);
  }
}
