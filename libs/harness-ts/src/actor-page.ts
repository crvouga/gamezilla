import { describeControl } from '@pkgs/a11y-shared-ts/controls';
import {
  nextInFocusOrder,
  sequentialFocusOrder,
} from '@pkgs/a11y-shared-ts/focus';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { actorUi } from './actor-ui';
import type { ProductHarness } from './harness';
import { productExtra } from './harness';
import { bringToFront } from './observations';

export async function actorPage(
  s: ProductHarness,
  actorId: string
): Promise<HTMLElement> {
  if (productExtra(s).ui.kind !== 'solid-dom') {
    throw hostLimit('this host does not expose the page a listener hears');
  }
  await actorUi(s, actorId);
  await bringToFront(s, actorId);
  const page = globalThis.document.body;
  if (page.querySelector(`[data-actor="${actorId}"]`) === null) {
    throw new Error(`${actorId}'s app is not on screen`);
  }
  return page;
}

export function keyboardElement(page: HTMLElement): Element | null {
  const active = page.ownerDocument.activeElement;
  return active === null || active === page ? null : active;
}

function isFocusable(
  element: Element | null
): element is HTMLElement | SVGElement {
  return element instanceof HTMLElement || element instanceof SVGElement;
}

export function keyboardToStart(page: HTMLElement): void {
  const active = keyboardElement(page);
  if (isFocusable(active)) active.blur();
}

function keyEvent(page: HTMLElement, type: string, shiftKey: boolean): Event {
  const view = page.ownerDocument.defaultView;
  const Keyboard = view?.KeyboardEvent ?? KeyboardEvent;
  return new Keyboard(type, {
    key: 'Tab',
    code: 'Tab',
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
}

export async function pressTab(
  s: ProductHarness,
  page: HTMLElement,
  backwards = false
): Promise<void> {
  const from = keyboardElement(page) ?? page;
  const proceed = from.dispatchEvent(keyEvent(page, 'keydown', backwards));
  if (proceed) {
    const next = nextInFocusOrder(page, keyboardElement(page), backwards);
    if (next === null) keyboardToStart(page);
    else if (isFocusable(next)) next.focus();
  }
  (keyboardElement(page) ?? page).dispatchEvent(
    keyEvent(page, 'keyup', backwards)
  );
  await s.session.waitForIdle();
}

export function keyboardPlace(page: HTMLElement): string | null {
  const element = keyboardElement(page);
  return element === null ? null : placeOf(element);
}

export function placeOf(element: Element): string {
  const screen =
    element.closest('[data-screen]')?.getAttribute('data-screen') ?? 'app';
  return `${screen}: ${describeControl(element)}`;
}

export async function tabTo(
  s: ProductHarness,
  actorId: string,
  testId: string
): Promise<void> {
  if (productExtra(s).ui.kind === 'solid-dom') {
    const page = await actorPage(s, actorId);
    const lap = sequentialFocusOrder(page).length + 1;
    for (let press = 0; press <= lap; press += 1) {
      if (keyboardElement(page)?.getAttribute('data-testid') === testId) return;
      await pressTab(s, page);
    }
    throw new Error(`${actorId}'s keyboard never reached ${testId}`);
  }
  const ui = await actorUi(s, actorId);
  if (ui.activeFocus === undefined) {
    throw hostLimit('this host does not expose the focused element');
  }
  await bringToFront(s, actorId);
  const maxTabs = 200;
  for (let press = 0; press <= maxTabs; press += 1) {
    const focus = await ui.activeFocus();
    if (focus?.testId === testId) return;
    await ui.key('tab');
    await s.session.waitForIdle();
  }
  throw new Error(`${actorId}'s keyboard never reached ${testId}`);
}
