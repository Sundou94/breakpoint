/** 서버에서 온 소식을 모아 두는 곳. 날아가는 것은 서버와 같은 식으로 여기서도 계산해 그린다. */

const GRAVITY = 0.0488;

export const WEAPONS = [
  { name: 'Main', icon: 'terminal', note: '한 발', rest: 300 },
  { name: 'ForkJoin', icon: 'thread', note: '꼭대기에서 세 갈래', rest: 600 },
  { name: 'GarbageCollector', icon: 'rerun', note: '땅을 뚫고 들어가 터짐', rest: 600 },
  { name: 'Rebase', icon: 'branch', note: '떨어진 자리로 내가 이동, 맞히면 자리 바꿈', rest: 1500 },
];

/** 순서와 이름은 서버의 Task와 같다. */
export const ITEMS = [
  { name: 'Rerun', icon: 'rerun', note: '다음 한 발이 연달아 세 번 나감' },
  { name: 'HotSwap', icon: 'wrench', note: '체력 35 회복' },
  { name: '@Override', icon: 'wind', note: '15초 동안 바람과 태풍 무시' },
  { name: 'Firewall', icon: 'shield', note: '다음에 맞는 피해 60% 막기' },
  { name: 'Move Refactor', icon: 'move', note: '다른 자리로 순간 이동' },
  { name: 'Profiler', icon: 'chart', note: '15초 동안 떨어질 곳까지 보기' },
  { name: 'Breakpoint', icon: 'pause', note: '다음 한 발이 터진 둘레를 3초 정지' },
];

export const WEATHER = {
  CLEAR: ['clear', '맑음', '바람만 살피면 됨'],
  GALE: ['gale', '강풍', '바람이 6 이상으로 붊'],
  RAIN: ['rain', '비', '젖은 땅이 조금 더 크게 파임'],
  SNOW: ['snow', '눈', '쌓인 눈이 폭발을 조금 줄임'],
  FOG: ['fog', '안개', '조준 점선이 짧아짐'],
  TYPHOON: ['typhoon', '태풍', '소용돌이가 포탄을 끌어당김'],
};

/** 한 틱 날아간다. 서버의 PathResolver.fly, Environment.push와 같은 식이다. */
export function fly(shell) {
  shell.age++;
  shell.vy += GRAVITY;
  shell.vx += shell.wind * 0.0012 * shell.drift;
  if (shell.weather === 'TYPHOON' && shell.age <= 420) {
    const dx = shell.eyeX - shell.x, dy = shell.eyeY - shell.y, d = Math.hypot(dx, dy);
    if (d <= 80 && d >= 1) {
      const pull = (0.046 * (1 - d / 80) * shell.drift) / d;
      shell.vx += (dx * 0.55 - dy) * pull;
      shell.vy += (dy * 0.55 + dx) * pull;
    }
  }
  shell.x += shell.vx;
  shell.y += shell.vy;
}

export class Game {
  constructor() {
    this.players = [];
    this.me = 0;
    this.wind = 0;
    this.weather = 'CLEAR';
    this.eye = { x: 260, y: 30 };
    this.world = null;
    this.shells = new Map();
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

  /** 킬이 많은 순서. 같으면 덜 쓰러진 쪽이, 그것도 같으면 먼저 들어온 쪽이 위다. */
  get ranking() {
    return [...this.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.id - b.id);
  }

  find(id) {
    return this.players.find((p) => p.id === id);
  }

  /** 지금 고른 무기를 다시 쏠 때까지 남은 밀리초. */
  get reload() {
    const me = this.mine;
    return me ? Math.max(0, me.readyAt[me.weapon] - performance.now()) : 0;
  }

  /** 다시 들어갈 때까지 남은 밀리초. */
  get back() {
    return this.mine ? Math.max(0, this.mine.backAt - performance.now()) : 0;
  }

  // ---------------------------------------------------------------- 접속

  /** setup은 "구성,작업,작업". 끊기면 같은 값으로 다시 들어간다. */
  join(name, setup) {
    this.name = name;
    this.setup = setup;
    let token = sessionStorage.getItem('breakpoint.token');
    if (!token) {
      token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem('breakpoint.token', token);
    }
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.socket = socket;
    socket.onopen = () => {
      this.online = true;
      socket.send(`hello ${token} ${this.setup} ${this.name}`);
    };
    socket.onmessage = (event) => this.receive(JSON.parse(event.data));
    socket.onclose = () => {
      if (this.online) this.log('warn', 'connection lost, retrying');
      this.online = false;
      setTimeout(() => this.join(this.name, this.setup), 1500);
    };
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
      case 'welcome':
        this.me = message.id;
        this.shells.clear();
        this.emit('welcome', message);
        break;
      case 'env':
        this.wind = message.wind;
        this.eye = { x: message.eyeX, y: message.eyeY };
        if (this.weather !== message.weather) {
          this.weather = message.weather;
          this.log('info', `WEATHER=${WEATHER[message.weather][0]}`);
          this.emit('weather', message);
        }
        break;
      case 'roster':
        this.sync(message.members, now);
        break;
      case 'rest':
        if (this.mine) this.mine.readyAt = message.wait.map((ms) => now + ms);
        break;
      case 'tick':
        for (const [id, x, y, facing, angle, power] of message.moved) this.move(id, { x, y, facing, angle, power }, now);
        for (const [row, col, ch] of message.typed) this.world.type(row, col, ch);
        break;
      case 'shell':
        this.shells.set(message.id, { ...message, vx: message.vx / 10000, vy: message.vy / 10000, born: message.age, start: now, stuck: 0 });
        this.emit('fire', message);
        break;
      case 'bore': {
        const shell = this.shells.get(message.id);
        if (shell) Object.assign(shell, { x: message.x, y: message.y, stuck: now });
        this.emit('bore', message);
        break;
      }
      case 'boom':
        this.shells.delete(message.id);
        this.strike(message);
        this.emit('boom', message);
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
      if (next.id === this.me && p.id) next = { ...next, angle: p.angle, power: p.power };
      return Object.assign(p, next, { readyAt: next.wait.map((ms) => now + ms), backAt: now + next.back, heldUntil: now + next.held, hopUntil: now + next.hop });
    });
  }

  move(id, next, now) {
    const p = this.find(id);
    if (!p) return;
    if (id === this.me) {
      delete next.angle;
      delete next.power;
    } else if (p.power !== next.power) p.chargedAt = now;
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
      p.shield = false;
      if (hit.id === this.me || event.by === this.me) this.log('info', `${p.name} -${hit.damage}, hp=${hit.hp}${hit.blocked ? ' (Firewall)' : ''}`);
    }
  }

  // ---------------------------------------------------------------- 날아가는 것

  /** 땅에 닿으면 서버가 터뜨릴 때까지 그 자리에서 기다린다. */
  update(now) {
    for (const shell of this.shells.values()) {
      const wanted = shell.born + ((now - shell.start) * 60) / 1000;
      while (!shell.stuck && shell.age < wanted) {
        fly(shell);
        if (this.world?.isSolid(shell.x, shell.y)) shell.stuck = now;
      }
      if ((shell.stuck && now - shell.stuck > 1200) || shell.age > 900) this.shells.delete(shell.id);
    }
  }
}
