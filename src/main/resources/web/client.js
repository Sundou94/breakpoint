/** 서버에서 온 소식을 모아 두는 곳. 날아가는 것은 서버와 같은 식으로 여기서도 계산해 그린다. */

import { CELL_H, CELL_W } from './canvas/document.js';

/** 설치된 폭탄에 손이 닿는 거리. 서버의 Rollout과 같다. */
const REACH = 14;

/** 순서와 수치는 서버의 Runner와 같다. */
export const WEAPONS = [
  { name: 'Stream', icon: 'thread', note: '소총. 누르고 있으면 연사', rest: 100, reach: 300 },
  { name: 'Pointer', icon: 'target', note: '라이플. 길에서 주워야 씀. 세고 곧은 한 발', rest: 700, reach: 720 },
  { name: 'GarbageCollector', icon: 'rerun', note: '수류탄. 벽을 넘어가 코드를 지움', rest: 900, reach: 130 },
  { name: 'Rebase', icon: 'branch', note: '자리 이동 탄. 닿은 곳으로 내가 이동', rest: 1500, reach: 500 },
];

/** 직업마다 남다른 무기. 순서와 수치는 서버의 Profile과 같다. */
const OWN = [
  { 1: { name: 'Tracer', icon: 'target', note: '저격총. 한 발이 아주 세고 끝까지 감', rest: 1300, reach: 760 } },
  { 0: { note: '소총. 다른 직업보다 1.5배 빨리 연사', rest: 66 }, 1: { note: '라이플. 누르고 있으면 빠르게 이어서 나감', rest: 280 } },
  { 2: { note: '수류탄. 멀리, 자주 던짐', rest: 500, reach: 185 } },
];

/** 그 직업이 들고 있는 무기. */
export function gear(chassis, weapon) {
  return { ...WEAPONS[weapon], ...OWN[chassis]?.[weapon] };
}

/** 팀 이름. 0은 개인전이라 비어 있다. */
export const TEAMS = ['', 'main', 'develop'];

/** 순서와 이름은 서버의 Task와 같다. */
export const ITEMS = [
  { name: 'Rerun', icon: 'rerun', note: '10초 동안 두 배로 빨리 쏨' },
  { name: 'HotSwap', icon: 'wrench', note: '체력 40 회복' },
  { name: '@Async', icon: 'move', note: '10초 동안 빨리 걸음' },
  { name: 'Firewall', icon: 'shield', note: '피해 60까지 대신 막기' },
  { name: 'Move Refactor', icon: 'branch', note: '다른 자리로 순간 이동' },
  { name: 'Profiler', icon: 'eye', note: '10초 동안 벽 뒤의 상대 보기' },
  { name: 'Breakpoint', icon: 'pause', note: '다음 한 발이 닿은 둘레를 3초 정지' },
];

/** 길에 놓이는 것. 서버의 Coin.Kind와 같은 순서다. */
export const LOOT = ['황금똥 +1', '총알', '총', '수류탄', '레이더'];

/** 탭마다 하나. 새로 고쳐도 같은 사람으로 돌아온다. */
function freshToken() {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('breakpoint.token', token);
  return token;
}

export class Game {
  constructor() {
    /** 고를 수 있는 지도와, 열린 방. */
    this.templates = [];
    this.rooms = [];
    /** 들어가 있는 방. 고르는 동안에는 null. */
    this.room = null;
    this.busy = false;
    this.notice = '';
    this.players = [];
    this.me = 0;
    /** 팀전이면 두 팀의 합계와, 설치 임무의 진행. */
    this.sides = [];
    this.rollout = null;
    /** 방장의 id. 한 게임이 끝나 방에 다시 모이는 중이면 lobby가 있다. */
    this.host = 0;
    this.lobby = null;
    this.world = null;
    this.shells = new Map();
    this.coins = new Map();
    this.round = { round: 1, gold: 30, kills: 20, wins: 3, start: 0, nextAt: 0 };
    /** 방금 끝난 라운드의 결과. */
    this.result = null;
    this.logs = [];
    this.chats = [];
    this.online = false;
    this.handlers = {};
  }

  on(name, handler) {
    (this.handlers[name] ||= []).push(handler);
  }

  emit(name, payload) {
    for (const handler of this.handlers[name] || []) handler(payload);
  }

  get mine() {
    return this.find(this.me);
  }

  get alive() {
    return Boolean(this.online && this.mine?.alive);
  }

