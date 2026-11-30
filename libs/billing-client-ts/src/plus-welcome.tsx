/** @jsxImportSource @solidjs/web */
/**
 * Whether this account has already been welcomed to Plus. The welcome shows
 * once, the first time a live membership appears, and dismissing it is kept
 * on the device for that account.
 */

import { useMyAccountId } from '@libs/auth-client-ts/use-current-user';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { jsonKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createMemo,
  untrack,
  useContext,
} from 'solid-js';

type Welcomed = { readonly accountId: string };

const NONE: Welcomed = { accountId: '' };

const WELCOMED_CODEC = jsonKvCodec<Welcomed>(
  asKeyword('billing.plus-welcome/value'),
  (value): value is Welcomed =>
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Welcomed).accountId === 'string'
);

export type PlusWelcome = {
  /** This account has already dismissed the welcome. */
  readonly welcomed: Accessor<boolean>;
  readonly dismiss: () => void;
};

function createPlusWelcome(): PlusWelcome {
  const accountId = useMyAccountId();
  const [stored, setStored] = createKvState<Welcomed>({
    key: asKeyword('billing.plus-welcome/seen'),
    default: NONE,
    codec: WELCOMED_CODEC,
  });
  const welcomed = createMemo(() => {
    const id = accountId();
    return id !== null && stored().accountId === id;
  });
  return {
    welcomed,
    dismiss: () => {
      const id = untrack(accountId);
      if (id) setStored({ accountId: id });
    },
  };
}

const PlusWelcomeContext = createContext<PlusWelcome | null>(null);

export function PlusWelcomeProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <PlusWelcomeContext value={createPlusWelcome()}>
      {props.children}
    </PlusWelcomeContext>
  );
}

export function usePlusWelcome(): PlusWelcome {
  return useContext(PlusWelcomeContext) ?? createPlusWelcome();
}
