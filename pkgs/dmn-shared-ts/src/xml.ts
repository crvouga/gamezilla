export type XmlElement = {
  readonly kind: 'element';
  readonly name: string;
  readonly prefix: string | null;
  readonly localName: string;
  readonly attributes: ReadonlyMap<string, string>;
  readonly children: readonly XmlNode[];
  readonly offset: number;
};

export type XmlText = { readonly kind: 'text'; readonly value: string };

export type XmlNode = XmlElement | XmlText;

export type XmlLocation = { readonly line: number; readonly column: number };

export class XmlError extends Error {
  readonly line: number;
  readonly column: number;

  constructor(message: string, at: XmlLocation) {
    super(`${String(at.line)}:${String(at.column)}: ${message}`);
    this.name = 'XmlError';
    this.line = at.line;
    this.column = at.column;
  }
}

type Reader = { readonly src: string; pos: number };

type ElementShape = Omit<XmlElement, 'children'>;

type OpenFrame = {
  readonly shape: ElementShape;
  readonly selfClosing: boolean;
  readonly children: XmlNode[];
  text: string;
};

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
};

const NAME = /[A-Za-z_:\u00C0-\uFFFF][-A-Za-z0-9_:.\u00B7\u00C0-\uFFFF]*/y;
const WHITESPACE_RUN = /[ \t\n]*/y;
const TEXT_TOKEN = /&[^;]*;?|[^&]+/g;

export function locate(source: string, offset: number): XmlLocation {
  const before = source.replace(/\r\n?/g, '\n').slice(0, offset);
  const lastBreak = before.lastIndexOf('\n');
  return {
    line: before.split('\n').length,
    column: offset - lastBreak,
  };
}

export function parseXml(source: string): XmlElement {
  const src = source.replace(/\r\n?/g, '\n');
  const r: Reader = { src, pos: src.startsWith('\uFEFF') ? 1 : 0 };
  const forbidden = firstForbiddenChar(src);
  if (forbidden >= 0) fail(r, 'a character XML does not allow', forbidden);
  readDeclaration(r);
  readMisc(r);
  if (!src.startsWith('<', r.pos)) fail(r, 'expected the root element');
  const root = readElement(r);
  readMisc(r);
  if (r.pos < src.length) fail(r, 'content after the root element');
  return root;
}

export function escapeXml(text: string): string {
  return text.replace(/[&<>"'\t\n\r]/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&apos;';
      default:
        return `&#${String(ch.charCodeAt(0))};`;
    }
  });
}

export function childElements(
  element: XmlElement,
  localName?: string
): readonly XmlElement[] {
  return element.children.filter(
    (child): child is XmlElement =>
      child.kind === 'element' &&
      (localName === undefined || child.localName === localName)
  );
}

export function textOf(element: XmlElement): string {
  return element.children
    .map((child) => (child.kind === 'text' ? child.value : ''))
    .join('');
}

function fail(r: Reader, message: string, at: number = r.pos): never {
  throw new XmlError(message, locate(r.src, at));
}

function skipWhitespace(r: Reader): boolean {
  WHITESPACE_RUN.lastIndex = r.pos;
  const run = WHITESPACE_RUN.exec(r.src)?.[0].length ?? 0;
  r.pos += run;
  return run > 0;
}

function expect(r: Reader, token: string): void {
  if (!r.src.startsWith(token, r.pos)) fail(r, `expected "${token}"`);
  r.pos += token.length;
}

function readName(r: Reader): string {
  NAME.lastIndex = r.pos;
  const match = NAME.exec(r.src);
  if (match === null) fail(r, 'expected a name');
  r.pos += match[0].length;
  return match[0];
}

function readDeclaration(r: Reader): void {
  if (!/^<\?xml[ \t\n?]/.test(r.src.slice(r.pos, r.pos + 6))) return;
  const end = r.src.indexOf('?>', r.pos);
  if (end < 0) fail(r, 'the XML declaration is not closed');
  if (!/\bversion\s*=/.test(r.src.slice(r.pos, end))) {
    fail(r, 'the XML declaration has no version');
  }
  r.pos = end + 2;
}

