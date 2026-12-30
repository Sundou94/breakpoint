import { CHASSIS, drawTank } from '../battle/tanks.js';
import { Pixels } from '../battle/pixels.js';
import { ITEMS } from '../game.js';
import { C, FONT } from './ui.js';

/** 방을 고르는 창(Attach to Session)과 탱크, 아이템을 고르는 창(Run/Debug Configurations). */

const SLOTS = 2;

export class Dialogs {
  constructor(ui, game, input) {
    Object.assign(this, { ui, game, input });
    this.rooms = [];
    this.room = 0;
    this.touched = false;
    this.editing = false;
    this.chosen = false;
    this.chassis = Math.floor(Math.random() * 4);
    this.items = [0, 1];
    this.stage = new Pixels(66, 50);
    this.refresh();
    setInterval(() => { if (!game.joined) this.refresh(); }, 1500);
    game.on('welcome', () => {
      if (this.chosen) return;
      this.chosen = true;
      this.editing = true;
      this.send('draft');
    });
    game.on('start', () => { this.editing = false; });
  }

  async refresh() {
    try {
      this.rooms = (await (await fetch('/rooms')).json()).rooms;
    } catch {
      this.rooms = [];
    }
    // 열린 방이 있으면 그 방을 먼저 골라 둔다. 직접 고른 다음에는 건드리지 않는다.
    if (!this.touched || (this.room && !this.rooms.some((r) => r.id === this.room))) this.room = this.rooms[0]?.id || 0;
  }

  get open() {
    return !this.game.joined || (this.editing && this.game.phase === 'LOBBY' && !this.game.shot);
  }

  send(verb) {
    this.game.send(`${verb} ${this.chassis} ${this.items.join(' ')}`);
  }

  apply() {
    this.send('loadout');
    this.editing = false;
  }

  start() {
    this.send('loadout');
    this.game.send('start');
  }

  toggleItem(i) {
    if (this.items.includes(i)) this.items = this.items.filter((n) => n !== i);
    else this.items = [...this.items, i].slice(-SLOTS);
    this.send('draft');
  }

  draw(w, h, now, join) {
    if (!this.game.joined) this.attach(w, h, now, join);
    else this.configure(w, h, now);
  }

  window(title, w, h, dw, dh) {
    const { ui } = this, x = Math.round((w - dw) / 2), y = Math.max(8, Math.round((h - dh) / 2.4));
    ui.hit(0, 0, w, h, { solid: true });
    ui.rect(0, 0, w, h, 'rgba(20,21,23,.55)');
    ui.shadow(x, y, dw, dh, 10);
    ui.text(title, x + (dw - ui.measure(title, FONT.bold)) / 2, y + 20, C.text, FONT.bold);
    ui.rect(x + 1, y + 39, dw - 2, 1, C.line);
    return { x, y };
  }

  // ---------------------------------------------------------------- 방

  attach(w, h, now, join) {
    const { ui, input } = this, dw = 540, list = this.rooms.slice(0, 5), dh = 208 + (list.length + 1) * 34;
    const { x, y } = this.window('Attach to Session', w, h, dw, dh);
    ui.text('Name:', x + 24, y + 70);
    ui.rect(x + 104, y + 55, dw - 128, 30, C.editor, 4);
    ui.frame(x + 104, y + 55, dw - 128, 30, input.is('name') ? C.accent : '#4e5157', 4, input.is('name') ? 2 : 1);
    if (input.is('name')) input.draw(ui, x + 114, y + 70, dw - 150, FONT.ui, now);
    ui.hit(x + 104, y + 55, dw - 128, 30, { cursor: 'text', onClick: () => input.element.focus() });

    ui.text('Sessions:', x + 24, y + 118);
    const top = y + 102, rows = [...list.map((r) => ({ ...r, name: `session-${r.id}` })), { id: 0, name: 'New session' }];
    ui.rect(x + 104, top, dw - 128, rows.length * 34 + 8, C.editor, 5);
    ui.frame(x + 104, top, dw - 128, rows.length * 34 + 8, C.edge, 5);
    rows.forEach((r, i) => {
      const ry = top + 4 + i * 34, on = this.room === r.id;
      if (on) ui.rect(x + 108, ry, dw - 136, 34, C.select, 4);
      else if (ui.over(x + 108, ry, dw - 136, 34)) ui.rect(x + 108, ry, dw - 136, 34, '#2b2d30', 4);
      ui.icon(r.id ? 'thread' : 'plus', x + 120, ry + 9, r.id ? C.green : C.blue);
      ui.text(r.name, x + 146, ry + 17, C.text, on ? FONT.bold : FONT.ui);
      const note = r.id ? `${r.owner} · ${r.people}명 · ${r.busy ? '진행 중, 구경만 가능' : '대기 중'}` : '새 방 만들기';
      ui.text(note, x + 244, ry + 17, on ? '#b4b8bf' : C.faint, FONT.small, dw - 280);
      ui.hit(x + 108, ry, dw - 136, 34, { cursor: 'pointer', onClick: () => { this.room = r.id; this.touched = true; input.element.focus(); } });
    });
    const label = this.room ? 'Attach' : 'Create', bw = ui.measure(label) + 36;
    ui.button(label, x + dw - 24 - bw, y + dh - 44, { primary: true, w: bw, onClick: join });
  }

