/** 소스 파일을 읽어 색을 입힌다. 편집기와 전장 배경이 같이 쓴다. */

export const CODE = {
  text: '#bcbec4', keyword: '#cf8e6d', string: '#6aab73', number: '#2aacb8', comment: '#7a7e85',
  doc: '#5f826b', call: '#56a8f5', meta: '#b3ae60', constant: '#c77dbb', tag: '#d5b778',
};

const KEYWORDS = new Set(('abstract assert async await boolean break byte case catch char class const continue default delete do double else enum '
  + 'export extends false final finally float for from function if implements import in instanceof int interface let long native new null of '
  + 'package private protected public return short static super switch synchronized this throw throws transient true try typeof undefined var void '
  + 'volatile while').split(' '));

const LEXER = /(\/\*\*[\s\S]*?\*\/)|(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(@\w+)|(\b(?:0x[\da-fA-F_]+|\d[\d_]*(?:\.\d+)?[fLdl]?)\b)|([A-Za-z_$][\w$]*)|(\s+|[^\sA-Za-z_$\d"'`@/]+|[\s\S])/g;
/** 언어마다 [정규식, 묶음 순서대로의 색]. */
const OTHERS = {
  sql: [/(--(?: ?\S+)*|\/\*[\s\S]*?\*\/)|('(?:[^'\n])*')|(\$\{\w+\})|\b(\d+)\b|\b([A-Z][A-Z_]+)(?=\s*\()|\b([A-Z]{2,}(?:_[A-Z]+)*)\b|([\w.]+|\s+|[\s\S])/g,
    [CODE.comment, CODE.string, CODE.constant, CODE.number, CODE.call, CODE.keyword, CODE.text]],
  yml: [/(#[^\n]*)|([\w.-]+)(?=:(?:\s|$))|("[^"\n]*")|\b(true|false|on|off|null)\b|(\b\d[\w.]*\b)|([\w./:-]+)|(\s+|[\s\S])/g,
    [CODE.comment, CODE.keyword, CODE.string, CODE.keyword, CODE.number, CODE.string, CODE.text]],
  py: [/(#[^\n]*)|((?:\bf)?"(?:\\.|[^"\\\n])*")|(@\w+)|\b(and|as|assert|break|class|continue|def|elif|else|except|False|finally|for|from|if|import|in|is|lambda|None|not|or|pass|raise|return|True|try|while|with|yield)\b|(\bself\b)|(\b\d+\b)|(\w+)(?=\()|(<{7} \S+|={7,}|>{7} \S+)|(\w+|\s+|[\s\S])/g,
    [CODE.comment, CODE.string, CODE.meta, CODE.keyword, '#94558d', CODE.number, CODE.call, '#8f8f94', CODE.text]],
  log: [/(\b\d\d:\d\d:\d\d\.\d+)|\b(INFO|DEBUG)\b|\b(WARN)\b|\b(ERROR|Caused by|[\w.]*Exception)\b|(\[exec-\d\])|(\b(?:[a-z]\.)+[\w.]+)|(\b\d+\b)|([\w-]+|\s+|[\s\S])/g,
    [CODE.comment, '#5fad65', '#d6ae58', '#db5c5c', '#6f737a', '#4f8a8b', CODE.number, CODE.text]],
};
const MARKUP = /(<!--[\s\S]*?-->)|("(?:[^"\n])*")|(<\/?[\w:.-]+|\/?>)|([^<>"]+|[\s\S])/g;

export function tokenize(name, text) {
  const out = [];
  if (/\.(xml|html)$/.test(name)) {
    for (const m of text.matchAll(MARKUP)) out.push([m[0], m[1] ? CODE.comment : m[2] ? CODE.string : m[3] ? CODE.tag : CODE.text]);
    return out;
  }
  if (/\.md$/.test(name)) {
    for (const line of text.split(/(?<=\n)/)) out.push([line, /^#/.test(line) ? CODE.constant : /^(```|\s{4})/.test(line) ? CODE.string : CODE.text]);
    return out;
  }
  const other = OTHERS[name.split('.').pop()];
  if (other) {
    for (const m of text.matchAll(other[0])) out.push([m[0], other[1][m.slice(1).findIndex((part) => part !== undefined)]]);
    return out;
  }
  for (const m of text.matchAll(LEXER)) {
    let color = CODE.text;
    if (m[1]) color = CODE.doc;
    else if (m[2]) color = CODE.comment;
    else if (m[3]) color = CODE.string;
    else if (m[4]) color = CODE.meta;
    else if (m[5]) color = CODE.number;
    else if (m[6]) {
      if (KEYWORDS.has(m[6])) color = CODE.keyword;
      else if (/^[A-Z][A-Z\d_]+$/.test(m[6])) color = CODE.constant;
      else if (text[m.index + m[0].length] === '(') color = CODE.call;
    }
    out.push([m[0], color]);
  }
  return out;
}

/** 줄마다 [글, 색] 묶음의 배열. */
export function toLines(tokens) {
  const lines = [[]];
  for (const [text, color] of tokens) {
    text.split('\n').forEach((part, i) => {
      if (i) lines.push([]);
      if (part) lines[lines.length - 1].push([part, color]);
    });
  }
  return lines;
}

export class SourceTree {
  constructor() {
    this.paths = [];
    this.files = new Map();
  }

  async load(changed) {
    this.paths = (await (await fetch('/source/index')).text()).split('\n');
    changed();
  }

  /** 아직 안 받은 파일이면 받아 오고, 그동안은 빈 줄을 돌려준다. */
  lines(path, changed) {
    if (!this.files.has(path)) {
      this.files.set(path, [[]]);
      fetch(`/source/${path}`).then((r) => (r.ok ? r.text() : '// not found')).then((text) => {
        this.files.set(path, toLines(tokenize(path, text.replace(/\r/g, '').replace(/\t/g, '    '))));
        changed();
      });
    }
    return this.files.get(path);
  }
}
