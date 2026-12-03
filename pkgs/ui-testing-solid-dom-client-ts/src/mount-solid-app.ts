import type { RenderedApp } from '@pkgs/ui-testing-root-shared-ts/render-adapter';
import { MULTI_APP_ACTOR_FRAME } from '@pkgs/ui-testing-solid-dom-shared-ts/snapshot-frame';
import { type JSX, render } from '@solidjs/web';
import type { LayoutProvider } from './dom-layout';
import { ACTOR_ATTR } from './dom-query';
import type { UserEvent } from './renderer-solid-dom';
import { createSolidDomRenderedApp } from './renderer-solid-dom';

export type MountSolidAppOptions = {
  readonly document: Document;
  readonly parent?: HTMLElement | undefined;
  readonly actorId?: string | undefined;
  readonly layoutProvider?: LayoutProvider | undefined;
  readonly user?: UserEvent | undefined;
  readonly activate?: (() => void | Promise<void>) | undefined;
  readonly onUnmount?: (() => void) | undefined;
};

export function createActorContainer(
  document: Document,
  actorId: string
): HTMLElement {
  const container = document.createElement('div');
  container.setAttribute(ACTOR_ATTR, actorId);
  container.setAttribute('data-component', 'SolidDomActor');
  container.style.width = `${MULTI_APP_ACTOR_FRAME.width}px`;
  container.style.height = `${MULTI_APP_ACTOR_FRAME.height}px`;
  container.style.position = 'relative';
  container.style.overflow = 'hidden';
  container.style.display = 'flex';
  container.style.flexDirection = 'column';
  return container;
}

export type SolidMount = {
  readonly container: HTMLElement;
  readonly dispose: () => void;
};

export function mountSolidRoot(
  component: () => JSX.Element,
  document: Document,
  parent: HTMLElement,
  actorId: string
): SolidMount {
  const container = createActorContainer(document, actorId);
  parent.appendChild(container);
  const disposeRoot = render(component, container);
  return {
    container,
    dispose: () => {
      disposeRoot();
      container.remove();
    },
  };
}

export function mountSolidApp(
  component: () => JSX.Element,
  options: MountSolidAppOptions
): RenderedApp {
  const parent = options.parent ?? options.document.body;
  let mount: SolidMount | null = mountSolidRoot(
    component,
    options.document,
    parent,
    options.actorId ?? 'app'
  );
  return createSolidDomRenderedApp({
    document: options.document,
    container: () => mount?.container ?? null,
    activate: options.activate,
    layoutProvider: options.layoutProvider,
    user: options.user,
    unmount: () => {
      mount?.dispose();
      mount = null;
      options.onUnmount?.();
    },
  });
}