  // ---------------------------------------------------------------- 탱크와 아이템

  configure(w, h, now) {
    const { ui, game } = this, dw = Math.min(780, w - 24), dh = 492, side = 176;
    const { x, y } = this.window('Run/Debug Configurations', w, h, dw, dh);
    ui.text('Application', x + 18, y + 60, C.faint, FONT.small);
    CHASSIS.forEach((c, i) => {
      const ry = y + 74 + i * 52, on = this.chassis === i;
      if (on) ui.rect(x + 10, ry, side - 20, 48, C.select, 5);
      else if (ui.over(x + 10, ry, side - 20, 48)) ui.rect(x + 10, ry, side - 20, 48, '#323438', 5);
      this.portrait(i, x + 10, ry - 6, 1, on, now);
      ui.text(c.name, x + 78, ry + 24, C.text, on ? FONT.bold : FONT.ui);
      ui.hit(x + 10, ry, side - 20, 48, { cursor: 'pointer', onClick: () => { this.chassis = i; this.send('draft'); } });
    });
    ui.rect(x + side, y + 40, 1, dh - 40, C.line);

    const left = x + side + 24, right = x + dw - 24, tank = CHASSIS[this.chassis];
    ui.rect(left, y + 60, 216, 150, C.editor, 6);
    ui.clip(left, y + 60, 216, 150, () => this.portrait(this.chassis, left + 9, y + 60, 3, true, now));
    const form = left + 240;
    ui.text(tank.name, form, y + 72, C.text, FONT.title);
    ui.text(tank.note, form, y + 94, C.soft, FONT.small);
    [['체력', tank.hp, 130], ['연료', tank.fuel, 160], ['화력', tank.force, 120], ['바람 영향', tank.drift, 100]].forEach(([name, value, max], i) => {
      const ry = y + 122 + i * 23, bar = right - form - 116;
      ui.text(name, form, ry, C.soft);
      ui.rect(form + 72, ry - 3, bar, 6, C.editor, 3);
      ui.rect(form + 72, ry - 3, (bar * value) / max, 6, C.accent, 3);
      ui.text(value, right - ui.measure(value), ry);
    });

    ui.text('Before launch', left, y + 238, C.text, FONT.bold);
    ui.text(`아이템 ${this.items.length}/${SLOTS}개, 한 판에 한 번씩`, left + 100, y + 238, C.faint, FONT.small);
    const cw = (right - left - 10) / 2;
    ITEMS.forEach((item, i) => {
      const cx = left + (i % 2) * (cw + 10), cy = y + 256 + Math.floor(i / 2) * 54, on = this.items.includes(i);
      ui.rect(cx, cy, cw, 48, on ? '#2e3a52' : ui.over(cx, cy, cw, 48) ? '#323438' : C.editor, 5);
      ui.frame(cx, cy, cw, 48, on ? C.accent : C.edge, 5);
      ui.rect(cx + 12, cy + 16, 16, 16, on ? C.accent : C.panel, 3);
      if (on) ui.icon('check', cx + 12, cy + 16, '#ffffff');
      else ui.frame(cx + 12, cy + 16, 16, 16, '#6f737a', 3);
      ui.icon(item.icon, cx + 38, cy + 16, on ? C.orange : C.soft);
      ui.text(item.name, cx + 64, cy + 16, C.text, FONT.ui, cw - 70);
      ui.text(item.note, cx + 64, cy + 34, on ? '#b4b8bf' : C.faint, FONT.small, cw - 70);
      ui.hit(cx, cy, cw, 48, { cursor: 'pointer', onClick: () => this.toggleItem(i) });
    });

    const people = game.players.filter((p) => p.online), ready = people.filter((p) => p.ready && p.id !== game.me).length;
    ui.text(`session-${game.room}: 나 말고 ${people.length - 1}명, 준비 ${ready}명`, left, y + dh - 29, C.faint, FONT.small);
    ui.button('Run', right - 76, y + dh - 43, { primary: true, w: 76, tip: '준비하고 판 시작', onClick: () => this.start() });
    ui.button('Apply', right - 162, y + dh - 43, { w: 76, tip: '준비만 하고 기다리기 (Enter)', onClick: () => this.apply() });
  }

  portrait(chassis, x, y, scale, live, now) {
    const { ui, stage } = this;
    stage.clear();
    drawTank(stage, { x: 32, y: 42 }, {
      chassis, facing: 1, tilt: 0, angle: live ? 42 + Math.sin(now * 0.002) * 14 : 38, walk: live ? now * 0.012 : 0, moving: live, time: now, active: live,
    });
    if (scale > 1) for (let i = 0; i < 66; i++) stage.set(i, 42, 0.42, 0);
    stage.present(0, 0);
    ui.ctx.imageSmoothingEnabled = false;
    ui.ctx.drawImage(stage.canvas, x, y, 66 * scale, 50 * scale);
    ui.ctx.imageSmoothingEnabled = true;
  }
}
