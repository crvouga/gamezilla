// @io-wall-ok storage

import {
  IOS_NEW_SPACE_LABEL,
  type IosLobbyCounts,
  iosLobbyCachedCounts,
  iosLobbyCountsKey,
  iosLobbyFirstCounts,
  iosLobbyLabels,
  iosSnapshotStorageKey,
} from './ios-lobby-copy';
import {
  iosLobbyEmptySnapshotCounts,
  iosSnapshotBytes,
  iosSnapshotSpacesEmpty,
} from './ios-lobby-snapshot';

type LobbyPost = (body: string) => void | Promise<unknown>;

declare global {
  var __iosLobbyCounts: string | undefined;
  var __iosLobbyPost: LobbyPost | undefined;
  var __iosLobbyTapped: boolean | undefined;
}

const tap: { handler: (() => void) | null; waiting: boolean } = {
  handler: null,
  waiting: false,
};

const pending: { persist: Promise<void> | null } = { persist: null };

function storageKeys(): readonly string[] {
  const keys: string[] = [];
  const storage = globalThis.localStorage;
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key !== null) keys.push(key);
  }
  return keys;
}

function snapshotEmpty(key: string): boolean | null {
  const saved = globalThis.localStorage.getItem(key);
  if (saved === null) return null;
  const bytes = iosSnapshotBytes(saved);
  if (bytes === null) return null;
  return iosSnapshotSpacesEmpty(bytes);
}

function snapshotCounts(keys: readonly string[]): IosLobbyCounts | null {
  const pages: (boolean | null)[] = [];
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (key === undefined || !iosSnapshotStorageKey(key)) continue;
    pages.push(snapshotEmpty(key));
  }
  return iosLobbyEmptySnapshotCounts(pages);
}

function rememberParsed(counts: IosLobbyCounts | null): IosLobbyCounts | null {
  if (counts === null) return null;
  rememberIosLobbyCounts(counts.hosted, counts.live);
  return counts;
}

function injectedCache(): string | null {
  const injected = globalThis.__iosLobbyCounts;
  if (typeof injected !== 'string' || injected.length === 0) return null;
  return injected;
}

function countCache(): string | null {
  const injected = injectedCache();
  if (injected !== null) return injected;
  return globalThis.localStorage.getItem(iosLobbyCountsKey());
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  if (typeof value !== 'object' || value === null) return false;
  return 'then' in value && typeof value.then === 'function';
}

function postLobbyCounts(payload: string): void {
  const post = globalThis.__iosLobbyPost;
  if (post === undefined) return;
  try {
    const result = post(payload);
    if (!isThenable(result)) return;
    pending.persist = Promise.resolve(result).then(
      () => undefined,
      () => undefined
    );
  } catch (error: unknown) {
    console.warn(error);
  }
}

function readFirstCounts(): IosLobbyCounts | null {
  const injected = iosLobbyCachedCounts(injectedCache());
  if (injected !== null) {
    postLobbyCounts(JSON.stringify(injected));
    return injected;
  }
  try {
    const keys = storageKeys();
    const cached = iosLobbyFirstCounts(keys, countCache());
    if (cached !== null) {
      postLobbyCounts(JSON.stringify(cached));
      return cached;
    }
    return rememberParsed(snapshotCounts(keys));
  } catch (error: unknown) {
    console.warn(error);
    return null;
  }
}

function setLine(root: HTMLElement, name: string, text: string | null): void {
  const current = root.querySelector(`p[data-lobby-line="${name}"]`);
  if (text === null) {
    current?.remove();
    return;
  }
  const created = current ?? root.ownerDocument.createElement('p');
  if (!(created instanceof HTMLParagraphElement)) return;
  created.dataset['lobbyLine'] = name;
  created.textContent = text;
  if (current === null) root.append(created);
}

function arm(button: HTMLButtonElement): void {
  if (button.dataset['iosLobbyTap'] === 'armed') return;
  button.dataset['iosLobbyTap'] = 'armed';
  button.addEventListener('click', () => {
    button.disabled = true;
    globalThis.__iosLobbyTapped = false;
    if (tap.handler !== null) tap.handler();
    else tap.waiting = true;
  });
}

export function iosLobbyButton(root: HTMLElement): HTMLButtonElement | null {
  const nodes = root.querySelectorAll('button');
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes.item(index);
    if (
      node instanceof HTMLButtonElement &&
      node.textContent === IOS_NEW_SPACE_LABEL
    )
      return node;
  }
  return null;
}

export function renderIosLobby(
  root: HTMLElement,
  hosted: number,
  live: number
): HTMLButtonElement {
  const labels = iosLobbyLabels(hosted, live);
  const existing = iosLobbyButton(root);
  const button = existing ?? root.ownerDocument.createElement('button');
  if (existing === null) {
    root.replaceChildren();
    button.type = 'button';
    button.textContent = IOS_NEW_SPACE_LABEL;
    root.append(button);
  }
  setLine(root, 'hosting', labels.hosting);
  setLine(root, 'empty', labels.empty);
  arm(button);
  return button;
}

export function revealIosLobby(root: HTMLElement): void {
  root.style.padding = '24px';
  root.style.fontFamily = 'var(--ui-font-system, system-ui, sans-serif)';
  root.style.color = 'var(--ui-color-text, CanvasText)';
  root.ownerDocument.querySelector('[data-startup-shell]')?.remove();
}

function paintCounts(document: Document, counts: IosLobbyCounts): boolean {
  const root = document.getElementById('root');
  if (root === null) return false;
  renderIosLobby(root, counts.hosted, counts.live);
  revealIosLobby(root);
  return true;
}

function takePersist(): Promise<void> | null {
  const waiting = pending.persist;
  pending.persist = null;
  return waiting;
}

export function paintIosLobbyFirst(
  document: Document
): boolean | Promise<boolean> {
  void takePersist();
  const counts = readFirstCounts();
  const waiting = takePersist();
  if (counts === null) return false;
  if (waiting === null) return paintCounts(document, counts);
  return waiting.then(() => paintCounts(document, counts));
}

export function iosLobbyTapPending(): boolean {
  return tap.waiting || globalThis.__iosLobbyTapped === true;
}

export function bindIosLobbyTap(handler: () => void): boolean {
  tap.handler = handler;
  if (globalThis.__iosLobbyTapped === true) {
    globalThis.__iosLobbyTapped = false;
    tap.waiting = false;
    handler();
    return true;
  }
  if (!tap.waiting) return false;
  tap.waiting = false;
  handler();
  return true;
}

export function rememberIosLobbyCounts(hosted: number, live: number): void {
  const payload = JSON.stringify({ hosted, live });
  try {
    globalThis.localStorage.setItem(iosLobbyCountsKey(), payload);
  } catch (error: unknown) {
    console.warn(error);
  }
  postLobbyCounts(payload);
}
