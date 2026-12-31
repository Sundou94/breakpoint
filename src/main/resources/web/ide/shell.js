import { gear, ITEMS, TEAMS, WEAPONS } from '../client.js';
import { CHASSIS } from '../canvas/marks.js';
import { FAULT } from '../canvas/document.js';
import { health, LOW, SPREAD_MILLIS } from '../canvas/surface.js';
import { Dialogs } from './dialogs.js';
import { C, FONT } from './ui.js';
import { Welcome } from './welcome.js';

/**
 * IDE 껍데기. 게임 기능은 모두 원래 IDE에 있을 법한 자리에 넣는다.
 *   실행 구성 = 무기, 실행 = 발사, 디버그 스레드 = 접속한 사람, 변수 = 조준과 체력, Gradle 작업 = 순위,
 *   실행 전 작업(Before launch) = 아이템, 빌드 진행 막대 = 라운드, 빌드 결과 창 = 최종 기록, 검사 결과 = 내 황금똥과 킬뎃, 터미널 = 채팅
 */

/** 방에 들어가기 전에 숨기면 보이는 파일. 들어간 뒤에는 지도의 파일이 전장이다. */
const HOME = 'src/main/java/breakpoint/SessionService.java';
const TITLE = 40, STRIPE = 40, TABS = 38, STATUS = 28, ROW = 24;
const TOOLS = [
  { id: 'run', icon: 'run', label: 'Run' },
  { id: 'debug', icon: 'bug', label: 'Debug' },
  { id: 'terminal', icon: 'terminal', label: 'Terminal' },
];
/** 숨긴 동안 Gradle 창에 보이는 평범한 작업들. */
const TASKS = ['assemble', 'build', 'buildDependents', 'buildNeeded', 'classes', 'clean', 'jar', 'testClasses'];
/** 옆에 늘 보이는 단축키. */
const KEYS = [
  ['이동', 'W A S D'], ['조준', '마우스'], ['발사', '클릭, 누르면 연사'], ['수류탄', '우클릭, G'],
  ['무기', '1  2  3  4'], ['아이템', '5  6'], ['채팅', 'Enter'], ['숨기기', 'Esc'], ['나가기', '왼쪽 위 방 이름'],
];
/** 숨긴 동안 같은 자리에 보이는 것. */
const MEMBERS = ['start()', 'submit(Runnable)', 'join(Connection, String, …)', 'leave(Connection)', 'command(Member, String, …)', 'configure(Member, String, …)', 'tick(long)', 'attach(Member, long)', 'flush(long)'];
/** 팀전에서 쓰는 단축키. 아이템이 없고 설치가 있다. */
const TEAM_KEYS = [...KEYS.slice(0, 4), ['설치, 해제', 'E 누르고 있기'], ...KEYS.slice(4).filter(([name]) => name !== '아이템')];
const BANNER = 30;
const clock = (ms) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor(Math.max(0, ms) / 1000) % 60).padStart(2, '0')}`;
/** 팀전 라운드가 끝난 까닭. 순서와 상관없이 서버의 Rollout과 같은 말을 쓴다. */
const REASONS = { shipped: '설치 성공', reverted: '해제 성공', timeout: '시간 종료', cleared: '상대 전멸' };
const LEVEL = { info: ['INFO ', C.green], warn: ['WARN ', C.yellow], error: ['ERROR', C.red] };

export class Shell {
  constructor(ui, game, field, source, input, actions) {
    Object.assign(this, { ui, game, field, source, input, actions });
    this.arena = HOME;
    this.tabs = [HOME];
    this.tab = HOME;
    this.tool = 'debug';
    this.treeOpen = true;
    this.folded = new Set(['src/main/resources/web']);
    this.playing = true;
    this.scroll = new Map();
    this.popup = null;
    /** 게임 종료를 한 번 눌렀는가. 한 번 더 누르면 정말 끝난다. */
    this.sure = false;
    this.right = 'gradle';
    this.unread = 0;
    this.history = [];
    /** 가운데에 띄워 둔 라운드 결과. 닫거나 다음 라운드가 시작되면 null. */
    this.report = null;
    /** 터져서 끝났으면 오류가 다 번진 뒤에 띄울 결과. */
    this.due = null;
    this.dialogs = new Dialogs(ui, game, input);
    this.welcome = new Welcome(ui, game, input, this.dialogs);
    game.on('terrain', (m) => this.settle(m.file));
    game.on('leave', () => {
      this.settle(HOME);
      this.popup = this.report = this.due = null;
      this.dialogs.choosing = false;
      this.history = [];
      this.unread = 0;
      this.actions.release();
      this.dialogs.close();
      this.input.close();
    });
    game.on('finish', (m) => {
      this.history = [...this.history.slice(-14), { title: `Build #${m.round} finished`, body: `${m.team ? `${TEAMS[m.team]} 팀` : m.name} ${m.decided ? '최종 승리' : '라운드 승리'}`, icon: 'check', color: C.green }];
      this.sure = false;
      if (m.reason === 'shipped') this.fail(m);
      else this.report = m;
    });
    game.on('round', (m) => { if (!m.next) this.report = this.due = null; });
    game.on('welcome', (m) => { if (m.fresh && !this.dialogs.open) this.dialogs.choose(); if (this.hidden) this.dialogs.close(); });
    // 한 게임이 끝나면 처음 들어왔을 때처럼 직업과 팀을 다시 고른다.
    game.on('lobby', (m) => {
      if (!m.open || !m.pick) return;
      this.report = this.due = null;
      this.dialogs.close();
      this.dialogs.choose();
      if (this.hidden) this.dialogs.close();
    });
    game.on('chat', () => { if (!this.tool) this.unread++; });
  }

  /** 끝내 터졌다. 빌드가 깨진 것처럼 기록에 오류를 남기고, 편집기에 오류가 번진 뒤에 결과를 띄운다. */
  fail(m) {
    const { game } = this, names = ['cannot find symbol: class Lot', 'cannot find symbol: variable stock'];
    this.due = { m, at: performance.now() + SPREAD_MILLIS + 900 };
    game.log('error', `package ${game.room?.title || 'breakpoint'} does not exist`);
    names.forEach((text) => game.log('error', text));
    game.log('error', `BUILD FAILED: package at ${game.rollout?.site || 'A'} was not rolled back`);
  }

  /** 오류가 난 채인가. 게임 화면을 숨겼으면 보이지 않는다. */
  get broken() {
    return this.inArena && this.field.world?.failed > 0;
  }

  /** 낱말 밑의 붉은 물결줄. */
  wave(x, y, w) {
    const { ctx } = this.ui;
    ctx.strokeStyle = FAULT;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 1);
    for (let k = 1; k * 2 <= w; k++) ctx.lineTo(x + k * 2, y + (k % 2 ? -1 : 1));
    ctx.stroke();
  }

  /** Esc 하나로 게임에 관한 것을 모두 걷어 낸다. 편집기와 창 배치는 그대로라서 화면이 튀지 않는다. */
  get hidden() {
    return !this.playing;
  }

  /** 전장이 되는 탭을 바꾼다. 열어 둔 다른 파일은 그대로 둔다. */
  settle(file) {
    if (file === this.arena) return;
    const here = this.tab === this.arena;
    this.tabs = [file, ...this.tabs.filter((path) => path !== this.arena && path !== file)];
    this.arena = file;
    if (here || !this.tabs.includes(this.tab)) this.tab = file;
  }

  toggleGame() {
    this.playing = !this.playing;
    this.popup = null;
    this.actions.release();
    if (this.hidden) {
      this.welcome.take();
      this.dialogs.close();
      this.input.close();
      this.welcome.making = false;
      this.scroll.set(this.arena, this.field.topRow() * 22);
    } else {
      this.tab = this.arena;
      if (this.dialogs.choosing) this.dialogs.choose();
    }
  }

  get keymap() {
    return this.game.room?.teams ? TEAM_KEYS : KEYS;
  }

  get inArena() {
    return this.tab === this.arena && this.playing && Boolean(this.game.room);
  }

  openFile(path) {
    if (!this.tabs.includes(path)) this.tabs.push(path);
    this.tab = path;
  }

  closeFile(path) {
    this.tabs = this.tabs.filter((t) => t !== path);
    if (this.tab === path) this.tab = this.tabs[this.tabs.length - 1];
  }

  toggleTool(id) {
    this.tool = this.tool === id ? null : id;
    if (this.tool) this.unread = 0;
    if (id === 'terminal' && this.tool) this.openTerminal();
    else if (this.input.is('chat')) this.input.close();
  }

  /** 채팅은 아래 창 오른쪽에 늘 보인다. 창을 접어 두었을 때만 편다. 보내면 바로 조종으로 돌아간다. */
  openTerminal() {
    this.tool ||= 'debug';
    this.unread = 0;
    this.input.open('chat', '', 120, (text) => {
      if (text.trim()) this.game.send(`chat ${text}`);
      this.input.close();
    });
  }

  // ---------------------------------------------------------------- 전체 배치

  draw(w, h, now, dpr) {
    const { ui } = this, keysH = 40 + this.keymap.length * 20;
    ui.begin();
    ui.rect(0, 0, w, h, C.panel);
    if (!this.hidden && !this.game.room) {
      this.welcome.draw(w, h, now);
      if (this.dialogs.open) this.dialogs.draw(w, h, now);
      this.tooltip(w, h);
      return;
    }
    const roomy = w >= 1560, treeW = this.treeOpen && w >= 1180 ? (roomy ? 248 : 208) : 0, rightW = this.right && w > 700 ? (roomy ? 260 : 230) : 0;
    const toolH = this.tool ? Math.min(214, h * 0.32) : 0, high = h - TITLE - STATUS - toolH;
    const editor = { x: STRIPE + treeW, y: TITLE, w: w - STRIPE * 2 - treeW - rightW, h: high };
    this.titleBar(w);
    this.stripes(w, h);
    // 단축키는 프로젝트 창 아래에 둔다. 프로젝트 창이 없으면 순위 아래로 간다.
    const low = TITLE + high - keysH;
    if (treeW) {
      this.tree(STRIPE, TITLE, treeW, high - keysH);
      this.keys(STRIPE, low, treeW);
    }
    this.editor(editor, now, dpr);
    if (rightW) this[this.hidden || this.right === 'gradle' ? 'gradle' : 'notifications'](w - STRIPE - rightW, TITLE, rightW, treeW ? high : high - keysH);
    if (rightW && !treeW) this.keys(w - STRIPE - rightW, low, rightW);
    if (toolH) this.toolWindow(STRIPE, h - STATUS - toolH, w - STRIPE * 2, toolH, now);
    this.statusBar(w, h, now);
    if (this.due && performance.now() >= this.due.at) {
      this.report = this.due.m;
      this.due = null;
    }
    if (!this.hidden && this.report) this.results(editor, now);
    if (this.popup === 'config') this.configPopup(w);
    if (this.popup === 'project') this.projectPopup();
    if (!this.hidden && this.dialogs.open) this.dialogs.draw(w, h, now);
    this.tooltip(w, h);
  }

  titleBar(w) {
    const { ui, game } = this;
    ui.rect(0, 0, w, TITLE, C.panel);
    ui.rect(0, TITLE - 1, w, 1, C.line);
    ui.iconButton('menu', 6, 6, 28, { tip: 'Project (프로젝트 창 접기)', onClick: () => { this.treeOpen = !this.treeOpen; } });
    ui.rect(46, 10, 20, 20, '#4e6a8f', 5);
    ui.text('B', 52, 20, '#dfe1e5', FONT.small);
    const title = this.hidden ? 'breakpoint' : game.room.title;
    let x = 74 + ui.text(title, 74, 20, C.text, FONT.bold, 170) + 4;
    ui.icon('down', x, 12, C.soft);
    if (!this.hidden) ui.hit(42, 6, x - 26, 28, { cursor: 'pointer', tip: game.hosting ? '방 나가기, 게임 종료' : '방 나가기', onClick: () => { this.popup = this.popup === 'project' ? null : 'project'; this.sure = false; } });
    x += 28;
    ui.icon('branch', x, 12, C.soft);
    x += 21 + ui.text(game.world ? game.world.branch : 'main', x + 21, 20, C.text) + 4;
    ui.icon('down', x, 12, C.soft);

    let right = w - 40;
    ui.iconButton('bell', right, 6, 28, { tip: 'Notifications', onClick: () => this.toggleRight('bell') });
    right -= 44;
    ui.iconButton('stop', right, 6, 28, { tip: this.hidden ? 'Stop' : 'Stop (Esc)', color: C.red, onClick: () => this.toggleGame() });
    right -= 32;
    if (this.hidden) {
      this.quietButtons(right);
      return;
    }
    // 다른 사람이 있으면 연습 상대는 부를 수 없으니 단추도 없다.
    if (game.alone) {
      ui.iconButton('bug', right, 6, 28, { tip: 'Debug: 연습 상대 부르기 (1, 3, 7, 없음)', color: C.green, onClick: () => game.send('pool') });
      right -= 32;
    }
    ui.iconButton('run', right, 6, 28, { tip: 'Run (Space): 누르고 있으면 이어서 쏨', color: C.green, disabled: !game.free, onDown: () => this.actions.press(true) });
    right -= 30;
    ui.iconButton('down', right, 6, 28, { tip: `Edit Configurations: 이름, ${game.room?.teams ? '팀, 직업' : '직업, 아이템'}`, on: this.popup === 'config', onColor: C.hover, onClick: () => { this.popup = this.popup ? null : 'config'; } });
    this.configX = right - 280;
    // 왼쪽에서 오른쪽으로 1부터 차례대로. 오른쪽 끝부터 그리므로 뒷번호 먼저 놓는다.
    if (game.mine) right = this.itemButtons(right, game.mine);
    this.weapons(right, w >= 1360);
  }

  /** 고정해 둔 실행 구성 네 개. 누를 번호를 이름 옆에 붙인다. 좁으면 고른 것 하나만 보인다. */
  weapons(right, all) {
    const { ui, game } = this, me = game.mine, picked = me?.weapon || 0, now = performance.now();
    for (let i = WEAPONS.length - 1; i >= 0; i--) {
      if (!all && i !== picked) continue;
      // 이름 뒤 숫자는 줄 번호를 붙인 주소처럼 보이는 남은 총알이다.
      const weapon = gear(me?.chassis, i), on = i === picked, left = me ? me.rounds[i] : 0, busy = !left || (me && weapon.rest >= 1000 && me.readyAt[i] > now);
      const count = i === 3 ? '' : `:${left}`, name = ui.measure(weapon.name), w = name + ui.measure(count) + 52;
      right -= w + 2;
      if (on || ui.over(right, 6, w, 28)) ui.rect(right, 6, w, 28, C.hover, 6);
      ui.icon(weapon.icon, right + 8, 12, on ? C.blue : C.faint);
      ui.text(weapon.name, right + 29, 20, busy ? C.faint : on ? C.text : C.soft);
      ui.text(count, right + 29 + name, 20, on && !left ? C.red : C.faint);
      ui.text(i + 1, right + w - 15, 20, on ? C.soft : C.faint, FONT.small);
      ui.hit(right, 6, w, 28, { cursor: 'pointer', tip: `${i + 1} 키: ${weapon.note}`, onClick: () => game.send(`weapon ${i}`) });
    }
  }

  /** 숨긴 동안의 실행 버튼들. 누르면 아무 일도 하지 않는 평범한 모습만 남긴다. */
  quietButtons(right) {
    const { ui } = this;
    ui.icon('bug', right + 6, 12, C.green);
    ui.icon('run', right - 26, 12, C.green);
    const x = right - 38 - ui.measure('Main') - 56;
    ui.icon('terminal', x + 8, 12, C.blue);
    ui.text('Main', x + 30, 20);
    ui.icon('down', x + ui.measure('Main') + 35, 12);
  }

  itemButtons(right, me) {
    const { ui, game } = this, now = performance.now();
    [...me.items].reverse().forEach((id, back) => {
      const slot = me.items.length - 1 - back, armed = (ITEMS[id].name === 'Breakpoint' && me.armed) || (ITEMS[id].name === 'Rerun' && me.rerunUntil > now) || (ITEMS[id].name === '@Async' && me.hasteUntil > now) || (ITEMS[id].name === 'Profiler' && me.profilingUntil > now) || (ITEMS[id].name === 'Firewall' && me.shield > 0), item = ITEMS[id], used = me.spent.includes(id), w = ui.measure(item.name) + 56;
      right -= w;
      const live = game.free && !used, hot = live && ui.over(right, 6, w, 28);
      if (hot) ui.rect(right, 6, w, 28, C.hover, 6);
      ui.icon(used && !armed ? 'check' : item.icon, right + 6, 12, armed ? C.text : used ? '#5a5d63' : C.soft);
      ui.text(item.name, right + 27, 20, used ? '#5a5d63' : live ? C.text : C.soft);
      ui.text(slot + 5, right + w - 20, 20, used ? '#5a5d63' : C.faint, FONT.small);
      ui.hit(right, 6, w, 28, { cursor: live ? 'pointer' : 'default', tip: `${item.note} (${slot + 5} 키)`, onClick: () => { if (live) game.send(`item ${slot}`); } });
      right -= 2;
    });
    if (me.items.length) ui.rect(right - 5, 13, 1, 14, C.edge);
    return right - 10;
  }

  /** 프로젝트 이름을 누르면 나오는 목록. 방에서 나가는 곳이다. */
  projectPopup() {
    const { ui, game } = this, x = 44, y = TITLE + 2, w = 280, map = game.templates[game.room.template];
    ui.hit(0, 0, 9999, 9999, { solid: true, onClick: () => { this.popup = null; } });
    ui.shadow(x, y, w, game.hosting ? 132 : 100);
    ui.text(game.room.title, x + 16, y + 20, C.text, FONT.bold, w - 32);
    ui.text(`~/projects/${map?.title || ''}`, x + 16, y + 39, C.faint, FONT.small, w - 32);
    ui.rect(x + 10, y + 56, w - 20, 1, C.edge);
    if (ui.over(x + 6, y + 62, w - 12, 30)) ui.rect(x + 6, y + 62, w - 12, 30, C.select, 5);
    this.popupRow(x, y + 62, w, 'Close Project', '나만 나가기', C.text, () => game.leave());
    if (game.hosting) this.popupRow(x, y + 94, w, this.sure ? '정말 종료할까요?' : 'Stop All', this.sure ? '한 번 더 누르면 모두 나감' : '게임 종료, 모두 나가기', this.sure ? C.red : C.text, () => this.stopAll());
  }

  popupRow(x, y, w, label, note, color, onClick) {
    const { ui } = this;
    if (ui.over(x + 6, y, w - 12, 30)) ui.rect(x + 6, y, w - 12, 30, C.select, 5);
    ui.text(label, x + 16, y + 15, color);
    ui.text(note, x + w - 20 - ui.measure(note, FONT.small), y + 15, C.faint, FONT.small);
    ui.hit(x + 6, y, w - 12, 30, { cursor: 'pointer', onClick });
  }

  /** 다른 사람까지 모두 나가게 되므로 한 번 더 눌러야 끝난다. */
  stopAll() {
    if (this.sure) this.game.shutdown();
    this.sure = !this.sure;
  }

  configPopup(w) {
    const { ui, game } = this, me = game.mine, x = Math.min(this.configX, w - 330), y = TITLE + 2, width = 316, now = performance.now();
    ui.hit(0, 0, w, 4000, { solid: true, onClick: () => { this.popup = null; } });
    ui.shadow(x, y, width, 74 + WEAPONS.length * 44);
    ui.text('Run Configurations', x + 14, y + 17, C.faint, FONT.small);
    WEAPONS.forEach((each, i) => {
      const weapon = gear(me?.chassis, i), top = y + 30 + i * 44, left = me ? Math.max(0, me.readyAt[i] - now) : 0;
      if (ui.over(x + 6, top, width - 12, 42)) ui.rect(x + 6, top, width - 12, 42, C.select, 5);
      ui.icon(weapon.icon, x + 16, top + 13, left ? C.faint : C.blue);
      ui.text(weapon.name, x + 42, top + 13);
      ui.text(weapon.note, x + 42, top + 30, C.faint, FONT.small);
      const count = left ? `${(left / 1000).toFixed(1)}s` : `${i + 1}`;
      ui.text(count, x + width - 22 - ui.measure(count, FONT.small), top + 21, C.soft, FONT.small);
      ui.hit(x + 6, top, width - 12, 42, { cursor: 'pointer', onClick: () => { game.send(`weapon ${i}`); this.popup = null; } });
    });
    ui.rect(x + 10, y + 32 + WEAPONS.length * 44, width - 20, 1, C.edge);
    const top = y + 36 + WEAPONS.length * 44, note = game.room?.teams ? '이름, 팀, 직업' : '이름, 직업, 아이템';
    if (ui.over(x + 6, top, width - 12, 30)) ui.rect(x + 6, top, width - 12, 30, C.select, 5);
    ui.text('Edit Configurations…', x + 16, top + 15);
    ui.text(note, x + width - 22 - ui.measure(note, FONT.small), top + 15, C.faint, FONT.small);
    ui.hit(x + 6, top, width - 12, 30, { cursor: 'pointer', onClick: () => { this.popup = null; this.dialogs.edit(); } });
  }

  toggleRight(id) {
    if (!this.hidden) this.right = this.right === id ? null : id;
  }

  stripes(w, h) {
    const { ui } = this;
    ui.rect(STRIPE - 1, TITLE, 1, h - TITLE - STATUS, C.line);
    ui.rect(w - STRIPE, TITLE, 1, h - TITLE - STATUS, C.line);
    ui.iconButton('folder', 5, TITLE + 6, 30, { tip: 'Project', on: this.treeOpen, onColor: '#43454a', onClick: () => { this.treeOpen = !this.treeOpen; } });
    TOOLS.forEach((tool, i) => {
      const y = h - STATUS - (TOOLS.length - i) * 36 - 4;
      ui.iconButton(tool.icon, 5, y, 30, { tip: tool.label, on: this.hidden ? Boolean(this.tool) && i === 0 : this.tool === tool.id, onColor: '#43454a', onClick: () => this.toggleTool(tool.id) });
      if (tool.id === 'terminal' && this.unread && !this.hidden) ui.rect(27, y + 3, 7, 7, C.accent, 4);
    });
    [['bell', 'Notifications'], ['gradle', 'Gradle']].forEach(([id, tip], i) => {
      const on = this.hidden ? Boolean(this.right) && id === 'gradle' : this.right === id;
      ui.iconButton(id, w - STRIPE + 5, TITLE + 6 + i * 36, 30, { tip, on, onColor: '#43454a', onClick: () => this.toggleRight(id) });
    });
  }

  // ---------------------------------------------------------------- 프로젝트 창

  tree(x, y, w, h) {
    const { ui } = this, key = 'tree', top = this.scroll.get(key) || 0;
    ui.text('Project', x + 14, y + 20, C.text, FONT.bold);
    ui.icon('down', x + 66, y + 12);
    const rows = this.treeRows();
    ui.hit(x, y + 38, w, h - 38, { onWheel: (d) => this.scrollBy(key, d, rows.length * ROW - h + 50) });
    ui.clip(x, y + 38, w, h - 38, () => {
      rows.forEach((row, i) => {
        const ry = y + 38 + i * ROW - top;
        if (ry < y || ry > y + h) return;
        const picked = row.path === this.tab;
        if (picked) ui.rect(x + 6, ry, w - 12, ROW, C.select, 4);
        else if (row.act && ui.over(x + 6, ry, w - 12, ROW) && ui.mouse.y > y + 38) ui.rect(x + 6, ry, w - 12, ROW, '#323438', 4);
        let left = x + 12 + row.depth * 16;
        if (row.fold !== undefined) ui.icon(row.fold ? 'right' : 'down', left, ry + 4, C.soft);
        left += 18;
        if (row.file) ui.badge(row.path, left, ry + 4);
        else ui.icon(row.icon || 'folder', left, ry + 4, row.color || C.soft);
        const used = ui.text(row.name, left + 22, ry + 12, C.text, row.depth ? FONT.ui : FONT.bold, x + w - left - 30);
        if (this.broken && !row.file) this.wave(left + 22, ry + 20.5, used);
        if (row.note) ui.text(row.note, left + 30 + used, ry + 12, C.faint, FONT.ui, x + w - left - 40 - used);
        if (row.act && ry + ROW > y + 38) ui.hit(x + 6, Math.max(ry, y + 38), w - 12, ROW, { cursor: 'pointer', onClick: row.act, onWheel: (d) => this.scrollBy(key, d, rows.length * ROW - h + 50) });
      });
    });
  }

  /** 프로젝트 창 아래에 붙은 작은 도구 창. 숨기면 같은 크기의 Structure 창이 된다. */
  keys(x, y, w) {
    const { ui } = this, keysH = 40 + this.keymap.length * 20;
    ui.rect(x, y, w, keysH, C.panel);
    ui.rect(x, y, w, 1, C.line);
    ui.text(this.hidden ? 'Structure' : 'Keymap', x + 14, y + 19, C.text, FONT.bold);
    ui.clip(x, y, w, keysH, () => {
      if (this.hidden && !this.arena.endsWith('.java')) ui.text('Nothing to show', x + 16, y + 44, C.faint);
      else if (this.hidden) {
        MEMBERS.forEach((name, i) => {
          const mid = y + 44 + i * 20;
          ui.rect(x + 16, mid - 6, 13, 13, '#3d3350', 7);
          ui.text('m', x + 18.5, mid, C.purple, FONT.small);
          ui.text(name, x + 38, mid, C.text, FONT.ui, w - 46);
        });
      } else {
        this.keymap.forEach(([name, key], i) => {
          const mid = y + 44 + i * 20;
          ui.text(name, x + 16, mid, C.soft, FONT.small);
          ui.text(key, x + w - 14 - ui.measure(key, FONT.small), mid, '#bcbec4', FONT.small);
        });
      }
    });
  }

  treeRows() {
    const rows = [{ name: 'breakpoint', note: '~/breakpoint', depth: 0, fold: false }];
    const groups = new Map();
    for (const path of this.source.paths) {
      const cut = path.lastIndexOf('/'), dir = cut < 0 ? '' : path.slice(0, cut);
      if (!groups.has(dir)) groups.set(dir, []);
      groups.get(dir).push(path);
    }
    const file = (path, depth) => ({ name: path.split('/').pop().replace('.java', ''), path, file: true, depth, act: () => this.openFile(path) });
    const folder = (dir, name, depth, color) => {
      const shut = this.folded.has(dir);
      rows.push({ name, depth, fold: shut, color, act: () => { if (shut) this.folded.delete(dir); else this.folded.add(dir); } });
      return !shut;
    };
    const java = 'src/main/java/breakpoint', web = 'src/main/resources/web';
    if (folder(java, java, 1, C.blue)) for (const p of groups.get(java) || []) rows.push(file(p, 2));
    if (folder(web, web, 1, C.purple)) {
      for (const [dir, paths] of groups) {
        if (dir.startsWith(`${web}/`) && folder(dir, dir.slice(web.length + 1), 2)) for (const p of paths) rows.push(file(p, 3));
      }
      for (const p of groups.get(web) || []) rows.push(file(p, 2));
    }
    const more = 'src/main/resources';
    if (folder(more, more, 1, C.purple)) for (const p of groups.get(more) || []) rows.push(file(p, 2));
    for (const p of groups.get('') || []) rows.push(file(p, 1));
    rows.push({ name: 'External Libraries', depth: 0, icon: 'library', note: '< 11 > JDK' });
    return rows;
  }

  scrollBy(key, delta, max) {
    this.scroll.set(key, Math.max(0, Math.min(Math.max(0, max), (this.scroll.get(key) || 0) + delta)));
  }

  // ---------------------------------------------------------------- 편집기

  editor(area, now, dpr) {
    const { ui } = this;
    ui.rect(area.x, area.y, area.w, area.h, C.editor);
    let x = area.x;
    ui.clip(area.x, area.y, area.w, TABS, () => {
      for (const path of this.tabs) {
        const name = path.split('/').pop(), width = ui.measure(name) + 66, picked = path === this.tab;
        if (!picked && ui.over(x, area.y, width, TABS)) ui.rect(x, area.y, width, TABS, '#26282c');
        ui.badge(path, x + 14, area.y + 11);
        ui.text(name, x + 36, area.y + 19, picked ? C.text : C.soft);
        if (this.broken && path === this.arena) this.wave(x + 36, area.y + 28.5, ui.measure(name));
        if (picked) ui.rect(x, area.y + TABS - 3, width, 3, C.accent);
        ui.hit(x, area.y, width, TABS, { cursor: 'pointer', onClick: () => { this.tab = path; } });
        if (path !== this.arena) ui.iconButton('close', x + width - 26, area.y + 9, 20, { onClick: () => this.closeFile(path) });
        x += width;
      }
    });
    ui.rect(area.x, area.y + TABS, area.w, 1, C.edge);
    const body = { x: area.x, y: area.y + TABS + 1, w: area.w, h: area.h - TABS - 1 };
    this.body = body;
    if (this.inArena) {
      if (this.game.rollout || this.game.lobby) {
        this.banner(body, performance.now());
        body.y += BANNER;
        body.h -= BANNER;
      }
      this.field.draw(ui.ctx, body);
      ui.hit(body.x, body.y, body.w, body.h, { cursor: 'text', arena: true, onDown: () => { if (this.input.is('chat')) this.input.close(); this.actions.press(true); }, onWheel: (dy, dx) => this.field.pan(-dx, -dy) });
      this.inspections(body);
      this.scrollbar(body);
    } else this.listing(body, this.tab);
    ui.rect(area.x, area.y + area.h - 1, area.w, 1, C.line);
  }

  /** 팀전 안내. 편집기 위에 붙는 알림 띠처럼 보인다. 지금 할 일, 남은 시간, 살아 있는 사람 수를 보인다. */
  banner(body, now) {
    const { ui, game } = this, { rollout, lobby } = game, me = game.mine, live = !lobby && rollout.state === 'LIVE', lost = game.result?.reason === 'shipped', mid = body.y + BANNER / 2, right = body.x + body.w - 16;
    ui.rect(body.x, body.y, body.w, BANNER, lost ? '#472b2f' : live ? '#3d3223' : '#25324d');
    if (!me) return;
    let x = body.x + 16;
    if (lobby) {
      ui.icon('rerun', x, mid - 8, C.soft);
      ui.text(game.gathering, x + 24, mid, C.text, FONT.ui, body.w - 60);
      return;
    }
    if (!rollout.running) {
      ui.icon('branch', x, mid - 8, C.soft);
      ui.text(game.alone ? '상대 팀을 기다리는 중. 혼자일 때는 위쪽 벌레 아이콘으로 연습 상대를 부를 수 있음' : '두 팀에 한 명씩 있으면 시작. 팀은 위쪽 실행 구성의 화살표에서 바꿀 수 있음', x + 24, mid, C.text, FONT.ui, body.w - 60);
      return;
    }
    const alive = (team) => game.players.filter((p) => p.team === team && p.alive).length;
    const timer = clock(rollout.endsAt - now), count = `공격 ${alive(rollout.attackers)} : ${alive(3 - rollout.attackers)} 수비`;
    let end = right - ui.measure('0:00', FONT.title);
    if (!game.result) ui.text(timer, end, mid, live ? '#f0a45c' : C.text, FONT.title);
    end -= ui.measure(count, FONT.bold) + 22;
    ui.text(count, end, mid, C.text, FONT.bold);
    ui.icon(live ? 'warn' : 'branch', x, mid - 8, lost ? FAULT : live ? C.yellow : C.blue);
    x += 24;
    x += ui.text(game.attacking ? '공격' : '수비', x, mid, C.text, FONT.bold) + 12;
    ui.text(this.orders(rollout, me), x, mid, C.text, FONT.ui, end - x - 16);
  }

  /** 지금 내가 할 일 한 줄. */
  orders(rollout, me) {
    const { game, field } = this, attack = game.attacking;
    if (game.result?.reason === 'shipped') return `${rollout.site} 구역에서 터짐. Cannot resolve package '${game.room?.title}'`;
    if (game.result) return '라운드 끝';
    if (!me.alive) {
      const seen = field.watching && game.find(field.eye);
      return seen && seen !== me ? `다음 라운드에 다시 시작. 지켜보는 사람: ${seen.name} (A, D로 바꾸기)` : '쓰러짐. 다음 라운드에 다시 시작';
    }
    if (rollout.busy === me.id) return `${attack ? '설치' : '해제'}하는 중. 떼거나 움직이면 처음부터`;
    if (rollout.state === 'LIVE') return attack ? `${rollout.site} 구역에 설치됨. 시간이 다 될 때까지 지키기` : `${rollout.site} 구역에 설치됨. 옆에 서서 E를 5초 누르면 해제`;
    if (!attack) return 'A와 B 구역에 설치하지 못하게 막기';
    if (rollout.state === 'LOOSE') return '떨어진 패키지 줍기';
    return rollout.holder === me.id ? '내가 패키지를 들고 있음. A나 B 구역에서 E를 3초 누르면 설치' : `패키지를 든 ${game.find(rollout.holder)?.name || '우리 편'}, A나 B 구역까지 지키기`;
  }

  listing(body, path) {
    const { ui } = this, line = 22, lines = this.source.lines(path, () => {}), top = this.scroll.get(path) || 0;
    ui.hit(body.x, body.y, body.w, body.h, { cursor: 'text', onWheel: (d) => this.scrollBy(path, d, lines.length * line - body.h / 2) });
    ui.clip(body.x, body.y, body.w, body.h, () => {
      const cell = ui.measure('0', FONT.code);
      for (let i = Math.floor(top / line); i < lines.length && i * line - top < body.h; i++) {
        const y = body.y + i * line - top + line / 2 + 4, label = String(i + 1);
        ui.text(label, body.x + 42 - ui.measure(label, FONT.code), y, '#4b5059', FONT.code);
        let at = body.x + 66;
        for (const [text, color] of lines[i]) {
          if (text.trim()) ui.text(text, at, y, color, FONT.code);
          at += /[^\x00-\x7f]/.test(text) ? ui.measure(text, FONT.code) : text.length * cell;
        }
      }
      ui.rect(body.x + 51, body.y, 1, body.h, '#313438');
      const full = lines.length * line;
      if (full > body.h) ui.rect(body.x + body.w - 9, body.y + (top / full) * body.h, 7, Math.max(30, (body.h * body.h) / full), 'rgba(255,255,255,.12)', 4);
    });
  }

  /** 오른쪽 위 검사 결과 자리: 내 체력, 황금똥, 킬, 쓰러진 횟수, 이번 판에서 이긴 라운드(팀전이면 팀의 것). */
  inspections(body) {
    const { ui, game } = this, me = game.mine;
    if (!me) return;
    const cells = [['warn', `${me.gold}`, '#d6ae58'], ['check', `K ${me.kills}`, C.green], ['close', `D ${me.deaths}`, C.red], ['branch', `W ${game.sides[me.team - 1]?.wins ?? me.wins}/${game.round.wins}`, C.soft]];
    // 팀전에는 황금똥이 없다.
    if (game.sides.length) cells.shift();
    if (this.broken) cells.unshift(['warn', `${this.field.world.failed}`, FAULT]);
    const y = body.y + 17, size = ([, text]) => ui.measure(text, FONT.bold) + 34, wide = cells.reduce((sum, cell) => sum + size(cell), 0);
    const part = Math.max(0, me.hp) / me.maxHp, blood = me.alive ? health(part) : C.faint, bar = 96, hp = Math.max(0, me.hp);
    let x = body.x + body.w - 18 - wide - bar - 66;
    ui.rect(x - 12, y - 14, wide + bar + 82, 28, C.editor, 5);
    // 체력은 막대와 숫자가 같은 색으로 바뀐다.
    ui.text('HP', x, y, C.soft, FONT.small);
    ui.rect(x + 22, y - 5, bar, 10, me.alive && part < LOW ? '#7a2f35' : '#3a3d42', 3);
    if (hp) ui.rect(x + 22, y - 5, Math.max(4, bar * part), 10, blood, 3);
    ui.text(hp, x + 28 + bar, y, blood, FONT.title);
    x += bar + 66;
    for (const cell of cells) {
      const [icon, text, color] = cell;
      ui.icon(icon, x, y - 8, color);
      ui.text(text, x + 20, y, C.text, FONT.bold);
      x += size(cell);
    }
  }

  /**
   * 라운드가 끝나면 편집기 가운데에 뜨는 빌드 결과 창. 모두의 최종 킬뎃과 이번 판에서 이긴 횟수를 보인다.
   * 정해진 승수를 먼저 채워 최종 승리가 나면 배포 결과 창으로 바뀌고, 모든 라운드를 더한 킬뎃을 보인다.
   */
  results(area, now) {
    const { ui, game, report } = this, { decided } = report, teams = report.sides.length > 0, w = Math.min(560, area.w - 24), line = 26;
    const order = (a, b) => (decided ? b.wins - a.wins || b.allKills - a.allKills || a.allDeaths - b.allDeaths : 0) || game.progress(b) - game.progress(a) || b.kills + b.gold - a.kills - a.gold || a.deaths - b.deaths || a.id - b.id;
    const groups = teams ? [...report.sides].sort((a, b) => (b.team === report.team) - (a.team === report.team)).map((side) => ({ side, list: report.board.filter((p) => p.team === side.team).sort(order) })) : [{ list: [...report.board].sort(order) }];
    // 개인전에서는 이긴 사람을 맨 위에 둔다.
    if (!teams) groups[0].list.sort((a, b) => (b.id === report.id) - (a.id === report.id));
    const space = Math.max(2, Math.floor((area.h - 242 - (teams ? line * 2 + 34 : 0)) / line / groups.length));
    for (const group of groups) {
      const mine = group.list.find((p) => p.id === game.me), shown = group.list.slice(0, space);
      if (mine && !shown.includes(mine)) shown[shown.length - 1] = mine;
      group.shown = shown;
    }
    const rows = groups.reduce((sum, group) => sum + group.shown.length + (group.side ? 1 : 0), 0), extra = decided ? 26 : 0, tail = decided ? 58 : teams ? 126 : 92, h = 106 + tail + extra + rows * line;
    const x = Math.round(area.x + (area.w - w) / 2), y = Math.round(area.y + Math.max(8, (area.h - h) / 2)), right = x + w - 24;
    ui.hit(x, y, w, h, { solid: true });
    ui.shadow(x, y, w, h, 10);
    const title = decided ? 'Release Published' : 'Build Results', name = teams ? `${TEAMS[report.team]} 팀` : report.name;
    ui.text(title, x + (w - ui.measure(title, FONT.bold)) / 2, y + 20, C.text, FONT.bold);
    ui.iconButton('close', x + w - 34, y + 7, 26, { onClick: () => (decided ? this.comeBack() : (this.report = null)) });
    ui.rect(x + 1, y + 39, w - 2, 1, C.line);
    const won = (teams ? report.sides : report.board).find((each) => (teams ? each.team === report.team : each.id === report.id))?.wins || 0;
    if (decided) {
      ui.rect(x + 14, y + 48, w - 28, 44, '#253627', 6);
      ui.frame(x + 14, y + 48, w - 28, 44, '#3f6b45', 6);
    }
    const mid = y + (decided ? 70 : 61), big = decided ? '600 18px Inter, Pretendard, "Malgun Gothic", sans-serif' : FONT.title;
    ui.icon('check', x + 24, mid - 8, C.green);
    const used = ui.text(`${name} ${decided ? '최종 승리' : '라운드 승리'}`, x + 48, mid, C.text, big, w - 280);
    this.dots(x + 60 + used, mid, won, game.round.wins);
    const spent = `${REASONS[report.reason] ? `${REASONS[report.reason]} · ` : ''}Build #${report.round} · ${Math.floor(report.seconds / 60)} min ${report.seconds % 60} sec`;
    ui.text(spent, right - ui.measure(spent, FONT.small), mid, C.faint, FONT.small);
    const columns = decided ? [['전체 킬', 'allKills', 150, C.text], ['전체 데스', 'allDeaths', 76, '#c98b8b'], ['승', 'wins', 14, C.green]]
      : [...(teams ? [] : [['황금똥', 'gold', 190, '#d6ae58']]), ['킬', 'kills', 136, C.text], ['데스', 'deaths', 76, '#c98b8b'], ['승', 'wins', 14, C.green]];
    const put = (value, off, color, font) => ui.text(value, right - off - ui.measure(value, font), top, color, font);
    let top = y + 90 + extra;
    for (const [head, , off] of columns) put(head, off, C.faint, FONT.small);
    top += 22;
    for (const { side, shown, list } of groups) {
      if (side) {
        ui.icon('branch', x + 22, top - 8, C.soft);
        ui.text(`${TEAMS[side.team]}${side.team === game.mine?.team ? ' (우리 팀)' : ''}`, x + 46, top, C.text, FONT.bold);
        for (const [, key, off, color] of columns) if (key in side) put(side[key], off, color, FONT.bold);
        top += line;
      }
      for (const p of shown) {
        if (p.id === game.me) ui.rect(x + 14, top - line / 2, w - 28, line, C.select, 4);
        ui.text(list.indexOf(p) + 1, x + 30, top, C.faint, FONT.small);
        ui.text(p.name, x + 54, top, C.text, FONT.ui, w - 300);
        for (const [, key, off, color] of columns) if (!side || key !== 'wins') put(p[key], off, color, FONT.bold);
        top += line;
      }
    }
    // 다음 라운드에 쓸 직업. 고르지 않으면 쓰던 직업이 이어진다.
    const low = y + h - tail + 6;
    ui.rect(x + 14, low - 6, w - 28, 1, C.edge);
    if (decided) {
      ui.text(`${Math.max(0, Math.ceil((game.round.nextAt - now) / 1000))}초 뒤 방으로`, x + 24, y + h - 27, C.faint, FONT.small);
      const back = ui.measure('방으로 돌아가기') + 28, out = ui.measure('방 선택 화면으로') + 28;
      ui.button('방으로 돌아가기', right - back, y + h - 41, { primary: true, w: back, tip: '캐릭터와 팀을 다시 고르고 새 게임', onClick: () => this.comeBack() });
      ui.button('방 선택 화면으로', right - back - 8 - out, y + h - 41, { w: out, onClick: () => game.leave() });
      const label = this.sure ? '한 번 더 눌러 종료' : '게임 종료', stop = ui.measure(label) + 28;
      if (game.hosting) ui.button(label, right - back - 16 - out - stop, y + h - 41, { w: stop, tip: '모두 방 선택 화면으로 나감', onClick: () => this.stopAll() });
      return;
    }
    ui.text('다음 라운드', x + 24, low + 20, C.soft, FONT.small);
    CHASSIS.forEach((role, i) => {
      const wide = Math.min(126, (w - 154) / 3 - 8), left = x + 130 + i * (wide + 8), on = this.dialogs.chassis === i;
      ui.rect(left, low + 6, wide, 28, on ? '#2e3a52' : ui.over(left, low + 6, wide, 28) ? '#323438' : C.editor, 5);
      ui.frame(left, low + 6, wide, 28, on ? C.accent : C.edge, 5);
      ui.text(i + 1, left + 12, low + 20, C.faint, FONT.small);
      const used = ui.text(role.name, left + 28, low + 20, on ? C.text : C.soft);
      ui.text(role.role, left + 35 + used, low + 20, C.faint, FONT.small, wide - used - 38);
      ui.hit(left, low + 6, wide, 28, { cursor: 'pointer', tip: `${i + 1} 키: ${role.note}`, onClick: () => this.dialogs.swap(i) });
    });
    if (teams) {
      ui.text('다음 라운드 팀', x + 24, low + 54, C.soft, FONT.small);
      [1, 2].forEach((team, i) => {
        // 다음 라운드에는 공격과 수비가 바뀐다.
        const wide = Math.min(193, (w - 154) / 2 - 8), left = x + 130 + i * (wide + 8), on = game.mine?.team === team, full = this.dialogs.full(team);
        ui.rect(left, low + 40, wide, 28, on ? '#2e3a52' : !full && ui.over(left, low + 40, wide, 28) ? '#323438' : C.editor, 5);
        ui.frame(left, low + 40, wide, 28, on ? C.accent : C.edge, 5);
        const used = ui.text(TEAMS[team], left + 12, low + 54, full ? C.faint : on ? C.text : C.soft);
        ui.text(full && !on ? '사람이 많음' : team === report.attackers ? '수비' : '공격', left + 20 + used, low + 54, C.faint, FONT.small);
        ui.hit(left, low + 40, wide, 28, { cursor: full ? 'default' : 'pointer', onClick: () => { if (!on && !full) game.send(`team ${team}`); } });
      });
    }
    ui.text(`${Math.max(0, Math.ceil((game.round.nextAt - now) / 1000))}초 뒤 다음 라운드${teams ? ', 공격과 수비 교대' : ''}. ${game.round.wins}승을 먼저 하면 최종 승리`, x + 24, y + h - 27, C.faint, FONT.small);
    ui.button('Close', right - 76, y + h - 41, { w: 76, onClick: () => { this.report = null; } });
  }

  /** 최종 결과를 닫고 먼저 방으로 돌아온다. */
  comeBack() {
    this.report = null;
    this.game.send('back');
    this.dialogs.choose();
  }

  /** 이긴 라운드 수. 채운 점이 이긴 것이다. 그린 너비를 돌려준다. */
  dots(x, y, won, most) {
    for (let i = 0; i < most; i++) this.ui.rect(x + i * 9, y - 3, 6, 6, i < won ? C.green : '#4e5157', 3);
    return most * 9;
  }

  /** 오른쪽 가장자리 표시 줄. 밝은 금이 나, 파란 금이 우리 편. 상대는 보이거나 레이더로 찾았을 때만 나온다. */
  scrollbar(body) {
    const { ui, game, field } = this, { world } = field;
    if (!world) return;
    const k = (body.h - 40) / world.h, x = body.x + body.w - 9;
    if (world.h * 2 > body.h) ui.rect(x, body.y + 34 + field.cam.y * k, 7, (body.h / 2) * k, 'rgba(255,255,255,.08)', 4);
    const left = body.x + 66, wide = body.w - 90, j = wide / world.w, low = body.y + body.h - 9;
    if (field.view.w / 2 < world.w) ui.rect(left + field.cam.x * j, low, (field.view.w / 2) * j, 6, 'rgba(255,255,255,.08)', 3);
    // 오류가 난 줄은 붉은 금으로 남는다.
    for (const f of world.faults.slice(0, world.failed)) ui.rect(x, body.y + 34 + (f.row + 0.5) * 11 * k, 7, 2, FAULT);
    for (const p of game.players) {
      const own = p.id === game.me, friend = game.friendly(p), blip = !friend && field.blips.find((b) => b.id === p.id), seen = field.views.get(p.id)?.shown > 0.3;
      if (!p.alive || (!friend && !seen && !blip)) continue;
      const color = own ? '#a8adb8' : friend ? '#4f7396' : '#a07c4c', at = blip && !seen ? blip : p;
      ui.rect(x, body.y + 34 + at.y * k, 7, 2, color);
      if (field.view.w / 2 < world.w) ui.rect(left + at.x * j, low, 2, 6, color);
    }
  }

  // ---------------------------------------------------------------- 오른쪽 도구 창

  /** Gradle 작업 목록처럼 보이는 순위. 오른쪽 숫자는 황금똥, 킬, 쓰러진 횟수다. */
  gradle(x, y, w, h) {
    const { ui, game } = this;
    ui.rect(x, y, 1, h, C.line);
    ui.text('Gradle', x + 14, y + 20, C.text, FONT.bold);
    // 개인전에서 이기는 조건. 팀전에는 황금똥이 없다.
    if (!this.hidden && !game.room.teams) {
      const rule = `황금똥 ${game.round.gold}개면 우승`, left = x + w - 14 - ui.measure(rule, FONT.bold);
      ui.icon('warn', left - 21, y + 12, '#d6ae58');
      ui.text(rule, left, y + 20, '#d6ae58', FONT.bold);
      ui.hit(left - 21, y + 8, x + w - 14 - left + 21, 24, { tip: `먼저 ${game.round.kills}킬을 해도 라운드를 이김` });
    }
    ['rerun', 'plus', 'terminal', 'library'].forEach((icon, i) => ui.icon(icon, x + 14 + i * 28, y + 44, C.soft));
    ui.rect(x + 1, y + 68, w - 1, 1, C.edge);
    const ranking = game.ranking.map((p, i) => ({ name: p.name, p, rank: i + 1 })), tight = h < 270, sides = game.sides, room = Math.max(1, Math.floor((h - 75) / ROW) - (tight ? 1 : 4));
    // 다 못 보여 줄 만큼 많으면 위에서부터 자르고, 마지막 줄에는 나를 둔다.
    const cut = (list, most) => {
      const shown = list.slice(0, Math.max(1, most)), me = list.find((row) => row.p.id === game.me);
      if (me && !shown.includes(me)) shown[shown.length - 1] = me;
      return shown;
    };
    // 팀전이면 하위 프로젝트 두 개로 나누고, 그 줄에 팀 합계를 적는다.
    const people = this.hidden ? TASKS.map((name) => ({ name })) : !sides.length ? cut(ranking, room)
      : sides.flatMap((side) => [{ side, depth: 2, open: true, icon: 'branch', name: TEAMS[side.team] }, ...cut(ranking.filter((row) => row.p.team === side.team).map((row, i) => ({ ...row, rank: i + 1 })), Math.floor(room / 2) - 1)]);
    const rows = tight ? [{ depth: 1, open: true, icon: 'folder', name: 'Tasks' }, ...people.map((row) => ({ depth: 3, icon: 'gear', ...row }))] : [
      { depth: 0, open: true, icon: 'gradle', name: 'breakpoint' }, { depth: 1, open: true, icon: 'folder', name: 'Tasks' },
      { depth: 2, open: false, icon: 'folder', name: 'application' }, { depth: 2, open: true, icon: 'folder', name: 'build' },
      ...people.map((row) => ({ depth: 3, icon: 'gear', ...row })),
      ...['documentation', 'help', 'verification'].map((name) => ({ depth: 2, open: false, icon: 'folder', name })),
      { depth: 1, open: false, icon: 'folder', name: 'Dependencies' },
    ];
    ui.clip(x, y + 69, w, h - 69, () => rows.forEach((row, i) => {
      const top = y + 75 + i * ROW, mid = top + 12, right = x + w - 14, { p, side } = row;
      let left = x + 8 + row.depth * 14;
      if (p && p.id === game.me) ui.rect(x + 6, top, w - 12, ROW, '#393b40', 4);
      if (row.open !== undefined) ui.icon(row.open ? 'down' : 'right', left, top + 4, C.soft);
      left += row.depth === 3 ? 6 : 18;
      const first = p && row.rank === 1 && p.kills + p.gold > 0;
      ui.icon(first ? 'check' : row.icon, left, top + 4, first ? C.green : C.soft);
      left += 22;
      const columns = [['D', p?.deaths, '#c98b8b', 14], ['K', p?.kills, C.text, 36]];
      if (row.name === (tight ? 'Tasks' : 'build') && !p && !this.hidden) {
        columns.forEach(([head, , , at]) => ui.text(head, x + w - at - ui.measure(head, FONT.bold), mid, C.soft, FONT.bold));
        if (!sides.length) ui.icon('warn', x + w - 74, top + 4, '#d6ae58');
      }
      if (!p) {
        const own = side && side.team === game.mine?.team;
        ui.text(row.name, left, mid, C.text, side ? FONT.bold : FONT.ui, right - left);
        if (side) {
          const from = left + ui.measure(row.name, FONT.bold) + 7, what = game.rollout?.running ? (side.team === game.rollout.attackers ? '공격' : '수비') : own ? '우리' : '';
          ui.text(what, from, mid, own ? C.blue : C.faint, FONT.small);
          // 이긴 라운드는 팀에게는 비어 있는 D 칸에.
          if (side.wins) this.dots(x + w - 11 - side.wins * 9, mid, side.wins, side.wins);
        }
        if (side) ui.text(side.kills, x + w - 36 - ui.measure(side.kills, FONT.bold), mid, C.text, FONT.bold);
        return;
      }
      // 자리를 비웠거나 이번 라운드에서 쓰러진 사람은 흐리게.
      const dim = p.away || (p.out && !p.alive);
      ui.text(row.rank, left, mid, C.faint, FONT.small);
      left += row.rank > 9 ? 20 : 14;
      for (const [, value, color, at] of sides.length ? columns : [...columns, ['', p.gold, '#d6ae58', 58]]) ui.text(value, x + w - at - ui.measure(value, FONT.bold), mid, dim ? C.faint : color, FONT.bold);
      const marks = sides.length ? 0 : p.wins, tag = p.id === game.host ? ui.measure('방장', FONT.small) + 6 : 0;
      let used = ui.text(p.name, left, mid, dim ? C.faint : p.id === game.me ? C.text : '#bcbec4', FONT.ui, x + w - 80 - left - marks * 9 - tag);
      if (tag) used += 6 + ui.text('방장', left + used + 6, mid, C.faint, FONT.small);
      if (marks) this.dots(left + used + 6, mid, marks, marks);
      ui.hit(x + 6, top, w - 12, ROW, { tip: `${row.rank}등 ${p.name}: ${sides.length ? '' : `황금똥 ${p.gold}, `}킬 ${p.kills}, 쓰러짐 ${p.deaths}, 이긴 라운드 ${p.wins}` });
    }));
  }

  // ---------------------------------------------------------------- 아래 도구 창

  toolWindow(x, y, w, h, now) {
    const { ui, game } = this, tool = this.hidden ? TOOLS[0] : TOOLS.find((t) => t.id === this.tool);
    ui.rect(x, y, w, h, C.panel);
    ui.rect(x, y, w, 1, C.line);
    let left = x + 14 + ui.text(tool.label, x + 14, y + 18, C.text, FONT.bold) + 18;
    const session = this.hidden ? 'Main' : this.tool === 'terminal' ? 'Local' : `breakpoint :${location.port || 80}`, tabW = ui.measure(session) + 40;
    ui.rect(left, y + 33, tabW, 2, C.accent);
    ui.rect(left + 10, y + 14, 8, 8, game.online || this.hidden ? C.green : C.red, 4);
    ui.text(session, left + 26, y + 18);
    ui.rect(x, y + 35, w, 1, C.line);
    ui.iconButton('down', x + w - 34, y + 5, 26, { tip: 'Hide', onClick: () => this.toggleTool(this.tool) });
    const body = { x, y: y + 36, w, h: h - 36 };
    if (this.hidden) this.serverLog(body);
    else if (this.tool === 'debug') this.debugPanel(body, now);
    else if (this.tool === 'run') this.output(body, now);
    else this.terminal(body, now);
  }

  /** 숨긴 동안에는 서버를 켰을 때 나오는 말만 보인다. */
  serverLog(b) {
    const { ui } = this, port = location.port || 80;
    ui.rect(b.x, b.y, b.w, b.h, C.editor);
    ['java -jar breakpoint.jar', '', '  breakpoint is running', '', `  This computer : http://localhost:${port}`, '', '  Stop with Ctrl+C'].forEach((line, i) => {
      ui.text(line, b.x + 16, b.y + 16 + i * 20, i ? '#bcbec4' : C.faint, FONT.code);
    });
  }

  debugPanel(b, now) {
    const { ui } = this, a = Math.min(310, b.w * 0.27), v = Math.min(230, b.w * 0.2);
    this.threads({ ...b, w: a });
    ui.rect(b.x + a, b.y, 1, b.h, C.line);
    this.variables({ ...b, x: b.x + a + 1, w: v });
    ui.rect(b.x + a + v, b.y, 1, b.h, C.line);
    this.output({ ...b, x: b.x + a + v + 1, w: b.w - a - v - 1 }, now);
  }

  /** 왼쪽은 기록, 오른쪽은 채팅. */
  output(b, now) {
    const wide = Math.round(Math.max(Math.min(280, b.w), b.w * 0.46));
    if (b.w > wide) this.console({ ...b, w: b.w - wide - 1 }, this.game.logs);
    this.terminal({ ...b, x: b.x + b.w - wide, w: wide }, now);
    this.ui.rect(b.x + b.w - wide - 1, b.y, 1, b.h, C.edge);
  }

  threads(b) {
    const { ui, game } = this, mine = game.mine, list = mine ? [mine, ...game.players.filter((p) => p !== mine)] : game.players;
    ui.clip(b.x, b.y, b.w, b.h, () => {
      list.forEach((p, i) => {
        const y = b.y + 5 + i * ROW, own = p === mine, state = p.alive ? (p.heldUntil > performance.now() ? 'SUSPENDED' : 'RUNNING') : p.away ? 'DETACHED' : p.out ? 'TERMINATED' : 'WAITING';
        if (own) ui.rect(b.x + 6, y, b.w - 12, ROW, C.select, 4);
        ui.icon('thread', b.x + 14, y + 4, p.alive ? C.soft : C.faint);
        const name = ui.text(`"${p.name}"`, b.x + 38, y + 12, p.alive ? C.text : C.faint, FONT.ui, 118);
        ui.text(own ? '@me' : `@${p.id}`, b.x + 42 + name, y + 12, C.faint);
        ui.text(state, b.x + b.w - 84, y + 12, own ? C.soft : C.faint, FONT.small);
        if (p.alive) ui.text(p.hp, b.x + b.w - 116, y + 12, C.faint, FONT.small);
      });
      if (!list.length) ui.text('Not connected', b.x + 16, b.y + 18, C.faint);
    });
  }

  variables(b) {
    const { ui, game } = this, p = game.mine;
    if (!p) return;
    const rows = [
      ['this', `{Member@${p.id}} "${p.name}"`, C.soft], ['angle', p.angle, '#2aacb8'], ['hp', p.hp, '#2aacb8'],
      ['config', gear(p.chassis, p.weapon).name, C.purple], ['rounds', `[${p.rounds.slice(0, 3).join(', ')}]`, '#2aacb8'], ['wins', p.wins, '#2aacb8'],
    ];
    ui.clip(b.x, b.y, b.w, b.h, () => rows.forEach(([name, value, color], i) => {
      const y = b.y + 15 + i * 21;
      ui.rect(b.x + 14, y - 5, 10, 10, i ? '#3d4b66' : '#4d4166', 2);
      const used = ui.text(name, b.x + 32, y, C.orange);
      ui.text('=', b.x + 38 + used, y, C.faint);
      ui.text(value, b.x + 52 + used, y, color, FONT.ui, b.w - used - 60);
    }));
  }

  console(b, logs) {
    const { ui } = this, line = 20, room = Math.floor((b.h - 8) / line);
    ui.rect(b.x, b.y, b.w, b.h, C.editor);
    ui.clip(b.x, b.y, b.w, b.h, () => logs.slice(-room).forEach((log, i) => {
      const y = b.y + 15 + i * line, [label, color] = LEVEL[log.level] || LEVEL.info;
      const time = `${log.at.toTimeString().slice(0, 8)}.${String(log.at.getMilliseconds()).padStart(3, '0')}`;
      let x = b.x + 14 + ui.text(b.w > 520 ? time : time.slice(0, 8), b.x + 14, y, C.faint, FONT.code) + 12;
      x += ui.text(label, x, y, color, FONT.code) + 12;
      if (b.w > 520) x += ui.text('b.SessionService', x, y, '#4f8a8b', FONT.code) + 10;
      ui.text(`: ${log.text}`, x, y, '#bcbec4', FONT.code, b.x + b.w - x - 10);
    }));
  }

  terminal(b, now) {
    const { ui, game, input } = this, line = 21, room = Math.floor((b.h - 34) / line);
    ui.rect(b.x, b.y, b.w, b.h, C.editor);
    const shown = game.chats.slice(-room);
    shown.forEach((chat, i) => {
      const y = b.y + 16 + i * line, mine = chat.id === game.me;
      const used = ui.text(`${chat.name}@breakpoint`, b.x + 16, y, mine ? C.blue : C.green, FONT.code);
      const sign = ui.text(' % ', b.x + 16 + used, y, C.faint, FONT.code);
      ui.text(chat.text, b.x + 18 + used + sign, y, '#bcbec4', FONT.code, b.w - used - sign - 40);
    });
    const y = b.y + 16 + shown.length * line, name = game.mine?.name || 'guest';
    const used = ui.text(`${name}@breakpoint`, b.x + 16, y, C.blue, FONT.code), sign = ui.text(' % ', b.x + 16 + used, y, C.faint, FONT.code);
    const x = b.x + 18 + used + sign;
    if (input.is('chat')) input.draw(ui, x, y, b.w - used - sign - 40, FONT.code, now);
    else ui.text('Enter로 채팅', x, y, '#4b5059', FONT.code);
    ui.hit(b.x, b.y, b.w, b.h, { cursor: 'text', onClick: () => this.openTerminal() });
  }

  // ---------------------------------------------------------------- 상태 표시줄, 알림

  statusBar(w, h, now) {
    const { ui, game } = this, y = h - STATUS, mid = y + STATUS / 2;
    ui.rect(0, y, w, STATUS, C.panel);
    ui.rect(0, y, w, 1, C.line);
    let x = 14;
    const parts = this.tab.split('/');
    parts.unshift('breakpoint');
    parts.forEach((part, i) => {
      if (i) {
        ui.icon('right', x - 1, mid - 8, C.faint);
        x += 15;
      }
      x += ui.text(part, x, mid, i === parts.length - 1 ? C.soft : C.faint, FONT.small) + 2;
    });
    const p = this.hidden ? null : game.mine;
    let right = w - 14;
    const cells = ['4 spaces', 'UTF-8', 'LF', p ? game.caret.join(':') : '1:1'];
    cells.forEach((cell, i) => {
      right -= ui.measure(cell, FONT.small);
      ui.text(cell, right, mid, i === 3 ? C.text : C.soft, FONT.small);
      right -= 22;
    });
    if (!this.hidden) this.progress(right - 6, mid);
  }

  /** 뒤에서 도는 빌드의 진행 막대가 라운드다. 이기는 데 가장 가까운 사람을 보인다. 다시 들어가기와 긴 재장전이 먼저다. */
  progress(right, mid) {
    const { ui, game } = this, me = game.mine, w = 150, x = right - w, { reload, back } = game, top = game.ranking[0];
    if (!me) return;
    const { rest } = gear(me.chassis, me.weapon);
    const lead = game.sides.length ? [...game.sides].sort((a, b) => game.progress(b) - game.progress(a))[0] : top, golden = lead.gold / game.round.gold >= lead.kills / game.round.kills;
    let label = `Build #${game.round.round}: ${lead.team ? TEAMS[lead.team] : top.name} ${golden ? `황금똥 ${lead.gold}/${game.round.gold}` : `킬 ${lead.kills}/${game.round.kills}`}`, part = game.progress(lead);
    const { rollout } = game;
    if (rollout?.running) {
      const left = Math.max(0, rollout.endsAt - performance.now()), live = rollout.state === 'LIVE';
      [label, part] = [`${live ? `Installing at ${rollout.site}` : `Build #${game.round.round}`}: ${clock(left)}`, 1 - left / (live ? rollout.fuse : rollout.length)];
    } else if (rollout || game.lobby) [label, part] = ['Waiting for reviewers…', 0];
    const lost = game.result?.reason === 'shipped';
    if (game.result) [label, part] = [`Build #${game.round.round} ${lost ? 'failed' : 'finished'}`, 1];
    else if (!me.alive && back > 0 && !me.out) [label, part] = ['Restarting…', 1 - back / 3000];
    else if (me.alive && reload > 0 && rest >= 1000) [label, part] = ['Indexing…', 1 - reload / Math.max(reload, rest)];
    ui.text(label, x - ui.measure(label, FONT.small) - 10, mid, C.soft, FONT.small);
    ui.rect(x, mid - 2, w, 4, '#4e5157', 2);
    if (part > 0) ui.rect(x, mid - 2, Math.max(2, w * Math.min(1, part)), 4, lost ? FAULT : C.accent, 2);
  }

  notifications(x, y, w, h) {
    const { ui } = this;
    ui.rect(x, y, 1, h, C.line);
    ui.text('Notifications', x + 14, y + 20, C.text, FONT.bold);
    ui.clip(x, y + 38, w, h - 38, () => [...this.history].reverse().forEach((b, i) => {
      const top = y + 42 + i * 52;
      ui.icon(b.icon, x + 14, top + 6, b.color);
      ui.text(b.title, x + 38, top + 14, C.text, FONT.ui, w - 50);
      ui.text(b.body, x + 38, top + 33, C.faint, FONT.small, w - 50);
    }));
    if (!this.history.length) ui.text('새 알림 없음', x + 14, y + 54, C.faint);
  }

  tooltip(w, h) {
    const { ui } = this, hit = ui.at(ui.mouse.x, ui.mouse.y);
    if (!hit?.tip || ui.mouse.still < 26) return;
    const width = ui.measure(hit.tip, FONT.small) + 20, x = Math.max(6, Math.min(w - width - 6, ui.mouse.x - width / 2));
    const y = ui.mouse.y + 52 > h ? ui.mouse.y - 40 : ui.mouse.y + 22;
    ui.shadow(x, y, width, 28, 5);
    ui.text(hit.tip, x + 10, y + 14, C.text, FONT.small);
  }
}
