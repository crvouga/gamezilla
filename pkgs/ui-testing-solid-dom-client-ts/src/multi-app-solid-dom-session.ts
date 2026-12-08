import { MULTI_APP_ACTOR_FRAME } from '@pkgs/ui-testing-solid-dom-shared-ts/snapshot-frame';
import type { JSX } from '@solidjs/web';
import type { LayoutProvider } from './dom-layout';
import type { SolidMount } from './mount-solid-app';
import { mountSolidRoot } from './mount-solid-app';
import type { SolidDomRenderedApp } from './renderer-solid-dom';
import { createDomUser, createSolidDomRenderedApp } from './renderer-solid-dom';

type HappyDomController = {
  setViewport(options: {
    readonly width: number;
    readonly height: number;
  }): void;
};

function happyDomOf(view: Window | null): HappyDomController | null {
  if (view === null || !('happyDOM' in view)) return null;
  const controller: unknown = Reflect.get(view, 'happyDOM');
  if (typeof controller !== 'object' || controller === null) return null;
  if (typeof Reflect.get(controller, 'setViewport') !== 'function') return null;
  return {
    setViewport: (options) => {
      const fn: unknown = Reflect.get(controller, 'setViewport');
      if (typeof fn === 'function') fn.call(controller, options);
    },
  };
}

function syncWindowViewport(
  document: Document,
  size: { readonly width: number; readonly height: number }
): void {
  const view = document.defaultView;
  if (view === null) return;
  if (view.innerWidth === size.width && view.innerHeight === size.height)
    return;
  happyDomOf(view)?.setViewport(size);
}

export const MULTI_APP_HOST_COMPONENT = 'MultiAppHost';

export type MultiAppSolidDomSessionOptions = {
  readonly document?: Document | undefined;
  readonly onActorFocus?: ((actorId: string) => void) | undefined;
  readonly onActorBlur?: ((actorId: string) => void) | undefined;
  readonly layoutProvider?: LayoutProvider | undefined;
};

export type FocusedRenderedApp = SolidDomRenderedApp;

export type MultiAppSolidDomSession = {
  mountActor(actorId: string, component: () => JSX.Element): FocusedRenderedApp;
  unmountActor(actorId: string): void;
  setActorViewport(
    actorId: string,
    size: { readonly width: number; readonly height: number }
  ): void;
  clearFocus(): void;
  activeActorId(): string | undefined;
  dispose(): void;
};

type ActorRecord = {
  component: () => JSX.Element;
  readonly facade: FocusedRenderedApp;
};

class SessionCore {
  readonly actors = new Map<string, ActorRecord>();
  private readonly mounts = new Map<string, SolidMount>();
  private readonly viewports = new Map<
    string,
    { readonly width: number; readonly height: number }
  >();
  private readonly savedFocus = new Map<string, HTMLElement | null>();
  private readonly savedTitles = new Map<string, string>();
  readonly document: Document;
  private host: HTMLElement | null = null;
  private active: string | undefined;

  constructor(readonly options: MultiAppSolidDomSessionOptions) {
    this.document = options.document ?? document;
  }

  setViewport(
    actorId: string,
    size: { readonly width: number; readonly height: number }
  ): void {
    this.viewports.set(actorId, size);
    const mount = this.mounts.get(actorId);
    if (mount !== undefined) {
      mount.container.style.width = `${size.width}px`;
      mount.container.style.height = `${size.height}px`;
    }
    if (this.active === actorId) {
      syncWindowViewport(this.document, size);
    }
  }

  activeId(): string | undefined {
    return this.active;
  }

  containerOf(actorId: string): HTMLElement | null {
    return this.active === actorId
      ? (this.mounts.get(actorId)?.container ?? null)
      : null;
  }

  requireActor(actorId: string): ActorRecord {
    const record = this.actors.get(actorId);
    if (record === undefined) {
      throw new Error(`MultiAppSolidDomSession: unknown actor '${actorId}'`);
    }
    return record;
  }

  focus(actorId: string): void {
    const record = this.requireActor(actorId);
    if (this.active === actorId) return;
    if (this.active !== undefined) {
      this.detachActive();
    }
    this.attach(actorId, record);
    this.options.onActorFocus?.(actorId);
  }

  remount(actorId: string, record: ActorRecord): void {
    const onScreen = this.active === actorId;
    this.disposeActor(actorId);
    if (onScreen) {
      this.attach(actorId, record);
      this.options.onActorFocus?.(actorId);
    }
  }

