import {
  useClientEnv,
  useSyncEnginePool,
} from '@libs/app-env-client-ts/client-env-context';
import { AuthBridge } from '@libs/auth-client-ts/auth-bridge';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import type { JSX } from '@solidjs/web';
import { LocalIdentityProvider } from './identity-context';

export function AppAuthProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const env = useClientEnv();
  const pool = useSyncEnginePool();
  const countUnshared = async (accountId: string): Promise<number | null> => {
    const engine = pool.peekReady(
      env.resolveDatabaseName({ userId: accountId })
    );
    return engine === null ? null : engine.pendingMutationCount();
  };
  return (
    <AuthClientProvider port={env.createAuthClient(env.server)}>
      <AuthBridge countUnshared={countUnshared}>
        <LocalIdentityProvider>{props.children}</LocalIdentityProvider>
      </AuthBridge>
    </AuthClientProvider>
  );
}
