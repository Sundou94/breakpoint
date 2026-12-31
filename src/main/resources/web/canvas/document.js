import { toLines, tokenize } from '../ide/code.js';

/** 소스 파일처럼 생긴 미로. 글자가 벽이다. 글자의 자리와 지워지는 식은 서버의 Document와 같다. */

export const CELL_W = 4, CELL_H = 11;
/** 보이는 범위를 재려고 둘레로 뻗는 선의 수. */
const RAYS = 540;
/** 편집기가 찾지 못한 이름에 쓰는 빨강. */
export const FAULT = '#f75464';

export class World {
  constructor(message) {
    this.branch = message.branch;
    this.file = message.file;
    this.firstLine = message.firstLine;
    /** 팀전의 A, B 구역. */
    this.sites = message.sites || [];
    this.rows = message.rows.map((row) => [...row]);
    this.cols = this.rows[0].length;
    this.w = this.cols * CELL_W;
    this.h = this.rows.length * CELL_H;
    this.colors = this.rows.map((row) => {
      const colors = [];
      for (const [text, color] of toLines(tokenize(message.file, row.join('')))[0]) for (let i = 0; i < text.length; i++) colors.push(color);
      return colors;
    });
    /** 팀전에서 끝내 터졌을 때 오류가 난 낱말들과, 지금까지 나타난 수. */
    this.faults = [];
    this.failed = 0;
    this.origin = this.rows.map((row) => row.join('').trimEnd());
    this.rows = message.now.map((row) => [...row]);
    /** 처음과 달라진 줄. 버전 관리의 변경 표시로 보인다. */
    this.changed = new Set();
    /** 글자가 지워지거나 채워질 때마다 는다. */
    this.version = 0;
    this.rows.forEach((row, j) => this.compare(j));
    /** 총알에 깎인 글자. "줄,칸"마다 1이나 2. */
    this.chips = new Map(message.chips.map(([row, col, level]) => [`${row},${col}`, level]));
  }

  /** 낱말 사이 한 칸도 막힌 것으로 친다. 서버의 Document.filled와 같다. */
  isSolid(x, y) {
    const row = this.rows[Math.floor(y / CELL_H)], col = Math.floor(x / CELL_W);
    if (!row || col < 0 || col >= this.cols || row[col] !== ' ') return true;
    return col > 0 && col < this.cols - 1 && row[col - 1] !== ' ' && row[col + 1] !== ' ';
  }

  /** 두 점 사이가 트여 있는가. */
  isOpen(x, y, toX, toY) {
    const parts = Math.ceil(Math.hypot(toX - x, toY - y) / 2);
    for (let i = 1; i < parts; i++) if (this.isSolid(x + ((toX - x) * i) / parts, y + ((toY - y) * i) / parts)) return false;
    return true;
  }

  /** 한 방향으로 벽을 만날 때까지의 거리. */
  reach(x, y, angle, most) {
    const dx = Math.cos(angle) * 1.5, dy = Math.sin(angle) * 1.5;
    let gone = 0;
    while (gone < most && !this.isSolid(x + dx, y + dy)) {
      x += dx;
      y += dy;
      gone += 1.5;
    }
    return Math.min(gone, most);
  }

  /** 벽을 만날 때까지의 거리. 칸의 경계만 짚어 가서 정확하고 빠르다. */
  cast(x, y, a) {
    const dx = Math.cos(a), dy = Math.sin(a), wayX = Math.sign(dx), wayY = Math.sign(dy);
    let col = Math.floor(x / CELL_W), row = Math.floor(y / CELL_H), gone = 0;
    let nextX = wayX ? ((col + (wayX > 0)) * CELL_W - x) / dx : Infinity, nextY = wayY ? ((row + (wayY > 0)) * CELL_H - y) / dy : Infinity;
    for (let i = 0; i < 400; i++) {
      if (nextX < nextY) {
        gone = nextX;
        nextX += CELL_W / Math.abs(dx);
        col += wayX;
      } else {
        gone = nextY;
        nextY += CELL_H / Math.abs(dy);
        row += wayY;
      }
      if (this.isSolid((col + 0.5) * CELL_W, (row + 0.5) * CELL_H)) break;
    }
    return gone;
  }

  /** 한 자리에서 보이는 범위의 둘레. 거리가 갑자기 달라지는 모서리는 더 잘게 짚는다. */
  outlook(x, y) {
    const points = [], at = (a) => ({ a, d: this.cast(x, y, a) });
    const add = (p, edge) => points.push({ x: x + Math.cos(p.a) * p.d, y: y + Math.sin(p.a) * p.d, edge });
    let last = at(0);
    add(last, false);
    for (let i = 1; i <= RAYS; i++) {
      const next = at((i / RAYS) * Math.PI * 2);
      if (Math.abs(next.d - last.d) > 5) {
        let from = last, to = next;
        for (let k = 0; k < 7; k++) {
          const mid = at((from.a + to.a) / 2);
          if (Math.abs(mid.d - from.d) < Math.abs(mid.d - to.d)) from = mid;
          else to = mid;
        }
        add(from, false);
        // 가까운 모서리와 먼 벽을 잇는 선이다.
        add(to, Math.abs(to.d - from.d) > 9);
      }
      add(next, false);
      last = next;
    }
    return points;
  }

