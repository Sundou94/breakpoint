import { fly, ITEMS } from '../client.js';
import { CODE } from '../ide/code.js';
import { drawTank, MUZZLE, PIVOT } from './marks.js';
import { WeatherFx } from './ambient.js';
import { CELL_H, CELL_W, World } from './document.js';

/**
 * 편집기 안의 전장. 첫째 목표는 눈에 띄지 않는 것이다.
 * 화면은 흔들리지 않고, 빛나는 것도 큰 움직임도 없다. 알려야 할 일은 편집기에 원래 있는 표시로 알린다.
 *   커서가 있는 줄 = 내 탱크가 선 줄, 같은 낱말 표시 = 내 탱크, 줄 끝 작성자 = 이름과 체력, 변경 막대 = 터진 줄
 */

const SCALE = 2;
const MAX_SPEED = 5.2;
const GUTTER = 62;
/** 서버의 HOP_MILLIS와 같다. */
const HOP_MILLIS = 3000;
const LINE = CELL_H * SCALE;
const CELL = CELL_W * SCALE;
const FONT = '13px "JetBrains Mono", D2Coding, Consolas, "Malgun Gothic", Pretendard, monospace';
const SMALL = '12px Inter, Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Field {
  constructor(game) {
    this.game = game;
    this.sky = new WeatherFx();
    this.views = new Map();
    this.cam = { x: 0, y: 0 };
    this.view = { w: 1050, h: 580 };
    this.bits = [];
    this.flashes = [];
    this.trail = [];
    this.glide = null;
    /** 새 자리에 선 다음에 붙일 말. */
    this.pending = new Map();
    this.lastPower = 0;
    this.charging = false;
    this.clock = 0;
    this.last = 0;
    this.grabbedUntil = 0;
    game.on('terrain', (m) => this.enter(m));
    game.on('fire', (shot) => this.onFire(shot));
    game.on('boom', (e) => this.onBoom(e));
    game.on('bore', (e) => this.crumble(this.world.carve(e.x, e.y, e.r), e, 0.4));
    game.on('kill', (e) => this.onKill(e));
    game.on('spawn', (e) => this.place(e));
    game.on('hop', (e) => this.place(e));
    game.on('rebase', (e) => {
      this.place(e);
      this.pending.set(e.id, 'Rebase');
    });
    game.on('item', (e) => this.onItem(e));
  }

  enter(message) {
    this.world = new World(message);
    this.game.world = this.world;
    this.views.clear();
    this.glide = null;
    this.sky.clear();
    this.bits = [];
    this.flashes = [];
    this.cam = { x: 0, y: 0 };
  }

  // ---------------------------------------------------------------- 사건

  onFire(shot) {
    const view = this.views.get(shot.by);
    if (view) view.recoil = 1;
  }

  onBoom(e) {
    if (!e.r) return;
    this.crumble(this.world.carve(e.x, e.y, e.r), e, 1);
    this.flashes.push({ x: e.x, y: e.y, r: e.r, at: this.clock });
    // 한꺼번에 많이 터질 때는 최근 것만 칠한다.
    if (this.flashes.length > 8) this.flashes.shift();
    for (const hit of e.hits) this.jot(hit.id, `-${hit.damage}`);
  }

  onKill(e) {
    if (e.by) this.jot(e.by, '+1');
  }

  onItem(e) {
    this.jot(e.id, ITEMS[e.item].name);
    if (ITEMS[e.item].name === 'Move Refactor') this.place(e);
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
  }

  /** 지워진 글자 가운데 몇 개만 떨어뜨린다. */
  crumble(gone, e, share) {
    for (const g of gone) {
      if (this.bits.length > 26 || Math.random() > share * 0.45) continue;
      const dx = g.x - e.x;
      this.bits.push({ ...g, vx: dx * 0.03 + (Math.random() - 0.5) * 0.3, vy: -Math.random() * 0.7, age: 0 });
    }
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
    const { game, world } = this;
    this.sky.step(game, world);
    const here = new Set();
    for (const p of game.players) {
      if (!p.playing) continue;
      here.add(p.id);
      this.follow(p);
    }
    for (const id of this.views.keys()) if (!here.has(id)) this.views.delete(id);
    for (const b of this.bits) {
      b.age++;
      b.vy += 0.05;
      b.x += b.vx;
      b.y += b.vy;
    }
    this.bits = this.bits.filter((b) => b.age < 46);
    this.flashes = this.flashes.filter((f) => now - f.at < 700);
    for (const shell of game.shells.values()) if (!shell.stuck) this.trail.push({ x: shell.x, y: shell.y, age: 0 });
    for (const t of this.trail) t.age++;
    this.trail = this.trail.filter((t) => t.age < 16);
    if (now > this.grabbedUntil) this.scroll();
  }

  follow(p) {
    let v = this.views.get(p.id);
    if (!v) {
      v = { x: p.x, y: p.y, angle: p.angle, walk: 0, recoil: 0, still: 99, note: this.pending.get(p.id), noteAt: this.clock };
      this.pending.delete(p.id);
      this.views.set(p.id, v);
    }
    const step = (p.x - v.x) * 0.4;
    v.x += step;
    v.walk += Math.abs(step);
    v.still = Math.abs(step) > 0.1 ? 0 : v.still + 1;
    v.y = mix(v.y, p.y, 0.45);
    v.angle = p.id === this.game.me ? p.angle : mix(v.angle, p.angle, 0.3);
    v.recoil *= 0.85;
  }

  /**
   * 가장자리에 가까워졌을 때만 한 번에 몇 칸씩 넘기고 다시 멈춘다. 늘 글자 한 칸의 배수라 글자가 떨리지 않는다.
   * 걸음마다 화면이 따라가면 옆에서 보기에 눈에 띄고 코드처럼 보이지도 않는다.
   */
  scroll() {
    const { view, world, cam } = this, mine = this.views.get(this.game.me);
    if (!mine) return;
    const wide = view.w / SCALE, high = view.h / SCALE, y = Math.min(mine.y, world.h);
    if (!this.glide) {
      let { x: gx, y: gy } = cam;
      if (mine.x < cam.x + 48 || mine.x > cam.x + wide - 48) gx = mine.x < cam.x + 48 ? mine.x - wide * 0.62 : mine.x - wide * 0.38;
      if (y < cam.y + 4 * CELL_H || y > cam.y + high - 3 * CELL_H) gy = y - high * 0.5;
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
    this.grabbedUntil = this.clock + 2600;
    this.glide = null;
    this.grab.x = clamp(this.grab.x - dx / SCALE, 0, Math.max(0, this.world.w - this.view.w / SCALE));
    this.grab.y = clamp(this.grab.y - dy / SCALE, 0, Math.max(0, this.world.h - this.view.h / SCALE + 6));
    Object.assign(this.cam, this.snap(this.grab.x, this.grab.y));
  }

  rowOf(v) {
    return Math.floor((v.y - 4) / CELL_H);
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
    for (const f of this.flashes) this.mark(ctx, f, toX, toY);
    if (mine && me?.alive) {
      ctx.fillStyle = '#373b45';
      ctx.beginPath();
      ctx.roundRect(toX(mine.x) - 10, toY(mine.y) - 12, 20, 16, 2);
      ctx.fill();
    }
    ctx.font = FONT;
    world.draw(ctx, toX(0), toY(0), CELL, LINE, from, to);
    this.sky.draw(ctx, game, world, toX, toY);
    this.fallen(ctx, toX, toY);
    this.shells(ctx, toX, toY);
    if (game.free) this.aim(ctx, toX, toY);
    this.tanks(ctx, toX, toY);
    this.authors(ctx, toX, toY);
    this.gutter(ctx, area, from, to, caret, toY);
  }

  /** 터진 자리의 칸이 찾기 결과처럼 잠깐 칠해졌다가 사라진다. */
  mark(ctx, f, toX, toY) {
    ctx.globalAlpha = Math.max(0, 1 - (this.clock - f.at) / 700) * 0.5;
    ctx.fillStyle = '#2d543f';
    for (let row = Math.floor((f.y - f.r) / CELL_H); row <= (f.y + f.r) / CELL_H; row++) {
      const dy = row * CELL_H + 7 - f.y, half = Math.sqrt(Math.max(0, f.r * f.r - dy * dy));
      if (half > 2) ctx.fillRect(toX(Math.round((f.x - half) / CELL_W) * CELL_W), toY(row * CELL_H) + 2, Math.round((half * 2) / CELL_W) * CELL, LINE - 4);
    }
    ctx.globalAlpha = 1;
  }

  fallen(ctx, toX, toY) {
    ctx.font = FONT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (const b of this.bits) {
      ctx.globalAlpha = 0.7 * (1 - b.age / 46);
      ctx.fillStyle = b.color;
      ctx.fillText(b.ch, toX(b.x), toY(b.y));
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  shells(ctx, toX, toY) {
    ctx.fillStyle = '#6f737a';
    for (const t of this.trail) {
      if (t.age % 3) continue;
      ctx.globalAlpha = 1 - t.age / 16;
      ctx.fillRect(Math.round(toX(t.x)), Math.round(toY(t.y)), 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ced0d6';
    for (const shell of this.game.shells.values()) if (!shell.stuck) ctx.fillRect(Math.round(toX(shell.x)) - 1, Math.round(toY(shell.y)) - 1, 3, 3);
  }

  tanks(ctx, toX, toY) {
    const { game } = this;
    for (const p of game.players) {
      const v = this.views.get(p.id);
      if (!p.playing || !v) continue;
      const own = p.id === game.me;
      drawTank(ctx, toX(v.x), toY(v.y), {
        chassis: p.chassis, facing: p.facing, angle: v.angle, walk: v.walk, moving: v.still < 5, recoil: v.recoil, dead: !p.alive,
        color: !p.alive ? '#4b5059' : own ? '#e3e5ea' : '#a9b7c6',
      });
      if ((p.shield || p.guard) && p.alive) {
        ctx.strokeStyle = '#5e6167';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(toX(v.x)) - 10.5, Math.round(toY(v.y)) - 13.5, 21, 17);
      }
    }
    const v = this.views.get(game.me);
    if (v && game.free && this.clock % 1060 < 560) {
      ctx.fillStyle = '#ced0d6';
      ctx.fillRect(Math.round(toX(v.x)) - 12, toY(this.rowOf(v) * CELL_H) + 3, 1.5, LINE - 6);
    }
  }

  /** 공백 표시 점처럼 보이는 조준점. 모으는 힘은 탱크 아래 밑줄 길이다. */
  aim(ctx, toX, toY) {
    const { game, world } = this, p = game.mine, v = this.views.get(p.id);
    if (!v) return;
    const power = this.charging ? p.power : this.lastPower || 60, speed = (MAX_SPEED * power) / 100, a = (v.angle * Math.PI) / 180;
    const at = {
      x: v.x + Math.cos(a) * p.facing * MUZZLE, y: v.y - PIVOT - Math.sin(a) * MUZZLE, vx: Math.cos(a) * p.facing * speed, vy: -Math.sin(a) * speed, age: 0,
      wind: p.profiling ? game.wind : 0, weather: p.profiling ? game.weather : 'CLEAR', eyeX: game.eye.x, eyeY: game.eye.y, drift: p.calm ? 0 : p.chassis === 3 ? 0.6 : 1,
    };
    const gap = Math.max(3, Math.round(11 / Math.max(1, speed))), last = p.profiling ? 900 : gap * (game.weather === 'FOG' ? 3 : 6);
    ctx.fillStyle = '#6f737a';
    while (at.age < last) {
      fly(at);
      if (at.y > world.h || world.isSolid(at.x, at.y)) break;
      if (at.age % gap === 0) ctx.fillRect(Math.round(toX(at.x)), Math.round(toY(at.y)), 2, 2);
    }
    if (p.profiling) {
      ctx.strokeStyle = '#6f737a';
      ctx.strokeRect(Math.round(toX(at.x)) - 4.5, Math.round(toY(at.y)) - 4.5, 9, 9);
    }
    if (!this.charging) return;
    ctx.fillStyle = '#4b5059';
    ctx.fillRect(toX(v.x) - 20, toY(v.y) + 5, 40, 1);
    ctx.fillStyle = '#a8adb8';
    ctx.fillRect(toX(v.x) - 20, toY(v.y) + 5, (40 * p.power) / 100, 1.5);
    if (this.lastPower) ctx.fillRect(toX(v.x) - 20 + (40 * this.lastPower) / 100, toY(v.y) + 2, 1, 6);
  }

  /** 줄 끝에 흐리게 붙는 작성자 표시. 이름, 체력, 방금 있었던 일을 여기에만 적는다. */
  authors(ctx, toX, toY) {
    const { game, world } = this, rows = new Map(), now = performance.now();
    for (const p of game.players) {
      const v = this.views.get(p.id);
      if (!p.playing || !v || v.y > world.h) continue;
      const fresh = v.note && this.clock - v.noteAt < 3200, chat = game.chats.findLast((c) => c.id === p.id);
      let text = p.alive ? `${p.name}, ${p.hp}` : `${p.name}, deleted`;
      if (p.heldUntil > now) text += ' (suspended)';
      else if (fresh) text += ` (${v.note})`;
      if (chat && now - chat.at < 6000) text += ` · ${chat.text}`;
      const row = this.rowOf(v);
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push({ text, fresh, x: v.x });
    }
    ctx.font = SMALL;
    ctx.textBaseline = 'middle';
    for (const [row, list] of rows) {
      const end = Math.max(world.end(row) * CELL_W, ...list.map((l) => l.x + 9));
      ctx.fillStyle = list.some((l) => l.fresh) ? '#868a91' : '#5a5d63';
      ctx.fillText(list.map((l) => l.text).join(' · '), toX(end) + 18, toY((row + 0.5) * CELL_H));
    }
  }

  ribbon(ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [dx, dy] of [[0, 0], [7, 0], [7, 10], [3.5, 7], [0, 10]]) ctx.lineTo(x + dx, y + dy);
    ctx.fill();
  }

  gutter(ctx, area, from, to, caret, toY) {
    const { game, world, sky } = this, now = performance.now();
    // 멈춰 선 탱크의 줄에는 진짜 중단점처럼 붉은 점이 붙는다.
    const held = new Set(game.players.filter((p) => p.alive && p.heldUntil > now && this.views.has(p.id)).map((p) => this.rowOf(this.views.get(p.id))));
    const full = clamp(1 - ((game.mine?.hopUntil || 0) - now) / HOP_MILLIS, 0, 1);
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
      if (world.marks.has(row)) {
        this.ribbon(ctx, area.x + 6, y - 5, '#43474e');
        // 옮긴 뒤에는 비었다가 다시 쓸 수 있을 때까지 아래에서부터 차오른다.
        ctx.save();
        ctx.beginPath();
        ctx.rect(area.x + 6, y + 5 - 10 * full, 7, 10 * full);
        ctx.clip();
        this.ribbon(ctx, area.x + 6, y - 5, '#8a8f98');
        ctx.restore();
      }
      if (world.changed.has(row)) {
        ctx.fillStyle = '#4a6a8f';
        ctx.fillRect(area.x + GUTTER - 9, y - LINE / 2, 3, LINE);
      }
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#313438';
    ctx.fillRect(area.x + GUTTER - 6, area.y, 1, area.h);
    // 재귀 호출 표시가 붙은 줄이 태풍의 눈 높이다.
    if (sky.level.TYPHOON > 0.5) {
      ctx.strokeStyle = CODE.comment;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(area.x + GUTTER - 14, toY((Math.floor(sky.eye.y / CELL_H) + 0.5) * CELL_H), 3, 0.6, 5.6);
      ctx.stroke();
    }
  }
}
