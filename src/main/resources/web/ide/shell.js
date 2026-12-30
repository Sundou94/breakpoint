import { ITEMS, WEAPONS, WEATHER } from '../game.js';
import { Dialogs } from './dialogs.js';
import { C, FONT } from './ui.js';

/**
 * IDE 껍데기. 게임 기능은 모두 원래 IDE에 있을 법한 자리에 넣는다.
 *   실행 구성 = 무기, 실행 = 발사, 디버그 스레드 = 차례, 변수 = 조준과 체력,
 *   실행 전 작업(Before launch) = 아이템, 환경 변수 = 날씨, 진행 막대 = 힘, 터미널 = 채팅, 테스트 결과 = 순위, 브랜치 = 지도
 */

const ARENA = 'src/main/java/breakpoint/Arena.java';
const TITLE = 40, STRIPE = 40, TABS = 38, STATUS = 28, ROW = 24;
const TOOLS = [
  { id: 'run', icon: 'run', label: 'Run' },
  { id: 'debug', icon: 'bug', label: 'Debug' },
  { id: 'terminal', icon: 'terminal', label: 'Terminal' },
];
const LEVEL = { info: ['INFO ', C.green], warn: ['WARN ', C.yellow], error: ['ERROR', C.red] };

export class Shell {
  constructor(ui, game, field, source, input, actions) {
    Object.assign(this, { ui, game, field, source, input, actions });
    this.tabs = [ARENA];
    this.tab = ARENA;
    this.tool = 'debug';
    this.treeOpen = true;
    this.folded = new Set(['src/main/resources/web']);
    this.playing = true;
    this.scroll = new Map();
    this.popup = null;
    this.bell = false;
    this.unread = 0;
    this.balloons = [];
    this.history = [];
    this.dialogs = new Dialogs(ui, game, input);
    this.typed = '';
    game.on('weather', (m) => {
      const [, name, note] = WEATHER[m.kind];
      this.notify(`WEATHER=${WEATHER[m.kind][0]}`, `${name}. ${note}`, 'wind', C.yellow);
    });
    game.on('chat', () => { if (this.tool !== 'terminal') this.unread++; });
    game.on('result', (m) => {
      this.tool = 'run';
      this.notify(m.winner === game.me ? '승리' : `${m.name || '무승부'}${m.winner ? ' 승리' : ''}`, 'Tests finished. 실행 버튼으로 다시 시작', 'check', C.green);
    });
    game.on('start', (m) => {
      this.tool = 'debug';
      this.notify(`Checked out ${m.branch}`, '새 판 시작', 'branch', C.blue);
    });
    game.on('turn', (p) => { if (p?.id === game.me) this.notify('Breakpoint reached', '내 차례. ↑↓ 각도, 스페이스 길게 눌러 발사', 'bug', C.red); });
    game.on('notice', (m) => { if (m.level === 'error') this.notify('Cannot run', m.text, 'bug', C.red); });
  }

  /** Esc 하나로 게임에 관한 것을 모두 걷어 낸다. 편집기와 창 배치는 그대로라서 화면이 튀지 않는다. */
  get hidden() {
    return !this.playing;
  }

  toggleGame() {
    this.playing = !this.playing;
    this.popup = null;
    this.actions.release();
    if (this.hidden) {
      this.typed = this.input.is('name') ? this.input.element.value : '';
      this.input.close();
      this.scroll.set(ARENA, this.field.topRow() * 22);
      return;
    }
    this.tab = ARENA;
    this.balloons = [];
    if (!this.game.joined) this.input.open('name', this.typed, 12, null);
  }

  get inArena() {
    return this.tab === ARENA && this.playing;
  }

  notify(title, body, icon, color) {
    const item = { title, body, icon, color, at: performance.now() };
    this.balloons = [...this.balloons.slice(-2), item];
    this.history = [...this.history.slice(-14), item];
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
    if (id === 'terminal' && this.tool) this.openTerminal();
    else if (this.input.is('chat')) this.input.close();
  }

  openTerminal() {
    this.tool = 'terminal';
    this.unread = 0;
    this.input.open('chat', '', 120, (text) => {
      if (text.trim()) this.game.send(`chat ${text}`);
      else this.input.close();
      this.input.element.value = '';
    });
  }

  // ---------------------------------------------------------------- 전체 배치

