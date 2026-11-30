import type { SignInMethodId } from '@pkgs/auth-root-shared-ts/sign-in-method';

export class AuthLinkRequiredError extends Error {
  readonly token: string;
  readonly email: string;
  readonly providers: readonly SignInMethodId[];
  readonly provider: SignInMethodId;

  constructor(args: {
    readonly token: string;
    readonly email: string;
    readonly providers: readonly SignInMethodId[];
    readonly provider: SignInMethodId;
  }) {
    super('auth: link_required');
    this.name = 'AuthLinkRequiredError';
    this.token = args.token;
    this.email = args.email;
    this.providers = args.providers;
    this.provider = args.provider;
  }
}
