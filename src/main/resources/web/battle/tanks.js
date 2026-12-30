import { flat, TONE } from './pixels.js';

/**
 * 탱크는 그림 파일이 아니라 도형 몇 개로 그린다.
 * 매 프레임 기울기에 맞춰 다시 계산하므로 비탈에서도 점이 뭉개지지 않는다.
 * 좌표: 바닥 가운데가 (0,0), 위가 음수, 오른쪽을 본다.
 */

export const CHASSIS = [
  { name: 'Beetle', note: '멀리 움직임', hp: 100, fuel: 160, force: 100, drift: 100 },
  { name: 'Crawler', note: '튼튼하지만 느림', hp: 130, fuel: 80, force: 100, drift: 100 },
  { name: 'Kettle', note: '세게 때리지만 약함', hp: 90, fuel: 100, force: 120, drift: 100 },
  { name: 'Walker', note: '바람에 덜 밀림', hp: 100, fuel: 110, force: 100, drift: 60 },
];

export const PIVOT = 11;
export const MUZZLE = 15;

const circle = (x, y, r, l, o) => ({ k: 0, x, y, r, l, ...o });
const box = (x0, y0, x1, y1, r, l, o) => ({ k: 1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, r, l, ...o });
const bar = (x0, y0, x1, y1, r, l, o) => ({ k: 2, x0, y0, x1, y1, r, l, ...o });

function beetle(a) {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const near = i % 2 === 0, slot = (i >> 1) - 1;
    const step = a.walk * 0.55 + slot * 2.1 + (near ? 0 : Math.PI);
    const lift = a.moving ? Math.max(0, Math.sin(step)) * 2.6 : 0, reach = a.moving ? Math.cos(step) * 2.2 : 0;
    const hip = slot * 5, foot = slot * 8.4 + reach, l = near ? 6 : 3;
    parts.push(bar(hip, -5, (hip + foot) / 2 + slot * 1.6, -7.2 - lift * 0.6, 0.7, l), bar((hip + foot) / 2 + slot * 1.6, -7.2 - lift * 0.6, foot, -0.6 - lift, 0.6, l));
  }
  const y = a.bob;
  parts.push(
    circle(10.5, -6.5 + y, 3.4, 5),
    circle(-1, -6.8 + y, 9.2, 6, { cut: -3.4 + y, squash: 0.86 }),
    box(-10, -4.6 + y, 8.4, -3 + y, 0.6, 4),
    bar(-1, -14 + y, -1.4, -5 + y, 0.25, 3),
    circle(-5.6, -9.2 + y, 1.5, 4), circle(3.4, -9.4 + y, 1.4, 4), circle(-3.6, -5.9 + y, 0.9, 4),
    bar(12, -9.4 + y, 14.6, -12.2 + y + a.sway, 0.35, 5),
    circle(11.9, -7.2 + y, 1.15, 11, { glow: 1, flat: 1 }),
  );
  return parts;
}

function crawler(a) {
  const parts = [box(-13, -6.4, 13, -0.2, 3, 4)];
  for (let i = -2; i <= 2; i++) parts.push(circle(i * 4.7, -3.2, 2, 6), circle(i * 4.7, -3.2, 0.7, 2, { flat: 1 }));
  for (let i = 0; i < 9; i++) {
    const s = (((i * 3 - a.walk) % 27) + 27) % 27 - 13.5;
    if (Math.abs(s) < 11.5) parts.push(box(s - 0.5, -1.1, s + 0.5, 0, 0, 7, { flat: 1 }), box(-s - 0.5, -6.5, -s + 0.5, -5.7, 0, 8, { flat: 1 }));
  }
  const y = a.bob * 0.6;
  parts.push(
    box(-11.5, -9.2 + y, 11.5, -6 + y, 1.4, 6),
    box(-8.5, -18 + y, 6.5, -9 + y, 1.4, 7),
    box(-6.9, -16.4 + y, 4.9, -10.6 + y, 0.5, 2, { flat: 1 }),
    box(-5.8, -15.4 + y, -2.2, -14.6 + y, 0, 10, { flat: 1, glow: 1 }),
    box(-4.6, -13.4 + y, 2.4, -12.6 + y, 0, 7, { flat: 1, glow: 1 }),
    box(-4.6, -11.6 + y, a.blink ? 1.4 : -0.4, -10.8 + y, 0, 9, { flat: 1, glow: 1 }),
  );
  return parts;
}

