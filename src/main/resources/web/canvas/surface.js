import { ITEMS, push, shellAt } from '../client.js';
import { CODE } from '../ide/code.js';
import { drawTank, MUZZLE, PIVOT } from './marks.js';
import { WeatherFx } from './ambient.js';
import { CELL_H, CELL_W, World } from './document.js';

/**
 * 편집기 안의 전장. 첫째 목표는 눈에 띄지 않는 것이다.
 * 화면은 흔들리지 않고, 빛나는 것도 큰 움직임도 없다. 알려야 할 일은 편집기에 원래 있는 표시로 알린다.
 *   커서가 있는 줄 = 지금 차례, 같은 낱말 표시 = 내 탱크, 줄 끝 작성자 = 이름과 체력, 변경 막대 = 터진 줄
 */

const SCALE = 2;
const GRAVITY = 0.0488;
const MAX_SPEED = 5.2;
const GUTTER = 62;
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
    this.deaths = new Set();
    this.lastPower = 0;
    this.charging = false;
    this.clock = 0;
    this.last = 0;
    this.grabbedUntil = 0;
    this.focus = null;
    game.on('terrain', (m) => this.enter(m));
    game.on('fire', (shot) => this.onFire(shot));
    game.on('boom', (e) => this.onBoom(e));
    game.on('bore', (e) => this.crumble(this.world.carve(e.x, e.y, e.r), e, 0.4));
    game.on('fork', () => {});
    game.on('item', (e) => this.onItem(e));
  }

  enter(message) {
    this.world = new World(message);
    this.game.world = this.world;
    this.views.clear();
    this.deaths.clear();
    this.sky.clear();
    this.bits = [];
    this.flashes = [];
    this.focus = null;
    this.cam = { x: 0, y: 0 };
  }

  // ---------------------------------------------------------------- 사건

  onFire(shot) {
    const view = this.views.get(shot.id), p = this.game.players.find((each) => each.id === shot.id);
    if (p && p.id === this.game.me) this.lastPower = p.power;
    if (view) view.recoil = 1;
    this.trail = [];
  }

  onBoom(e) {
    this.crumble(this.world.carve(e.x, e.y, e.r), e, 1);
    this.focus = e.y;
    this.flashes.push({ x: e.x, y: e.y, r: e.r, at: this.clock });
    for (const hit of e.hits) {
      const view = this.views.get(hit.id);
      if (!view) continue;
      view.note = `-${hit.damage}`;
      view.noteAt = this.clock;
      if (hit.hp <= 0) this.deaths.add(this.rowOf(view));
    }
  }

  onItem(e) {
    const view = this.views.get(e.id), p = this.game.players.find((each) => each.id === e.id);
    if (!view) return;
    view.note = ITEMS[e.item].name;
    view.noteAt = this.clock;
    if (ITEMS[e.item].name !== 'Move Refactor') return;
    Object.assign(view, { x: e.x, y: e.y, vy: 0 });
    if (p) Object.assign(p, { x: e.x, y: e.y });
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
    this.flashes = this.flashes.filter((f) => now - f.at < 900);
    if (game.shot) {
      for (const shell of game.shot.shells) {
        const at = shellAt(shell, game.shot.tick);
        if (at) this.trail.push({ x: at.x, y: at.y, age: 0 });
      }
    }
    for (const t of this.trail) t.age++;
    this.trail = this.trail.filter((t) => t.age < 16);
    if (now > this.grabbedUntil) this.scroll();
  }

  follow(p) {
    let v = this.views.get(p.id);
    if (!v) {
      v = { x: p.x, y: p.y, angle: p.angle, walk: 0, vy: 0, recoil: 0, still: 99 };
      this.views.set(p.id, v);
    }
    const dx = p.x - v.x, step = Math.abs(dx) > 30 ? dx : clamp(dx * 0.35, -1.2, 1.2);
    v.x += step;
    v.walk += Math.abs(step);
    v.still = Math.abs(step) > 0.1 ? 0 : v.still + 1;
    if (p.y > v.y + 2) {
      v.vy = Math.min(5, v.vy + 0.18);
      v.y = Math.min(p.y, v.y + v.vy);
    } else {
      v.vy = 0;
      v.y = mix(v.y, p.y, 0.3);
    }
    v.angle = p.id === this.game.me ? p.angle : mix(v.angle, p.angle, 0.3);
    v.recoil *= 0.85;
  }

  /** 필요한 줄이 화면 밖일 때만 편집기처럼 세로로 조용히 넘긴다. */
  scroll() {
    const { game, view, world } = this, most = Math.max(0, world.h - view.h / SCALE + CELL_H * 2);
    const active = this.views.get(game.phase === 'LOBBY' ? game.me : game.active);
    const y = game.shot && this.focus !== null ? this.focus : active?.y;
    if (!game.shot) this.focus = null;
    if (y === undefined) return;
    const top = this.cam.y + 5 * CELL_H, bottom = this.cam.y + view.h / SCALE - 4 * CELL_H;
    const want = y < top ? y - 5 * CELL_H : y > bottom ? y - view.h / SCALE + 4 * CELL_H : this.cam.y;
    this.cam.y = clamp(mix(this.cam.y, want, 0.12), 0, most);
    const wide = view.w / SCALE;
    if (wide < world.w && active) {
      const x = active.x < this.cam.x + 30 ? active.x - 60 : active.x > this.cam.x + wide - 50 ? active.x - wide + 80 : this.cam.x;
      this.cam.x = clamp(mix(this.cam.x, x, 0.12), 0, world.w - wide);
    }
  }

  pan(dx, dy) {
    if (!this.world) return;
    this.grabbedUntil = this.clock + 2600;
    this.cam.y = clamp(this.cam.y - dy / SCALE, 0, Math.max(0, this.world.h - this.view.h / SCALE + CELL_H * 2));
    this.cam.x = clamp(this.cam.x - dx / SCALE, 0, Math.max(0, this.world.w - this.view.w / SCALE));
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
    const active = game.phase === 'LOBBY' ? null : this.views.get(game.active), caret = active ? this.rowOf(active) : -1;
    if (active) {
      ctx.fillStyle = '#26282e';
      ctx.fillRect(area.x, toY(caret * CELL_H), area.w, LINE);
    }
    for (const f of this.flashes) this.mark(ctx, f, toX, toY);
    const mine = this.views.get(game.me), me = game.mine;
    if (mine && me?.playing && me.alive) {
      ctx.fillStyle = '#373b45';
      ctx.beginPath();
      ctx.roundRect(toX(mine.x) - 10, toY(mine.y) - 12, 20, 16, 2);
      ctx.fill();
    }
    ctx.font = FONT;
    world.draw(ctx, toX(0), toY(0), CELL, LINE, from, to, this.sky.bend(game));
    this.sky.draw(ctx, game, world, toX, toY);
    this.fallen(ctx, toX, toY);
    this.shells(ctx, toX, toY);
    if (game.myTurn) this.aim(ctx, toX, toY);
    this.tanks(ctx, toX, toY);
    this.authors(ctx, toX, toY);
    this.gutter(ctx, area, from, to, caret, toY);
  }

  /** 터진 자리의 칸이 찾기 결과처럼 잠깐 칠해졌다가 사라진다. */
  mark(ctx, f, toX, toY) {
    ctx.globalAlpha = Math.max(0, 1 - (this.clock - f.at) / 900) * 0.75;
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
    const shot = this.game.shot;
    if (!shot) return;
    ctx.fillStyle = '#ced0d6';
    for (const shell of shot.shells) {
      const at = shellAt(shell, shot.tick);
      if (at) ctx.fillRect(Math.round(toX(at.x)) - 1, Math.round(toY(at.y)) - 1, 3, 3);
    }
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
      if (p.shield && p.alive) {
        ctx.strokeStyle = '#5e6167';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(toX(v.x)) - 10.5, Math.round(toY(v.y)) - 13.5, 21, 17);
      }
    }
    const v = this.views.get(game.me);
    if (v && game.myTurn && this.clock % 1060 < 560) {
      ctx.fillStyle = '#ced0d6';
      ctx.fillRect(Math.round(toX(v.x)) - 12, toY(this.rowOf(v) * CELL_H) + 3, 1.5, LINE - 6);
    }
  }

  /** 공백 표시 점처럼 보이는 조준점. 모으는 힘은 탱크 아래 밑줄 길이다. */
  aim(ctx, toX, toY) {
    const { game, world } = this, p = game.mine, v = this.views.get(p.id);
    if (!v) return;
    const power = this.charging ? p.power : this.lastPower || 60, speed = (MAX_SPEED * power) / 100, a = (v.angle * Math.PI) / 180;
    const at = { x: v.x + Math.cos(a) * p.facing * MUZZLE, y: v.y - PIVOT - Math.sin(a) * MUZZLE, vx: Math.cos(a) * p.facing * speed, vy: -Math.sin(a) * speed };
    const drift = p.calm ? 0 : p.chassis === 3 ? 0.6 : 1, gap = Math.max(3, Math.round(11 / Math.max(1, speed)));
    const last = p.profiling ? 900 : gap * (game.weather === 'FOG' ? 3 : 6);
    ctx.fillStyle = '#6f737a';
    for (let tick = 1; tick <= last; tick++) {
      at.vy += GRAVITY;
      if (p.profiling) push(at, game, drift, tick);
      at.x += at.vx;
      at.y += at.vy;
      if (at.y > world.h || world.isSolid(at.x, at.y)) break;
      if (tick % gap === 0) ctx.fillRect(Math.round(toX(at.x)), Math.round(toY(at.y)), 2, 2);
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
      if (!p.online) text = `${p.name}, offline`;
      if (fresh) text += ` (${v.note})`;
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

  gutter(ctx, area, from, to, caret, toY) {
    const { world, sky } = this;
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
      if (this.deaths.has(row)) {
        ctx.fillStyle = '#8f4a4a';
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
    // 재귀 호출 표시가 붙은 줄이 태풍의 눈 높이다.
    if (sky.level.TYPHOON > 0.5) {
      ctx.strokeStyle = CODE.comment;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(area.x + 9, toY((Math.floor(sky.eye.y / CELL_H) + 0.5) * CELL_H), 3.5, 0.6, 5.6);
      ctx.stroke();
    }
  }
}
