import { isBlock } from './blocks';
import { isElementNode } from './dom-access';
import { NAME_FROM_CONTENT_ROLES, roleOf, tagOf } from './roles';
import { isHiddenFromAt } from './visibility';

type Walk = {
  readonly root: Element;
  readonly inLabelledBy: boolean;
  readonly includeHidden: boolean;
  readonly recursing: boolean;
};

/**
 * A name computation asks for the name of another node by yielding a
 * request; the driver in `resolveName` answers it. No name computation calls
 * another one directly, so the work is an explicit stack, not recursion.
 */
type NameRequest = { readonly node: Element; readonly walk: Walk };
type NameStep<Result> = Generator<NameRequest, Result, string>;

/** Most name computations one `accessibleName` call may run. */
const NAME_STEP_LIMIT = 20_000;

export function normalizeName(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function nonEmpty(text: string | null | undefined): text is string {
  return text !== null && text !== undefined && text.trim().length > 0;
}

function joinedOrNull(parts: readonly string[]): string | null {
  const joined = parts.join(' ');
  return nonEmpty(joined) ? joined : null;
}

function byId(element: Element, id: string): Element | null {
  return element.ownerDocument.getElementById(id);
}

function* labelledBy(node: Element, walk: Walk): NameStep<string | null> {
  const ids = node.getAttribute('aria-labelledby')?.trim() ?? '';
  if (ids.length === 0) return null;
  const parts: string[] = [];
  for (const id of ids.split(/\s+/)) {
    const ref = byId(node, id);
    if (ref === null) continue;
    const hidden = walk.includeHidden || isHiddenFromAt(ref);
    parts.push(
      yield {
        node: ref,
        walk: {
          root: walk.root,
          inLabelledBy: true,
          includeHidden: hidden,
          recursing: true,
        },
      }
    );
  }
  return joinedOrNull(parts);
}

function* referencedName(node: Element, walk: Walk): NameStep<string | null> {
  if (walk.inLabelledBy) return null;
  return yield* labelledBy(node, walk);
}

const RANGE_ROLES = new Set([
  'meter',
  'progressbar',
  'scrollbar',
  'slider',
  'spinbutton',
]);

function fieldValue(node: Element): string {
  if ('value' in node && typeof node.value === 'string') return node.value;
  return node.textContent ?? '';
}

function isSelected(option: Element): boolean {
  const selected = 'selected' in option && option.selected === true;
  return selected || option.getAttribute('aria-selected') === 'true';
}

function selectedText(node: Element): string {
  const options = Array.from(
    node.querySelectorAll('option, [role="option"]')
  ).filter(isSelected);
  return options.map((option) => option.textContent ?? '').join(' ');
}

function embeddedValue(node: Element): string | null {
  const role = roleOf(node);
  if (role === 'textbox' || role === 'searchbox') return fieldValue(node);
  if (role === 'combobox' || role === 'listbox') {
    return tagOf(node) === 'input' ? fieldValue(node) : selectedText(node);
  }
  if (role !== null && RANGE_ROLES.has(role)) {
    return (
      node.getAttribute('aria-valuetext') ??
      node.getAttribute('aria-valuenow') ??
      fieldValue(node)
    );
  }
  return null;
}

function embeddedFor(node: Element, walk: Walk): string | null {
  if (!walk.recursing || node === walk.root) return null;
  return embeddedValue(node);
}

function labelsReferencing(control: Element, id: string | null): Element[] {
  if (id === null || id.length === 0) return [];
  return Array.from(control.ownerDocument.querySelectorAll('label')).filter(
    (label) => label.getAttribute('for') === id
  );
}

function labelsOf(control: Element): Element[] {
  const id = control.getAttribute('id');
  const labels = labelsReferencing(control, id);
  const wrapping = control.parentElement?.closest('label') ?? null;
  if (wrapping === null || labels.includes(wrapping)) return labels;
  const wrapFor = wrapping.getAttribute('for');
  return wrapFor === null || wrapFor === id ? [...labels, wrapping] : labels;
}

const LABELABLE = new Set([
  'button',
  'input',
  'meter',
  'output',
  'progress',
  'select',
  'textarea',
]);

function* fromLabels(node: Element, walk: Walk): NameStep<string | null> {
  if (!LABELABLE.has(tagOf(node))) return null;
  const parts: string[] = [];
  for (const label of labelsOf(node)) {
    parts.push(yield* contentName(label, { ...walk, recursing: true }));
  }
  return joinedOrNull(parts);
}

const INPUT_BUTTON_DEFAULTS: Readonly<Record<string, string>> = {
  submit: 'Submit',
  reset: 'Reset',
};

function inputButtonName(node: Element): string | null {
  const type = (node.getAttribute('type') ?? '').toLowerCase();
  if (type === 'image') {
    return node.getAttribute('alt') ?? node.getAttribute('value');
  }
  if (type !== 'button' && type !== 'submit' && type !== 'reset') return null;
  const value = node.getAttribute('value');
  return value ?? INPUT_BUTTON_DEFAULTS[type] ?? null;
}

function childText(node: Element, tag: string): string | null {
  for (const child of node.children) {
    if (tagOf(child) === tag) return child.textContent;
  }
  return null;
}

const CHILD_CAPTIONS: Readonly<Record<string, string>> = {
  fieldset: 'legend',
  figure: 'figcaption',
  svg: 'title',
  table: 'caption',
};

function captionName(node: Element, tag: string): string | null {
  const captionTag = CHILD_CAPTIONS[tag];
  if (captionTag === undefined) return null;
  const caption = childText(node, captionTag);
  return nonEmpty(caption) ? caption : null;
}

function* nativeName(node: Element, walk: Walk): NameStep<string | null> {
  const tag = tagOf(node);
  if (tag === 'input') {
    const button = inputButtonName(node);
    if (nonEmpty(button)) return button;
  }
  const labelled = yield* fromLabels(node, walk);
  if (labelled !== null) return labelled;
  if (tag === 'img' || tag === 'area') return node.getAttribute('alt');
  return captionName(node, tag);
}

function* contentName(node: Element, walk: Walk): NameStep<string> {
  let out = '';
  for (const child of node.childNodes) {
    out += yield* contentPiece(child, walk);
  }
  return out;
}

function* contentPiece(child: ChildNode, walk: Walk): NameStep<string> {
  if (child.nodeType === child.TEXT_NODE) return child.textContent ?? '';
  if (!isElementNode(child) || child === walk.root) return '';
  const part = yield { node: child, walk: { ...walk, recursing: true } };
  return isBlock(child) ? ` ${part} ` : part;
}

function tooltip(node: Element): string {
  for (const name of ['title', 'placeholder', 'aria-placeholder']) {
    const value = node.getAttribute(name);
    if (nonEmpty(value)) return value;
  }
  return '';
}

function allowsContent(node: Element, walk: Walk): boolean {
  if (walk.recursing) return true;
  const role = roleOf(node);
  return role !== null && NAME_FROM_CONTENT_ROLES.has(role);
}

function* nativeOrContent(node: Element, walk: Walk): NameStep<string | null> {
  const native = yield* nativeName(node, walk);
  if (native !== null && (nonEmpty(native) || tagOf(node) === 'img')) {
    return native;
  }
  if (!allowsContent(node, walk)) return null;
  const content = yield* contentName(node, walk);
  return nonEmpty(content) ? content : null;
}

function* nameOf(node: Element, walk: Walk): NameStep<string> {
  if (!walk.includeHidden && isHiddenFromAt(node)) return '';
  const referenced = yield* referencedName(node, walk);
  if (referenced !== null) return referenced;
  const embedded = embeddedFor(node, walk);
  if (embedded !== null) return embedded;
  const label = node.getAttribute('aria-label');
  if (nonEmpty(label)) return label;
  const own = yield* nativeOrContent(node, walk);
  return own ?? tooltip(node);
}

/**
 * Runs the name computation for `request` on an explicit stack of
 * generators. Each yielded request pushes a new computation; each finished
 * computation hands its string to the one that asked for it.
 */
function resolveName(request: NameRequest): string {
  const stack: NameStep<string>[] = [nameOf(request.node, request.walk)];
  let delivered = '';
  for (let step = 0; stack.length > 0 && step < NAME_STEP_LIMIT; step++) {
    const computation = stack.at(-1);
    if (computation === undefined) {
      throw new Error('expected a name computation to be present');
    }
    const state = computation.next(delivered);
    if (state.done === true) {
      stack.pop();
      delivered = state.value;
    } else {
      stack.push(nameOf(state.value.node, state.value.walk));
      delivered = '';
    }
  }
  if (stack.length > 0) {
    throw new RangeError(
      `accessible name needs more than ${NAME_STEP_LIMIT} steps`
    );
  }
  return delivered;
}

export function accessibleName(element: Element): string {
  return normalizeName(
    resolveName({
      node: element,
      walk: {
        root: element,
        inLabelledBy: false,
        includeHidden: false,
        recursing: false,
      },
    })
  );
}