  /** 살아 있고 멈춰 있지도 않다. */
  get free() {
    return this.alive && this.mine.heldUntil <= performance.now();
  }

  /** 라운드를 이기는 데 얼마나 가까운가. 금과 킬은 채워야 하는 수가 달라서 비율로 견준다. */
  progress(who) {
    return Math.max(who.gold / this.round.gold, who.kills / this.round.kills);
  }

  /** 이기는 데 가까운 순서. 금이든 킬이든 많은 쪽을 본다. */
  get ranking() {
    return [...this.players].sort((a, b) => this.progress(b) - this.progress(a) || b.kills + b.gold - a.kills - a.gold || a.deaths - b.deaths || a.id - b.id);
  }

  find(id) {
    return this.players.find((p) => p.id === id);
  }

  /** 지금 고른 무기를 다시 쏠 때까지 남은 밀리초. */
  get reload() {
    const me = this.mine;
    return me ? Math.max(0, me.readyAt[me.weapon] - performance.now()) : 0;
  }

  /** 우리 편인가. 나 자신도 그렇다. */
  friendly(p) {
    const me = this.mine;
    return p === me || Boolean(me?.team && p.team === me.team);
  }

  /** 다시 들어갈 때까지 남은 밀리초. */
  get back() {
    return this.mine ? Math.max(0, this.mine.backAt - performance.now()) : 0;
  }

  // ---------------------------------------------------------------- 접속

  /** setup은 "구성,작업,작업". 끊기면 같은 값으로 다시 잇고, 있던 방으로 돌아간다. */
  connect(name, setup) {
    Object.assign(this, { name, setup });
    const token = sessionStorage.getItem('breakpoint.token') || freshToken(), back = sessionStorage.getItem('breakpoint.room');
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.socket = socket;
    this.busy = Boolean(back);
    socket.onopen = () => {
      this.online = true;
      socket.send(`hello ${token} ${this.setup} ${this.name}`);
      if (back) socket.send(`enter ${back}`);
    };
    socket.onmessage = (event) => this.receive(JSON.parse(event.data));
    socket.onclose = () => {
      if (this.online) this.log('warn', 'connection lost, retrying');
      this.online = false;
      this.rooms = [];
      setTimeout(() => this.connect(this.name, this.setup), 1500);
    };
  }

  /** 이름이나 구성이 바뀌면 서버에도 알린다. */
  configure(name, setup) {
    Object.assign(this, { name, setup });
    this.send(`setup ${setup} ${name}`);
  }

  create(template, title) {
    this.busy = true;
    this.send(`create ${template} ${title}`);
  }

  enter(id) {
    this.busy = true;
    this.send(`enter ${id}`);
  }

  leave() {
    this.send('leave');
    this.clear();
  }

  /** 방장만 된다. 서버가 모두를 방 고르는 화면으로 내보낸다. */
  shutdown() {
    this.send('shutdown');
  }

  get hosting() {
    return this.host !== 0 && this.host === this.me;
  }

  /** 방에 다시 모이는 동안 보일 한 줄. */
  get gathering() {
    if (!this.lobby) return '';
    const people = this.players.filter((p) => !p.bot), left = this.lobby.until ? Math.max(0, Math.ceil((this.lobby.until - performance.now()) / 1000)) : 0;
    return `모두 고르면 새 게임 시작 (${people.filter((p) => p.ready).length}/${people.length}명)${left ? `. 늦어도 ${left}초 뒤 시작` : ''}`;
  }

  /** 방에 관한 것을 모두 비우고 고르는 화면으로 간다. */
  clear() {
    sessionStorage.removeItem('breakpoint.room');
    Object.assign(this, { room: null, busy: false, world: null, players: [], me: 0, logs: [], chats: [], result: null, sides: [], rollout: null, host: 0, lobby: null, round: { round: 1, gold: 30, kills: 20, wins: 3, start: 0, nextAt: 0 } });
    this.shells.clear();
    this.coins.clear();
    this.emit('leave');
  }

  send(text) {
    if (this.online && this.socket.readyState === 1) this.socket.send(text);
  }

  log(level, text) {
    this.logs.push({ level, text, at: new Date() });
    if (this.logs.length > 200) this.logs.shift();
  }

  // ---------------------------------------------------------------- 소식