  draw(w, h, now, dpr) {
    const { ui } = this;
    ui.begin();
    ui.rect(0, 0, w, h, C.panel);
    const treeW = this.treeOpen && w > 900 ? 248 : 0, bellW = this.bell && !this.hidden ? 270 : 0;
    const toolH = this.tool ? Math.min(214, h * 0.32) : 0;
    const editor = { x: STRIPE + treeW, y: TITLE, w: w - STRIPE * 2 - treeW - bellW, h: h - TITLE - STATUS - toolH };
    this.titleBar(w);
    this.stripes(w, h);
    if (treeW) this.tree(STRIPE, TITLE, treeW, h - TITLE - STATUS - toolH);
    this.editor(editor, now, dpr);
    if (bellW) this.notifications(w - STRIPE - bellW, TITLE, bellW, h - TITLE - STATUS - toolH);
    if (toolH) this.toolWindow(STRIPE, h - STATUS - toolH, w - STRIPE * 2, toolH, now);
    this.statusBar(w, h, now);
    if (!this.hidden) this.drawBalloons(w - STRIPE - 14, h - STATUS - toolH - 12, now);
    if (this.popup === 'config') this.configPopup(w);
    if (!this.hidden && this.dialogs.open) this.dialogs.draw(w, h, now, this.actions.join);
    this.tooltip(w, h);
  }

  titleBar(w) {
    const { ui, game } = this;
    ui.rect(0, 0, w, TITLE, C.panel);
    ui.rect(0, TITLE - 1, w, 1, C.line);
    ui.iconButton('menu', 6, 6, 28, { tip: 'Project (프로젝트 창 접기)', onClick: () => { this.treeOpen = !this.treeOpen; } });
    ui.rect(46, 10, 20, 20, C.red, 5);
    ui.rect(52, 16, 8, 8, '#ffffff', 4);
    let x = 74 + ui.text('breakpoint', 74, 20, C.text, FONT.bold) + 4;
    ui.icon('down', x, 12, C.soft);
    x += 28;
    ui.icon('branch', x, 12, C.soft);
    x += 21 + ui.text(game.world ? game.world.branch : 'main', x + 21, 20, C.text) + 4;
    ui.icon('down', x, 12, C.soft);

    let right = w - 40;
    ui.iconButton('bell', right, 6, 28, { tip: 'Notifications', on: this.bell, onColor: C.hover, onClick: () => { if (!this.hidden) this.bell = !this.bell; } });
    right -= 44;
    ui.iconButton('stop', right, 6, 28, { tip: this.hidden ? 'Stop' : 'Stop (Esc): 게임 숨기기', color: C.red, onClick: () => this.toggleGame() });
    right -= 32;
    if (this.hidden) {
      this.quietButtons(right);
      return;
    }
    const lobby = game.phase === 'LOBBY' && !game.shot;
    ui.iconButton('bug', right, 6, 28, { tip: 'Debug: 연습 상대 부르기', color: C.green, disabled: !lobby, onClick: () => game.send('bot') });
    right -= 32;
    ui.iconButton('run', right, 6, 28, {
      tip: lobby ? 'Run: 판 시작' : 'Run (Space): 누르는 동안 힘을 모아 발사', color: C.green, disabled: !lobby && !game.myTurn,
      onClick: () => { if (lobby) game.send('start'); }, onDown: () => { if (!lobby) this.actions.charge(true); },
    });
    const me = game.mine, weapon = WEAPONS[me?.weapon || 0], name = weapon.name;
    const boxW = ui.measure(name) + 56;
    right -= boxW + 6;
    if (ui.over(right, 6, boxW, 28) || this.popup === 'config') ui.rect(right, 6, boxW, 28, C.hover, 6);
    ui.icon(['terminal', 'thread', 'rerun'][me?.weapon || 0], right + 8, 12, C.blue);
    ui.text(name, right + 30, 20);
    ui.icon('down', right + boxW - 21, 12);
    ui.hit(right, 6, boxW, 28, { cursor: 'pointer', tip: 'Run Configuration: 무기 고르기 (1, 2, 3)', onClick: () => { this.popup = this.popup ? null : 'config'; } });
    this.configX = right;
    if (!lobby && me?.playing && me.alive) this.itemButtons(right - 14, me);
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
    const { ui, game } = this;
    ui.rect(right + 4, 13, 1, 14, C.edge);
    [...me.items].reverse().forEach((id, back) => {
      const slot = me.items.length - 1 - back, item = ITEMS[id], used = me.spent.includes(id), w = ui.measure(item.name) + 56;
      right -= w;
      const live = game.myTurn && !used, hot = live && ui.over(right, 6, w, 28);
      if (hot) ui.rect(right, 6, w, 28, C.hover, 6);
      ui.icon(used ? 'check' : item.icon, right + 6, 12, used ? '#5a5d63' : live ? C.orange : C.soft);
      ui.text(item.name, right + 27, 20, used ? '#5a5d63' : live ? C.text : C.soft);
      ui.text(slot + 4, right + w - 20, 20, used ? '#5a5d63' : C.faint, FONT.small);
      ui.hit(right, 6, w, 28, { cursor: live ? 'pointer' : 'default', tip: `${item.note} (${slot + 4})`, onClick: () => { if (live) game.send(`item ${slot}`); } });
      right -= 4;
    });
  }

