/** 서버에서 온 소식을 모아 두는 곳. 포탄이 나는 동안 온 소식은 터진 다음에 보여 준다. */

const HITSTOP = 55;
const AFTERMATH = 1500;

export const WEAPONS = [
  { name: 'Main', kind: 'Application', note: '한 발' },
  { name: 'ForkJoin', kind: 'Parallel', note: '꼭대기에서 세 갈래' },
  { name: 'GarbageCollector', kind: 'JAR', note: '땅을 뚫고 들어가 터짐' },
];

/** 순서와 이름은 서버의 Task와 같다. */
export const ITEMS = [
  { name: 'Rerun', icon: 'rerun', note: '이번 차례에 한 번 더 발사' },
  { name: 'HotSwap', icon: 'wrench', note: '체력 35 회복' },
  { name: '@Override', icon: 'wind', note: '이번 차례는 바람과 태풍 무시' },
  { name: 'Firewall', icon: 'shield', note: '다음에 맞는 피해 60% 막기' },
  { name: 'Move Refactor', icon: 'move', note: '다른 자리로 순간 이동' },
  { name: 'Profiler', icon: 'chart', note: '포탄이 떨어질 곳까지 보기' },
];

export const WEATHER = {
  CLEAR: ['clear', '맑음', '바람만 살피면 됨'],
  GALE: ['gale', '강풍', '바람이 6 이상으로 붊'],
  RAIN: ['rain', '비', '땅이 질어 이동 연료 두 배'],
  SNOW: ['snow', '눈', '쌓인 눈이 폭발을 조금 줄임'],
  FOG: ['fog', '안개', '조준 점선이 짧아짐'],
  TYPHOON: ['typhoon', '태풍', '소용돌이가 포탄을 끌어당김'],
};

/** 서버의 Environment.push와 같은 식. Profiler의 예상 길에만 쓴다. */
export function push(shell, game, drift, tick) {
  shell.vx += game.wind * 0.0012 * drift;
  if (game.weather !== 'TYPHOON' || tick > 420) return;
  const dx = game.eye.x - shell.x, dy = game.eye.y - shell.y, d = Math.hypot(dx, dy);
  if (d > 80 || d < 1) return;
  const pull = (0.046 * (1 - d / 80) * drift) / d;
  shell.vx += (dx * 0.55 - dy) * pull;
  shell.vy += (dy * 0.55 + dx) * pull;
}

export class Game {
  constructor() {
    this.players = [];
    this.phase = 'LOBBY';
    this.active = 0;
    this.wind = 0;
    this.weather = 'CLEAR';
    this.eye = { x: 380, y: 40 };
    this.room = 0;
    this.me = 0;
    this.deadline = 0;
    this.world = null;
    this.shot = null;
    this.waiting = [];
    this.logs = [];
    this.chats = [];
    this.result = null;
    this.online = false;
    this.joined = false;
    this.handlers = {};
  }

  on(name, handler) {
    (this.handlers[name] ||= []).push(handler);
  }

  emit(name, payload) {
    for (const handler of this.handlers[name] || []) handler(payload);
  }

  get mine() {
    return this.players.find((p) => p.id === this.me);
  }

  get turn() {
    return this.players.find((p) => p.id === this.active);
  }

  get myTurn() {
    return this.phase === 'AIMING' && this.active === this.me;
  }

  get canDrive() {
    const me = this.mine;
    return Boolean(me && me.playing && me.alive && !this.shot && (this.phase === 'LOBBY' || this.myTurn));
  }

  get secondsLeft() {
    return this.phase === 'AIMING' ? Math.max(0, Math.ceil((this.deadline - performance.now()) / 1000)) : 0;
  }

  // ---------------------------------------------------------------- 접속

  /** room이 0이면 새 방을 만든다. */
  join(name, room) {
    this.name = name;
    this.room = room;
    this.joined = true;
    this.open();
  }

  open() {
    let token = sessionStorage.getItem('breakpoint.token');
    if (!token) {
      token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem('breakpoint.token', token);
    }
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.socket = socket;
    socket.onopen = () => {
      this.online = true;
      socket.send(`hello ${token} ${this.room} ${this.name}`);
    };
    socket.onmessage = (event) => this.receive(JSON.parse(event.data));
    socket.onclose = () => {
      if (this.online) this.log('error', '서버와 연결이 끊김. 다시 접속하는 중');
      this.online = false;
      this.emit('change');
      setTimeout(() => this.open(), 1500);
    };
  }

  send(text) {
    if (this.online && this.socket.readyState === 1) this.socket.send(text);
  }

  log(level, text) {
    this.logs.push({ level, text, at: new Date() });
    if (this.logs.length > 200) this.logs.shift();
    this.emit('change');
  }

  // ---------------------------------------------------------------- 소식

  receive(message) {
    if (message.t === 'welcome') {
      this.waiting = [];
      this.shot = null;
    }
    const urgent = message.t === 'chat' || message.t === 'welcome';
    if (!urgent && (this.shot || this.waiting.length)) this.waiting.push(message);
    else this.apply(message);
  }