  receive(message) {
    const now = performance.now();
    switch (message.t) {
      case 'catalog':
        this.templates = message.templates;
        break;
      case 'rooms':
        this.rooms = message.rooms;
        break;
      case 'gone':
      case 'full':
        this.clear();
        this.notice = message.t === 'full' ? `방은 ${message.most}개까지 열 수 있어요.` : '그 방은 이미 닫혔어요.';
        break;
      case 'closed': {
        const own = message.id === this.me;
        this.clear();
        this.notice = own ? '게임을 종료했어요.' : `방장 ${message.by} 님이 게임을 종료했어요.`;
        break;
      }
      case 'moved':
        // 같은 사람이 다른 탭에서 들어왔다. 이 탭은 새 사람이 되어 고르는 화면으로 간다.
        freshToken();
        this.clear();
        this.notice = '다른 탭에서 이 방을 이어 갔어요.';
        this.socket.close();
        break;
      case 'welcome':
        if (this.room?.id !== message.room) Object.assign(this, { logs: [], chats: [], players: [], result: null });
        this.me = message.id;
        this.room = { id: message.room, title: message.title, template: message.template, teams: message.teams };
        this.busy = false;
        this.notice = '';
        sessionStorage.setItem('breakpoint.room', message.room);
        this.shells.clear();
        this.emit('welcome', message);
        break;
      case 'roster':
        this.sync(message.members, now);
        this.sides = message.sides;
        this.host = message.host;
        break;
      case 'lobby':
        this.lobby = message.open ? { until: message.left ? now + message.left : 0 } : null;
        this.emit('lobby', message);
        break;
      case 'rollout':
        this.follow(message, now);
        break;
      case 'rest':
        if (this.mine) Object.assign(this.mine, { readyAt: message.wait.map((ms) => now + ms), rounds: message.rounds });
        break;
      case 'tick':
        for (const [id, x, y, angle] of message.moved) this.move(id, { x, y, angle });
        for (const [row, col, ch] of message.typed) this.world.type(row, col, ch);
        break;
      case 'shot': {
        const by = this.find(message.by);
        if (by) by.weapon = message.kind;
        this.shells.set(message.id, { ...message, vx: message.vx / 10000, vy: message.vy / 10000, age: 0, start: now, stuck: 0 });
        this.emit('fire', message);
        break;
      }
      case 'toss':
        this.shells.set(message.id, { ...message, start: now });
        this.emit('fire', message);
        break;
      case 'end':
      case 'boom':
        this.emit(message.t, { ...message, shell: this.shells.get(message.id) });
        this.shells.delete(message.id);
        this.strike(message);
        break;
      case 'coins':
        this.coins = new Map(message.coins.map((c) => [c.id, c]));
        break;
      case 'coin':
        for (const c of message.coins) this.coins.set(c.id, { ...c, at: now, from: message.from });
        break;
      case 'take': {
        const p = this.find(message.id);
        if (p) p.gold = message.gold;
        const spots = message.coins.map((id) => this.coins.get(id)).filter(Boolean);
        for (const id of message.coins) this.coins.delete(id);
        this.emit('take', { ...message, spots });
        break;
      }
      case 'round':
        if (message.round !== this.round.round || !this.round.start) this.log('info', `build #${message.round} started`);
        this.round = { round: message.round, gold: message.gold, kills: message.kills, wins: message.wins, start: now - message.age, nextAt: message.next ? now + message.next : 0 };
        this.shells.clear();
        if (!message.next) this.result = null;
        this.emit('round', message);
        break;
      case 'finish':
        this.result = message;
        this.round.nextAt = now + message.next;
        this.log('info', `build #${message.round} finished: ${message.name || `:${TEAMS[message.team]}`}`);
        if (message.decided) this.log('info', `release published by ${message.name || `:${TEAMS[message.team]}`}`);
        this.emit('finish', message);
        break;
      case 'kill':
        this.log(message.id === this.me ? 'warn' : 'info', `${message.name} terminated${message.by ? ` by ${message.who}` : ''}`);
        this.emit('kill', message);
        break;
      case 'chat':
        this.chats.push({ ...message, at: now });
        if (this.chats.length > 100) this.chats.shift();
        this.emit('chat', message);
        break;
      case 'log':
        this.log(message.level, message.text);
        break;
      default:
        this.emit(message.t, message);
        break;
    }
  }

