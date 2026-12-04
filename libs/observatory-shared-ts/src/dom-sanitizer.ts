import { readDomInventory } from '@pkgs/ui-testing-root-shared-ts/dom-inventory';

export function redactDiagnostic(
  text: string,
  secrets: readonly string[] = []
): string {
  const scrubbed = secrets
    .filter(Boolean)
    .reduce(
      (value, secret) => value.replaceAll(secret, '[redacted credential]'),
      text
    );
  return scrubbed
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[redacted email]')
    .replace(/Bearer\s+\S+/gi, '[redacted token]')
    .replace(
      /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
      '[redacted token]'
    );
}

const INSPECTION_ATTRIBUTES = new Set([
  'role',
  'aria-label',
  'aria-labelledby',
  'aria-describedby',
  'aria-disabled',
  'aria-selected',
  'aria-current',
  'aria-expanded',
  'aria-live',
  'aria-hidden',
  'disabled',
  'hidden',
  'inert',
  'type',
  'alt',
  'data-testid',
  'data-piece',
  'data-piece-square',
  'data-square',
  'data-fen',
  'data-game-id',
  'data-can-move',
  'data-revision',
  'data-outcome',
]);

function screenAttributeKept(name: string, value: string): boolean {
  if (name.startsWith('on')) return false;
  if (
    [
      'value',
      'srcdoc',
      'href',
      'xlink:href',
      'action',
      'formaction',
      'srcset',
      'autofocus',
      'contenteditable',
    ].includes(name)
  )
    return false;
  if (name === 'src') return value.startsWith('data:image/');
  if (name === 'style') return !/url\s*\(/i.test(value);
  return true;
}

export type SanitizeMode = 'inspection' | 'screen';

function stripSensitive(root: Element): void {
  for (const node of root.querySelectorAll(
    'script, style, link, meta, noscript, iframe, object, embed, template, [data-sensitive], input[type="hidden"], input[type="password"]'
  ))
    node.remove();
}

function redactTextNodes(
  root: Element,
  redact: (text: string) => string
): void {
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType === 3)
        child.textContent = redact(child.textContent ?? '');
    }
  }
}

function sanitizeAttributes(
  root: Element,
  mode: SanitizeMode,
  redact: (text: string) => string
): void {
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (element.matches('input, textarea')) {
      element.textContent = '';
      element.setAttribute('value', '');
    }
    for (const attribute of Array.from(element.attributes)) {
      const kept =
        mode === 'screen'
          ? screenAttributeKept(attribute.name, attribute.value)
          : INSPECTION_ATTRIBUTES.has(attribute.name);
      if (!kept) element.removeAttribute(attribute.name);
      else if (attribute.name !== 'class' && attribute.name !== 'style')
        element.setAttribute(
          attribute.name,
          redact(attribute.value).slice(0, mode === 'screen' ? 4096 : 256)
        );
    }
  }
}

export function sanitizeDomSnapshot(
  source: Document | Element,
  secrets: readonly string[] = [],
  mode: SanitizeMode = 'inspection'
) {
  const document = 'documentElement' in source ? source : source.ownerDocument;
  const redact = (text: string) => redactDiagnostic(text, secrets);
  const scope: ParentNode = 'documentElement' in source ? document : source;
  const sensitive = new Set(
    [...scope.querySelectorAll('[data-testid]')]
      .filter((element) => element.closest('[data-sensitive]') !== null)
      .map((element) => element.getAttribute('data-testid'))
  );
  const inventory = readDomInventory(document);
  const controls = [...inventory.pressables, ...inventory.inputs]
    .filter((item) => !sensitive.has(item.testId))
    .map((item) => ({
      testId: redact(item.testId),
      role: item.role ?? '',
      name: redact(item.accessibleName || item.text || '').slice(0, 256),
    }));
  const element =
    'documentElement' in source
      ? mode === 'screen'
        ? document.body
        : document.documentElement
      : source;
  const root = element.cloneNode(true);
  if (!(root instanceof Element))
    throw new TypeError('cloneNode of an element must yield an element');
  stripSensitive(root);
  sanitizeAttributes(root, mode, redact);
  redactTextNodes(root, redact);
  const limit = mode === 'screen' ? 400_000 : 200_000;
  const html =
    mode === 'screen' && root.tagName !== 'BODY'
      ? `<body>${root.outerHTML}</body>`
      : root.outerHTML;
  return {
    html: html.slice(0, limit),
    controls: controls.slice(0, 200),
  };
}