  compare(j) {
    this.version++;
    if (this.rows[j].join('').trimEnd() === this.origin[j]) this.changed.delete(j);
    else this.changed.add(j);
  }

  /** 지워졌던 글자 하나가 다시 채워진다. */
  type(row, col, ch) {
    this.rows[row][col] = ch;
    this.chips.delete(`${row},${col}`);
    this.compare(row);
  }

  carve(cx, cy, r) {
    const gone = [];
    this.rows.forEach((row, j) => row.forEach((ch, i) => {
      const dx = i * CELL_W + 2 - cx, dy = j * CELL_H + 6 - cy;
      if (ch === ' ' || dx * dx + dy * dy > r * r) return;
      gone.push({ ch, color: this.colors[j][i], x: i * CELL_W + 2, y: j * CELL_H + 6 });
      row[i] = ' ';
      this.chips.delete(`${j},${i}`);
      this.changed.add(j);
    }));
    return gone;
  }

  /** 글자 하나가 깎인다. 3이면 떨어져 나간다. */
  chip(row, col, level) {
    const g = { ch: this.rows[row][col], color: this.colors[row][col], x: col * CELL_W + 2, y: row * CELL_H + 6, gone: level === 3 };
    if (!g.gone) this.chips.set(`${row},${col}`, level);
    else this.type(row, col, ' ');
    return g;
  }

  /** 깎인 글자. 제자리에 그대로 있고 이가 빠진 듯 조각만 없다. */
  drawChipped(ctx, ch, x, mid, cell, line, level, seed) {
    ctx.save();
    ctx.beginPath();
    const w = cell / 4, h = 3;
    for (let j = 0; j * h < line; j++) for (let i = 0; i < 4; i++) if ((i * 7 + j * 5 + i * j + seed) % 5 >= level) ctx.rect(x + i * w, mid - line / 2 + j * h, w, h);
    ctx.clip();
    ctx.fillText(ch, x, mid);
    ctx.restore();
  }

  /** 한 점에서 가까운 낱말부터 군데군데 오류가 난다. 낱말마다 언제(0부터 1) 나타날지 정해 둔다. */
  breakAt(x, y) {
    const words = [], far = Math.hypot(this.w, this.h) * 0.75;
    this.rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (!/\w/.test(row[i])) continue;
        const from = i;
        while (i < row.length && /\w/.test(row[i])) i++;
        const gap = Math.hypot((from + i) * 2 - x, j * CELL_H + 6 - y);
        // 터진 자리 둘레는 빽빽하게, 멀리는 셋에 하나쯤. 자리로 정하니 모두에게 같은 낱말이다.
        if (i - from < 2 || (from * 31 + j * 17) % 10 >= (gap < 110 ? 7 : 4)) continue;
        words.push({ row: j, from, to: i, due: Math.min(1, gap / far) });
      }
    });
    this.faults = words.sort((a, b) => a.due - b.due);
  }

  /** 때가 된 낱말의 글자를 빨갛게 바꾼다. 자리는 그대로다. 지금까지 난 오류의 수를 준다. */
  fail(part) {
    while (this.failed < this.faults.length && this.faults[this.failed].due <= part) {
      const { row, from, to } = this.faults[this.failed++];
      for (let i = from; i < to; i++) this.colors[row][i] = FAULT;
    }
    return this.failed;
  }

  /** 오류가 난 낱말 밑의 붉은 물결줄. */
  waves(ctx, toX, toY, cell, line, from, to) {
    ctx.strokeStyle = FAULT;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const f of this.faults.slice(0, this.failed)) {
      if (f.row < from || f.row > to) continue;
      const y = toY + (f.row + 1) * line - 3.5;
      for (let i = f.from; i < f.to; i++) {
        if (this.rows[f.row][i] === ' ') continue;
        const x = toX + i * cell;
        ctx.moveTo(x, y + 1);
        for (let k = 1; k <= cell / 2; k++) ctx.lineTo(x + k * 2, y + (k % 2 ? -1 : 1));
      }
    }
    ctx.stroke();
  }

  /** 그 줄에서 글자가 끝나는 칸. */
  end(row) {
    const line = this.rows[row];
    for (let i = this.cols - 1; line && i >= 0; i--) if (line[i] !== ' ') return i + 1;
    return 0;
  }

  /** 줄마다 색이 같은 글자끼리 묶어 그린다. x와 y가 정수라 글자는 늘 같은 모양이고, 지워질 때 말고는 움직이지 않는다. */
  draw(ctx, x, y, cell, line, from, to) {
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (let j = Math.max(0, from); j <= to && j < this.rows.length; j++) {
      const row = this.rows[j], colors = this.colors[j], mid = y + (j + 0.5) * line + 0.5;
      let i = 0;
      while (i < row.length) {
        if (row[i] === ' ') {
          i++;
          continue;
        }
        const start = i, level = this.chips.size && this.chips.get(`${j},${i}`);
        if (level) {
          ctx.fillStyle = colors[i];
          this.drawChipped(ctx, row[i], x + i * cell, mid, cell, line, level, i + j * 3);
          i++;
          continue;
        }
        let run = '';
        while (i < row.length && row[i] !== ' ' && colors[i] === colors[start] && !(this.chips.size && this.chips.has(`${j},${i}`))) run += row[i++];
        ctx.fillStyle = colors[start];
        ctx.fillText(run, x + start * cell, mid);
      }
    }
  }
}
