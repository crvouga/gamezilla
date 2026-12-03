import type { ComposedSubClients } from '@libs/sub-client-ts/compose-client';
import type { ComposedSubs } from '@libs/sub-shared-ts/compose';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';

export type LoadComposedSubs = () => Promise<ComposedSubs>;

export type AppComposition = {
  readonly clients: ComposedSubClients;
  readonly loadApp: LoadComposedSubs;
};

const AppCompositionContext = defineContext<AppComposition>('AppComposition');

export const AppCompositionProvider = AppCompositionContext.Provider;

export function useAppSubs(): ComposedSubClients {
  return AppCompositionContext.use().clients;
}

export function useAppData(): LoadComposedSubs {
  return AppCompositionContext.use().loadApp;
}
