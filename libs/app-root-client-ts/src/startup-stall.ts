import { PRODUCT_NAME } from '@libs/product-identity-shared-ts/product-identity';
import type { Timers } from '@pkgs/clock-shared-ts/types';

export const STARTUP_SLOW_MS = 8_000;
export const STARTUP_AUTO_RELOAD_MS = 20_000;
export const STARTUP_CEILING_MS = 60_000;

export type StartupProgress = {
  readonly observe: (onProgress: () => void) => () => void;
};

export type StartupStallWatch = {
  readonly document: Document;
  readonly timers: Timers;
  readonly progress: StartupProgress;
  readonly reload: () => void;
  readonly autoReloadAttempted: () => boolean;
  readonly markAutoReloadAttempted: () => void;
  readonly clearAutoReloadAttempted: () => void;
};

function openingShell(document: Document): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-startup-shell]');
}

function offerReload(shell: HTMLElement, reload: () => void): void {
  if (
    shell.classList.contains('startup-shell-failed') ||
    shell.classList.contains('startup-shell-slow')
  ) {
    return;
  }
  shell.classList.add('startup-shell-slow');
  shell.setAttribute('aria-label', `${PRODUCT_NAME} is taking longer to open`);
  const guidance = shell.ownerDocument.createElement('span');
  guidance.className = 'startup-shell-guidance';
  guidance.textContent =
    'Taking longer than usual. Check your connection, or reload to try again. Anything already saved on this device is kept.';
  const button = shell.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = 'startup-shell-reload';
  button.textContent = 'Reload';
  button.addEventListener('click', reload);
  shell.append(guidance, button);
}

export function watchStartupStall(watch: StartupStallWatch): void {
  const { timers } = watch;
  let slowTimer: unknown;
  let reloadTimer: unknown;
  let ceilingTimer: unknown;
  let stopObserving: () => void = () => undefined;

  const settle = (): void => {
    timers.clearTimeout(slowTimer);
    timers.clearTimeout(reloadTimer);
    timers.clearTimeout(ceilingTimer);
    stopObserving();
  };

  const openedShell = (): HTMLElement | null => {
    const shell = openingShell(watch.document);
    if (shell === null) {
      watch.clearAutoReloadAttempted();
      settle();
    }
    return shell;
  };

  const offerRecovery = (): void => {
    const shell = openedShell();
    if (shell !== null) offerReload(shell, watch.reload);
  };

  const reloadStalledStartup = (): void => {
    const shell = openedShell();
    if (shell === null) return;
    offerReload(shell, watch.reload);
    settle();
    if (shell.classList.contains('startup-shell-failed')) return;
    if (watch.autoReloadAttempted()) return;
    watch.markAutoReloadAttempted();
    watch.reload();
  };

  const waitForProgress = (): void => {
    timers.clearTimeout(slowTimer);
    timers.clearTimeout(reloadTimer);
    slowTimer = timers.setTimeout(offerRecovery, STARTUP_SLOW_MS);
    reloadTimer = timers.setTimeout(
      reloadStalledStartup,
      STARTUP_AUTO_RELOAD_MS
    );
  };

  waitForProgress();
  ceilingTimer = timers.setTimeout(reloadStalledStartup, STARTUP_CEILING_MS);
  stopObserving = watch.progress.observe(() => {
    if (openedShell() !== null) waitForProgress();
  });
}
