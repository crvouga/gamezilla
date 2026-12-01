import { PRODUCT_NAME } from '@libs/product-identity-shared-ts/product-identity';
import type { Timers } from '@pkgs/clock-shared-ts/types';

export const STARTUP_SLOW_MS = 8_000;
export const STARTUP_AUTO_RELOAD_MS = 20_000;

export type StartupStallWatch = {
  readonly document: Document;
  readonly timers: Timers;
  readonly reload: () => void;
  readonly autoReloadAttempted: () => boolean;
  readonly markAutoReloadAttempted: () => void;
  readonly clearAutoReloadAttempted: () => void;
};

function openingShell(document: Document): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-startup-shell]');
}

function offerReload(document: Document, reload: () => void): void {
  const shell = openingShell(document);
  if (shell === null || shell.classList.contains('startup-shell-failed')) {
    return;
  }
  shell.classList.add('startup-shell-slow');
  shell.setAttribute('aria-label', `${PRODUCT_NAME} is taking longer to open`);
  const guidance = document.createElement('span');
  guidance.className = 'startup-shell-guidance';
  guidance.textContent =
    'Taking longer than usual. Check your connection, or reload to try again. Anything already saved on this device is kept.';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'startup-shell-reload';
  button.textContent = 'Reload';
  button.addEventListener('click', reload);
  shell.append(guidance, button);
}

export function watchStartupStall(watch: StartupStallWatch): void {
  watch.timers.setTimeout(() => {
    if (openingShell(watch.document) === null) {
      watch.clearAutoReloadAttempted();
      return;
    }
    offerReload(watch.document, watch.reload);
  }, STARTUP_SLOW_MS);
  watch.timers.setTimeout(() => {
    const shell = openingShell(watch.document);
    if (shell === null) {
      watch.clearAutoReloadAttempted();
      return;
    }
    if (shell.classList.contains('startup-shell-failed')) return;
    if (watch.autoReloadAttempted()) return;
    watch.markAutoReloadAttempted();
    watch.reload();
  }, STARTUP_AUTO_RELOAD_MS);
}
