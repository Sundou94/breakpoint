import { flat, noise, TONE } from './pixels.js';

/** 날씨의 겉모습. 포탄을 미는 힘은 서버가 정하고, 여기서는 그 힘이 눈에 보이게 그린다. */

const REACH = 130;
const RINGS = 48, TURNS = 256;
const rand = (a, b) => a + Math.random() * (b - a);
const near = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export class WeatherFx {
  constructor() {
    this.level = { RAIN: 0, SNOW: 0, FOG: 0, GALE: 0, TYPHOON: 0 };
    this.rain = Array.from({ length: 300 }, () => ({ x: rand(0, 800), y: rand(-200, 340), z: rand(0.6, 1.25) }));
    this.flakes = Array.from({ length: 190 }, () => ({ x: rand(0, 800), y: rand(-200, 340), z: rand(0.5, 1.4), p: rand(0, 6) }));
    this.leaves = Array.from({ length: 34 }, () => ({ x: rand(0, 800), y: rand(-200, 340), z: rand(0.6, 1.3), p: rand(0, 6) }));
    this.gusts = Array.from({ length: 24 }, () => ({ x: rand(0, 800), y: rand(-150, 260), z: rand(0.7, 1.3), p: rand(0, 6), len: rand(50, 130) }));
    this.eye = { x: 380, y: 40 };
    this.bolt = null;
    this.flash = 0;
    this.nextBolt = 160;
    this.spin = 0;
    this.table();
  }

  /** 소용돌이 무늬를 극좌표로 미리 만들어 두고 돌려 가며 읽는다. */
  table() {
    const size = REACH * 2;
    this.ringOf = new Int16Array(size * size).fill(-1);
    this.turnOf = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - REACH + 0.5, dy = y - REACH + 0.5, d = Math.hypot(dx, dy);
        if (d >= REACH) continue;
        this.ringOf[y * size + x] = Math.floor((d / REACH) * RINGS);
        this.turnOf[y * size + x] = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * TURNS) & 255;
      }
    }
    this.cloud = new Float32Array(RINGS * TURNS);
    for (let r = 0; r < RINGS; r++) {
      const k = (r + 0.5) / RINGS;
      for (let t = 0; t < TURNS; t++) {
        const a = (t / TURNS) * Math.PI * 2, arm = 0.5 + 0.5 * Math.sin(3 * a - 6.2 * Math.log(k + 0.05));
        const rag = noise(Math.cos(a) * 3.2 + 9, Math.sin(a) * 3.2 + r * 0.22, 7);
        const wall = k < 0.09 ? 0 : k < 0.2 ? 1.25 : 1;
        this.cloud[r * TURNS + t] = Math.max(0, (arm * 0.85 + rag * 0.75 - 0.5) * wall * Math.min(1, (1 - k) * 2.6));
      }
    }
  }

  step(field) {
    const { game, world, fx, cam, px } = field;
    if (!px) return;
    const kind = game.weather, wind = game.wind, storm = this.level.TYPHOON;
    for (const name of Object.keys(this.level)) this.level[name] = near(this.level[name], name === kind ? 1 : 0, 0.016);
    this.eye.x += (game.eye.x - this.eye.x) * 0.03;
    this.eye.y += (game.eye.y - this.eye.y) * 0.03;
    this.spin += 1.5;
    fx.vortex = storm > 0.5 ? this.eye : null;
    const wrap = (p, margin) => {
      const w = px.w + margin * 2, h = px.h + margin * 2;
      while (p.x < cam.x - margin) p.x += w;
      while (p.x > cam.x + px.w + margin) p.x -= w;
      while (p.y < cam.y - margin) p.y += h;
      while (p.y > cam.y + px.h + margin) p.y -= h;
    };
    const wet = Math.max(this.level.RAIN, storm);
    if (wet > 0) {
      this.rain.forEach((d, i) => {
        d.x += wind * 0.42 * d.z;
        d.y += 7.2 * d.z;
        if (world.isSolid(d.x, d.y)) {
          if (i < this.rain.length * wet && Math.random() < 0.5) fx.chunk(d.x, Math.max(0, d.y - 7), { vx: rand(-0.5, 0.5) + wind * 0.04, vy: rand(-0.9, -0.3), size: 1, life: 9, light: flat(7) });
          d.y = cam.y - rand(0, 30);
          d.x = cam.x + rand(-20, px.w + 20);
        }
        wrap(d, 24);
      });
    }
    if (this.level.SNOW > 0) {
      for (const f of this.flakes) {
        f.x += wind * 0.13 * f.z + Math.sin(this.spin * 0.015 + f.p) * 0.3;
        f.y += 0.75 * f.z;
        if (world.isSolid(f.x, f.y)) f.y = cam.y - 4;
        wrap(f, 12);
      }
    }
    const cover = this.level.SNOW > 0.5 ? 0.0022 : -0.004;
    for (let x = 0; x < world.w; x++) world.snow[x] = Math.max(0, Math.min(1, world.snow[x] + cover));
    const blow = Math.max(this.level.GALE, storm);
    if (blow > 0) {
      for (const l of this.leaves) {
        l.x += wind * 0.5 * l.z;
        l.y += Math.sin(this.spin * 0.05 + l.p) * 0.8 + 0.25;
        l.p += 0.05;
        wrap(l, 16);
      }
      for (const g of this.gusts) {
        g.x += wind * 0.85 * g.z;
        wrap(g, 90);
      }
      if (Math.random() < 0.35 * blow) {
        const x = Math.floor(cam.x + rand(0, px.w)), y = world.tops[Math.max(0, Math.min(world.w - 1, x))];
        if (y < world.h) fx.dust(x, y, Math.sign(wind));
      }
    }
    if (storm > 0.7) {
      if (Math.random() < 0.11) field.pluck(this.eye.x + rand(-95, 95), this.eye.y + rand(-80, 80));
      if (--this.nextBolt <= 0) this.strike(field);
    }
    this.flash *= 0.86;
    if (this.bolt && ++this.bolt.age > 15) this.bolt = null;
  }

  /** 번개는 보이기만 한다. 맞아도 피해는 없다. */
  strike(field) {
    const { cam, px, world } = field, points = [];
    this.nextBolt = rand(170, 420);
    let x = cam.x + rand(px.w * 0.1, px.w * 0.9), y = cam.y - 10;
    const end = Math.min(world.tops[Math.max(0, Math.min(world.w - 1, Math.floor(x)))], cam.y + px.h);
    while (y < end) {
      points.push([x, y]);
      x += rand(-11, 11);
      y += rand(7, 17);
    }
    points.push([x, end]);
    const forks = points.filter((_, i) => i > 1 && i < points.length - 2 && Math.random() < 0.3).map(([fx, fy]) => {
      const side = Math.random() < 0.5 ? -1 : 1, branch = [[fx, fy]];
      for (let i = 1; i < 5; i++) branch.push([branch[i - 1][0] + side * rand(4, 12), branch[i - 1][1] + rand(5, 12)]);
      return branch;
    });
    this.bolt = { points, forks, age: 0 };
    this.flash = 1;
    field.shake = Math.max(field.shake, 0.3);
  }

  drawBack(px, cx, cy) {
    const { level } = this;
    if (level.TYPHOON > 0) this.vortex(px, cx, cy, level.TYPHOON);
    const blow = Math.max(level.GALE, level.TYPHOON * 0.7);
    if (blow > 0) {
      for (const g of this.gusts) {
        for (let i = 0; i < g.len; i++) {
          const k = i / g.len, x = g.x - cx + i, y = g.y - cy + Math.sin((g.x + i) * 0.045 + g.p) * 5;
          const body = Math.sin(k * Math.PI) * blow;
          if (body > 0.7 || (body > 0.25 && i % 3 !== 0)) px.set(x, y, flat(body > 0.7 ? 4 : 2));
        }
      }
    }
    if (this.bolt) {
      const { points, forks, age } = this.bolt, on = age < 3 || (age > 5 && age < 9);
      const draw = (line, light, fat) => {
        for (let i = 1; i < line.length; i++) {
          px.line(line[i - 1][0] - cx, line[i - 1][1] - cy, line[i][0] - cx, line[i][1] - cy, light);
          if (fat) px.line(line[i - 1][0] - cx + 1, line[i - 1][1] - cy, line[i][0] - cx + 1, line[i][1] - cy, light);
        }
      };
      forks.forEach((f) => draw(f, flat(on ? 8 : 3), false));
      draw(points, flat(on ? 11 : 5), on);
    }
  }

  vortex(px, cx, cy, level) {
    const size = REACH * 2, ox = Math.round(this.eye.x - cx) - REACH, oy = Math.round(this.eye.y - cy) - REACH, turn = this.spin | 0;
    for (let y = Math.max(0, -oy); y < size && y + oy < px.h; y++) {
      for (let x = Math.max(0, -ox); x < size && x + ox < px.w; x++) {
        const i = y * size + x, r = this.ringOf[i];
        if (r < 0) continue;
        const v = this.cloud[r * TURNS + ((this.turnOf[i] + turn) & 255)] * level;
        if (v > 0.1) px.light[(y + oy) * px.w + x + ox] = Math.min(0.62, v * 0.5);
      }
    }
  }

  drawFront(px, cx, cy, wind, world) {
    const { level } = this, wet = Math.max(level.RAIN * 0.62, level.TYPHOON);
    if (wet > 0) {
      const slant = (wind * 0.42) / 7.2;
      for (let i = 0; i < this.rain.length * wet; i++) {
        const d = this.rain[i], len = 4 + d.z * 5, x = d.x - cx, y = d.y - cy;
        for (let k = 0; k < len; k++) px.set(x - slant * k, y - k, flat(d.z > 1 ? 5 : 3));
      }
    }
    if (level.SNOW > 0) {
      for (let i = 0; i < this.flakes.length * level.SNOW; i++) {
        const f = this.flakes[i], big = f.z > 1.1 ? 2 : 1;
        px.rect(f.x - cx, f.y - cy, big, big, flat(f.z > 0.9 ? 10 : 6));
      }
    }
    const blow = Math.max(level.GALE, level.TYPHOON);
    if (blow > 0) {
      for (let i = 0; i < this.leaves.length * blow; i++) {
        const l = this.leaves[i], open = Math.sin(this.spin * 0.13 + l.p * 3) > 0, x = l.x - cx, y = l.y - cy;
        if (world.isSolid(l.x, l.y)) continue;
        px.rect(x, y, open ? 3 : 1, open ? 1 : 2, flat(7));
        if (open) px.set(x + 1, y + 1, flat(5));
      }
    }
    if (level.FOG > 0) this.fog(px, cx, cy, level.FOG);
  }

  /** 성긴 격자에서 짙기를 재고 그 사이는 이어 붙인다. */
  fog(px, cx, cy, level) {
    const step = 8, cols = Math.ceil(px.w / step) + 2, drift = this.spin * 0.12;
    let above = null;
    const row = (gy) => Float32Array.from({ length: cols }, (_, i) => {
      const x = cx + i * step + drift, y = cy + gy * step;
      const v = noise(x / 74, y / 21, 5) * 0.7 + noise((x + drift) / 31, y / 12, 6) * 0.45;
      return Math.max(0, Math.min(0.86, (v - 0.36) * 1.9 + (y - 120) / 700)) * level;
    });
    for (let gy = 0; gy * step < px.h; gy++) {
      const top = above || row(gy), low = row(gy + 1);
      above = low;
      for (let j = 0; j < step && gy * step + j < px.h; j++) {
        const f = j / step, base = (gy * step + j) * px.w;
        for (let x = 0; x < px.w; x++) {
          const c = x / step, i = c | 0, g = c - i;
          const v = (top[i] * (1 - g) + top[i + 1] * g) * (1 - f) + (low[i] * (1 - g) + low[i + 1] * g) * f;
          if (v < 0.04) continue;
          const n = base + x;
          if (px.tone[n] === TONE.OUTLINE) {
            if (v < 0.4) continue;
            px.tone[n] = 0;
          }
          px.light[n] = px.light[n] * (1 - v) + 0.3 * v;
        }
      }
    }
  }
}
