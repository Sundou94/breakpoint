import { flat, hash, noise, TONE } from './pixels.js';

/** 땅의 모양과 결. 모양은 서버가 정하고, 여기서는 빛과 질감을 입힌다. */

const REACH = 14;

/** 땅속에 묻힌 코드 조각. */
const FOSSILS = [
  ['01100110', '01000010', '01000010', '10000001', '01000010', '01000010', '01100110'],
  ['00100', '01000', '10000', '01000', '00100'],
  ['10100', '10100', '00000', '10100', '10100'],
  ['1000000', '0100000', '0010000', '0100000', '1000000', '0001111'],
  ['00010', '00100', '00100', '01000', '10000'],
];

export class World {
  constructor(message) {
    this.w = message.w;
    this.h = message.h;
    this.seed = message.seed;
    this.branch = message.branch;
    this.solid = new Uint8Array(this.w * this.h);
    const raw = atob(message.bits);
    for (let i = 0; i < this.solid.length; i++) this.solid[i] = (raw.charCodeAt(i >> 3) >> (i & 7)) & 1;
    this.shade = new Float32Array(this.w * this.h);
    this.scorch = new Float32Array(this.w * this.h);
    this.decor = new Float32Array(this.w * this.h);
    this.tufts = [];
    this.tops = new Int16Array(this.w);
    this.snow = new Float32Array(this.w);
    this.embers = [];
    this.bury();
    this.plant();
    this.bake(0, 0, this.w, this.h);
  }

  isSolid(x, y) {
    x |= 0;
    y |= 0;
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.solid[y * this.w + x] === 1;
  }

  surface(x, from = 0) {
    for (let y = Math.max(0, from | 0); y < this.h; y++) if (this.isSolid(x, y)) return y;
    return this.h + 60;
  }

  /** 서버와 똑같은 식으로 원을 판다. 식이 다르면 땅이 어긋난다. */
  carve(cx, cy, r, now) {
    for (let y = cy - r - 5; y <= cy + r + 5; y++) {
      for (let x = cx - r - 5; x <= cx + r + 5; x++) {
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
        const d = (x - cx) * (x - cx) + (y - cy) * (y - cy), i = y * this.w + x;
        if (d <= r * r) this.solid[i] = 0;
        else this.scorch[i] = Math.max(this.scorch[i], 1 - (Math.sqrt(d) - r) / 5);
      }
    }
    for (let x = Math.max(0, cx - r); x <= Math.min(this.w - 1, cx + r); x++) if (this.tops[x] >= cy - r - 2) this.snow[x] = 0;
    this.embers.push({ x: cx, y: cy, r, at: now });
    this.bake(cx - r - REACH, cy - r - REACH, cx + r + REACH, cy + r + REACH);
  }

