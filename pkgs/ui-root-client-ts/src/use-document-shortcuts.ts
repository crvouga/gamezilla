import { useOptionalTimers } from '@pkgs/clock-client-ts/solid';
import type { WebKeyboardEventLike } from '@pkgs/ui-root-shared-ts/match';
import {
  isMacPlatform,
  parseShortcutString,
  toWebKeyboardEventLike,
} from '@pkgs/ui-root-shared-ts/match';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from 'solid-js';
import { useKeyboardShortcutScopeOptional } from './keyboard-shortcut-scope/index';
import { useHoverCapable } from './media-query';
import {
  type SurfaceStackApi,
  useSurfaceStackOptional,
} from './surface-stack/index';

export function useKeyboardShortcutsEnabled(
  enabled: Accessor<boolean>
): Accessor<boolean> {
  const scope = useKeyboardShortcutScopeOptional();
  return () => enabled() && (scope?.() ?? true);
}

export function useDocumentShortcuts(options: {
  readonly enabled: Accessor<boolean>;
  readonly onKeyDown: (ev: WebKeyboardEventLike) => boolean | undefined;
}): void {
  const active = useKeyboardShortcutsEnabled(options.enabled);
  createEffect(createMemo(active), (isActive) => {
    if (!isActive || typeof document === 'undefined') return undefined;
    const listener = (ev: KeyboardEvent) => {
      if (options.onKeyDown(toWebKeyboardEventLike(ev)) === true) {
        ev.preventDefault();
      }
    };
    document.addEventListener('keydown', listener, true);
    return () => document.removeEventListener('keydown', listener, true);
  });
}

export const KEY_PRESS_PULSE_MS = 140;

const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

const DIALOG_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';

type ParsedShortcut = {
  readonly needMeta: boolean;
  readonly needCtrl: boolean;
  readonly needAlt: boolean;
  readonly needShift: boolean;
  readonly mainKey: string;
};

type ModifierField = 'needMeta' | 'needCtrl' | 'needAlt' | 'needShift';

const STATIC_MODIFIERS: Readonly<Record<string, ModifierField>> = {
  shift: 'needShift',
  alt: 'needAlt',
  option: 'needAlt',
  meta: 'needMeta',
  super: 'needMeta',
  command: 'needMeta',
  cmd: 'needMeta',
  ctrl: 'needCtrl',
  control: 'needCtrl',
};

function modifierFieldFor(
  token: string,
  mac: boolean
): ModifierField | undefined {
  if (token === 'mod') return mac ? 'needMeta' : 'needCtrl';
  return STATIC_MODIFIERS[token];
}

function parseExactShortcut(spec: string, mac: boolean): ParsedShortcut | null {
  const { keys } = parseShortcutString(spec);
  if (keys.length === 0) return null;
  const mods = {
    needMeta: false,
    needCtrl: false,
    needAlt: false,
    needShift: false,
  };
  const mainKeys: string[] = [];
  for (const token of keys) {
    const field = modifierFieldFor(token, mac);
    if (field !== undefined) mods[field] = true;
    else mainKeys.push(token);
  }
  const mainKey = mainKeys[0];
  if (mainKeys.length !== 1 || mainKey === undefined) return null;
  return { ...mods, mainKey };
}

function normalizedEventKey(event: KeyboardEvent): string {
  if (event.key === ' ') return 'space';
  return event.key.toLowerCase();
}

export function matchesExactShortcut(
  spec: string,
  event: KeyboardEvent,
  allowRepeat = false
): boolean {
  if (!allowRepeat && event.repeat) return false;
  const parsed = parseExactShortcut(spec, isMacPlatform());
  if (parsed === null) return false;
  if (
    parsed.needShift !== event.shiftKey ||
    parsed.needAlt !== event.altKey ||
    parsed.needMeta !== event.metaKey ||
    parsed.needCtrl !== event.ctrlKey
  )
    return false;
  const key = normalizedEventKey(event);
  if (parsed.mainKey === 'esc') return key === 'escape';
  return key === parsed.mainKey;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest(EDITABLE_SELECTOR) !== null
  );
}

