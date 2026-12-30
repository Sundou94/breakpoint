import { CHASSIS, drawTank } from '../canvas/marks.js';
import { ITEMS } from '../client.js';
import { C, FONT } from './ui.js';

/** 이름, 탱크, 아이템을 고르는 창(Run/Debug Configurations). 열어 둔 동안은 자리를 비운 것이 된다. */

const SLOTS = 2;
const number = (text, most) => Math.max(0, Math.min(most, Number(text) || 0));

export class Dialogs {
  constructor(ui, game, input) {
    Object.assign(this, { ui, game, input });
    this.open = false;
    const saved = localStorage.getItem('breakpoint.setup')?.split(',');
    this.chassis = saved ? number(saved[0], CHASSIS.length - 1) : Math.floor(Math.random() * CHASSIS.length);
    this.items = saved ? [...new Set(saved.slice(1, 1 + SLOTS).map((n) => number(n, ITEMS.length - 1)))] : [6, 1];
  }

  /** 서버가 읽는 모양 그대로. */
  get setup() {
    return [this.chassis, ...this.items].join(',');
  }

  edit() {
    this.open = true;
    this.before = [this.chassis, this.items];
    this.input.open('name', this.game.mine?.name || '', 12, () => this.apply());
  }

  close() {
    if (!this.open) return;
    [this.chassis, this.items] = this.before;
    this.leave();
  }

  leave() {
    this.open = false;
    this.input.close();
  }

  apply() {
    const { game } = this, name = this.input.element.value.trim() || game.mine?.name || '';
    localStorage.setItem('breakpoint.setup', this.setup);
    if (name !== game.mine?.name) localStorage.setItem('breakpoint.name', name);
    Object.assign(game, { name, setup: this.setup });
    game.send(`setup ${this.setup} ${name}`);
    this.leave();
  }

  toggleItem(i) {
    if (this.items.includes(i)) this.items = this.items.filter((n) => n !== i);
    else this.items = [...this.items, i].slice(-SLOTS);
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

  draw(w, h, now) {
    const { ui, input } = this, dw = Math.min(780, w - 24), dh = 540, side = 176;
    const { x, y } = this.window('Run/Debug Configurations', w, h, dw, dh);
    ui.text('Application', x + 18, y + 60, C.faint, FONT.small);
    CHASSIS.forEach((c, i) => {
      const ry = y + 74 + i * 52, on = this.chassis === i;
      if (on) ui.rect(x + 10, ry, side - 20, 48, C.select, 5);
      else if (ui.over(x + 10, ry, side - 20, 48)) ui.rect(x + 10, ry, side - 20, 48, '#323438', 5);
      drawTank(ui.ctx, x + 34, ry + 30, { chassis: i, facing: 1, angle: 42, walk: 0, moving: false, color: on ? '#e3e5ea' : C.soft });
      ui.text(c.name, x + 58, ry + 24, C.text, on ? FONT.bold : FONT.ui);
      ui.hit(x + 10, ry, side - 20, 48, { cursor: 'pointer', onClick: () => { this.chassis = i; } });
    });
    ui.rect(x + side, y + 40, 1, dh - 40, C.line);

    const left = x + side + 24, right = x + dw - 24, tank = CHASSIS[this.chassis], form = left;
    ui.text('Name:', form, y + 69, C.soft);
    ui.rect(form + 72, y + 54, 260, 30, C.editor, 4);
    ui.frame(form + 72, y + 54, 260, 30, C.accent, 4, 2);
    if (input.is('name')) input.draw(ui, form + 82, y + 69, 240, FONT.ui, now);
    ui.hit(form + 72, y + 54, 260, 30, { cursor: 'text', onClick: () => input.element.focus() });
    ui.text(tank.name, form, y + 108, C.text, FONT.title);
    ui.text(tank.note, form + 72, y + 108, C.soft, FONT.small);
    [['체력', tank.hp, 130], ['속도', tank.speed, 175], ['점프', tank.lift, 140], ['화력', tank.force, 120], ['바람 영향', tank.drift, 100]].forEach(([name, value, max], i) => {
      const ry = y + 134 + i * 20, bar = Math.min(260, right - form - 130);
      ui.text(name, form, ry, C.soft);
      ui.rect(form + 72, ry - 3, bar, 6, C.editor, 3);
      ui.rect(form + 72, ry - 3, (bar * value) / max, 6, '#6f737a', 3);
      ui.text(value, form + bar + 88, ry);
    });

    ui.text('Before launch', left, y + 246, C.text, FONT.bold);
    ui.text(`아이템 ${this.items.length}/${SLOTS}개, 다시 시작할 때마다 한 번씩`, left + 100, y + 246, C.faint, FONT.small);
    const cw = (right - left - 10) / 2;
    ITEMS.forEach((item, i) => {
      const cx = left + (i % 2) * (cw + 10), cy = y + 262 + Math.floor(i / 2) * 54, on = this.items.includes(i);
      ui.rect(cx, cy, cw, 48, on ? '#2e3a52' : ui.over(cx, cy, cw, 48) ? '#323438' : C.editor, 5);
      ui.frame(cx, cy, cw, 48, on ? C.accent : C.edge, 5);
      ui.rect(cx + 12, cy + 16, 16, 16, on ? C.accent : C.panel, 3);
      if (on) ui.icon('check', cx + 12, cy + 16, '#ffffff');
      else ui.frame(cx + 12, cy + 16, 16, 16, '#6f737a', 3);
      ui.icon(item.icon, cx + 38, cy + 16, C.soft);
      ui.text(item.name, cx + 64, cy + 16, C.text, FONT.ui, cw - 70);
      ui.text(item.note, cx + 64, cy + 34, on ? '#b4b8bf' : C.faint, FONT.small, cw - 70);
      ui.hit(cx, cy, cw, 48, { cursor: 'pointer', onClick: () => this.toggleItem(i) });
    });

    ui.text('쏘거나 맞은 뒤라면 다음 시작부터 바뀜', left, y + dh - 27, C.faint, FONT.small);
    ui.button('OK', right - 76, y + dh - 41, { primary: true, w: 76, onClick: () => this.apply() });
    ui.button('Cancel', right - 162, y + dh - 41, { w: 76, onClick: () => this.close() });
  }
}
