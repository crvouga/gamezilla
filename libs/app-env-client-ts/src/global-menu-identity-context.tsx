import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal } from 'solid-js';

export type GlobalMenuIdentity = {
  readonly usernameLabel: string | null;
  readonly email: string | null;
  readonly avatar: ((size: AvatarSizeName) => JSX.Element) | null;
};

export const BOOT_GLOBAL_MENU_IDENTITY: GlobalMenuIdentity = {
  usernameLabel: null,
  email: null,
  avatar: null,
};

const GlobalMenuIdentityContext =
  defineContext<Accessor<GlobalMenuIdentity>>('GlobalMenuIdentity');

type GlobalMenuIdentityPublisher = (identity: GlobalMenuIdentity) => void;

const GlobalMenuIdentityPublisherContext =
  defineContext<GlobalMenuIdentityPublisher>('GlobalMenuIdentityPublisher');

export const useGlobalMenuIdentity = GlobalMenuIdentityContext.use;

export function useGlobalMenuIdentityPublisher(): GlobalMenuIdentityPublisher {
  return GlobalMenuIdentityPublisherContext.use();
}

/** Boot stub: holds the signal the live identity bridge publishes into. */
export function GlobalMenuIdentityRoot(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const [identity, setIdentity] = createSignal<GlobalMenuIdentity>(
    BOOT_GLOBAL_MENU_IDENTITY
  );
  return (
    <GlobalMenuIdentityContext.Provider value={identity}>
      <GlobalMenuIdentityPublisherContext.Provider value={setIdentity}>
        {props.children}
      </GlobalMenuIdentityPublisherContext.Provider>
    </GlobalMenuIdentityContext.Provider>
  );
}
