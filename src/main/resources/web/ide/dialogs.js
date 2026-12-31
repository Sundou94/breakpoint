import { CHASSIS, drawPerson } from '../canvas/marks.js';
import { drawPortrait } from '../canvas/portraits.js';
import { ITEMS, TEAMS } from '../client.js';
import { C, FONT } from './ui.js';

/**
 * 직업, 팀, 아이템, 이름을 고르는 창(Run/Debug Configurations).
 * 방에 처음 들어가면 먼저 뜨고, 고르고 나야 자리에 선다. 게임 중에도 열 수 있으며 그동안은 자리를 비운 것이 된다.
 */

const SLOTS = 2;
const TEAM_ROW = 60;
const number = (text, most) => Math.max(0, Math.min(most, Number(text) || 0));

export class Dialogs {
  constructor(ui, game, input) {
    Object.assign(this, { ui, game, input });
    this.open = false;
    /** 방에 들어왔지만 아직 고르지 않았다. 숨겼다 돌아와도 이어서 고른다. */
    this.choosing = false;
    this.team = 0;
    this.name = '';
    const saved = localStorage.getItem('breakpoint.setup')?.split(',');
    this.chassis = saved ? number(saved[0], CHASSIS.length - 1) : 0;
    this.items = saved ? [...new Set(saved.slice(1, 1 + SLOTS).map((n) => number(n, ITEMS.length - 1)))] : [6, 1];
  }

  /** 서버가 읽는 모양 그대로. */
  get setup() {
    return [this.chassis, ...this.items].join(',');
  }

  edit() {
    this.open = true;
    this.before = [this.chassis, this.items];
    this.name = this.game.mine?.name || this.game.name || '';
    this.team = this.game.mine?.team || 0;
    this.input.close();
  }

  /** 방에 막 들어왔을 때. */
  choose() {
    this.choosing = true;
    this.edit();
  }

  /** 고른 것을 되돌리고 닫는다. */
  close() {
    if (!this.open) return;
    [this.chassis, this.items] = this.before;
    this.leave();
  }

  /** 처음 고르는 중에 그만두면 방에서 나간다. */
  cancel() {
    const quit = this.choosing;
    this.close();
    if (quit) this.game.leave();
  }

  leave() {
    this.open = false;
    this.input.close();
  }

  take() {
    if (this.input.is('name')) this.name = this.input.element.value.trim();
  }

  apply() {
    const { game } = this;
    this.take();
    const name = this.name || game.mine?.name || game.name || '';
    localStorage.setItem('breakpoint.setup', this.setup);
    if (name !== game.mine?.name) localStorage.setItem('breakpoint.name', name);
    if (game.room?.teams && (this.choosing || this.team !== game.mine?.team)) game.send(`team ${this.team}`);
    game.configure(name, this.setup);
    this.choosing = false;
    this.leave();
  }

  /** 라운드 사이에 직업만 바꾼다. 다음 라운드부터 그 직업이고, 이긴 횟수는 그대로다. */
  swap(chassis) {
    this.chassis = chassis;
    localStorage.setItem('breakpoint.setup', this.setup);
    this.game.configure(this.game.mine?.name || this.game.name, this.setup);
  }

