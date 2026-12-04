export const ARIA_ROLES: ReadonlySet<string> = new Set([
  'alert',
  'alertdialog',
  'application',
  'article',
  'banner',
  'blockquote',
  'button',
  'caption',
  'cell',
  'checkbox',
  'code',
  'columnheader',
  'combobox',
  'complementary',
  'contentinfo',
  'definition',
  'deletion',
  'dialog',
  'directory',
  'document',
  'emphasis',
  'feed',
  'figure',
  'form',
  'generic',
  'grid',
  'gridcell',
  'group',
  'heading',
  'image',
  'img',
  'insertion',
  'link',
  'list',
  'listbox',
  'listitem',
  'log',
  'main',
  'marquee',
  'math',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'meter',
  'navigation',
  'none',
  'note',
  'option',
  'paragraph',
  'presentation',
  'progressbar',
  'radio',
  'radiogroup',
  'region',
  'row',
  'rowgroup',
  'rowheader',
  'scrollbar',
  'search',
  'searchbox',
  'separator',
  'slider',
  'spinbutton',
  'status',
  'strong',
  'subscript',
  'superscript',
  'switch',
  'tab',
  'table',
  'tablist',
  'tabpanel',
  'term',
  'textbox',
  'time',
  'timer',
  'toolbar',
  'tooltip',
  'tree',
  'treegrid',
  'treeitem',
]);

export const CONTROL_ROLES: ReadonlySet<string> = new Set([
  'button',
  'checkbox',
  'combobox',
  'link',
  'listbox',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'scrollbar',
  'searchbox',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'textbox',
  'treeitem',
]);

export const NAME_FROM_CONTENT_ROLES: ReadonlySet<string> = new Set([
  'button',
  'cell',
  'checkbox',
  'columnheader',
  'gridcell',
  'heading',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'row',
  'rowheader',
  'switch',
  'tab',
  'tooltip',
  'treeitem',
]);

export const COMPOSITE_ROLES: ReadonlySet<string> = new Set([
  'grid',
  'listbox',
  'menu',
  'menubar',
  'radiogroup',
  'tablist',
  'toolbar',
  'tree',
  'treegrid',
]);

const PRESENTATIONAL = new Set(['none', 'presentation']);

const GLOBAL_ARIA = [
  'aria-describedby',
  'aria-details',
  'aria-keyshortcuts',
  'aria-label',
  'aria-labelledby',
  'aria-live',
  'aria-owns',
  'aria-roledescription',
];

export function tagOf(element: Element): string {
  return element.localName.toLowerCase();
}

export function explicitRoleOf(element: Element): string | null {
  const raw = element.getAttribute('role');
  if (raw === null) return null;
  for (const token of raw.trim().toLowerCase().split(/\s+/)) {
    if (ARIA_ROLES.has(token)) return token === 'image' ? 'img' : token;
  }
  return null;
}

const INPUT_ROLES: Readonly<Record<string, string>> = {
  button: 'button',
  checkbox: 'checkbox',
  image: 'button',
  number: 'spinbutton',
  radio: 'radio',
  range: 'slider',
  reset: 'button',
  search: 'searchbox',
  submit: 'button',
};

function inputRole(element: Element): string | null {
  const type = (element.getAttribute('type') ?? 'text').toLowerCase();
  if (type === 'hidden') return null;
  if (element.hasAttribute('list') && type !== 'range') return 'combobox';
  return INPUT_ROLES[type] ?? 'textbox';
}

const SECTIONING = 'article, aside, main, nav, section';

function landmarkUnlessScoped(element: Element, role: string): string {
  const scope = element.parentElement?.closest(SECTIONING) ?? null;
  return scope === null ? role : 'generic';
}

const TAG_ROLES: Readonly<Record<string, string>> = {
  article: 'article',
  aside: 'complementary',
  blockquote: 'blockquote',
  button: 'button',
  code: 'code',
  del: 'deletion',
  details: 'group',
  dialog: 'dialog',
  em: 'emphasis',
  fieldset: 'group',
  figure: 'figure',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  hr: 'separator',
  ins: 'insertion',
  li: 'listitem',
  main: 'main',
  math: 'math',
  menu: 'list',
  meter: 'meter',
  nav: 'navigation',
  ol: 'list',
  optgroup: 'group',
  option: 'option',
  output: 'status',
  p: 'paragraph',
  progress: 'progressbar',
  search: 'search',
  strong: 'strong',
  sub: 'subscript',
  summary: 'button',
  sup: 'superscript',
  table: 'table',
  tbody: 'rowgroup',
  td: 'cell',
  textarea: 'textbox',
  tfoot: 'rowgroup',
  th: 'columnheader',
  thead: 'rowgroup',
  time: 'time',
  tr: 'row',
  ul: 'list',
};

function namedRegion(element: Element, role: string): string {
  const named =
    element.hasAttribute('aria-label') ||
    element.hasAttribute('aria-labelledby');
  return named ? role : 'generic';
}

function imgRole(element: Element): string {
  return element.getAttribute('alt') === '' ? 'presentation' : 'img';
}

function selectRole(element: Element): string {
  const size = Number(element.getAttribute('size') ?? '0');
  return element.hasAttribute('multiple') || size > 1 ? 'listbox' : 'combobox';
}

type ImplicitRule = (element: Element) => string | null;

function linkOrGeneric(element: Element): string {
  return element.hasAttribute('href') ? 'link' : 'generic';
}

const SPECIAL_IMPLICIT: ReadonlyMap<string, ImplicitRule> = new Map<
  string,
  ImplicitRule
>([
  ['a', linkOrGeneric],
  ['area', linkOrGeneric],
  ['input', inputRole],
  ['img', imgRole],
  ['select', selectRole],
  ['header', (element) => landmarkUnlessScoped(element, 'banner')],
  ['footer', (element) => landmarkUnlessScoped(element, 'contentinfo')],
  ['section', (element) => namedRegion(element, 'region')],
  ['form', (element) => namedRegion(element, 'form')],
  ['div', () => 'generic'],
  ['span', () => 'generic'],
]);

export function implicitRoleOf(element: Element): string | null {
  const tag = tagOf(element);
  const special = SPECIAL_IMPLICIT.get(tag);
  if (special !== undefined) return special(element);
  return TAG_ROLES[tag] ?? null;
}

function hasGlobalAria(element: Element): boolean {
  return GLOBAL_ARIA.some((name) => element.hasAttribute(name));
}

function natively(element: Element): boolean {
  const tag = tagOf(element);
  if (tag === 'a' || tag === 'area') return element.hasAttribute('href');
  return ['button', 'input', 'select', 'textarea', 'summary'].includes(tag);
}

export function roleOf(element: Element): string | null {
  const explicit = explicitRoleOf(element);
  if (explicit === null) return implicitRoleOf(element);
  if (!PRESENTATIONAL.has(explicit)) return explicit;
  const conflict =
    natively(element) ||
    element.hasAttribute('tabindex') ||
    hasGlobalAria(element);
  return conflict ? implicitRoleOf(element) : 'presentation';
}

export function isTransparentRole(role: string | null): boolean {
  return role === null || role === 'generic' || PRESENTATIONAL.has(role);
}