function readMisc(r: Reader): void {
  for (let items = 0; items <= r.src.length; items += 1) {
    if (!readMiscItem(r)) return;
  }
  fail(r, 'the prolog does not end');
}

function readMiscItem(r: Reader): boolean {
  skipWhitespace(r);
  if (r.src.startsWith('<!--', r.pos)) {
    readComment(r);
    return true;
  }
  if (r.src.startsWith('<!DOCTYPE', r.pos)) {
    fail(r, 'a DOCTYPE is not allowed (no DTDs or entity definitions)');
  }
  if (r.src.startsWith('<?', r.pos)) {
    fail(r, 'processing instructions are not supported');
  }
  return false;
}

function readComment(r: Reader): void {
  const start = r.pos;
  const end = r.src.indexOf('-->', r.pos + 4);
  if (end < 0) fail(r, 'the comment is not closed', start);
  if (r.src.slice(start + 4, end).includes('--')) {
    fail(r, '"--" is not allowed inside a comment', start);
  }
  r.pos = end + 3;
}

function readElement(r: Reader): XmlElement {
  const root = readStartTag(r);
  if (root.selfClosing) return finishElement(root);
  const open: OpenFrame[] = [root];
  for (let steps = 0; steps <= r.src.length; steps += 1) {
    const finished = readContentStep(r, open);
    if (finished !== null) return finished;
  }
  fail(r, 'the element is not closed');
}

function readStartTag(r: Reader): OpenFrame {
  const offset = r.pos;
  expect(r, '<');
  const name = readName(r);
  const attributes = readAttributes(r);
  const colon = name.indexOf(':');
  const shape: ElementShape = {
    kind: 'element',
    name,
    prefix: colon < 0 ? null : name.slice(0, colon),
    localName: colon < 0 ? name : name.slice(colon + 1),
    attributes,
    offset,
  };
  if (r.src.startsWith('/>', r.pos)) {
    r.pos += 2;
    return { shape, selfClosing: true, children: [], text: '' };
  }
  expect(r, '>');
  return { shape, selfClosing: false, children: [], text: '' };
}

function finishElement(frame: OpenFrame): XmlElement {
  return { ...frame.shape, children: frame.children };
}

function readContentStep(r: Reader, open: OpenFrame[]): XmlElement | null {
  const frame = open.at(-1);
  if (frame === undefined) {
    throw new Error('expected the open element to be present');
  }
  if (r.pos >= r.src.length) {
    fail(r, `element <${frame.shape.name}> is not closed`);
  }
  if (r.src.startsWith('</', r.pos)) return closeFrame(r, open, frame);
  if (!r.src.startsWith('<', r.pos)) {
    frame.text += readText(r);
    return null;
  }
  const markup = readMarkup(r);
  if (markup === null) openChild(r, open, frame);
  else frame.text += markup;
  return null;
}

function closeFrame(
  r: Reader,
  open: OpenFrame[],
  frame: OpenFrame
): XmlElement | null {
  flushText(frame);
  readEndTag(r, frame.shape.name);
  open.pop();
  const element = finishElement(frame);
  const parent = open.at(-1);
  if (parent === undefined) return element;
  parent.children.push(element);
  return null;
}

function openChild(r: Reader, open: OpenFrame[], frame: OpenFrame): void {
  flushText(frame);
  const child = readStartTag(r);
  if (child.selfClosing) frame.children.push(finishElement(child));
  else open.push(child);
}

function flushText(frame: OpenFrame): void {
  if (frame.text !== '') {
    frame.children.push({ kind: 'text', value: frame.text });
  }
  frame.text = '';
}

function readAttributes(r: Reader): Map<string, string> {
  const attributes = new Map<string, string>();
  for (let index = 0; index <= r.src.length; index += 1) {
    if (readAttributeOrEnd(r, attributes)) return attributes;
  }
  fail(r, 'the start tag is not closed');
}

