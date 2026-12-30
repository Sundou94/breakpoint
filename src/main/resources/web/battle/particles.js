import { flat, TONE } from './pixels.js';

/** 연기, 불꽃, 파편. 보기에만 쓰는 것이라 서버와 맞추지 않는다. */

const MAX = 1400;
const rand = (a, b) => a + Math.random() * (b - a);

export class Particles {
  constructor() {
    this.list = [];
    this.glyphs = [];
    this.rings = [];
    this.lights = [];
    this.words = [];
    this.vortex = null;
  }

  add(p) {
    if (this.list.length < MAX) this.list.push({ vx: 0, vy: 0, g: 0, drag: 0, age: 0, wind: 0, ...p });
  }

  smoke(x, y, o = {}) {
    this.add({ kind: 'smoke', x, y, vx: rand(-0.25, 0.25), vy: rand(-0.5, -0.1), r: rand(1.5, 3), grow: rand(0.05, 0.11), life: rand(40, 80), light: rand(0.28, 0.5), drag: 0.03, wind: 1, density: 0.75, ...o });
  }

  spark(x, y, o = {}) {
    this.add({ kind: 'spark', x, y, vx: rand(-1, 1), vy: rand(-1, 1), g: 0.05, life: rand(14, 34), drag: 0.02, wind: 0.4, ...o });
  }

  chunk(x, y, o = {}) {
    this.add({ kind: 'chunk', x, y, g: 0.09, size: Math.random() < 0.3 ? 2 : 1, life: rand(90, 200), light: flat(3 + (Math.random() * 5 | 0)), bounce: rand(0.2, 0.45), ...o });
  }

  light(x, y, r, power, life) {
    this.lights.push({ x, y, r, power, life, age: 0 });
  }

  muzzle(x, y, dx, dy, power) {
    const k = 0.6 + power / 160;
    this.light(x, y, 46 * k, 0.9, 9);
    this.add({ kind: 'flash', x, y, dx, dy, r: 13 * k, life: 6 });
    for (let i = 0; i < 16; i++) {
      const s = rand(0.4, 3.2) * k, a = rand(-0.3, 0.3);
      this.spark(x, y, { vx: (dx - dy * a) * s, vy: (dy + dx * a) * s, life: rand(8, 22) });
    }
    for (let i = 0; i < 13; i++) {
      const s = rand(0.2, 1.7) * k;
      this.smoke(x + dx * i * 0.6, y + dy * i * 0.6, { vx: dx * s + rand(-0.2, 0.2), vy: dy * s + rand(-0.2, 0.2), drag: 0.07, light: rand(0.45, 0.75) });
    }
  }

  trail(x, y, vx, vy, weapon, wind) {
    this.smoke(x, y, { vx: rand(-0.08, 0.08), vy: rand(-0.12, 0.04), r: weapon === 1 ? 1 : 1.5, grow: 0.045, life: rand(26, 48), light: rand(0.42, 0.6), density: 0.62, wind });
    if (Math.random() < 0.5) this.spark(x, y, { vx: -vx * 0.15 + rand(-0.3, 0.3), vy: -vy * 0.15 + rand(-0.3, 0.3), g: 0.02, life: rand(8, 18) });
  }

