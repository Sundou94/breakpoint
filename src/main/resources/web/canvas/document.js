import { CODE, toLines, tokenize } from '../ide/code.js';

/** 소스 파일처럼 생긴 땅. 글자의 자리와 지워지는 식은 서버의 Document와 같다. */

export const CELL_W = 4, CELL_H = 11, INSET = 3;

export class World {
  constructor(message) {
    this.branch = message.branch;
    this.firstLine = message.firstLine;
    this.notes = message.notes;
    this.marks = new Set(message.marks);
    this.rows = message.rows.map((row) => [...row]);
    this.cols = this.rows[0].length;
    this.w = this.cols * CELL_W;
    this.h = this.rows.length * CELL_H;
    this.colors = this.rows.map((row) => {
      const colors = [];
      for (const [text, color] of toLines(tokenize('row.java', row.join('')))[0]) for (let i = 0; i < text.length; i++) colors.push(color);
      return colors;
    });
    this.origin = this.rows.map((row) => row.join('').trimEnd());
    this.rows = message.now.map((row) => [...row]);
    /** 처음과 달라진 줄. 버전 관리의 변경 표시로 보인다. */
    this.changed = new Set();
    this.rows.forEach((row, j) => this.compare(j));
  }

  isSolid(x, y) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || y % CELL_H < INSET) return false;
    return this.rows[Math.floor(y / CELL_H)][Math.floor(x / CELL_W)] !== ' ';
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
      const dx = i * CELL_W + 2 - cx, dy = j * CELL_H + 7 - cy;
      if (ch === ' ' || j === this.rows.length - 1 || dx * dx + dy * dy > r * r) return;
      gone.push({ ch, color: this.colors[j][i], x: i * CELL_W + 2, y: j * CELL_H + 7 });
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

  /** 하늘에서 보았을 때 처음 만나는 글자의 윗면. 눈이 쌓이고 비가 튀는 자리다. */
  top(x) {
    const col = Math.floor(x / CELL_W);
    for (let j = 0; j < this.rows.length; j++) if (this.rows[j][col] && this.rows[j][col] !== ' ') return j * CELL_H + INSET;
    return this.h + 60;
  }

  /** 줄마다 색이 같은 글자끼리 묶어 그린다. x와 y가 정수라 글자는 늘 같은 모양이고, 지워질 때 말고는 움직이지 않는다. */
  draw(ctx, x, y, cell, line, from, to) {
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    this.notes.forEach((note, j) => {
      if (j < from || j > to) return;
      ctx.fillStyle = /^\s+(\/?\*|\*)/.test(note) ? CODE.doc : CODE.comment;
      ctx.fillText(note, x, y + (j + 0.5) * line + 0.5);
    });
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
