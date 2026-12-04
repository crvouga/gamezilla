import type { ActRule } from './act-rule';
import { ancestorsOf, visitTree } from './dom-access';
import { isSequentiallyFocusable, treeOrder } from './focus';
import {
  ARIA_ROLES,
  explicitRoleOf,
  implicitRoleOf,
  isTransparentRole,
  roleOf,
} from './roles';
import { isHiddenFromAt } from './visibility';

export const validRole: ActRule = {
  id: '674b10',
  title: 'Role attribute has valid value',
  wcag: ['4.1.2'],
  applicable: (element) =>
    (element.getAttribute('role')?.trim() ?? '').length > 0 &&
    !isHiddenFromAt(element),
  passes: (element) =>
    (element.getAttribute('role') ?? '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .some((token) => ARIA_ROLES.has(token)),
};

const MENU_ITEMS = ['menuitem', 'menuitemcheckbox', 'menuitemradio', 'group'];

const REQUIRED_OWNED: Readonly<Record<string, readonly string[]>> = {
  feed: ['article'],
  grid: ['row', 'rowgroup'],
  list: ['listitem'],
  listbox: ['option', 'group'],
  menu: [...MENU_ITEMS, 'separator'],
  menubar: [...MENU_ITEMS, 'separator'],
  row: ['cell', 'columnheader', 'gridcell', 'rowheader'],
  rowgroup: ['row'],
  table: ['row', 'rowgroup'],
  tablist: ['tab'],
  tree: ['treeitem', 'group'],
  treegrid: ['row', 'rowgroup'],
};

function visibleChildren(element: Element): Element[] {
  return Array.from(element.children).filter((child) => !isHiddenFromAt(child));
}

function transparentChildren(element: Element): Element[] {
  return isTransparentRole(roleOf(element)) ? visibleChildren(element) : [];
}

function ownedElements(element: Element): Element[] {
  const owned: Element[] = [];
  visitTree(visibleChildren(element), transparentChildren, (node) => {
    if (!isTransparentRole(roleOf(node))) owned.push(node);
  });
  return owned;
}

export const requiredOwned: ActRule = {
  id: 'bc4a75',
  title: 'ARIA required owned elements',
  wcag: ['1.3.1'],
  applicable: (element) => {
    const role = explicitRoleOf(element);
    return (
      role !== null &&
      REQUIRED_OWNED[role] !== undefined &&
      element.getAttribute('aria-busy') !== 'true' &&
      !isHiddenFromAt(element)
    );
  },
  passes: (element) => {
    const allowed = REQUIRED_OWNED[explicitRoleOf(element) ?? ''] ?? [];
    return ownedElements(element).every((owned) =>
      allowed.includes(roleOf(owned) ?? '')
    );
  },
};

const MENU_CONTEXT = ['menu', 'menubar', 'group'];

const REQUIRED_CONTEXT: Readonly<Record<string, readonly string[]>> = {
  cell: ['row'],
  columnheader: ['row'],
  gridcell: ['row'],
  listitem: ['list', 'directory'],
  menuitem: MENU_CONTEXT,
  menuitemcheckbox: MENU_CONTEXT,
  menuitemradio: MENU_CONTEXT,
  option: ['listbox', 'group'],
  row: ['grid', 'rowgroup', 'table', 'treegrid'],
  rowgroup: ['grid', 'table', 'treegrid'],
  rowheader: ['row'],
  tab: ['tablist'],
  treeitem: ['tree', 'group'],
};

function accessibleParent(element: Element): Element | null {
  return (
    ancestorsOf(element).find(
      (ancestor) => !isTransparentRole(roleOf(ancestor))
    ) ?? null
  );
}

export const requiredContext: ActRule = {
  id: 'ff89c9',
  title: 'ARIA required context role',
  wcag: ['1.3.1'],
  applicable: (element) => {
    const role = explicitRoleOf(element);
    return (
      role !== null &&
      REQUIRED_CONTEXT[role] !== undefined &&
      !isHiddenFromAt(element)
    );
  },
  passes: (element) => {
    const allowed = REQUIRED_CONTEXT[explicitRoleOf(element) ?? ''] ?? [];
    const parent = accessibleParent(element);
    return parent !== null && allowed.includes(roleOf(parent) ?? '');
  },
};

const CHECKED = ['aria-checked'];

const REQUIRED_STATES: Readonly<Record<string, readonly string[]>> = {
  checkbox: CHECKED,
  combobox: ['aria-expanded'],
  heading: ['aria-level'],
  menuitemcheckbox: CHECKED,
  menuitemradio: CHECKED,
  meter: ['aria-valuenow'],
  radio: CHECKED,
  scrollbar: ['aria-controls', 'aria-valuenow'],
  slider: ['aria-valuenow'],
  switch: CHECKED,
};

function nativelyCarries(element: Element, attribute: string): boolean {
  const tag = element.localName.toLowerCase();
  if (attribute === 'aria-checked') {
    const type = element.getAttribute('type');
    return tag === 'input' && (type === 'checkbox' || type === 'radio');
  }
  if (attribute === 'aria-level') return /^h[1-6]$/.test(tag);
  if (attribute === 'aria-valuenow') {
    return tag === 'input' || tag === 'meter' || tag === 'progress';
  }
  return false;
}

export const requiredStates: ActRule = {
  id: '4e8ab6',
  title: 'Element with role attribute has required states and properties',
  wcag: ['4.1.2'],
  applicable: (element) => {
    const role = explicitRoleOf(element);
    return (
      role !== null &&
      REQUIRED_STATES[role] !== undefined &&
      implicitRoleOf(element) !== role &&
      !isHiddenFromAt(element)
    );
  },
  passes: (element) =>
    (REQUIRED_STATES[explicitRoleOf(element) ?? ''] ?? []).every(
      (attribute) =>
        element.hasAttribute(attribute) || nativelyCarries(element, attribute)
    ),
};

export const ariaHiddenNotFocusable: ActRule = {
  id: '6cfa84',
  title:
    'Element with aria-hidden has no content in sequential focus navigation',
  wcag: ['1.3.1', '4.1.2'],
  applicable: (element) => element.getAttribute('aria-hidden') === 'true',
  passes: (element) => !treeOrder(element).some(isSequentiallyFocusable),
};