  explosion(x, y, r, world, weapon) {
    const k = r / 23;
    this.light(x, y, r * 5.2, 1.25, 26);
    this.add({ kind: 'core', x, y, r: r * 1.12, life: 5 });
    this.rings.push({ x, y, r: r * 0.5, speed: 3.6 * k + 0.6, life: 17, age: 0, width: 3 });
    if (weapon === 2) this.rings.push({ x, y, r: r * 0.2, speed: 1.9, life: 28, age: -5, width: 4 });
    for (let i = 0; i < 22 * k; i++) {
      const a = rand(0, 6.28), s = rand(0, r * 0.62);
      this.add({ kind: 'fire', x: x + Math.cos(a) * s, y: y + Math.sin(a) * s, vx: Math.cos(a) * rand(0.1, 0.8), vy: Math.sin(a) * rand(0.1, 0.8) - 0.25, r: rand(4, 9) * k, life: rand(12, 30), drag: 0.05 });
    }
    for (let i = 0; i < 24 * k; i++) {
      const a = rand(0, 6.28), s = rand(0.2, 1.5);
      this.smoke(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, { vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.7 - 0.35, r: rand(3, 6.5) * k, grow: 0.09, life: rand(55, 130), light: rand(0.2, 0.42), drag: 0.045, delay: rand(3, 14) });
    }
    for (let i = 0; i < 46 * k; i++) {
      const a = rand(-3.0, -0.14), s = rand(0.8, 4.4) * Math.sqrt(k);
      this.spark(x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 0.07, life: rand(20, 62), tail: 1 });
    }
    if (world.isSolid(x, y + 3) || world.isSolid(x, y - 3) || weapon === 2) {
      for (let i = 0; i < 70 * k; i++) {
        const a = rand(-2.7, -0.44), s = rand(0.8, 4.2) * Math.sqrt(k);
        this.chunk(x + rand(-r, r) * 0.6, y + rand(-4, 2), { vx: Math.cos(a) * s, vy: Math.sin(a) * s });
      }
    }
    // 땅을 타고 양옆으로 퍼지는 먼지.
    for (let i = 0; i < 18 * k; i++) {
      const side = i % 2 ? 1 : -1, px = x + side * rand(r * 0.8, r * 1.25);
      this.smoke(px, Math.min(world.surface(px, y - r) - 2, y + r), { vx: side * rand(0.5, 1.9), vy: rand(-0.25, 0), drag: 0.05, r: rand(1.5, 3.5), light: rand(0.3, 0.5), life: rand(30, 70), density: 0.55 });
    }
  }

  dust(x, y, dir, n = 1) {
    for (let i = 0; i < n; i++) {
      this.smoke(x + rand(-2, 2), y - 1, { vx: dir * rand(0.1, 0.7), vy: rand(-0.35, -0.05), r: rand(0.8, 1.9), grow: 0.05, life: rand(18, 40), light: rand(0.32, 0.5), density: 0.5 });
      if (Math.random() < 0.4) this.chunk(x, y - 1, { vx: dir * rand(0.3, 1.1), vy: rand(-1.1, -0.3), size: 1, life: 40 });
    }
  }

  /** 뒤에 비치던 코드 글자가 떨어져 나와 굴러간다. */
  glyph(ch, color, x, y, fromX, fromY, power) {
    if (this.glyphs.length > 260) return;
    const dx = x - fromX, dy = y - fromY, d = Math.hypot(dx, dy) || 1, s = rand(0.7, 1.4) * power;
    this.glyphs.push({ ch, color, x, y, vx: (dx / d) * s + rand(-0.4, 0.4), vy: (dy / d) * s - rand(0.3, 1.3), spin: rand(-0.14, 0.14), turn: 0, age: 0, life: rand(120, 230) });
  }

  word(text, x, y, tone) {
    this.words.push({ text, x, y, tone, age: 0, life: 80 });
  }

  step(world, wind) {
    const breeze = wind * 0.012;
    for (const p of this.list) {
      if (p.delay > 0) {
        p.delay--;
        continue;
      }
      p.age++;
      p.vy += p.g;
      p.vx = p.vx * (1 - p.drag) + breeze * p.wind;
      p.vy *= 1 - p.drag;
      if (p.kind === 'chunk') this.tumble(p, world);
      else {
        p.x += p.vx;
        p.y += p.vy;
        if (p.kind === 'spark' && p.g > 0.03 && world.isSolid(p.x, p.y)) p.age += 5;
      }
      if (p.kind === 'smoke') {
        p.r += p.grow;
        p.vy -= 0.006;
        if (world.isSolid(p.x, p.y)) p.vy -= 0.05;
      }
    }
    this.list = this.list.filter((p) => p.age < p.life && p.y < world.h + 40);
    for (const g of this.glyphs) {
      g.age++;
      if (this.vortex && this.swirl(g)) continue;
      g.vy += 0.07;
      g.vx = g.vx * 0.995 + breeze * 0.6;
      if (world.isSolid(g.x, g.y + g.vy + 2)) {
        g.vy *= -0.38;
        g.vx *= 0.7;
        g.spin *= 0.6;
        if (Math.abs(g.vy) < 0.2) g.vy = -0.07;
      } else g.y += g.vy;
      if (world.isSolid(g.x + g.vx, g.y - 1)) g.vx *= -0.4;
      g.x += g.vx;
      g.turn += g.spin;
    }
    this.glyphs = this.glyphs.filter((g) => g.age < g.life && g.y < world.h + 40);
    for (const r of this.rings) if (r.age++ >= 0) r.r += r.speed * (1 - r.age / r.life * 0.6);
    this.rings = this.rings.filter((r) => r.age < r.life);
    for (const l of this.lights) l.age++;
    this.lights = this.lights.filter((l) => l.age < l.life);
    for (const w of this.words) {
      w.age++;
      w.y -= Math.max(0, 1.5 - w.age * 0.07);
    }
    this.words = this.words.filter((w) => w.age < w.life);
  }

  /** 태풍의 눈 가까이 있는 글자는 떨어지지 않고 빨려 돈다. */
  swirl(g) {
    const dx = this.vortex.x - g.x, dy = this.vortex.y - g.y, d = Math.hypot(dx, dy);
    if (d > 125) return false;
    const k = 0.05 * (1.3 - d / 125);
    g.vx = g.vx * 0.965 + ((dx * 0.42 - dy) / (d || 1)) * k * 2.4;
    g.vy = g.vy * 0.965 + ((dy * 0.42 + dx) / (d || 1)) * k * 2.4;
    g.x += g.vx;
    g.y += g.vy;
    g.turn += 0.09;
    if (d < 9) g.age += 14;
    return true;
  }

  tumble(p, world) {
    const nx = p.x + p.vx, ny = p.y + p.vy;
    if (world.isSolid(nx, ny) && !world.isSolid(p.x, p.y)) {
      if (world.isSolid(p.x, ny)) p.vy *= -p.bounce;
      if (world.isSolid(nx, p.y)) p.vx *= -p.bounce;
      p.vx *= 0.72;
      if (Math.abs(p.vy) < 0.25) {
        p.vy = 0;
        p.g = 0;
        p.age += 2;
      }
    } else {
      p.x = nx;
      p.y = ny;
      if (p.g === 0) p.g = 0.09;
    }
  }

  drawBack(px, camX, camY) {
    for (const p of this.list) {
      if (p.kind !== 'smoke' || p.delay > 0) continue;
      const left = 1 - p.age / p.life;
      px.blob(p.x - camX, p.y - camY, p.r, p.light * (0.55 + 0.45 * left), p.density * Math.min(1, left * 1.5));
    }
  }

  drawFront(px, camX, camY) {
    for (const p of this.list) {
      const x = p.x - camX, y = p.y - camY, left = 1 - p.age / p.life;
      if (p.kind === 'fire') px.blob(x, y, p.r * (0.55 + 0.45 * left), 0.3 + left * 0.75, 1.2 * Math.min(1, left * 2), TONE.WARM);
      else if (p.kind === 'chunk') px.rect(x, y, p.size, p.size, p.light);
      else if (p.kind === 'spark') {
        const v = 0.35 + left * 0.65;
        if (p.tail) px.line(x - p.vx * 1.6, y - p.vy * 1.6, x, y, v * 0.6, TONE.WARM);
        px.set(x, y, v, TONE.WARM);
      } else if (p.kind === 'core') px.blob(x, y, p.r * (0.7 + 0.3 * (p.age / p.life)), 1.3, 1.6, TONE.WARM);
      else if (p.kind === 'flash') {
        const r = p.r * left;
        for (let i = 0; i < 26; i++) {
          const t = i / 26, wide = (1 - t) * r * 0.36;
          px.line(x + p.dx * t * r * 1.7 - p.dy * wide, y + p.dy * t * r * 1.7 + p.dx * wide, x + p.dx * t * r * 1.7 + p.dy * wide, y + p.dy * t * r * 1.7 - p.dx * wide, 1 - t * 0.35, TONE.WARM);
        }
        px.blob(x, y, r * 0.75, 1.2, 1.4, TONE.WARM);
      }
    }
    for (const r of this.rings) {
      if (r.age < 0) continue;
      const left = 1 - r.age / r.life;
      px.ring(r.x - camX, r.y - camY, r.r, r.width * left + 0.8, 0.45 + left * 0.5, left * 1.3, TONE.WARM);
    }
    for (const l of this.lights) {
      const left = 1 - l.age / l.life;
      px.glow(l.x - camX, l.y - camY, l.r * (0.7 + 0.3 * left), l.power * left * left);
    }
  }
}