function activeDialogsIn(doc: Document): Element[] {
  return [...doc.querySelectorAll(DIALOG_SELECTOR)].filter(
    (node) => node.closest('[data-ending-style], [inert]') === null
  );
}

export function isBlockedByModal(
  element: Element | undefined,
  surfaceStack: SurfaceStackApi | null,
  doc: Document
): boolean {
  if (surfaceStack !== null) {
    const entries = surfaceStack.snapshot();
    if (entries.length > 0) {
      const topId = entries[entries.length - 1]?.id;
      if (topId === undefined || element === undefined) return true;
      const layer = element.closest(
        `[data-component="SurfaceStackLayer"][data-surface="${topId}"]`
      );
      return layer === null;
    }
  }
  const dialogs = activeDialogsIn(doc);
  if (dialogs.length === 0) return false;
  const topDialog = dialogs[dialogs.length - 1];
  return element === undefined || topDialog?.contains(element) !== true;
}

type KeyEntry = {
  held: boolean;
  pulseDone: boolean;
  timer: unknown;
};

export type KeyPressTracker<T extends string = string> = {
  readonly active: Accessor<ReadonlySet<T>>;
  readonly press: (id: T) => void;
  readonly release: (id: T) => void;
  readonly clear: () => void;
};

function cancelEntryTimer(
  timers: ReturnType<typeof useOptionalTimers>,
  entry: KeyEntry | undefined
): void {
  if (entry !== undefined && entry.timer !== null && timers !== undefined) {
    timers.clearTimeout(entry.timer);
    entry.timer = null;
  }
}

export function createKeyPressTracker<
  T extends string = string,
>(): KeyPressTracker<T> {
  const timers = useOptionalTimers();
  const entries = new Map<T, KeyEntry>();
  const [active, setActive] = createSignal<ReadonlySet<T>>(new Set());

  const publish = (): void => {
    setActive(new Set(entries.keys()));
  };

  const drop = (id: T): void => {
    const entry = entries.get(id);
    if (entry === undefined) return;
    cancelEntryTimer(timers, entry);
    entries.delete(id);
    publish();
  };

  const press = (id: T): void => {
    cancelEntryTimer(timers, entries.get(id));
    const entry: KeyEntry = {
      held: true,
      pulseDone: timers === undefined,
      timer: null,
    };
    entries.set(id, entry);
    if (timers !== undefined) {
      entry.timer = timers.setTimeout(() => {
        entry.timer = null;
        entry.pulseDone = true;
        if (!entry.held) drop(id);
      }, KEY_PRESS_PULSE_MS);
    }
    publish();
  };

  const release = (id: T): void => {
    const entry = entries.get(id);
    if (entry === undefined) return;
    entry.held = false;
    if (entry.pulseDone) drop(id);
  };

  const clear = (): void => {
    if (entries.size === 0) return;
    for (const entry of entries.values()) cancelEntryTimer(timers, entry);
    entries.clear();
    publish();
  };

  onCleanup(clear);
  return { active, press, release, clear };
}

