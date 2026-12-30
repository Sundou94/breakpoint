import { CELL_H, CELL_W, INSET } from './document.js';

/** 날씨. 지나가는 사람 눈에 띄지 않게 공백 표시 점보다 조금 옅은 색으로만 그린다. */

const FAINT = '#3b3f45', SOFT = '#4b5059';
const rand = (a, b) => a + Math.random() * (b - a);
const near = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export class WeatherFx {
  constructor() {
    this.level = { RAIN: 0, SNOW: 0, FOG: 0, GALE: 0, TYPHOON: 0 };
    this.drops = Array.from({ length: 70 }, () => ({ x: rand(0, 530), y: rand(-20, 396), z: rand(0.7, 1.2), p: rand(0, 6) }));
    this.snow = new Map();
    this.eye = { x: 260, y: 40 };
    this.clock = 0;
  }

  clear() {
    this.snow.clear();
  }

  step(game, world) {
    this.clock++;
    for (const name of Object.keys(this.level)) this.level[name] = near(this.level[name], name === game.weather ? 1 : 0, 0.012);
    this.eye.x += (game.eye.x - this.eye.x) * 0.02;
    this.eye.y += (game.eye.y - this.eye.y) * 0.02;
    const { RAIN, SNOW, GALE, TYPHOON } = this.level, wet = Math.max(RAIN, TYPHOON);
    for (const d of this.drops) {
      if (wet > 0) {
        d.x += game.wind * 0.16 * d.z;
        d.y += 3.4 * d.z;
      } else if (SNOW > 0) {
        d.x += game.wind * 0.05 * d.z + Math.sin(this.clock * 0.02 + d.p) * 0.12;
        d.y += 0.34 * d.z;
      } else if (GALE > 0) d.x += game.wind * 0.3 * d.z;
      if (world.isSolid(d.x, d.y) && d.y > world.top(d.x) - 1) {
        if (SNOW > 0.4) this.settle(d.x, d.y);
        d.y = -rand(2, 40);
        d.x = rand(0, world.w);
      }
      if (d.x < -6) d.x += world.w + 12;
      if (d.x > world.w + 6) d.x -= world.w + 12;
      if (d.y > world.h) d.y = -rand(2, 30);
    }
    if (SNOW < 0.2 && this.snow.size && this.clock % 9 === 0) this.snow.delete(this.snow.keys().next().value);
  }

  settle(x, y) {
    const key = `${Math.floor(y / CELL_H)}:${Math.floor(x / CELL_W)}`;
    if (this.snow.size < 160) this.snow.set(key, 1);
  }

  /** 태풍의 눈 둘레 글자가 1~3픽셀 돌아가며 흔들리고, 강풍에는 옆으로 1픽셀 떤다. */
  bend(game) {
    const { TYPHOON, GALE } = this.level;
    if (TYPHOON < 0.05 && GALE < 0.05) return null;
    return (x, y) => {
      if (TYPHOON > 0.05) {
        const d = Math.hypot(x - this.eye.x, y - this.eye.y);
        if (d < 80) {
          const k = (1 - d / 80) * 5 * TYPHOON, a = this.clock * 0.035 + d * 0.06;
          return [Math.cos(a) * k, Math.sin(a) * k];
        }
      }
      const sway = Math.sin(this.clock * 0.05 + x * 0.05 + y * 0.4);
      return sway > 0.86 ? [Math.sign(game.wind) * Math.max(GALE, TYPHOON), 0] : null;
    };
  }

  draw(ctx, game, world, toX, toY) {
    const { RAIN, SNOW, GALE, TYPHOON, FOG } = this.level, wet = Math.max(RAIN * 0.8, TYPHOON);
    if (wet > 0) {
      ctx.strokeStyle = FAINT;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const d of this.drops.slice(0, 70 * wet)) {
        ctx.moveTo(toX(d.x), toY(d.y));
        ctx.lineTo(toX(d.x) - game.wind * 0.45, toY(d.y) - 8);
      }
      ctx.stroke();
    }
    if (SNOW > 0) {
      ctx.fillStyle = SOFT;
      for (const d of this.drops.slice(0, 60 * SNOW)) ctx.fillRect(Math.round(toX(d.x)), Math.round(toY(d.y)), 2, 2);
    }
    ctx.fillStyle = '#6f737a';
    for (const key of this.snow.keys()) {
      const [row, col] = key.split(':').map(Number);
      if (world.rows[row][col] === ' ') this.snow.delete(key);
      else ctx.fillRect(toX(col * CELL_W), toY(row * CELL_H + INSET) - 1, CELL_W * 2, 1);
    }
    if (GALE > 0) {
      ctx.fillStyle = FAINT;
      for (const d of this.drops.slice(0, 26 * GALE)) if (!world.isSolid(d.x, d.y)) ctx.fillRect(toX(d.x), Math.round(toY(d.y)), 9, 1);
    }
    if (TYPHOON > 0) {
      ctx.fillStyle = SOFT;
      for (let i = 0; i < 26; i++) {
        const r = 8 + ((i * 37) % 62), a = -this.clock * (0.7 / r + 0.012) + i * 2.4;
        ctx.globalAlpha = TYPHOON * (1 - r / 86);
        ctx.fillRect(Math.round(toX(this.eye.x + Math.cos(a) * r)), Math.round(toY(this.eye.y + Math.sin(a) * r * 0.8)), 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    if (FOG > 0) this.fog(ctx, world, toX, toY, FOG);
  }

  /** 안개 낀 줄은 쓰지 않는 코드처럼 흐려진다. */
  fog(ctx, world, toX, toY, level) {
    for (let i = 0; i < 6; i++) {
      const mid = ((i * 71 + this.clock * 0.05) % (world.h + 80)) - 40, wide = 26 + (i % 3) * 9, y = toY(mid - wide), h = wide * 4;
      const band = ctx.createLinearGradient(0, y, 0, y + h);
      band.addColorStop(0, 'rgba(30,31,34,0)');
      band.addColorStop(0.5, `rgba(30,31,34,${0.66 * level})`);
      band.addColorStop(1, 'rgba(30,31,34,0)');
      ctx.fillStyle = band;
      ctx.fillRect(toX(0), y, world.w * 2, h);
    }
  }
}
