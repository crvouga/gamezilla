import { accessibleName } from './accessible-name';
import { ancestorsOf } from './dom-access';
import {
  isDisabled,
  isNativelyFocusable,
  parseTabIndex,
  sequentialFocusOrder,
  treeOrder,
} from './focus';
import {
  COMPOSITE_ROLES,
  CONTROL_ROLES,
  explicitRoleOf,
  roleOf,
  tagOf,
} from './roles';
import { isInert, isRendered } from './visibility';

function interactive(element: Element): boolean {
  if (isNativelyFocusable(element)) return tagOf(element) !== 'iframe';
  const role = explicitRoleOf(element);
  if (role !== null && CONTROL_ROLES.has(role)) return true;
  return (parseTabIndex(element.getAttribute('tabindex')) ?? -1) >= 0;
}

export function controlsIn(root: Element): Element[] {
  return treeOrder(root).filter(
    (element) =>
      interactive(element) &&
      !isDisabled(element) &&
      !isInert(element) &&
      isRendered(element)
  );
}

function isComposite(element: Element): boolean {
  const role = explicitRoleOf(element);
  return role !== null && COMPOSITE_ROLES.has(role);
}

function compositeOf(element: Element): Element | null {
  return ancestorsOf(element).find(isComposite) ?? null;
}

function rovingMember(element: Element, stops: ReadonlySet<Element>): boolean {
  if ((parseTabIndex(element.getAttribute('tabindex')) ?? 0) >= 0) return false;
  const composite = compositeOf(element);
  if (composite === null) return false;
  if (stops.has(composite)) return true;
  for (const stop of stops) {
    if (composite.contains(stop)) return true;
  }
  return false;
}

function groupedRadio(element: Element, stops: ReadonlySet<Element>): boolean {
  const radio =
    tagOf(element) === 'input' && element.getAttribute('type') === 'radio';
  return radio && element.hasAttribute('name') && !stops.has(element);
}

export function keyboardStops(root: Element): Element[] {
  const stops = new Set(sequentialFocusOrder(root));
  return controlsIn(root).filter(
    (element) => !rovingMember(element, stops) && !groupedRadio(element, stops)
  );
}

export function describeControl(element: Element): string {
  const role = roleOf(element) ?? tagOf(element);
  return `${role} "${accessibleName(element)}"`;
}