function kettle(a) {
  const parts = [], y = a.bob;
  for (const wx of [-7.2, 7.2]) {
    parts.push(circle(wx, -4, 4.2, 4), circle(wx, -4, 3, 2, { flat: 1 }));
    for (let k = 0; k < 3; k++) {
      const t = a.walk * 0.24 + (k * Math.PI) / 3;
      parts.push(bar(wx - Math.cos(t) * 3, -4 - Math.sin(t) * 3, wx + Math.cos(t) * 3, -4 + Math.sin(t) * 3, 0.35, 7, { flat: 1 }));
    }
    parts.push(circle(wx, -4, 1, 9, { flat: 1 }));
  }
  parts.push(
    box(-10, -19 + y, -6.4, -10 + y, 0.6, 5), box(-10.9, -20.4 + y, -5.5, -18.4 + y, 0.6, 7),
    circle(0, -9.6 + y, 7.8, 7),
    bar(-6.6, -6 + y, 6.6, -6 + y, 0.5, 4, { flat: 1 }),
    circle(-3.8, -6 + y, 0.5, 9, { flat: 1 }), circle(0, -6 + y, 0.5, 9, { flat: 1 }), circle(3.8, -6 + y, 0.5, 9, { flat: 1 }),
    circle(3.2, -10.4 + y, 2.5, 3, { flat: 1 }), circle(3.2, -10.4 + y, 1.6, a.blink ? 11 : 9, { flat: 1, glow: 1 }),
  );
  return parts;
}

function walker(a) {
  const parts = [], y = a.bob * 1.4;
  for (const side of [1, -1]) {
    const t = a.walk * 0.32 + (side > 0 ? 0 : Math.PI);
    const lift = a.moving ? Math.max(0, Math.sin(t)) * 3 : 0, reach = a.moving ? Math.cos(t) * 3.4 : 0;
    const hip = side * 3.6, foot = side * 5.2 + reach, l = side > 0 ? 6 : 3;
    parts.push(bar(hip, -8 + y, hip - 2.4 + reach * 0.4, -4.6 - lift * 0.5, 1.2, l), bar(hip - 2.4 + reach * 0.4, -4.6 - lift * 0.5, foot, -1.4 - lift, 0.9, l), box(foot - 2.4, -1.7 - lift, foot + 3, -0.1 - lift, 0.5, l + 1));
  }
  parts.push(
    bar(-6, -17 + y, -8 + a.sway, -22 + y, 0.35, 5), circle(-8 + a.sway, -22.4 + y, 0.9, a.blink ? 11 : 6, { flat: 1, glow: 1 }),
    box(-8.6, -18 + y, 8.8, -7 + y, 2.4, 7),
    box(-8.6, -9.6 + y, 8.8, -8.4 + y, 0, 4, { flat: 1 }),
    box(-2.6, -16 + y, 8.2, -11.4 + y, 1.6, 2, { flat: 1 }),
    box(a.blink ? 3 : 2.4, -15 + y, a.blink ? 6.4 : 7, -12.4 + y, 0.9, 11, { flat: 1, glow: 1 }),
    circle(-6, -15 + y, 0.6, 4, { flat: 1 }), circle(-6, -12.4 + y, 0.6, 4, { flat: 1 }),
  );
  return parts;
}

const BUILD = [beetle, crawler, kettle, walker];

/** 도형 안쪽이면 밝기 단계, 바깥이면 -1. */
function sample(p, x, y) {
  if (p.k === 0) {
    if (p.cut !== undefined && y > p.cut) return -1;
    const dx = x - p.x, dy = (y - p.y) / (p.squash || 1);
    const d = Math.hypot(dx, dy) / p.r;
    if (d > 1) return -1;
    if (p.flat) return p.l;
    const facing = (-0.5 * dx - 0.86 * dy) / p.r;
    return p.l + Math.round(facing * 2.9 - (d > 0.86 && facing < 0 ? 0.6 : 0));
  }
  if (p.k === 1) {
    const qx = Math.abs(x - p.x) - p.hx + p.r, qy = Math.abs(y - p.y) - p.hy + p.r;
    if (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) > p.r) return -1;
    if (p.flat) return p.l;
    const v = (y - p.y) / p.hy;
    return p.l + (v < -0.62 ? 2 : v > 0.62 ? -2 : v < 0 ? 0 : -1) + (x < p.x - p.hx + 1.4 ? 1 : 0);
  }
  const dx = p.x1 - p.x0, dy = p.y1 - p.y0, t = Math.max(0, Math.min(1, ((x - p.x0) * dx + (y - p.y0) * dy) / (dx * dx + dy * dy || 1)));
  const ex = x - p.x0 - dx * t, ey = y - p.y0 - dy * t;
  if (Math.hypot(ex, ey) > p.r + 0.35) return -1;
  return p.flat ? p.l : p.l + (ey < -p.r * 0.35 ? 2 : ey > p.r * 0.45 ? -2 : 0);
}