  bury() {
    const put = (x, y, v) => {
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.decor[y * this.w + x] = v;
    };
    for (let n = 0; n < 150; n++) {
      const x = (hash(n, 1, this.seed) * this.w) | 0, y = (hash(n, 2, this.seed) * this.h) | 0;
      const kind = hash(n, 3, this.seed);
      if (kind < 0.4) {
        const rows = FOSSILS[(hash(n, 4, this.seed) * FOSSILS.length) | 0], size = kind < 0.12 ? 2 : 1;
        rows.forEach((row, j) => [...row].forEach((bit, i) => {
          if (bit !== '1') return;
          for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) put(x + i * size + a, y + j * size + b, 0.17);
        }));
      } else if (kind < 0.8) {
        const rx = 2 + hash(n, 5, this.seed) * 5, ry = rx * 0.62;
        for (let j = -ry; j <= ry; j++) {
          for (let i = -rx; i <= rx; i++) {
            const d = (i * i) / (rx * rx) + (j * j) / (ry * ry);
            if (d < 1) put((x + i) | 0, (y + j) | 0, 0.1 - 0.13 * ((i / rx + 2 * (j / ry)) / 2) - (d > 0.7 ? 0.05 : 0));
          }
        }
      } else {
        // 회로 배선처럼 꺾이는 가는 줄.
        let cx = x, cy = y;
        for (let leg = 0; leg < 3; leg++) {
          const len = 5 + hash(n, 10 + leg, this.seed) * 14, flatLeg = leg % 2 === 0;
          for (let k = 0; k < len; k++) put(flatLeg ? cx++ : cx, flatLeg ? cy : cy++, 0.09);
        }
        put(cx, cy, 0.22); put(cx + 1, cy, 0.22); put(cx, cy + 1, 0.22); put(cx + 1, cy + 1, 0.22);
      }
    }
  }

  plant() {
    for (let x = 2; x < this.w - 2; x++) {
      if (noise(x / 17, 3, this.seed) < 0.42 || hash(x, 9, this.seed) < 0.35) continue;
      const y = this.surface(x);
      if (y < this.h) this.tufts.push({ x, y, tall: 2 + ((hash(x, 8, this.seed) * 4) | 0), bend: hash(x, 7, this.seed) });
    }
  }

  /** 겉에서 얼마나 깊은지를 재서 밝기를 정한다. 판 자리 주변만 다시 계산한다. */
  bake(x0, y0, x1, y1) {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(this.w, x1); y1 = Math.min(this.h, y1);
    const ax = Math.max(0, x0 - REACH), ay = Math.max(0, y0 - REACH);
    const w = Math.min(this.w, x1 + REACH) - ax, h = Math.min(this.h, y1 + REACH) - ay;
    const far = new Float32Array(w * h);
    const read = (x, y) => (x < 0 || x >= w || y >= h ? 99 : y < 0 ? (ay === 0 ? 0 : 99) : far[y * w + x]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        far[y * w + x] = !this.solid[(y + ay) * this.w + x + ax] ? 0
          : Math.min(read(x - 1, y) + 1, read(x, y - 1) + 1, read(x - 1, y - 1) + 1.4, read(x + 1, y - 1) + 1.4);
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (far[i]) far[i] = Math.min(far[i], read(x + 1, y) + 1, read(x, y + 1) + 1, read(x + 1, y + 1) + 1.4, read(x - 1, y + 1) + 1.4);
      }
    }
    for (let x = x0; x < x1; x++) this.tops[x] = this.surface(x);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * this.w + x;
        if (!this.solid[i]) {
          this.shade[i] = 0;
          continue;
        }
        const d = far[(y - ay) * w + x - ax];
        const lit = !this.isSolid(x, y - 2) || !this.isSolid(x - 1, y - 1);
        const burn = this.scorch[i];
        if (d < 1.5) {
          this.shade[i] = lit ? flat(burn > 0.2 ? 6 : 9) : flat(4);
          continue;
        }
        const under = !this.isSolid(x, y - 4);
        const layer = noise(x / 60, y / 7 + noise(x / 40, y / 40, this.seed + 5) * 4, this.seed);
        const grain = hash(x, y, this.seed) - 0.5;
        let v = 0.33 - Math.min(0.17, d * 0.0085) - Math.min(0.05, y / this.h * 0.05);
        v += (layer - 0.5) * 0.12 + grain * 0.035 + this.decor[i];
        if (under) v += 0.16;
        if (d < 4 && !lit) v -= 0.03;
        v *= 1 - burn * 0.45;
        this.shade[i] = Math.max(0.1, v);
      }
    }
  }

  draw(px, camX, camY, now, wind) {
    const { w, h, shade } = this;
    for (let y = 0; y < px.h; y++) {
      const wy = y + camY;
      if (wy < 0 || wy >= h) continue;
      const from = Math.max(0, -camX), to = Math.min(px.w, w - camX);
      const src = wy * w + camX, dst = y * px.w;
      for (let x = from; x < to; x++) {
        // 빈 하늘은 건너뛰어야 먼저 그려 둔 바람과 소용돌이가 지워지지 않는다.
        if (shade[src + x] > 0) px.light[dst + x] = shade[src + x];
      }
    }
    const gust = Math.max(-5, Math.min(5, wind)), quick = 1 + Math.abs(wind) * 0.14;
    for (const t of this.tufts) {
      if (!this.isSolid(t.x, t.y) || this.isSolid(t.x, t.y - 1)) continue;
      const sway = Math.sin(now * 0.0021 * quick + t.x * 0.13) * 0.7 + Math.sin(now * 0.0047 * quick + t.x * 0.31) * 0.35 + gust * 0.36 + t.bend - 0.5;
      for (let k = 0; k < t.tall; k++) {
        const lean = Math.round((sway * k * k) / 7);
        px.set(t.x - camX + lean, t.y - camY - 1 - k, flat(k === t.tall - 1 ? 8 : 5));
      }
    }
    this.drawSnow(px, camX, camY);
    this.embers = this.embers.filter((e) => now - e.at < 3200);
    for (const e of this.embers) this.smoulder(px, e, camX, camY, now);
  }

  /** 하늘이 보이는 겉면에만 쌓인다. */
  drawSnow(px, camX, camY) {
    for (let x = Math.max(0, camX); x < Math.min(this.w, camX + px.w); x++) {
      const deep = this.snow[x] * (2.4 + 2.2 * noise(x / 9, 1, this.seed));
      if (deep < 0.5 || this.tops[x] >= this.h) continue;
      for (let k = 0; k < deep; k++) px.set(x - camX, this.tops[x] - camY - 1 + k, flat(k < 1 ? 11 : k < deep - 1 ? 9 : 7));
    }
  }

  /** 갓 파인 자리의 달아오른 테두리가 식어 간다. */
  smoulder(px, e, camX, camY, now) {
    const heat = 1 - (now - e.at) / 3200;
    for (let y = e.y - e.r - 4; y <= e.y + e.r + 4; y++) {
      for (let x = e.x - e.r - 4; x <= e.x + e.r + 4; x++) {
        const d = Math.hypot(x - e.x, y - e.y) - e.r;
        if (d < 0 || d > 4 || !this.isSolid(x, y)) continue;
        const flicker = 0.75 + 0.25 * Math.sin(now * 0.011 + x * 1.7 + y * 2.3);
        const v = heat * heat * (1 - d / 4) * flicker * (0.5 + hash(x, y, 3));
        if (v > 0.12) px.set(x - camX, y - camY, 0.25 + v * 0.7, TONE.WARM);
      }
    }
  }
}
