/**
 * 전장 그림은 모두 이 작은 픽셀 버퍼에 그린다.
 * 밝기(0~1)로만 칠하고, 마지막에 점 무늬(디더링)를 섞어 몇 단계의 단색으로 바꾼다.
 */

const LEVELS = 12;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const hex = (c) => (255 << 24) | (parseInt(c.slice(5, 7), 16) << 16) | (parseInt(c.slice(3, 5), 16) << 8) | parseInt(c.slice(1, 3), 16);

/** 0은 투명이라 뒤의 코드가 비친다. */
const GRAY = ['#000000', '#25272b', '#2f3237', '#3b3f45', '#4a4f56', '#5c626a', '#727982', '#8b929b', '#a6adb5', '#c2c7ce', '#dfe2e6', '#ffffff'];
const WARM = ['#000000', '#33261f', '#4b3226', '#69422e', '#8a5538', '#ad6b45', '#cf8e6d', '#dda27f', '#eab997', '#f4d0b4', '#fbe7d5', '#ffffff'];
const DARK = '#141517';

const RAMPS = [GRAY, WARM].map((ramp) => Int32Array.from(ramp, (c, i) => (i === 0 ? 0 : hex(c))));
const OUTLINE = hex(DARK);

export const TONE = { GRAY: 0, WARM: 1, OUTLINE: 2 };

/** 디더 무늬가 끼지 않는 딱 떨어지는 밝기. */
export const flat = (level) => level / (LEVELS - 1) + 1e-4;

export class Pixels {
  constructor(w, h) {
    this.resize(w, h);
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
    this.light = new Float32Array(w * h);
    this.tone = new Uint8Array(w * h);
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.image = this.ctx.createImageData(w, h);
    this.words = new Int32Array(this.image.data.buffer);
  }

  clear() {
    this.light.fill(0);
    this.tone.fill(0);
  }

  set(x, y, light, tone = 0) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    this.light[i] = light;
    this.tone[i] = tone;
  }

  rect(x, y, w, h, light, tone = 0) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, light, tone);
  }

  /** 가장자리로 갈수록 옅어지는 원. 연기와 불덩이에 쓴다. */
  blob(cx, cy, r, light, density, tone = 0) {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx, dy = y - cy, d = (dx * dx + dy * dy) / (r * r);
        if (d >= 1) continue;
        // 왼쪽 위에서 빛이 오는 것처럼 살짝 입체감을 준다.
        const shade = light * (1 - 0.28 * ((dx + dy) / r));
        const a = density * Math.min(1, (1 - d) * 1.7);
        const i = y * this.w + x;
        if (a > 0.92 || BAYER[(y & 3) * 4 + (x & 3)] < a) {
          this.light[i] = this.light[i] * (1 - a) * 0.35 + shade * (0.65 + 0.35 * a);
          this.tone[i] = tone;
        }
      }
    }
  }

  /** 얇은 고리. 충격파에 쓴다. */
  ring(cx, cy, r, width, light, density, tone = 0) {
    const outer = r + width;
    const x0 = Math.max(0, Math.floor(cx - outer)), x1 = Math.min(this.w - 1, Math.ceil(cx + outer));
    const y0 = Math.max(0, Math.floor(cy - outer)), y1 = Math.min(this.h - 1, Math.ceil(cy + outer));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.abs(Math.hypot(x - cx, y - cy) - r);
        if (d < width && BAYER[(y & 3) * 4 + (x & 3)] < density * (1 - d / width)) this.set(x, y, light, tone);
      }
    }
  }

  /** 주변을 밝힌다. 땅과 탱크는 크게, 빈 하늘은 아주 조금만 밝아진다. */
  glow(cx, cy, r, power, tone = 1) {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = 1 - Math.hypot(x - cx, y - cy) / r;
        if (k <= 0) continue;
        const i = y * this.w + x;
        if (this.tone[i] === TONE.OUTLINE) continue;
        const base = this.light[i], add = power * k * k;
        if (base > 0) {
          this.light[i] = Math.min(1, base + add * (0.25 + base));
          // 색이 바뀌는 경계도 점으로 흩어 놓아야 원 자국이 보이지 않는다.
          if (add > 0.04 + BAYER[(y & 3) * 4 + (x & 3)] * 0.5) this.tone[i] = tone;
        } else {
          this.light[i] = add * 0.24;
          this.tone[i] = tone;
        }
      }
    }
  }

  line(x0, y0, x1, y1, light, tone = 0) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) this.set(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), light, tone);
  }

  /** 밝기를 단색 단계로 바꿔 캔버스에 올린다. shift는 카메라가 움직여도 점 무늬가 땅에 붙어 있게 한다. */
  present(shiftX, shiftY) {
    const { w, h, light, tone, words } = this;
    for (let y = 0; y < h; y++) {
      const row = ((y + shiftY) & 3) * 4;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (tone[i] === 2) {
          words[i] = OUTLINE;
          continue;
        }
        const v = light[i];
        words[i] = v <= 0 ? 0 : RAMPS[tone[i]][Math.min(LEVELS - 1, (v * (LEVELS - 1) + BAYER[row + ((x + shiftX) & 3)]) | 0)];
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
  }
}

/** 3x5 점 글자. 피해 숫자에 쓴다. */
const GLYPHS = {
  '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [7, 1, 7, 4, 7], '3': [7, 1, 3, 1, 7], '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 7, 1, 7], '6': [7, 4, 7, 5, 7], '7': [7, 1, 2, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 7],
  '-': [0, 0, 7, 0, 0], '+': [0, 2, 7, 2, 0],
};

export function digits(px, text, cx, y, light, tone, size = 2) {
  const step = 4 * size;
  let x = Math.round(cx - (text.length * step - size) / 2);
  y = Math.round(y);
  for (const pass of [1, 0]) {
    let at = x;
    for (const ch of text) {
      const rows = GLYPHS[ch];
      for (let r = 0; rows && r < 5; r++) {
        for (let c = 0; c < 3; c++) {
          if (!(rows[r] & (4 >> c))) continue;
          if (pass) px.rect(at + c * size - 1, y + r * size - 1, size + 2, size + 2, 1, TONE.OUTLINE);
          else px.rect(at + c * size, y + r * size, size, size, light, tone);
        }
      }
      at += step;
    }
  }
}

/** 어디서 불러도 같은 값이 나오는 난수. 땅의 돌과 풀 자리를 모두 같게 만든다. */
export function hash(x, y, seed = 0) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
