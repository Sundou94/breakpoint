import { C, FONT } from './ui.js';

/** 첫 화면. 최근 프로젝트 목록이 열린 방이고, 새 프로젝트가 방 만들기다. */

const SIDE = 216, ROW = 56, MAX_TITLE = 24;
const HUES = ['#4e6a8f', '#7a5c8e', '#5b7f5e', '#8f6a4e', '#4f7f86', '#8a5564'];

export class Welcome {
  constructor(ui, game, input, dialogs) {
    Object.assign(this, { ui, game, input, dialogs });
    this.making = false;
    this.picked = 0;
    this.title = '';
    this.scroll = 0;
    game.on('leave', () => { this.making = false; });
  }

  get name() {
    return this.game.name;
  }

  /** 쓰던 칸의 글을 거둬들인다. 다른 곳을 누르거나 방에 들어가기 전에 부른다. */
  take() {
    const { input, game } = this;
    if (input.is('nick')) {
      const name = input.element.value.trim();
      localStorage.setItem('breakpoint.name', name);
      game.configure(name, this.dialogs.setup);
    } else if (input.is('title')) this.title = input.element.value.trim();
    else return;
    input.close();
  }

  edit(owner, value, max, submit) {
    this.take();
    this.input.open(owner, value, max, submit);
  }

  start() {
    this.take();
    this.making = true;
    this.game.notice = '';
    this.title = this.title || `${this.name || 'my'}-project`;
    this.edit('title', this.title, MAX_TITLE, () => this.create());
  }

  cancel() {
    this.take();
    this.making = false;
  }

  create() {
    this.take();
    this.making = false;
    this.game.create(this.picked, this.title);
  }

  enter(id) {
    this.take();
    this.game.enter(id);
  }

  // ---------------------------------------------------------------- 그리기

  draw(w, h, now) {
    const { ui, game } = this, side = w > 760 ? SIDE : 0;
    ui.rect(0, 0, w, h, C.editor);
    ui.hit(0, 0, w, h, { onClick: () => this.take() });
    if (side) this.side(side, h);
    const left = side + 24, right = w - 24;
    this.header(left, right, now);
    ui.rect(side, 68, w - side, 1, C.edge);
    if (!game.online || game.busy) ui.text(game.busy ? 'Opening project…' : 'Connecting…', left + 8, 100, C.faint);
    else {
      // 방이 닫혔거나 방장이 게임을 끝냈으면 목록 위에 알린다.
      const top = game.notice && !this.making ? 112 : 78;
      if (top > 78) {
        ui.icon('warn', left + 8, 86, C.yellow);
        ui.text(game.notice, left + 32, 94, C.text);
      }
      this.list(left, top, right - left, h - top);
    }
    if (this.making) this.wizard(w, h, now);
  }

  side(w, h) {
    const { ui } = this;
    ui.rect(0, 0, w, h, C.panel);
    ui.rect(18, 20, 32, 32, '#4e6a8f', 7);
    ui.text('B', 29, 36, '#dfe1e5', FONT.title);
    ui.text('breakpoint', 62, 29, C.text, FONT.bold);
    ui.text('0.9.6', 62, 46, C.faint, FONT.small);
    ui.rect(10, 74, w - 20, 30, C.select, 5);
    ui.text('Projects', 22, 89);
    if (ui.over(10, 106, w - 20, 30)) ui.rect(10, 106, w - 20, 30, '#323438', 5);
    ui.text('Customize', 22, 121);
    ui.hit(10, 106, w - 20, 30, { cursor: 'pointer', tip: '직업과 아이템 미리 고르기', onClick: () => { this.take(); this.dialogs.edit(); } });
  }

  header(left, right, now) {
    const { ui, input } = this, on = input.is('nick'), w = Math.min(280, right - left - 130);
    ui.rect(left, 19, w, 30, C.editor, 5);
    ui.frame(left, 19, w, 30, on ? C.accent : '#4e5157', 5, on ? 2 : 1);
    ui.text('Name', left + 12, 34, C.faint, FONT.small);
    if (on) input.draw(ui, left + 54, 34, w - 66, FONT.ui, now);
    else ui.text(this.name || '여기에 이름 쓰기', left + 54, 34, this.name ? C.text : C.faint, FONT.ui, w - 66);
    ui.hit(left, 19, w, 30, { cursor: 'text', onClick: () => { if (!on) this.edit('nick', this.name, 12, () => this.take()); } });
    ui.button('New Project', right - 110, 20, { primary: true, w: 110, tip: '방 만들기', onClick: () => this.start() });
  }