  detachActive(): void {
    const previous = this.active;
    if (previous === undefined) return;
    const container = this.mounts.get(previous)?.container;
    this.saveActorDocumentState(previous, container);
    this.options.onActorBlur?.(previous);
    container?.remove();
    this.active = undefined;
  }

  disposeActor(actorId: string): void {
    const wasActive = this.active === actorId;
    if (wasActive) {
      this.options.onActorBlur?.(actorId);
      this.active = undefined;
    }
    this.mounts.get(actorId)?.dispose();
    this.mounts.delete(actorId);
    this.savedFocus.delete(actorId);
    this.savedTitles.delete(actorId);
  }

  disposeAll(): void {
    for (const actorId of [...this.mounts.keys()]) this.disposeActor(actorId);
  }

  removeHostIfEmpty(): void {
    if (this.actors.size > 0 || this.host === null) return;
    this.host.remove();
    this.host = null;
  }

  private saveActorDocumentState(
    actorId: string,
    container: HTMLElement | undefined
  ): void {
    this.savedTitles.set(actorId, this.document.title);
    const active = this.document.activeElement;
    if (active instanceof HTMLElement && container?.contains(active) === true) {
      this.savedFocus.set(actorId, active);
      active.blur();
      return;
    }
    this.savedFocus.set(actorId, null);
  }

  private restoreActorDocumentState(
    actorId: string,
    container: HTMLElement
  ): void {
    if (this.savedTitles.has(actorId)) {
      this.document.title = this.savedTitles.get(actorId) ?? '';
    } else if (this.savedTitles.size > 0) {
      this.document.title = '';
    }
    const prior = this.savedFocus.get(actorId);
    if (prior?.isConnected === true && container.contains(prior)) {
      prior.focus({ preventScroll: true });
    }
  }

  private ensureHost(): HTMLElement {
    if (this.host !== null) return this.host;
    const host = this.document.createElement('div');
    host.setAttribute('data-component', MULTI_APP_HOST_COMPONENT);
    this.document.body.appendChild(host);
    this.host = host;
    return host;
  }

  private attach(actorId: string, record: ActorRecord): void {
    const host = this.ensureHost();
    const viewport = this.viewports.get(actorId) ?? MULTI_APP_ACTOR_FRAME;
    syncWindowViewport(this.document, viewport);
    const parked = this.mounts.get(actorId);
    let container: HTMLElement;
    if (parked === undefined) {
      const mount = mountSolidRoot(
        record.component,
        this.document,
        host,
        actorId
      );
      if (this.viewports.has(actorId)) {
        mount.container.style.width = `${viewport.width}px`;
        mount.container.style.height = `${viewport.height}px`;
      }
      this.mounts.set(actorId, mount);
      container = mount.container;
    } else {
      host.appendChild(parked.container);
      container = parked.container;
    }
    this.active = actorId;
    this.restoreActorDocumentState(actorId, container);
  }
}

function createActorFacade(
  core: SessionCore,
  actorId: string,
  unmount: () => void
): FocusedRenderedApp {
  return createSolidDomRenderedApp({
    document: core.document,
    container: () => core.containerOf(actorId),
    activate: () => core.focus(actorId),
    layoutProvider: core.options.layoutProvider,
    user: createDomUser(core.document),
    unmount,
  });
}

export function createMultiAppSolidDomSession(
  options: MultiAppSolidDomSessionOptions = {}
): MultiAppSolidDomSession {
  const core = new SessionCore(options);
  const session: MultiAppSolidDomSession = {
    mountActor(actorId, component) {
      const existing = core.actors.get(actorId);
      if (existing !== undefined) {
        existing.component = component;
        core.remount(actorId, existing);
        core.focus(actorId);
        return existing.facade;
      }
      const record: ActorRecord = {
        component,
        facade: createActorFacade(core, actorId, () =>
          session.unmountActor(actorId)
        ),
      };
      core.actors.set(actorId, record);
      core.focus(actorId);
      return record.facade;
    },
    unmountActor(actorId) {
      if (!core.actors.delete(actorId)) return;
      core.disposeActor(actorId);
      core.removeHostIfEmpty();
    },
    setActorViewport(actorId, size) {
      core.setViewport(actorId, size);
    },
    clearFocus() {
      core.detachActive();
    },
    activeActorId: () => core.activeId(),
    dispose() {
      core.disposeAll();
      core.actors.clear();
      core.removeHostIfEmpty();
    },
  };
  return session;
}
