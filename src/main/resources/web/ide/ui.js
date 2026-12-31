/** 캔버스에 IDE 부품을 그리는 도구 모음. 누를 수 있는 자리도 그리면서 함께 적어 둔다. */

export const C = {
  editor: '#1e1f22', panel: '#2b2d30', line: '#1e1f22', edge: '#393b40', hover: '#393b40', press: '#43454a',
  text: '#dfe1e5', soft: '#9da0a8', faint: '#6f737a', select: '#2e436e', accent: '#3574f0',
  green: '#5fad65', red: '#db5c5c', yellow: '#d6ae58', orange: '#cf8e6d', blue: '#548af7', purple: '#a571e6',
};

const SANS = 'Inter, Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
export const FONT = {
  ui: `13px ${SANS}`, bold: `600 13px ${SANS}`, small: `12px ${SANS}`, title: `600 14px ${SANS}`,
  code: '13px "JetBrains Mono", D2Coding, Consolas, "Malgun Gothic", Pretendard, monospace',
};

/** 16x16 아이콘. 모두 이 프로젝트에서 새로 그린 선이다. */
const ICONS = {
  folder: ['M1.5 4a1 1 0 0 1 1-1h3.6l1.6 1.8h5.8a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z'],
  run: ['M4.5 2.8v10.4l8.4-5.2z', 'fill'],
  stop: ['M3.5 3.5h9v9h-9z', 'fill'],
  bug: ['M5 7a3 3 0 0 1 6 0v3a3 3 0 0 1-6 0zM6 4.4 4.8 2.8M10 4.4l1.2-1.6M5 7.5H2.2M13.8 7.5H11M5 10.5l-2.4 1.8M11 10.5l2.4 1.8M8 6v6.6'],
  terminal: ['M1.5 3h13v10h-13zM4 6l2.2 2L4 10M8 10.4h3.6'],
  bell: ['M3.5 11.5h9L11.4 10V6.8a3.4 3.4 0 0 0-6.8 0V10zM6.8 13.6h2.4'],
  down: ['M4.5 6.5 8 10l3.5-3.5'],
  right: ['M6.5 4.5 10 8l-3.5 3.5'],
  close: ['M4.8 4.8l6.4 6.4M11.2 4.8l-6.4 6.4'],
  branch: ['M4.5 5.6v4.8M4.5 5.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zM4.5 13.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zM11.5 6.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zM11.5 6.6c0 2.4-2.6 2.6-4.6 3'],
  menu: ['M2.5 4.5h11M2.5 8h11M2.5 11.5h11'],
  check: ['M3.5 8.4 6.6 11.4 12.6 5'],
  thread: ['M3 3.5h6M3 6.5h10M3 9.5h7M3 12.5h9'],
  eye: ['M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  library: ['M3 13V8M6.3 13V4M9.7 13V6.4M13 13V3'],
  rerun: ['M12.8 8A4.8 4.8 0 1 1 11 4.2M11.3 1.8v2.8H8.5'],
  wrench: ['M10.2 2.6a3.4 3.4 0 0 0-3.9 4.6L2.4 11.1a1.7 1.7 0 0 0 2.5 2.5l3.9-3.9a3.4 3.4 0 0 0 4.6-3.9l-2 2-2-.5-.5-2z'],
  wind: ['M1.8 6h7.4a1.9 1.9 0 1 0-1.8-2.6M1.8 8.6h10.4a1.9 1.9 0 1 1-1.8 2.6M1.8 11.2h5a1.5 1.5 0 1 1-1.4 2'],
  shield: ['M8 1.8 13 3.6v4c0 3.2-2.1 5.4-5 6.6-2.9-1.2-5-3.4-5-6.6v-4z'],
  move: ['M2 8h12M5 5 2 8l3 3M11 5l3 3-3 3M8 3v10'],
  chart: ['M2 13.5h12M2 11c2.5-8.5 8-8.5 11 0M13 11l-2-.6M13 11l.8-2'],
  plus: ['M8 3v10M3 8h10'],
  warn: ['M8 2.4 14.4 13.4H1.6zM8 6.6v3M8 11.4v.2'],
  gear: ['M8 10.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8zM8 2.4v1.8M8 11.8v1.8M2.4 8h1.8M11.8 8h1.8M4 4l1.3 1.3M10.7 10.7 12 12M12 4l-1.3 1.3M5.3 10.7 4 12'],
  gradle: ['M2.5 3h4v4h-4zM2.5 9.5h4v4h-4zM9 5h4.5M9 11.5h4.5'],
  pause: ['M8 13.2A5.2 5.2 0 1 0 8 2.8a5.2 5.2 0 0 0 0 10.4zM6.5 5.8v4.4M9.5 5.8v4.4'],
  target: ['M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM8 1v4M8 11v4M1 8h4M11 8h4'],
};
const paths = {};

export class UI {
  constructor(ctx) {
    this.ctx = ctx;
    this.hits = [];
    this.mouse = { x: -1, y: -1 };
    this.pressed = null;
  }

  begin() {
    this.hits = [];
  }

  over(x, y, w, h) {
    const m = this.mouse;
    return m.x >= x && m.y >= y && m.x < x + w && m.y < y + h;
  }

  /** 나중에 그린 것이 위에 있으므로 뒤에서부터 찾는다. */
  at(x, y, kind) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && y >= h.y && x < h.x + h.w && y < h.y + h.h) return !kind || h[kind] ? h : h.solid ? null : undefined;
    }
    return null;
  }

  hit(x, y, w, h, actions) {
    this.hits.push({ x, y, w, h, ...actions });
  }

  rect(x, y, w, h, color, radius = 0) {
    this.ctx.fillStyle = color;
    if (!radius) {
      this.ctx.fillRect(x, y, w, h);
      return;
    }
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, radius);
    this.ctx.fill();
  }

  frame(x, y, w, h, color, radius = 0, width = 1) {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.beginPath();
    this.ctx.roundRect(x + width / 2, y + width / 2, w - width, h - width, radius);
    this.ctx.stroke();
  }

  /** y는 글자 가운데. 너비를 넘치면 말줄임표로 자른다. */
  text(value, x, y, color = C.text, font = FONT.ui, max = 0) {
    const { ctx } = this;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let shown = String(value), width = ctx.measureText(shown).width;
    if (max && width > max) {
      while (shown.length > 1 && ctx.measureText(`${shown}…`).width > max) shown = shown.slice(0, -1);
      shown += '…';
      width = ctx.measureText(shown).width;
    }
    ctx.fillText(shown, x, y + 0.5);
    return width;
  }

  measure(value, font = FONT.ui) {
    this.ctx.font = font;
    return this.ctx.measureText(value).width;
  }

  icon(name, x, y, color = C.soft) {
    const [d, mode] = ICONS[name], { ctx } = this;
    paths[name] ||= new Path2D(d);
    ctx.save();
    ctx.translate(x, y);
    if (mode === 'fill') {
      ctx.fillStyle = color;
      ctx.fill(paths[name]);
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(paths[name]);
    }
    ctx.restore();
  }

  /** 파일 종류 표시. */
  badge(path, x, y) {
    const kinds = { java: ['C', C.blue, 8], js: ['JS', C.yellow, 3], html: ['<>', C.orange, 3], xml: ['<>', C.orange, 3], md: ['M', C.blue, 3], sql: ['DB', C.orange, 3], yml: ['Y', C.purple, 3], py: ['PY', C.blue, 3], log: ['≡', C.soft, 3], gradle: ['G', C.green, 3] };
    const [letter, color, radius] = kinds[path.split('.').pop()] || ['·', C.soft, 3];
    this.ctx.globalAlpha = 0.24;
    this.rect(x + 1, y + 1, 14, 14, color, radius);
    this.ctx.globalAlpha = 1;
    this.frame(x + 1, y + 1, 14, 14, color, radius);
    const font = `600 ${letter.length > 1 ? 7 : 9}px ${SANS}`;
    this.text(letter, x + 8 - this.measure(letter, font) / 2, y + 8, color, font);
  }

  iconButton(name, x, y, size, options = {}) {
    const hot = this.over(x, y, size, size) && !options.disabled;
    if (options.on) this.rect(x, y, size, size, options.onColor || C.accent, 6);
    else if (hot) this.rect(x, y, size, size, C.hover, 6);
    this.icon(name, x + (size - 16) / 2, y + (size - 16) / 2, options.disabled ? '#5a5d63' : options.on ? '#ffffff' : options.color || C.soft);
    if (!options.disabled) this.hit(x, y, size, size, { cursor: 'pointer', ...options });
    else this.hit(x, y, size, size, { tip: options.tip });
  }

  button(label, x, y, options = {}) {
    const w = options.w || this.measure(label, FONT.ui) + 28, h = 28, hot = this.over(x, y, w, h);
    if (options.primary) this.rect(x, y, w, h, hot ? '#467ff2' : C.accent, 4);
    else {
      this.rect(x, y, w, h, hot ? C.hover : C.panel, 4);
      this.frame(x, y, w, h, '#4e5157', 4);
    }
    this.text(label, x + (w - this.measure(label)) / 2, y + h / 2, '#ffffff');
    this.hit(x, y, w, h, { cursor: 'pointer', ...options });
    return w;
  }

  clip(x, y, w, h, body) {
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.rect(x, y, w, h);
    this.ctx.clip();
    body();
    this.ctx.restore();
  }

  shadow(x, y, w, h, radius = 8) {
    const { ctx } = this;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    this.rect(x, y, w, h, C.panel, radius);
    ctx.restore();
    this.frame(x, y, w, h, '#43454a', radius);
  }
}

/** 보이지 않는 진짜 input이 글을 받고, 캔버스가 그 글을 그린다. 한글 조합이 깨지지 않는다. */
export class TextField {
  constructor(element) {
    this.element = element;
    this.owner = null;
    this.submit = null;
  }

  open(owner, value, max, submit) {
    this.owner = owner;
    this.submit = submit;
    this.element.maxLength = max;
    this.element.value = value;
    this.element.focus();
  }

  close() {
    this.owner = null;
    this.element.value = '';
    this.element.blur();
  }

  is(owner) {
    return this.owner === owner;
  }

  place(x, y, w, h) {
    Object.assign(this.element.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  }

  /** 값과 깜빡이는 커서. */
  draw(ui, x, y, w, font, now, color = C.text) {
    const value = this.element.value, at = this.element.selectionStart ?? value.length;
    const before = ui.measure(value.slice(0, at), font), slide = Math.max(0, before - w + 8);
    ui.clip(x, y - 12, w, 24, () => {
      ui.text(value, x - slide, y, color, font);
      if (now % 1060 < 560) ui.rect(x + before - slide, y - 8, 1.5, 16, '#ced0d6');
    });
    this.place(x, y - 12, w, 24);
  }
}
