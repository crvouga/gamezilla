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

function keyTargetFor(selector: string | null): HTMLElement | null {
  const root =
    selector === null
      ? document.activeElement
      : document.querySelector(selector);
  if (!(root instanceof HTMLElement))
    throw new Error('Keyboard target not found');
  if (!root.contains(document.activeElement)) root.focus();
  const focused = document.activeElement;
  const target = root.contains(focused) ? focused : root;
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
  return (
    key === 'Tab' ||
    (traits.field &&
      !traits.button &&
      (key !== 'Enter' || target instanceof HTMLTextAreaElement))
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
  const accepted = target.dispatchEvent(new KeyboardEvent('keydown', init));
  const traits = keyTraits(target);
  if (accepted && key === 'Enter') activateOnEnter(target);
  const released = target.dispatchEvent(new KeyboardEvent('keyup', init));
  if (accepted && released && key === ' ' && traits.button) target.click();
  return accepted && editsText(key, target, traits);
}

const PAGE_KEY_HELPERS = [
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