  apply(message) {
    switch (message.t) {
      case 'welcome':
        this.me = message.id;
        this.room = message.room;
        this.emit('welcome', message);
        break;
      case 'terrain':
        this.emit('terrain', message);
        break;
      case 'room':
        this.sync(message);
        break;
      case 'pos': {
        const p = this.players.find((each) => each.id === message.id);
        if (!p) break;
        if (p.power !== message.power) p.chargedAt = performance.now();
        // 내 포신은 이미 내 화면에서 먼저 움직였다.
        if (p.id === this.me && this.canDrive) {
          delete message.angle;
          delete message.power;
        }
        Object.assign(p, message);
        break;
      }
      case 'shot':
        this.shot = { ...message, start: performance.now(), tick: 0, next: 0, endedAt: 0 };
        // 다음 차례 소식이 올 때까지는 누구의 차례도 아니다.
        this.phase = 'RESOLVING';
        this.log('info', `${this.nameOf(message.id)} ${WEAPONS[message.weapon].name}.run()`);
        this.emit('fire', this.shot);
        break;
      case 'full':
        this.joined = false;
        this.emit('notice', { level: 'error', text: message.text });
        break;
      case 'item':
      case 'weather':
        this.emit(message.t, message);
        break;
      case 'start':
        this.result = null;
        this.emit('start', message);
        break;
      case 'result':
        this.result = message;
        this.log(message.winner ? 'info' : 'warn', message.winner ? `finished, winner=${message.name}` : 'finished, no winner');
        this.emit('result', message);
        break;
      case 'chat':
        this.chats.push({ ...message, at: performance.now() });
        if (this.chats.length > 100) this.chats.shift();
        this.emit('chat', message);
        break;
      case 'log':
        this.log(message.level, message.text);
        this.emit('notice', message);
        break;
      default:
        break;
    }
    this.emit('change');
  }

  sync(message) {
    const before = this.active, phase = this.phase;
    const known = new Map(this.players.map((p) => [p.id, p]));
    this.players = message.players.map((fresh) => Object.assign(known.get(fresh.id) || {}, fresh, { t: undefined }));
    this.phase = message.phase;
    this.active = message.active;
    this.wind = message.wind;
    this.weather = message.weather;
    this.eye = { x: message.eyeX, y: message.eyeY };
    this.deadline = performance.now() + message.left;
    if (this.phase === 'AIMING' && (before !== this.active || phase !== this.phase)) this.emit('turn', this.turn);
  }

  nameOf(id) {
    return this.players.find((p) => p.id === id)?.name || '?';
  }

  // ---------------------------------------------------------------- 포탄 재생

  update(now) {
    const shot = this.shot;
    if (shot) {
      shot.tick = Math.min(shot.last, ((now - shot.start) * 60) / 1000);
      while (shot.next < shot.events.length && shot.events[shot.next].tick <= shot.tick) {
        const event = shot.events[shot.next++];
        if (event.t === 'boom') {
          this.strike(shot, event);
          shot.start += HITSTOP;
        }
        this.emit(event.t, event);
      }
      if (shot.tick >= shot.last && shot.next >= shot.events.length) {
        shot.endedAt ||= now;
        if (now - shot.endedAt > AFTERMATH) this.shot = null;
      }
    }
    while (!this.shot && this.waiting.length) this.apply(this.waiting.shift());
  }

  strike(shot, event) {
    for (const hit of event.hits) {
      const p = this.players.find((each) => each.id === hit.id);
      if (!p) continue;
      p.hp = hit.hp;
      p.alive = hit.hp > 0;
      p.shield = false;
      const self = (shot.id === hit.id ? ' (self)' : '') + (hit.blocked ? ' (Firewall)' : '');
      this.log(p.alive ? 'info' : 'error', p.alive ? `${p.name} -${hit.damage}, hp=${hit.hp}${self}` : `${p.name} -${hit.damage}, terminated${self}`);
    }
    for (const fall of event.falls) {
      const p = this.players.find((each) => each.id === fall.id);
      if (!p) continue;
      p.y = fall.y;
      if (fall.hp <= 0 && p.alive) this.log('error', `${p.name} out of range`);
      p.hp = fall.hp;
      p.alive = fall.hp > 0;
    }
  }
}

/** 틱에 해당하는 포탄 위치. 아직 안 났거나 이미 터졌으면 null. */
export function shellAt(shell, tick) {
  const age = tick - shell.born, count = shell.path.length / 2;
  if (age < 0) return null;
  const at = age / 2, i = Math.floor(at);
  if (i >= count - 1) return null;
  const f = at - i, p = shell.path;
  return {
    x: p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * f, y: p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * f,
    vx: (p[i * 2 + 2] - p[i * 2]) / 2, vy: (p[i * 2 + 3] - p[i * 2 + 1]) / 2,
  };
}
