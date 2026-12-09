import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import type { LlmProvider } from '@pkgs/llm-root-shared-ts/llm-provider';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import { type ParentProps, untrack } from 'solid-js';

const LlmContext = defineContext<LlmProvider>('Llm');

const HTTP_LLM_PROVIDER = deferredModule(
  () => import('@pkgs/llm-root-shared-ts/http-llm-provider')
);
const LLM_CACHE = deferredModule(
  () => import('@pkgs/llm-root-shared-ts/llm-cache')
);

function createLazyLlmProvider(options: {
  readonly apiUrl: string;
  readonly kv: Kv;
  readonly http: HttpClient;
}): LlmProvider {
  let pending: Promise<LlmProvider> | null = null;
  const load = (): Promise<LlmProvider> => {
    pending ??= Promise.all([HTTP_LLM_PROVIDER.load(), LLM_CACHE.load()]).then(
      ([{ HttpLlmProvider }, { LlmProviderWithKvCache }]) =>
        new LlmProviderWithKvCache(
          new HttpLlmProvider({ apiUrl: options.apiUrl, http: options.http }),
          options.kv
        ),
      (error: unknown) => {
        pending = null;
        throw error;
      }
    );
    return pending;
  };
  return {
    id: 'http',
    structured: (input) =>
      load().then((provider) => provider.structured(input)),
  };
}

export type LlmContextProviderProps = ParentProps<{
  readonly apiUrl: string;
  readonly kv: Kv;
  readonly http: HttpClient;
}>;

/**
 * Provides a {@link LlmProvider} backed by the API + local {@link Kv} cache.
 * Inputs are composition-root services; the provider is built once per mount.
 */
export function LlmContextProvider(
  props: LlmContextProviderProps
): JSX.Element {
  const value = untrack(() =>
    createLazyLlmProvider({
      apiUrl: props.apiUrl,
      kv: props.kv,
      http: props.http,
    })
  );
  return (
    <LlmContext.Provider value={value}>{props.children}</LlmContext.Provider>
  );
}

export function useLlmContext(): LlmProvider {
  return LlmContext.use();
}