function attachDocumentKeyListeners(handlers: {
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onKeyUp: (event: KeyboardEvent) => void;
  readonly clearAll: () => void;
}): () => void {
  const onVisibility = (): void => {
    if (document.hidden) handlers.clearAll();
  };
  document.addEventListener('keydown', handlers.onKeyDown);
  document.addEventListener('keyup', handlers.onKeyUp, true);
  document.defaultView?.addEventListener('blur', handlers.clearAll);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    handlers.clearAll();
    document.removeEventListener('keydown', handlers.onKeyDown);
    document.removeEventListener('keyup', handlers.onKeyUp, true);
    document.defaultView?.removeEventListener('blur', handlers.clearAll);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export type KeyMapShortcutsOptions<T extends string> = {
  readonly enabled: Accessor<boolean>;
  readonly resolve: (event: KeyboardEvent) => T | null;
  readonly isTargetBlocked?:
    | ((target: EventTarget | null) => boolean)
    | undefined;
  readonly trackDefaultPrevented?:
    | ((target: EventTarget | null) => boolean)
    | undefined;
  readonly element?: Accessor<HTMLElement | undefined> | undefined;
  readonly onTrigger: (value: T, repeated: boolean) => void;
};

export function useKeyMapShortcuts<T extends string>(
  options: KeyMapShortcutsOptions<T>
): Accessor<ReadonlySet<T>> {
  const surfaceStack = useSurfaceStackOptional();
  const tracker = createKeyPressTracker<T>();
  const heldKeys = new Map<string, T>();
  const active = useKeyboardShortcutsEnabled(options.enabled);

  createEffect(createMemo(active), (isActive) => {
    if (!isActive || typeof document === 'undefined') return undefined;
    const clearAll = (): void => {
      heldKeys.clear();
      tracker.clear();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      const value = options.resolve(event);
      if (value === null || isEditableTarget(event.target)) return;
      if (options.isTargetBlocked?.(event.target) === true) return;
      if (isBlockedByModal(options.element?.(), surfaceStack, document)) return;
      if (event.defaultPrevented) {
        if (options.trackDefaultPrevented?.(event.target) !== true) return;
      } else {
        event.preventDefault();
        options.onTrigger(value, event.repeat);
      }
      heldKeys.set(normalizedEventKey(event), value);
      tracker.press(value);
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      const token = normalizedEventKey(event);
      const value = heldKeys.get(token);
      if (value === undefined) return;
      heldKeys.delete(token);
      if (![...heldKeys.values()].includes(value)) tracker.release(value);
    };
    return attachDocumentKeyListeners({ onKeyDown, onKeyUp, clearAll });
  });

  return tracker.active;
}

export type ButtonShortcutOptions = {
  readonly enabled: Accessor<boolean>;
  readonly keys: Accessor<readonly string[] | undefined>;
  readonly repeat?: Accessor<boolean> | undefined;
  readonly element?: Accessor<HTMLElement | undefined> | undefined;
  readonly onTrigger: () => void;
};

export function useButtonShortcut(
  options: ButtonShortcutOptions
): Accessor<boolean> {
  const active = useKeyMapShortcuts<'trigger'>({
    enabled: () => (options.keys()?.length ?? 0) > 0,
    element: options.element,
    resolve: (event) => {
      if (!options.enabled()) return null;
      const shortcuts = options.keys();
      if (shortcuts === undefined || shortcuts.length === 0) return null;
      const allowRepeat = options.repeat?.() === true;
      return shortcuts.some((spec) =>
        matchesExactShortcut(spec, event, allowRepeat)
      )
        ? 'trigger'
        : null;
    },
    onTrigger: () => options.onTrigger(),
  });
  return () => active().size > 0;
}

type RevealModifier = 'Alt' | 'Meta' | 'Control';

function revealModifierForKey(key: string): RevealModifier | null {
  switch (key) {
    case 'Alt':
    case 'AltGraph':
      return 'Alt';
    case 'Meta':
    case 'OS':
      return 'Meta';
    case 'Control':
      return 'Control';
    default:
      return null;
  }
}

export function useShortcutHintsVisible(): Accessor<boolean> {
  const keyboard = useHoverCapable();
  const [held, setHeld] = createSignal(false);

  createEffect(createMemo(keyboard), (isKeyboard) => {
    if (!isKeyboard || typeof document === 'undefined') {
      setHeld(false);
      return undefined;
    }
    const modifiers = new Set<RevealModifier>();
    const publish = (): void => {
      setHeld(modifiers.size > 0);
    };
    const clearAll = (): void => {
      if (modifiers.size === 0) return;
      modifiers.clear();
      publish();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isEditableTarget(event.target)) return;
      if (event.altKey) modifiers.add('Alt');
      if (event.metaKey) modifiers.add('Meta');
      if (event.ctrlKey) modifiers.add('Control');
      const mod = revealModifierForKey(event.key);
      if (mod !== null) modifiers.add(mod);
      publish();
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      const mod = revealModifierForKey(event.key);
      if (mod === null) return;
      modifiers.delete(mod);
      publish();
    };
    return attachDocumentKeyListeners({ onKeyDown, onKeyUp, clearAll });
  });

  return () => keyboard() && held();
}