function readAttributeOrEnd(
  r: Reader,
  attributes: Map<string, string>
): boolean {
  const spaced = skipWhitespace(r);
  if (r.src.startsWith('/>', r.pos) || r.src.startsWith('>', r.pos)) {
    return true;
  }
  if (!spaced) fail(r, 'expected whitespace before an attribute');
  const at = r.pos;
  const name = readName(r);
  skipWhitespace(r);
  expect(r, '=');
  skipWhitespace(r);
  const quote = r.src[r.pos];
  if (quote !== '"' && quote !== "'") fail(r, 'expected a quoted value');
  const end = r.src.indexOf(quote, r.pos + 1);
  if (end < 0) fail(r, 'the attribute value is not closed');
  const raw = r.src.slice(r.pos + 1, end);
  const lt = raw.indexOf('<');
  if (lt >= 0) fail(r, '"<" is not allowed in an attribute', r.pos + 1 + lt);
  if (attributes.has(name)) fail(r, `attribute ${name} is repeated`, at);
  attributes.set(name, decode(r, { raw, base: r.pos + 1, attribute: true }));
  r.pos = end + 1;
  return false;
}

function readEndTag(r: Reader, name: string): void {
  const at = r.pos;
  r.pos += 2;
  const closing = readName(r);
  skipWhitespace(r);
  expect(r, '>');
  if (closing !== name) {
    fail(r, `</${closing}> closes <${name}>`, at);
  }
}

function readMarkup(r: Reader): string | null {
  if (r.src.startsWith('<!--', r.pos)) {
    readComment(r);
    return '';
  }
  if (r.src.startsWith('<![CDATA[', r.pos)) {
    const end = r.src.indexOf(']]>', r.pos);
    if (end < 0) fail(r, 'the CDATA section is not closed');
    const value = r.src.slice(r.pos + 9, end);
    r.pos = end + 3;
    return value;
  }
  if (r.src.startsWith('<!', r.pos)) fail(r, 'markup declarations are refused');
  if (r.src.startsWith('<?', r.pos)) {
    fail(r, 'processing instructions are not supported');
  }
  return null;
}

function readText(r: Reader): string {
  const next = r.src.indexOf('<', r.pos);
  const end = next < 0 ? r.src.length : next;
  const raw = r.src.slice(r.pos, end);
  const cdataEnd = raw.indexOf(']]>');
  if (cdataEnd >= 0) fail(r, '"]]>" is not allowed in text', r.pos + cdataEnd);
  const value = decode(r, { raw, base: r.pos, attribute: false });
  r.pos = end;
  return value;
}

function decode(
  r: Reader,
  input: { raw: string; base: number; attribute: boolean }
): string {
  const { raw, base, attribute } = input;
  let out = '';
  for (const token of raw.matchAll(TEXT_TOKEN)) {
    const [text] = token;
    out += text.startsWith('&')
      ? decodeReference(r, text, base + token.index)
      : decodeLiteralText(text, attribute);
  }
  return out;
}

function decodeReference(r: Reader, reference: string, at: number): string {
  if (!reference.endsWith(';')) {
    fail(r, 'the entity reference is not closed', at);
  }
  return resolveReference(r, reference.slice(1, -1), at);
}

function decodeLiteralText(text: string, attribute: boolean): string {
  return attribute ? text.replace(/[\t\n]/g, ' ') : text;
}

function resolveReference(r: Reader, ref: string, at: number): string {
  const named = NAMED_ENTITIES[ref];
  if (named !== undefined) return named;
  const code = /^#x[0-9A-Fa-f]+$/.test(ref)
    ? Number.parseInt(ref.slice(2), 16)
    : /^#[0-9]+$/.test(ref)
      ? Number.parseInt(ref.slice(1), 10)
      : null;
  if (code === null) fail(r, `unknown entity &${ref};`, at);
  if (!isXmlChar(code)) fail(r, `&${ref}; is not a character XML allows`, at);
  return String.fromCodePoint(code);
}

function firstForbiddenChar(src: string): number {
  for (let i = 0; i < src.length; i += 1) {
    const code = src.charCodeAt(i);
    const control = code < 0x20 && code !== 0x9 && code !== 0xa;
    if (control || code === 0xfffe || code === 0xffff) return i;
  }
  return -1;
}

function isXmlChar(code: number): boolean {
  return (
    code === 0x9 ||
    code === 0xa ||
    code === 0xd ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff)
  );
}
