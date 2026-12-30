import { toLines, tokenize } from '../ide/code.js';

/** 소스 파일처럼 생긴 미로. 글자가 벽이다. 글자의 자리와 지워지는 식은 서버의 Document와 같다. */

export const CELL_W = 4, CELL_H = 11;

export class World {
  constructor(message) {
    this.branch = message.branch;
    this.file = message.file;
    this.firstLine = message.firstLine;
    this.marks = new Set(message.marks);
    this.rows = message.rows.map((row) => [...row]);
    this.cols = this.rows[0].length;
    this.w = this.cols * CELL_W;
    this.h = this.rows.length * CELL_H;
    this.colors = this.rows.map((row) => {
      const colors = [];
      for (const [text, color] of toLines(tokenize(message.file, row.join('')))[0]) for (let i = 0; i < text.length; i++) colors.push(color);
      return colors;
    });
    this.origin = this.rows.map((row) => row.join('').trimEnd());
    this.rows = message.now.map((row) => [...row]);
    /** 처음과 달라진 줄. 버전 관리의 변경 표시로 보인다. */
    this.changed = new Set();
    this.rows.forEach((row, j) => this.compare(j));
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

  compare(j) {
    if (this.rows[j].join('').trimEnd() === this.origin[j]) this.changed.delete(j);
    else this.changed.add(j);
  }

  /** 지워졌던 글자 하나가 다시 채워진다. */
  type(row, col, ch) {
    this.rows[row][col] = ch;
    this.compare(row);
  }

  carve(cx, cy, r) {
    const gone = [];
    this.rows.forEach((row, j) => row.forEach((ch, i) => {
      const dx = i * CELL_W + 2 - cx, dy = j * CELL_H + 6 - cy;
      if (ch === ' ' || dx * dx + dy * dy > r * r) return;
      gone.push({ ch, color: this.colors[j][i], x: i * CELL_W + 2, y: j * CELL_H + 6 });
      row[i] = ' ';
      this.changed.add(j);
    }));
    return gone;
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
        const start = i;
        let run = '';
        while (i < row.length && row[i] !== ' ' && colors[i] === colors[start]) run += row[i++];
        ctx.fillStyle = colors[start];
        ctx.fillText(run, x + start * cell, mid);
      }
    }
  }
}