  configPopup(w) {
    const { ui, game } = this, me = game.mine, x = Math.min(this.configX, w - 330), y = TITLE + 2, width = 316, lobby = game.phase === 'LOBBY' && !game.shot;
    ui.hit(0, 0, w, 4000, { solid: true, onClick: () => { this.popup = null; } });
    ui.shadow(x, y, width, 30 + WEAPONS.length * 44 + 8 + (lobby ? 38 : 0));
    ui.text('Run Configurations', x + 14, y + 17, C.faint, FONT.small);
    WEAPONS.forEach((weapon, i) => {
      const top = y + 30 + i * 44, left = me ? me.ammo[i] : -1, empty = left === 0;
      if (ui.over(x + 6, top, width - 12, 42)) ui.rect(x + 6, top, width - 12, 42, C.select, 5);
      ui.icon(['terminal', 'thread', 'rerun'][i], x + 16, top + 13, empty ? C.faint : C.blue);
      ui.text(weapon.name, x + 42, top + 13, empty ? C.faint : C.text);
      ui.text(weapon.note, x + 42, top + 30, C.faint, FONT.small);
      const count = left < 0 ? '∞' : `${left}발`;
      ui.text(count, x + width - 22 - ui.measure(count, FONT.small), top + 21, C.soft, FONT.small);
      ui.hit(x + 6, top, width - 12, 42, { cursor: 'pointer', onClick: () => { game.send(`weapon ${i}`); this.popup = null; } });
    });
    if (!lobby) return;
    const top = y + 34 + WEAPONS.length * 44;
    ui.rect(x + 10, top - 2, width - 20, 1, C.edge);
    if (ui.over(x + 6, top + 2, width - 12, 30)) ui.rect(x + 6, top + 2, width - 12, 30, C.select, 5);
    ui.text('Edit Configurations…', x + 16, top + 17);
    ui.text('탱크, 아이템', x + width - 22 - ui.measure('탱크, 아이템', FONT.small), top + 17, C.faint, FONT.small);
    ui.hit(x + 6, top + 2, width - 12, 30, { cursor: 'pointer', onClick: () => { this.popup = null; this.dialogs.editing = true; } });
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
    ui.iconButton('bell', w - STRIPE + 5, TITLE + 6, 30, { tip: 'Notifications', on: this.bell && !this.hidden, onColor: '#43454a', onClick: () => { if (!this.hidden) this.bell = !this.bell; } });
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
        if (row.note) ui.text(row.note, left + 30 + used, ry + 12, C.faint, FONT.ui, x + w - left - 40 - used);
        if (row.act && ry + ROW > y + 38) ui.hit(x + 6, Math.max(ry, y + 38), w - 12, ROW, { cursor: 'pointer', onClick: row.act, onWheel: (d) => this.scrollBy(key, d, rows.length * ROW - h + 50) });
      });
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
    for (const p of groups.get('') || []) rows.push(file(p, 1));
    rows.push({ name: 'External Libraries', depth: 0, icon: 'library', note: '< 11 > JDK' });
    return rows;
  }

  scrollBy(key, delta, max) {
    this.scroll.set(key, Math.max(0, Math.min(Math.max(0, max), (this.scroll.get(key) || 0) + delta)));
  }

  // ---------------------------------------------------------------- 편집기

  editor(area, now, dpr) {
    const { ui, game } = this;
    ui.rect(area.x, area.y, area.w, area.h, C.editor);
    let x = area.x;
    ui.clip(area.x, area.y, area.w, TABS, () => {
      for (const path of this.tabs) {
        const name = path.split('/').pop(), width = ui.measure(name) + 66, picked = path === this.tab;
        if (!picked && ui.over(x, area.y, width, TABS)) ui.rect(x, area.y, width, TABS, '#26282c');
        ui.badge(path, x + 14, area.y + 11);
        ui.text(name, x + 36, area.y + 19, picked ? C.text : C.soft);
        if (picked) ui.rect(x, area.y + TABS - 3, width, 3, C.accent);
        ui.hit(x, area.y, width, TABS, { cursor: 'pointer', onClick: () => { this.tab = path; } });
        if (path !== ARENA) ui.iconButton('close', x + width - 26, area.y + 9, 20, { onClick: () => this.closeFile(path) });
        else if (game.myTurn && !picked && !this.hidden) ui.rect(x + width - 20, area.y + 16, 7, 7, C.orange, 4);
        x += width;
      }
    });
    ui.rect(area.x, area.y + TABS, area.w, 1, C.edge);
    const body = { x: area.x, y: area.y + TABS + 1, w: area.w, h: area.h - TABS - 1 };
    this.body = body;
    if (this.inArena) {
      this.field.draw(ui.ctx, body, dpr);
      ui.hit(body.x, body.y, body.w, body.h, { cursor: 'text', onClick: () => { if (this.input.is('chat')) this.input.close(); }, onDrag: (dx, dy) => this.field.pan(dx, dy), onWheel: (dy, dx) => this.field.pan(-dx, -dy) });
      this.inspections(body);
      this.scrollbar(body);
      if (game.joined && !this.dialogs.open && game.phase === 'LOBBY' && !game.result && !game.shot) this.shortcuts(body);
    } else this.listing(body, this.tab);
    ui.rect(area.x, area.y + area.h - 1, area.w, 1, C.line);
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

  /** 오른쪽 위 검사 결과 자리: 바람, 남은 시간, 살아 있는 수. */
  inspections(body) {
    const { ui, game } = this;
    if (game.phase === 'LOBBY') return;
    const wind = game.wind === 0 ? '0' : `${game.wind < 0 ? '←' : '→'} ${Math.abs(game.wind)}`;
    const alive = game.players.filter((p) => p.playing && p.alive).length, left = game.secondsLeft;
    const parts = [['env', WEATHER[game.weather][0], game.weather === 'TYPHOON' ? C.orange : C.text], ['wind', wind, C.text], ['alive', String(alive), C.green], ['timeout', game.phase !== 'AIMING' ? '…' : `${left}s`, left <= 7 && game.phase === 'AIMING' ? C.orange : C.text]];
    let width = 12;
    for (const [k, v] of parts) width += ui.measure(k, FONT.small) + ui.measure(v, FONT.bold) + 22;
    let x = body.x + body.w - width - 14;
    const y = body.y + 10;
    ui.rect(x, y, width, 26, 'rgba(43,45,48,.92)', 5);
    ui.frame(x, y, width, 26, C.edge, 5);
    x += 12;
    for (const [k, v, color] of parts) {
      x += ui.text(k, x, y + 13, C.faint, FONT.small) + 6;
      x += ui.text(v, x, y + 13, color, FONT.bold) + 16;
    }
  }

  /** 가로 스크롤 막대가 곧 전체 지도다. 표시 하나가 탱크 하나. */
  scrollbar(body) {
    const { ui, game, field } = this, world = field.world;
    if (!world || !field.px) return;
    const x = body.x + 58, w = body.w - 72, y = body.y + body.h - 13, k = w / world.w;
    const from = Math.max(0, field.cam.x) * k, to = Math.min(world.w, field.cam.x + field.px.w) * k;
    ui.rect(x + from, y + 2, to - from, 8, 'rgba(255,255,255,.13)', 4);
    for (const p of game.players) {
      if (!p.playing) continue;
      const color = !p.alive ? '#5a5d63' : p.id === game.me ? C.blue : p.id === game.active ? C.orange : C.soft;
      ui.rect(x + p.x * k - 1.5, y + 1, 3, 10, color, 1);
    }
  }

  shortcuts(body) {
    const { ui, game } = this, ready = game.players.filter((p) => p.playing).length;
    const rows = [['이동', '← →'], ['포신 각도', '↑ ↓'], ['발사', 'Space 길게'], ['무기', '1  2  3'], ['아이템', '4  5'], ['채팅', 'Enter'], ['게임 숨기기, 다시 보기', 'Esc']];
    const w = 330, h = 92 + rows.length * 25, x = Math.round(body.x + (body.w - w) / 2), y = body.y + 22;
    ui.shadow(x, y, w, h);
    ui.text('Keymap', x + 20, y + 24, C.text, FONT.title);
    rows.forEach(([name, key], i) => {
      ui.text(name, x + 20, y + 56 + i * 25, C.soft);
      ui.text(key, x + w - 20 - ui.measure(key), y + 56 + i * 25, C.blue);
    });
    const hint = ready < 2 ? '벌레 아이콘으로 연습 상대를 부르면 시작 가능' : `${ready}명 준비. 실행 아이콘으로 시작`;
    ui.text(hint, x + 20, y + h - 20, ready < 2 ? C.faint : C.green, FONT.small);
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
    else if (this.tool === 'debug') this.debugPanel(body);
    else if (this.tool === 'run') this.runPanel(body);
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

  debugPanel(b) {
    const { ui, game } = this, a = Math.min(310, b.w * 0.27), v = Math.min(230, b.w * 0.2);
    this.threads({ ...b, w: a });
    ui.rect(b.x + a, b.y, 1, b.h, C.line);
    this.variables({ ...b, x: b.x + a + 1, w: v });
    ui.rect(b.x + a + v, b.y, 1, b.h, C.line);
    this.console({ ...b, x: b.x + a + v + 1, w: b.w - a - v - 1 }, game.logs);
  }

  threads(b) {
    const { ui, game } = this;
    ui.clip(b.x, b.y, b.w, b.h, () => {
      game.players.forEach((p, i) => {
        const y = b.y + 5 + i * ROW, active = p.id === game.active && game.phase !== 'LOBBY';
        const state = !p.online ? 'DETACHED' : !p.playing ? 'WATCHING' : !p.alive ? 'TERMINATED' : active ? 'RUNNING' : game.phase === 'LOBBY' ? (p.ready ? 'READY' : 'EDITING') : 'WAITING';
        if (active) ui.rect(b.x + 6, y, b.w - 12, ROW, C.select, 4);
        ui.icon(p.alive ? 'thread' : 'close', b.x + 14, y + 4, p.alive ? (active ? C.orange : C.green) : C.faint);
        const color = p.alive ? C.text : C.faint, name = ui.text(`"${p.name}"`, b.x + 38, y + 12, color, FONT.ui, 118);
        ui.text(p.id === game.me ? '@me' : `@${p.id}`, b.x + 42 + name, y + 12, C.faint);
        ui.text(state, b.x + b.w - 92, y + 12, active ? C.orange : C.faint, FONT.small);
        if (p.playing) {
          ui.rect(b.x + b.w - 128, y + 10, 28, 4, '#1e1f22', 2);
          if (p.hp > 0) ui.rect(b.x + b.w - 128, y + 10, (28 * p.hp) / p.maxHp, 4, p.hp > p.maxHp * 0.4 ? C.green : C.orange, 2);
        }
      });
      if (!game.players.length) ui.text('Not connected', b.x + 16, b.y + 18, C.faint);
    });
  }

  variables(b) {
    const { ui, game } = this, p = game.turn && game.phase !== 'LOBBY' ? game.turn : game.mine;
    if (!p) return;
    const wind = game.phase === 'LOBBY' ? '0' : `${game.wind}`, rows = [
      ['this', `{Player@${p.id}} "${p.name}"`, C.soft], ['angle', p.angle, '#2aacb8'], ['power', p.power, '#2aacb8'],
      ['wind', wind, '#2aacb8'], ['env', `WEATHER=${WEATHER[game.weather][0]}`, '#6aab73'], ['weapon', WEAPONS[p.weapon].name, C.purple], ['fuel', p.fuel, '#2aacb8'], ['hp', p.hp, '#2aacb8'],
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
      const time = log.at.toTimeString().slice(0, 8);
      let x = b.x + 14 + ui.text(time, b.x + 14, y, C.faint, FONT.code) + 12;
      x += ui.text(label, x, y, color, FONT.code) + 12;
      ui.text(log.text, x, y, log.level === 'error' ? C.red : '#bcbec4', FONT.code, b.x + b.w - x - 10);
    }));
  }

  /** 한 판의 결과를 테스트 결과처럼 보여 준다. */
  runPanel(b) {
    const { ui, game } = this, result = game.result, a = Math.min(520, b.w * 0.45);
    if (!result) this.console(b, game.logs);
    else {
      const rows = [...result.rows].sort((p, q) => (q.id === result.winner) - (p.id === result.winner) || q.dealt - p.dealt);
      ui.icon('check', b.x + 14, b.y + 8, C.green);
      ui.text(`Tests passed: ${result.winner ? 1 : 0}, failed: ${rows.length - (result.winner ? 1 : 0)}`, b.x + 38, b.y + 16);
      const cols = [a - 210, a - 140, a - 66];
      ['shots', 'damage', 'kills'].forEach((t, i) => ui.text(t, b.x + cols[i], b.y + 16, C.faint, FONT.small));
      rows.forEach((p, i) => {
        const y = b.y + 32 + i * ROW, won = p.id === result.winner;
        if (p.id === game.me) ui.rect(b.x + 6, y, a - 12, ROW, '#32353b', 4);
        ui.icon(won ? 'check' : 'close', b.x + 24, y + 4, won ? C.green : C.red);
        ui.text(p.name, b.x + 48, y + 12, won ? C.text : C.soft, won ? FONT.bold : FONT.ui, 180);
        [p.shots, p.dealt, p.kills].forEach((n, k) => ui.text(n, b.x + cols[k], y + 12, won ? C.text : C.soft));
      });
      ui.rect(b.x + a, b.y, 1, b.h, C.line);
      const right = b.x + a + 1;
      this.console({ x: right, y: b.y, w: b.w - a - 1, h: b.h }, game.logs);
      if (game.phase === 'LOBBY') ui.button('Rerun', b.x + b.w - 92, b.y + b.h - 38, { primary: true, w: 78, onClick: () => game.send('start') });
    }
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
    const p = this.hidden ? null : game.phase === 'LOBBY' ? game.mine : game.turn;
    let right = w - 14;
    const cells = ['4 spaces', 'UTF-8', this.hidden && game.myTurn ? 'CRLF' : 'LF', p ? `${p.angle}:${p.power}` : '1:1'];
    cells.forEach((cell, i) => {
      right -= ui.measure(cell, FONT.small);
      ui.text(cell, right, mid, i === 3 ? C.text : C.soft, FONT.small);
      right -= 22;
    });
    if (!this.hidden) this.progress(right - 6, mid, now);
  }

  /** 뒤에서 도는 작업의 진행 막대가 곧 발사하는 힘이다. */
  progress(right, mid, now) {
    const { ui, game, field } = this, p = game.turn, w = 170, x = right - w;
    if (!p || game.phase === 'LOBBY') return;
    const busy = game.phase === 'RESOLVING', charging = !busy && now - (p.chargedAt || -9999) < 700 && p.power > 0;
    const label = busy ? 'Resolving…' : charging ? `Building ${p.power}%` : p.id === game.me ? 'Waiting for input' : `Waiting for "${p.name}"`;
    ui.text(label, x - ui.measure(label, FONT.small) - 10, mid, C.soft, FONT.small);
    ui.rect(x, mid - 2, w, 4, '#4e5157', 2);
    if (busy) {
      const t = (now * 0.0009) % 1.3;
      ui.clip(x, mid - 2, w, 4, () => ui.rect(x + (t - 0.3) * w, mid - 2, w * 0.3, 4, C.accent, 2));
    } else if (charging) ui.rect(x, mid - 2, (w * p.power) / 100, 4, p.power > 85 ? C.orange : C.accent, 2);
    if (p.id === game.me && field.lastPower) ui.rect(x + (w * field.lastPower) / 100 - 1, mid - 5, 2, 10, C.text);
  }

  drawBalloons(right, bottom, now) {
    const { ui } = this, w = 330;
    this.balloons = this.balloons.filter((b) => now - b.at < 3800);
    let y = bottom;
    for (const b of [...this.balloons].reverse()) {
      const age = now - b.at, k = Math.min(1, age / 180, (3800 - age) / 260), slide = (1 - k) * 26;
      y -= 62;
      ui.ctx.globalAlpha = Math.max(0, k);
      ui.shadow(right - w + slide, y, w, 56, 8);
      ui.icon(b.icon, right - w + slide + 14, y + 11, b.color);
      ui.text(b.title, right - w + slide + 40, y + 19, C.text, FONT.bold, w - 56);
      ui.text(b.body, right - w + slide + 40, y + 38, C.soft, FONT.small, w - 56);
      ui.ctx.globalAlpha = 1;
      y -= 6;
    }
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
