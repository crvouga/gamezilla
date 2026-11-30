import { syntheticPopulationSignInMail } from '@libs/synthetic-population-server-ts/sign-in-inbox';
import { inhouseAuthProviderWith } from '@pkgs/auth-inhouse-server-ts/inhouse-auth-provider';
import type { AuthProviderModule } from '@pkgs/auth-root-shared-ts/auth-provider-module';

export const APP_AUTH_PROVIDER: AuthProviderModule = inhouseAuthProviderWith({
  emailLinks: (env) =>
    syntheticPopulationSignInMail({
      getDb: env.getSql,
      ports: { clock: env.clock, createId: env.createId },
    }),
});
