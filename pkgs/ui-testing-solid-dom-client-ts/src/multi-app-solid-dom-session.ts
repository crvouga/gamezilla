import type { JSX } from '@solidjs/web';
import type { LayoutProvider } from './dom-layout';
import type { SolidMount } from './mount-solid-app';
import { mountSolidRoot } from './mount-solid-app';
import type { SolidDomRenderedApp } from './renderer-solid-dom';
import { createDomUser, createSolidDomRenderedApp } from './renderer-solid-dom';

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
    if (mount === undefined) return;
    mount.container.style.width = `${size.width}px`;
    mount.container.style.height = `${size.height}px`;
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
      this.options.onActorBlur?.(this.active);
      this.detachActive();
    }
    this.options.onActorFocus?.(actorId);
    this.attach(actorId, record);
  }

  remount(actorId: string, record: ActorRecord): void {
    const onScreen = this.active === actorId;
    this.disposeActor(actorId);
    if (onScreen) this.attach(actorId, record);
  }

  detachActive(): void {
    if (this.active === undefined) return;
    this.mounts.get(this.active)?.container.remove();
    this.active = undefined;
  }

  disposeActor(actorId: string): void {
    this.mounts.get(actorId)?.dispose();
    this.mounts.delete(actorId);
    if (this.active === actorId) this.active = undefined;
  }

  disposeAll(): void {
    for (const actorId of [...this.mounts.keys()]) this.disposeActor(actorId);
  }

  removeHostIfEmpty(): void {
    if (this.actors.size > 0 || this.host === null) return;
    this.host.remove();
    this.host = null;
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
    const parked = this.mounts.get(actorId);
    if (parked === undefined) {
      const mount = mountSolidRoot(
        record.component,
        this.document,
        host,
        actorId
      );
      const viewport = this.viewports.get(actorId);
      if (viewport !== undefined) {
        mount.container.style.width = `${viewport.width}px`;
        mount.container.style.height = `${viewport.height}px`;
      }
      this.mounts.set(actorId, mount);
    } else {
      host.appendChild(parked.container);
    }
    this.active = actorId;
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
