/** 글자 한두 개만 한 탱크. 점 하나가 화면의 한 픽셀이라 멀리서는 기호처럼 보인다. */

export const CHASSIS = [
  { name: 'Beetle', note: '가장 빠름', hp: 100, speed: 175, lift: 100, force: 100, drift: 100 },
  { name: 'Crawler', note: '튼튼하지만 느림', hp: 130, speed: 100, lift: 90, force: 100, drift: 100 },
  { name: 'Kettle', note: '세게 때리지만 약함', hp: 90, speed: 125, lift: 100, force: 120, drift: 100 },
  { name: 'Walker', note: '높이 뛰고 바람에 덜 밀림', hp: 100, speed: 135, lift: 140, force: 100, drift: 60 },
];

export const PIVOT = 5;
export const MUZZLE = 6;

const SHAPES = [
  ['....####.....', '..########...', '.##########..', '.############', '.############', '..#..#..#....', '.#..#..#..#..'],
  ['...######....', '...#....#....', '...######....', '.############', '#############', '#.##.##.##.##', '.###########.'],
  ['.##..........', '.##.#####....', '.##########..', '..##########.', '..##########.', '..##....##...', '..##....##...'],
  ['...########..', '...#....###..', '...#....###..', '...########..', '.....#...#...', '....#...#....', '...###.###...'],
];

/** x, y는 바닥 가운데의 화면 좌표. 포신은 옅은 선 하나다. */
export function drawTank(ctx, x, y, pose) {
  const rows = SHAPES[pose.chassis], w = rows[0].length, h = rows.length;
  const left = Math.round(x - w / 2), top = Math.round(y - h), bob = pose.moving && Math.floor(pose.walk / 3) % 2 ? 1 : 0;
  ctx.fillStyle = pose.color;
  for (let r = 0; r < h; r++) {
    // 다리 두 줄은 걸을 때 번갈아 움직인다.
    const shift = r >= h - 2 ? bob : 0;
    for (let c = 0; c < w; c++) {
      const from = pose.facing > 0 ? c : w - 1 - c;
      if (rows[r][from] === '#') ctx.fillRect(left + c + shift, top + r, 1, 1);
    }
  }
  const a = ((pose.dead ? -20 : pose.angle) * Math.PI) / 180, dx = Math.cos(a) * pose.facing, dy = -Math.sin(a), reach = MUZZLE * 2 - (pose.recoil || 0) * 4;
  ctx.strokeStyle = pose.color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x + dx * reach, y - 6 + dy * reach);
  ctx.stroke();
}
