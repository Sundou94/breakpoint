/** 위에서 본 날씨. 공백 표시 점보다 조금 옅은 색으로만 그린다. 글자는 절대 움직이지 않는다. */

const FAINT = '#3b3f45', SOFT = '#4b5059';
const rand = (a, b) => a + Math.random() * (b - a);
const near = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export class WeatherFx {
  constructor() {
    this.level = { RAIN: 0, SNOW: 0, FOG: 0, GALE: 0, TYPHOON: 0 };
    this.drops = Array.from({ length: 150 }, () => ({ x: rand(0, 704), y: rand(0, 528), z: rand(0.7, 1.2), p: rand(0, 6), age: rand(0, 30) }));
    this.eye = { x: 260, y: 200 };
    this.clock = 0;
  }

  step(game, world) {
    this.clock++;
    for (const name of Object.keys(this.level)) this.level[name] = near(this.level[name], name === game.weather ? 1 : 0, 0.012);
    this.eye.x += (game.eye.x - this.eye.x) * 0.02;
    this.eye.y += (game.eye.y - this.eye.y) * 0.02;
    const { RAIN, SNOW, GALE, TYPHOON } = this.level, wet = Math.max(RAIN, TYPHOON);
    for (const d of this.drops) {
      d.age++;
      if (wet > 0) {
        d.x += game.wind * 0.1 * d.z;
        d.y += 0.9 * d.z;
        if (d.age > 26) Object.assign(d, { x: rand(0, world.w), y: rand(0, world.h), age: 0 });
      } else if (SNOW > 0) {
        d.x += game.wind * 0.05 * d.z + Math.sin(this.clock * 0.02 + d.p) * 0.12;
        d.y += 0.14 * d.z;
      } else if (GALE > 0) d.x += game.wind * 0.3 * d.z;
      if (d.x < -6) d.x += world.w + 12;
      if (d.x > world.w + 6) d.x -= world.w + 12;
      if (d.y > world.h) d.y = 0;
    }
  }

  draw(ctx, game, world, toX, toY) {
    const { RAIN, SNOW, GALE, TYPHOON } = this.level, wet = Math.max(RAIN * 0.8, TYPHOON);
    if (wet > 0) {
      ctx.strokeStyle = FAINT;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const d of this.drops.slice(0, 150 * wet)) {
        if (world.isSolid(d.x, d.y)) continue;
        // 떨어지다가 바닥에 닿으면 작은 점으로 튄다.
        if (d.age < 20) {
          ctx.moveTo(toX(d.x), toY(d.y));
          ctx.lineTo(toX(d.x) - game.wind * 0.6, toY(d.y) - 7);
        } else ctx.rect(Math.round(toX(d.x)) - 1.5, Math.round(toY(d.y)) - 0.5, 3, 1);
      }
      ctx.stroke();
    }
    if (SNOW > 0) {
      ctx.fillStyle = SOFT;
      for (const d of this.drops.slice(0, 130 * SNOW)) if (!world.isSolid(d.x, d.y)) ctx.fillRect(Math.round(toX(d.x)), Math.round(toY(d.y)), 2, 2);
    }
    if (GALE > 0) {
      ctx.fillStyle = FAINT;
      for (const d of this.drops.slice(0, 50 * GALE)) if (!world.isSolid(d.x, d.y)) ctx.fillRect(toX(d.x), Math.round(toY(d.y)), 9, 1);
    }
    if (TYPHOON <= 0) return;
    ctx.fillStyle = SOFT;
    for (let i = 0; i < 26; i++) {
      const r = 8 + ((i * 37) % 72), a = -this.clock * (0.7 / r + 0.012) + i * 2.4;
      ctx.globalAlpha = TYPHOON * (1 - r / 96);
      ctx.fillRect(Math.round(toX(this.eye.x + Math.cos(a) * r)), Math.round(toY(this.eye.y + Math.sin(a) * r)), 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}
