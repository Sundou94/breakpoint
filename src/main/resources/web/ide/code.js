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
