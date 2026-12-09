import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import type { LlmProvider } from '@pkgs/llm-root-shared-ts/llm-provider';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import { type ParentProps, untrack } from 'solid-js';

const LlmContext = defineContext<LlmProvider>('Llm');

function createLazyLlmProvider(options: {
  readonly apiUrl: string;
  readonly kv: Kv;
  readonly http: HttpClient;
}): LlmProvider {
  let pending: Promise<LlmProvider> | null = null;
  const load = (): Promise<LlmProvider> => {
    pending ??= Promise.all([
      import('@pkgs/llm-root-shared-ts/http-llm-provider'),
      import('@pkgs/llm-root-shared-ts/llm-cache'),
    ]).then(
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