const SIZE = 56, HALF = SIZE / 2, BASE = 42;
const levels = new Int8Array(SIZE * SIZE);
const glows = new Uint8Array(SIZE * SIZE);

/**
 * @param at   화면 픽셀 좌표(바닥 가운데)
 * @param pose { chassis, facing, tilt, angle, walk, moving, time, recoil, squash, active, dead, hurt }
 */
export function drawTank(px, at, pose) {
  const anim = {
    walk: pose.walk * pose.facing,
    moving: pose.moving,
    bob: pose.dead ? 1.5 : pose.moving ? Math.sin(pose.walk * 0.6) * 0.6 : Math.sin(pose.time * 0.004) * 0.35,
    sway: Math.sin(pose.time * 0.006) * 0.7,
    blink: pose.time % 3200 > 140,
  };
  const parts = BUILD[pose.chassis](anim);
  const elevation = ((pose.dead ? -18 : pose.angle) * Math.PI) / 180;
  // 포신은 화면 기준 각도라서 몸의 기울기를 되돌려 넣는다.
  const lean = pose.tilt * pose.facing, a = elevation + lean;
  const tip = MUZZLE - (pose.recoil || 0) * 6, root = -(pose.recoil || 0) * 3;
  const cx = Math.cos(a), sy = -Math.sin(a);
  parts.push(
    bar(cx * 2, -PIVOT + sy * 2, cx * tip, -PIVOT + sy * tip, 2.1, 1, { flat: 1 }),
    circle(0, -PIVOT, 4.2, 1, { flat: 1 }),
    bar(cx * (2 + root), -PIVOT + sy * (2 + root), cx * (tip - 1), -PIVOT + sy * (tip - 1), 0.95, 7),
    bar(cx * (tip - 2.5), -PIVOT + sy * (tip - 2.5), cx * tip, -PIVOT + sy * tip, 1.45, 8),
    circle(0, -PIVOT, 3.1, 7), circle(0, -PIVOT, 1.1, 3, { flat: 1 }),
  );
  const cos = Math.cos(pose.tilt), sin = Math.sin(pose.tilt), sq = 1 - (pose.squash || 0) * 0.35;
  levels.fill(-1);
  glows.fill(0);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const wx = i - HALF + 0.5, wy = j - BASE + 0.5;
      const lx = (wx * cos + wy * sin) * pose.facing * Math.sqrt(sq), ly = (-wx * sin + wy * cos) / sq;
      if (ly > 0.6 || ly < -30) continue;
      for (let n = parts.length - 1; n >= 0; n--) {
        const l = sample(parts[n], lx, ly);
        if (l < 0) continue;
        levels[j * SIZE + i] = Math.max(1, Math.min(11, l));
        glows[j * SIZE + i] = parts[n].glow || 0;
        break;
      }
    }
  }
  const x0 = Math.round(at.x) - HALF, y0 = Math.round(at.y) - BASE;
  for (let j = 1; j < SIZE - 1; j++) {
    for (let i = 1; i < SIZE - 1; i++) {
      const n = j * SIZE + i;
      let l = levels[n];
      if (l < 0) {
        if (levels[n - 1] > 0 || levels[n + 1] > 0 || levels[n - SIZE] > 0 || levels[n + SIZE] > 0) px.set(x0 + i, y0 + j, 1, TONE.OUTLINE);
        continue;
      }
      let tone = TONE.GRAY;
      if (pose.dead) l = glows[n] ? 2 : Math.max(1, Math.round(l * 0.45));
      else if (glows[n] && pose.active) {
        tone = TONE.WARM;
        l = Math.min(9, l);
      }
      if (pose.hurt > 0) l = 11;
      px.set(x0 + i, y0 + j, flat(l), tone);
    }
  }
}