  key(code) {
    if (/^(Digit|Numpad)[1-3]$/.test(code)) this.chassis = Number(code.slice(-1)) - 1;
    else if (code === 'ArrowRight' || code === 'ArrowLeft') this.chassis = (this.chassis + (code === 'ArrowRight' ? 1 : CHASSIS.length - 1)) % CHASSIS.length;
    else if (this.game.room?.teams && (code === 'ArrowUp' || code === 'ArrowDown')) this.pickTeam(3 - this.team);
    else if (code === 'Enter' || code === 'NumpadEnter') this.apply();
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
    const { ui } = this, teams = Boolean(this.game.room?.teams), dw = Math.min(740, w - 24), dh = teams ? 420 : 516;
    const { x, y } = this.window('Run/Debug Configurations', w, h, dw, dh), left = x + 24, wide = dw - 48;
    let top = y + 54;
    this.nameRow(left, top, now);
    if (teams) this.teamRow(left, top + 42, wide);
    this.cards(left, top + (teams ? 42 + TEAM_ROW + 12 : 44), wide, now);
    // 팀전에는 아이템이 없다.
    if (!teams) this.tasks(left, top + 258, wide);
    const right = left + wide, low = y + dh - 41;
    const note = this.choosing && this.game.gathering;
    ui.text(note || (this.choosing ? `${teams ? '팀은 위아래 화살표, 캐릭터는 ' : ''}1, 2, 3으로 고르고 Enter로 시작` : '쏘거나 맞은 뒤라면 다음에 설 때부터 바뀜'), left, low + 14, note ? C.soft : C.faint, FONT.small);
    ui.button(this.choosing ? 'Run' : 'OK', right - 76, low, { primary: true, w: 76, onClick: () => this.apply() });
    if (!this.choosing) ui.button('Cancel', right - 162, low, { w: 76, onClick: () => this.cancel() });
    else ui.button('방 선택 화면으로', right - 206, low, { w: 120, onClick: () => this.cancel() });
  }

  nameRow(x, y, now) {
    const { ui, input } = this, on = input.is('name');
    ui.text('Name:', x, y + 15, C.soft);
    ui.rect(x + 72, y, 260, 30, C.editor, 4);
    ui.frame(x + 72, y, 260, 30, on ? C.accent : '#4e5157', 4, on ? 2 : 1);
    if (on) input.draw(ui, x + 82, y + 15, 240, FONT.ui, now);
    else ui.text(this.name || '여기에 이름 쓰기', x + 82, y + 15, this.name ? C.text : C.faint, FONT.ui, 240);
    ui.hit(x + 72, y, 260, 30, { cursor: 'text', onClick: () => { if (!on) input.open('name', this.name, 12, () => this.apply()); } });
  }

  /** 그 팀에 있는 다른 사람들. */
  crew(team) {
    return this.game.players.filter((p) => p.team === team && p.id !== this.game.me);
  }

  /** 두 명 넘게 차이가 나게 되는 쪽으로는 들어갈 수 없다. 서버도 같은 식으로 센다. */
  full(team) {
    return this.crew(team).length > this.crew(3 - team).length + 1;
  }

  pickTeam(team) {
    if (!this.full(team)) this.team = team;
  }

  /** 두 팀을 나란히 놓고 누가 있는지 보여 준다. 처음에는 사람이 적은 쪽이 골라져 있다. */
  teamRow(x, y, w) {
    const { ui, game } = this, cw = (w - 10) / 2;
    this.team ||= game.mine?.team || 0;
    if (this.team && this.full(this.team) && !this.full(3 - this.team)) this.team = 3 - this.team;
    [1, 2].forEach((team, i) => {
      const cx = x + i * (cw + 10), on = this.team === team, crew = this.crew(team), full = this.full(team), attack = team === (game.rollout?.attackers || 1);
      ui.rect(cx, y, cw, TEAM_ROW, on ? '#2e3a52' : !full && ui.over(cx, y, cw, TEAM_ROW) ? '#323438' : C.editor, 6);
      ui.frame(cx, y, cw, TEAM_ROW, on ? C.accent : C.edge, 6, on ? 2 : 1);
      ui.icon('branch', cx + 14, y + 11, on ? C.text : C.soft);
      const end = cx + 38 + ui.text(TEAMS[team], cx + 38, y + 19, full ? C.faint : C.text, FONT.title);
      ui.text(attack ? '공격팀' : '수비팀', end + 10, y + 20, full ? C.faint : attack ? C.yellow : C.blue, FONT.bold);
      const count = `${crew.length + (on ? 1 : 0)}명`;
      ui.text(count, cx + cw - 14 - ui.measure(count, FONT.bold), y + 19, C.soft, FONT.bold);
      const names = [...(on ? ['나'] : []), ...crew.map((p) => p.name)].join(', ');
      ui.text(full ? '사람이 많아서 지금은 들어갈 수 없음' : names || '아직 아무도 없음', cx + 14, y + 43, on ? C.text : C.faint, FONT.small, cw - 28);
      ui.hit(cx, y, cw, TEAM_ROW, { cursor: full ? 'default' : 'pointer', tip: '공격과 수비는 라운드마다 바뀜', onClick: () => this.pickTeam(team) });
    });
  }