  sync(fresh, now) {
    const known = new Map(this.players.map((p) => [p.id, p]));
    this.players = fresh.map((next) => {
      const p = known.get(next.id) || {};
      // 조준은 이미 내 화면에서 먼저 움직였다.
      if (next.id === this.me && p.id) next = { ...next, angle: p.angle };
      return Object.assign(p, next, { readyAt: next.wait.map((ms) => now + ms), backAt: now + next.back, heldUntil: now + next.held, guardUntil: now + next.guard, rerunUntil: now + next.rerun, hasteUntil: now + next.haste, profilingUntil: now + next.profiling });
    });
  }

  /** 남은 시간은 여기서 센다. 달라진 것은 기록에도 한 줄 남긴다. */
  follow(next, now) {
    const was = this.rollout;
    this.rollout = { ...next, endsAt: now + next.left, busyAt: now - next.done };
    if (was?.state !== 'LIVE' && next.state === 'LIVE') this.log('warn', `package installed at ${next.site}`);
    if (next.state === 'LOOSE' && was?.state === 'HELD') this.log('info', 'package dropped');
    if (next.running && !was?.running) this.log('info', `:${TEAMS[next.attackers]} installs, :${TEAMS[3 - next.attackers]} reviews`);
  }

  /** 이 방에 사람이 나뿐인가. 그럴 때만 연습 상대를 부를 수 있다. */
  get alone() {
    return !this.players.some((p) => !p.bot && p.id !== this.me);
  }

  /** 팀전에서 내가 공격팀인가. */
  get attacking() {
    return Boolean(this.rollout && this.mine?.team === this.rollout.attackers);
  }

  /** 지금 이 자리에서 E를 누르면 되는 일. 폭탄을 들고 구역 안에 섰으면 install, 설치된 폭탄 옆에 섰으면 revert, 아니면 빈 글자. */
  get offer() {
    const { rollout, mine } = this;
    if (!rollout?.running || this.result || !mine?.alive || !this.free || rollout.busy) return '';
    if (!this.attacking) return rollout.state === 'LIVE' && Math.hypot(mine.x - rollout.x, mine.y - rollout.y) < REACH ? 'revert' : '';
    const row = mine.y / CELL_H, col = mine.x / CELL_W;
    const inside = this.world.sites.some((s) => row >= s.top && row < s.bottom && col >= s.left && col < s.right);
    return inside && rollout.state === 'HELD' && rollout.holder === this.me ? 'install' : '';
  }

  move(id, next) {
    const p = this.find(id);
    if (!p) return;
    if (id === this.me) delete next.angle;
    Object.assign(p, next);
  }

  strike(event) {
    for (const id of event.held) {
      const p = this.find(id);
      if (!p) continue;
      p.heldUntil = performance.now() + 3000;
      if (id === this.me || event.by === this.me) this.log('info', `${p.name} suspended at breakpoint`);
    }
    for (const hit of event.hits) {
      const p = this.find(hit.id);
      if (!p) continue;
      p.hp = hit.hp;
      p.shield = hit.shield;
      if (hit.damage >= 20 && (hit.id === this.me || event.by === this.me)) this.log('info', `${p.name} -${hit.damage}, hp=${hit.hp}${hit.blocked ? ` (Firewall ${hit.blocked})` : ''}`);
    }
  }

  // ---------------------------------------------------------------- 날아가는 것

  /** 총알은 벽에 닿으면 서버가 끝났다고 할 때까지 그 자리에서 기다린다. */
  update(now) {
    for (const shell of this.shells.values()) {
      if (shell.t === 'toss') {
        if (now - shell.start > shell.fly + shell.fuse + 1500) this.shells.delete(shell.id);
        continue;
      }
      const wanted = ((now - shell.start) * 60) / 1000;
      while (!shell.stuck && shell.age < wanted) {
        shell.age++;
        for (let i = 0; i < 4 && !shell.stuck; i++) {
          if (this.world?.isSolid(shell.x + shell.vx / 4, shell.y + shell.vy / 4)) shell.stuck = now;
          else {
            shell.x += shell.vx / 4;
            shell.y += shell.vy / 4;
          }
        }
      }
      if ((shell.stuck && now - shell.stuck > 500) || shell.age > 120) this.shells.delete(shell.id);
    }
  }

  /** 내가 선 줄 번호와 칸. */
  get caret() {
    const p = this.mine;
    return p && this.world ? [this.world.firstLine + Math.floor(p.y / CELL_H), Math.round(p.x / 4) + 1] : [1, 1];
  }
}
