import { accessibleName } from '@pkgs/a11y-shared-ts/accessible-name';
import { roleOf } from '@pkgs/a11y-shared-ts/roles';
import {
  MAX_SUBJECT_SELECTION,
  MAX_SUBJECT_TEST_IDS,
} from '@pkgs/feedback-shared-ts/bug-report';
import type { BugReportSubject } from '@pkgs/feedback-shared-ts/types';

export const NATIVE_CONTEXT_MENU = '[data-native-context-menu]';
const PRIVATE = '[data-feedback-root], [data-feedback-private]';
const THING =
  'button, a[href], summary, select, input, textarea, [contenteditable=""], [contenteditable="true"], img, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [data-testid]';
const FIELD =
  'textarea, select, [contenteditable=""], [contenteditable="true"], input';
const PRESSED_INPUT =
  /^(button|submit|reset|checkbox|radio|image|file|color|range)$/;
const MAX_NAME = 200;

export type MenuTarget = {
  readonly subject: Element;
  readonly field: {
    readonly element: Element;
    readonly selected: string;
  } | null;
  readonly selection: string | null;
  readonly link: { readonly element: Element; readonly href: string } | null;
  readonly image: string | null;
};

function typedInto(element: Element): boolean {
  if (!element.matches(FIELD)) return false;
  return (
    !element.matches('input') ||
    !PRESSED_INPUT.test(element.getAttribute('type') ?? 'text')
  );
}

export function fieldOf(element: Element): Element | null {
  const field = element.closest(FIELD);
  return field && typedInto(field) ? field : null;
}

type TextField = {
  readonly value: string;
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
};

function isTextField(element: Element): element is Element & TextField {
  return (
    'selectionStart' in element &&
    'value' in element &&
    typeof element.value === 'string'
  );
}

function fieldSelection(field: Element): string {
  if (!isTextField(field))
    return field.ownerDocument.getSelection()?.toString() ?? '';
  return field.selectionStart === null || field.selectionEnd === null
    ? ''
    : field.value.slice(field.selectionStart, field.selectionEnd);
}

function pageSelection(document: Document): string | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed) return null;
  const anchor = selection.anchorNode;
  const from = anchor instanceof Element ? anchor : anchor?.parentElement;
  if (!from || fieldOf(from) || from.closest(PRIVATE)) return null;
  const text = selection.toString().trim();
  return text === '' ? null : text;
}

function imageSource(image: HTMLImageElement | null): string | null {
  if (!image) return null;
  return image.currentSrc || image.src || null;
}

export function readMenuTarget(target: Element): MenuTarget | null {
  if (target.closest(PRIVATE) || target.closest(NATIVE_CONTEXT_MENU))
    return null;
  const field = fieldOf(target);
  const link = target.closest<HTMLAnchorElement>('a[href]');
  return {
    subject:
      target.closest(THING) ?? target.closest('[data-component]') ?? target,
    field: field && { element: field, selected: fieldSelection(field) },
    selection: field ? null : pageSelection(target.ownerDocument),
    link: link && { element: link, href: link.href },
    image: imageSource(target.closest('img')),
  };
}

function typedValues(element: Element): string[] {
  return [element, ...element.querySelectorAll(FIELD)]
    .filter(typedInto)
    .map((field) =>
      'value' in field ? String(field.value) : field.textContent
    )
    .map((value) => value.trim())
    .filter((value) => value !== '');
}

function safeName(element: Element): string | null {
  const name = accessibleName(element).slice(0, MAX_NAME);
  if (name === '') return null;
  return typedValues(element).some((typed) => name.includes(typed))
    ? null
    : name;
}

function testIdsOf(element: Element): string[] {
  const ids: string[] = [];
  let node: Element | null = element.closest('[data-testid]');
  for (let depth = 0; depth < MAX_SUBJECT_TEST_IDS; depth++) {
    if (node === null) break;
    ids.push(node.getAttribute('data-testid') ?? '');
    node = node.parentElement?.closest('[data-testid]') ?? null;
  }
  return ids;
}

const round = (value: number): number => Math.round(value);

export function describeSubject(
  target: MenuTarget,
  pointer: { readonly x: number; readonly y: number } | null
): BugReportSubject {
  const { subject } = target;
  const view = subject.ownerDocument.defaultView;
  const box = subject.getBoundingClientRect();
  return {
    testIds: testIdsOf(subject),
    component:
      subject.closest('[data-component]')?.getAttribute('data-component') ??
      null,
    screen:
      subject.closest('[data-screen]')?.getAttribute('data-screen') ?? null,
    name: safeName(subject),
    role: roleOf(subject),
    box: {
      x: round(box.x),
      y: round(box.y),
      width: round(box.width),
      height: round(box.height),
    },
    viewport: {
      width: round(view?.innerWidth ?? 0),
      height: round(view?.innerHeight ?? 0),
    },
    pointer: pointer && { x: round(pointer.x), y: round(pointer.y) },
    selectedText: target.selection?.slice(0, MAX_SUBJECT_SELECTION) ?? null,
  };
}
