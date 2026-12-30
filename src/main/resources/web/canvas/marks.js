/** 위에서 내려다본 작은 사람과 길에 놓인 금. 점 하나가 화면의 한 픽셀이다. */

export const CHASSIS = [
  { name: 'Reader', note: '가장 빠름', hp: 100, speed: 100, force: 100, reach: 100 },
  { name: 'Builder', note: '튼튼하지만 느림', hp: 130, speed: 75, force: 100, reach: 100 },
  { name: 'Writer', note: '세게 때리지만 약함', hp: 90, speed: 86, force: 120, reach: 100 },
  { name: 'Loader', note: '수류탄을 멀리 던짐', hp: 100, speed: 86, force: 100, reach: 140 },
];

const TURNS = 48, STEPS = 4, HALF = 15;
const round = (u, v, cu, cv, ru, rv) => ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 <= 1;
const box = (u, v, u0, u1, v0, v1) => u >= u0 && u <= u1 && v >= v0 && v <= v1;
/** 무기마다 총의 [끝, 굵기]. 수류탄은 총 대신 쥔 손만 보인다. */
const GUNS = [[10, 1], [13, 0.7], [0, 0], [8, 1.4]];
const WIDTH = [6.8, 8.2, 6.8, 7.2];

/** u는 바라보는 쪽, v는 그 오른쪽. 위에 있는 것부터 찾아 밝기를 돌려준다. 0이면 빈 점이다. */
function shade(u, v, body, gun, step) {
  const [end, thick] = GUNS[gun], swing = [0, 2.6, 0, -2.6][step];
  if (round(u, v, 0, 0, 3.3, 3.3)) return body === 1 && Math.abs(v) < 0.8 ? 3 : u < -1.2 ? 3 : 5;
  if (body === 2 && round(u, v, 2.6, 0, 2.2, 2.4)) return 4;
  if (round(u, v, 0, 0, 4.2, 4.2)) return 0;
  if (body === 3 && box(u, v, -6.4, -3.4, -3, 3)) return 2;
  if (end && box(u, v, 3, end, 2.4 - thick, 2.4 + thick)) return u > end - 2 ? 5 : 4;
  if (!end && round(u, v, 5.5, 4, 1.9, 1.9)) return 4;
  if (end && round(u, v, 5.6, 1.4, 1.3, 1.5)) return 5;
  if (box(u, v, 0, 5, 3.4, 5.4) || (end && box(u, v, 0, 5.4, -5 + u * 0.95, -3 + u * 0.95))) return 3;
  if (round(u, v, -0.8, 0, 3.7, WIDTH[body])) return 3;
  if (step && (round(u, v, swing, 2.8, 2.6, 1.5) || round(u, v, -swing, -2.8, 2.6, 1.5))) return 1;
  return 0;
}

const cache = new Map();

function dots(body, gun, turn, step) {
  const key = ((body * 4 + gun) * TURNS + turn) * STEPS + step;
  if (cache.has(key)) return cache.get(key);
  const layers = [null, [], [], [], [], []], a = (turn / TURNS) * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
  for (let y = -HALF; y <= HALF; y++) {
    for (let x = -HALF; x <= HALF; x++) {
      const tone = shade(x * cos + y * sin, y * cos - x * sin, body, gun, step);
      if (tone) layers[tone].push([x, y]);
    }
  }
  cache.set(key, layers);
  return layers;
}

/** x, y는 몸 가운데의 화면 좌표. 색 하나를 밝기만 달리해 쓴다. */
export function drawPerson(ctx, x, y, pose) {
  const turn = ((Math.round((pose.angle / 360) * TURNS) % TURNS) + TURNS) % TURNS;
  const step = pose.moving ? Math.floor(pose.walk / 5) % STEPS : 0, left = Math.round(x), top = Math.round(y), base = ctx.globalAlpha;
  ctx.fillStyle = pose.color;
  dots(pose.chassis, pose.weapon, turn, step).forEach((layer, tone) => {
    if (!layer) return;
    ctx.globalAlpha = base * [0, 0.34, 0.42, 0.56, 0.78, 1][tone];
    for (const [dx, dy] of layer) ctx.fillRect(left + dx, top + dy, 1, 1);
  });
  ctx.globalAlpha = base;
}

const LOOTS = [
  ['....ab.....', '.....bb....', '...abbb....', '...cbbbc...', '..cccccc...', '.abbbbbbb..', '.cbbbbbbcc.', '..ccccccc..', 'abbbbbbbbbc', 'bbbbbbbbbbc', '.ccccccccc.'],
  ['.........', '.e..e..e.', 'dde.dde.d', 'dd..dd..d', 'dd..dd..d', 'dd..dd..d', 'ddddddddd', '.........', '.........'],
  ['...............', '.....ee........', 'd...eeee.......', 'ddddddddddddeee', 'dddddddddd.....', 'd...d..........', '...dd..........', '...............', '...............'],
  ['...ee....', '..e.ddd..', '....d....', '..ddddd..', '.ddedded.', '.ddddddd.', '.ddedded.', '..ddddd..', '.........'],
];
const PAINT = { a: '#ecd08a', b: '#c79f45', c: '#8d7233', d: '#7f8b99', e: '#b9c2cc' };

/** 길에 놓인 것. 금만 색이 있고, 총알과 총과 수류탄은 회색이다. */
export function drawLoot(ctx, kind, x, y, glint) {
  const rows = LOOTS[kind], left = Math.round(x) - (rows[0].length >> 1), top = Math.round(y) - 5;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === '.') continue;
      ctx.fillStyle = PAINT[row[i]];
      ctx.fillRect(left + i, top + j, 1, 1);
    }
  });
  if (!glint) return;
  ctx.fillStyle = kind ? '#dfe1e5' : '#fff3cf';
  ctx.fillRect(left + 3, top + 5, 2, 1);
}

/** 들고 있는 금이 늘수록 회색에서 금색으로. */
export function tint(gold) {
  const t = Math.min(1, gold / 20), mix = (a, b) => Math.round(a + (b - a) * t);
  return `rgb(${mix(168, 255)},${mix(173, 196)},${mix(184, 64)})`;
}