  /** 직업 세 가지. 왼쪽은 얼굴, 오른쪽은 전장에 서는 모습을 키운 것이다. */
  cards(x, y, w, now) {
    const { ui } = this, cw = (w - 20) / 3, ch = 196;
    CHASSIS.forEach((role, i) => {
      const cx = x + i * (cw + 10), on = this.chassis === i;
      ui.rect(cx, y, cw, ch, on ? '#2e3a52' : ui.over(cx, y, cw, ch) ? '#323438' : C.editor, 6);
      ui.frame(cx, y, cw, ch, on ? C.accent : C.edge, 6, on ? 2 : 1);
      drawPortrait(ui.ctx, i, Math.round(cx + 14), y + 14, 3);
      ui.ctx.save();
      ui.ctx.translate(cx + cw - 44, y + 60);
      ui.ctx.scale(2, 2);
      drawPerson(ui.ctx, 0, 0, { chassis: i, weapon: role.gun, angle: on ? 270 + Math.sin(now / 900) * 40 : 270, walk: 0, moving: false, color: on ? '#eceef2' : '#a9b7c6' });
      ui.ctx.restore();
      ui.text(i + 1, cx + cw - 20, y + 18, C.faint, FONT.small);
      ui.text(role.name, cx + 92, y + 40, C.text, FONT.title);
      ui.text(role.role, cx + 92, y + 60, C.soft, FONT.small);
      ui.text(role.note, cx + 16, y + 100, C.text, FONT.small, cw - 28);
      [...role.facts, ['체력 / 속도', `${role.hp} / ${role.speed}`]].forEach(([name, fact], k) => {
        let value = fact;
        ui.text(name, cx + 16, y + 122 + k * 18, C.faint, FONT.small);
        // 팀전에는 주울 것이 없다.
        if (value === '주워야 씀' && this.game.room?.teams) value = '없음';
        ui.text(value, cx + 84, y + 122 + k * 18, C.soft, FONT.small, cw - 94);
      });
      ui.hit(cx, y, cw, ch, { cursor: 'pointer', onClick: () => { this.chassis = i; } });
    });
  }

  tasks(x, y, w) {
    const { ui } = this, cw = (w - 10) / 2;
    ui.text('Before launch', x, y, C.text, FONT.bold);
    ui.text(`아이템 ${this.items.length}/${SLOTS}개, 다시 설 때마다 한 번씩`, x + 100, y, C.faint, FONT.small);
    ITEMS.forEach((item, i) => {
      const cx = x + (i % 2) * (cw + 10), cy = y + 14 + Math.floor(i / 2) * 36, on = this.items.includes(i);
      ui.rect(cx, cy, cw, 32, on ? '#2e3a52' : ui.over(cx, cy, cw, 32) ? '#323438' : C.editor, 5);
      ui.frame(cx, cy, cw, 32, on ? C.accent : C.edge, 5);
      ui.rect(cx + 10, cy + 8, 16, 16, on ? C.accent : C.panel, 3);
      if (on) ui.icon('check', cx + 10, cy + 8, '#ffffff');
      else ui.frame(cx + 10, cy + 8, 16, 16, '#6f737a', 3);
      ui.icon(item.icon, cx + 36, cy + 8, C.soft);
      ui.text(item.name, cx + 60, cy + 16);
      ui.text(item.note, cx + 160, cy + 16, on ? '#b4b8bf' : C.faint, FONT.small, cw - 166);
      ui.hit(cx, cy, cw, 32, { cursor: 'pointer', onClick: () => this.toggleItem(i) });
    });
  }
}
