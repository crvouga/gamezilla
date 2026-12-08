// @io-wall-ok platform
import type { KeyPhase } from '@pkgs/ui-testing-root-shared-ts/keys';
import type { BunWebView } from './bun-webview-host';

function browserKeyInit(key: string): KeyboardEventInit {
  const primaryMeta = /Mac|iPhone|iPod|iPad/i.test(navigator.platform);
  return {
    key: key === 'Control+k' ? 'k' : key,
    ctrlKey: key === 'Control+k' && !primaryMeta,
    metaKey: key === 'Control+k' && primaryMeta,
    bubbles: true,
    cancelable: true,
  };
}

function isHiddenByAttrs(el: Element): boolean {
  return (
    el.hasAttribute('hidden') ||
    el.hasAttribute('inert') ||
    el.getAttribute('aria-hidden') === 'true'
  );
}

function isHiddenAncestor(el: Element): boolean {
  if (isHiddenByAttrs(el)) return true;
  const style = getComputedStyle(el);
  return style.display === 'none' || style.opacity === '0';
}

function isElementShown(el: Element): boolean {
  if (isHiddenByAttrs(el)) return false;
  const style = getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.visibility === 'collapse'
  ) {
    return false;
  }
  let parent = el.parentElement;
  for (let depth = 0; depth < 256; depth++) {
    if (parent === null) return true;
    if (isHiddenAncestor(parent)) return false;
    parent = parent.parentElement;
  }
  return true;
}

function selectKeyRoot(selector: string): Element | null {
  const matches = document.querySelectorAll(selector);
  for (let i = 0; i < matches.length; i++) {
    const candidate = matches[i];
    if (candidate && isElementShown(candidate)) return candidate;
  }
  return matches[0] ?? null;
}

function findKeyField(root: HTMLElement): HTMLElement | null {
  if (root instanceof HTMLInputElement || root instanceof HTMLTextAreaElement) {
    return root;
  }
  const fields = root.querySelectorAll('input, textarea');
  const only = fields.length === 1 ? fields[0] : undefined;
  return only instanceof HTMLElement ? only : null;
}

function keyTargetFor(selector: string | null): HTMLElement | null {
  const root =
    selector === null ? document.activeElement : selectKeyRoot(selector);
  if (!(root instanceof HTMLElement))
    throw new Error('Keyboard target not found');
  const focusable = findKeyField(root) ?? root;
  if (!focusable.contains(document.activeElement)) focusable.focus();
  const focused = document.activeElement;
  const target = root.contains(focused) ? focused : focusable;
  return target instanceof HTMLElement ? target : null;
}

type KeyTraits = { readonly field: boolean; readonly button: boolean };

function keyTraits(target: HTMLElement): KeyTraits {
  return {
    field:
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement,
    button: target.matches(
      'button, input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"]'
    ),
  };
}

function activateOnEnter(target: HTMLElement): void {
  if (
    target.matches(
      'button, input[type="button"], input[type="submit"], input[type="reset"], a[href]'
    )
  )
    target.click();
  else if (target instanceof HTMLInputElement && target.form !== null)
    target.form.requestSubmit();
}

function editsText(
  key: string,
  target: HTMLElement,
  traits: KeyTraits
): boolean {
  if (key === 'Tab') return true;
  if (key === 'Control+k' || key === 'Escape') return false;
  return (
    traits.field &&
    !traits.button &&
    (key !== 'Enter' || target instanceof HTMLTextAreaElement)
  );
}

function dispatchBrowserKey(
  selector: string | null,
  key: string,
  init: KeyboardEventInit,
  phase: KeyPhase | null
): boolean {
  const target = keyTargetFor(selector);
  if (target === null) return false;
  if (phase !== null) {
    target.dispatchEvent(new KeyboardEvent(phase, init));
    return false;
  }
  const traits = keyTraits(target);
  if (editsText(key, target, traits)) return true;
  const accepted = target.dispatchEvent(new KeyboardEvent('keydown', init));
  if (accepted && key === 'Enter') activateOnEnter(target);
  const released = target.dispatchEvent(new KeyboardEvent('keyup', init));
  if (accepted && released && key === ' ' && traits.button) target.click();
  return false;
}

const PAGE_KEY_HELPERS = [
  isHiddenByAttrs,
  isHiddenAncestor,
  isElementShown,
  selectKeyRoot,
  findKeyField,
  keyTargetFor,
  keyTraits,
  activateOnEnter,
  editsText,
  dispatchBrowserKey,
]
  .map((helper) => helper.toString())
  .join('\n');

export async function pressBrowserKey(
  view: BunWebView,
  key: string,
  selector: string | null = null,
  phase?: KeyPhase
): Promise<void> {
  const edit = await view.evaluate(
    `(function(){
${PAGE_KEY_HELPERS}
return dispatchBrowserKey(${JSON.stringify(selector)}, ${JSON.stringify(key)}, (${browserKeyInit.toString()})(${JSON.stringify(key)}), ${JSON.stringify(phase ?? null)});
})()`
  );
  if (edit === true) await view.press(key);
}