  list(x, y, w, h) {
    const { ui, game } = this, { rooms, templates } = game, most = Math.max(0, rooms.length * ROW - h + 40);
    this.scroll = Math.max(0, Math.min(most, this.scroll));
    if (!rooms.length) {
      ui.text('열린 방이 없어요', x + 8, y + 34, C.text, FONT.title);
      ui.text('New Project로 방을 만들면 다른 사람 목록에 바로 나와요.', x + 8, y + 58, C.soft);
      return;
    }
    ui.hit(x, y, w, h, { onClick: () => this.take(), onWheel: (d) => { this.scroll += d; } });
    ui.clip(x, y, w, h, () => rooms.forEach((room, i) => {
      const top = y + 8 + i * ROW - this.scroll, map = templates[room.template];
      if (top > y + h || top + ROW < y) return;
      if (ui.over(x, top, w, ROW - 4)) ui.rect(x, top, w, ROW - 4, C.panel, 6);
      ui.rect(x + 12, top + 10, 32, 32, HUES[parseInt(room.id, 36) % HUES.length], 6);
      const letter = [...room.title][0].toUpperCase();
      ui.text(letter, x + 28 - ui.measure(letter, FONT.title) / 2, top + 26, '#dfe1e5', FONT.title);
      const info = `${map?.teams ? '팀전 · ' : ''}${room.people}명 · 라운드 ${room.round}`, room2 = w - 84 - ui.measure(info, FONT.small);
      ui.text(room.title, x + 58, top + 18, C.text, FONT.bold, room2);
      ui.text(`~/projects/${map?.title || ''}`, x + 58, top + 36, C.faint, FONT.small, room2);
      ui.text(info, x + w - 16 - ui.measure(info, FONT.small), top + 26, C.soft, FONT.small);
      ui.hit(x, Math.max(y, top), w, ROW - 4, { cursor: 'pointer', tip: `들어가기: ${map?.note || ''}`, onClick: () => this.enter(room.id), onWheel: (d) => { this.scroll += d; } });
    }));
  }

  /** 새 프로젝트 창. 왼쪽에서 지도를 고르고 오른쪽에 이름을 쓴다. */
  wizard(w, h, now) {
    const { ui, input, game, dialogs } = this, dw = Math.min(800, w - 24), dh = Math.min(520, h - 16), side = 210;
    const { x, y } = dialogs.window('New Project', w, h, dw, dh);
    let top = y + 40;
    game.templates.forEach((map, i) => {
      // 개인전 지도가 먼저 오고, 팀전 지도는 제목을 달아 아래에 둔다.
      if (!i || map.teams !== game.templates[i - 1].teams) {
        ui.text(map.teams ? '팀전' : '개인전', x + 18, top + 20, C.faint, FONT.small);
        top += 34;
      }
      const row = top, on = this.picked === i;
      top += 34;
      if (on || ui.over(x + 10, row, side - 20, 32)) ui.rect(x + 10, row, side - 20, 32, on ? C.select : '#323438', 5);
      ui.badge(map.file, x + 20, row + 8);
      ui.text(map.title, x + 46, row + 16, C.text, on ? FONT.bold : FONT.ui, side - 66);
      ui.hit(x + 10, row, side - 20, 32, { cursor: 'pointer', onClick: () => { this.picked = i; } });
    });
    ui.rect(x + side, y + 40, 1, dh - 40, C.line);
    const left = x + side + 24, wide = dw - side - 48, field = left + 76, map = game.templates[this.picked], on = input.is('title');
    ui.text('Name:', left, y + 69, C.soft);
    ui.rect(field, y + 54, wide - 76, 30, C.editor, 4);
    ui.frame(field, y + 54, wide - 76, 30, on ? C.accent : '#4e5157', 4, on ? 2 : 1);
    if (on) input.draw(ui, field + 10, y + 69, wide - 96, FONT.ui, now);
    else ui.text(this.title, field + 10, y + 69, C.text, FONT.ui, wide - 96);
    ui.hit(field, y + 54, wide - 76, 30, { cursor: 'text', onClick: () => { if (!on) this.edit('title', this.title, MAX_TITLE, () => this.create()); } });
    if (!map) return;
    ui.text('Location:', left, y + 105, C.soft);
    ui.text(`~/projects/${map.title}`, field, y + 105, C.text, FONT.ui, wide - 76);
    ui.text(map.note, field, y + 127, C.faint, FONT.small, wide - 76);
    const room = dh - 210, cw = Math.min(wide / 88, room / 48 / 1.375), ch = cw * 1.375 * 2 / 2;
    this.sketch(map.sketch, left, y + 148, Math.floor(cw * 88), Math.floor(ch * 48));
    ui.button('Create', x + dw - 100, y + dh - 41, { primary: true, w: 76, onClick: () => this.create() });
    ui.button('Cancel', x + dw - 186, y + dh - 41, { w: 76, onClick: () => this.cancel() });
  }

  /** 편집기 옆 미니맵처럼 줄인 지도. */
  sketch(rows, x, y, w, h) {
    const { ui } = this, cw = w / rows[0].length, ch = h / rows.length;
    ui.rect(x, y, w, h, C.editor, 4);
    rows.forEach((row, j) => {
      for (const run of row.matchAll(/#+/g)) ui.rect(x + run.index * cw, y + j * ch + ch * 0.2, run[0].length * cw, ch * 0.62, '#7a7e85');
    });
  }
}
