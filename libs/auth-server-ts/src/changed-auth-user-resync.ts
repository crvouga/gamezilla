import { AccountDeviceMembership } from '@libs/auth-shared-ts/account-device-membership';
import { ExternalAccountRepository } from '@libs/auth-shared-ts/external-account-repository';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { LinkedIdentityMirror } from './linked-identity-mirror';

export class ChangedAuthUserResync {
  constructor(
    private readonly tx: SqlTx,
    private readonly authServer: AuthServerPort,
    private readonly time: {
      readonly now: () => number;
      readonly createId: CreateId;
    }
  ) {}

  async resync(externalUserId: string): Promise<string | null> {
    const accountId = await new ExternalAccountRepository(
      this.tx
    ).findUserIdByProviderExternalId(this.authServer.provider, externalUserId);
    if (accountId === null) return null;
    const user = await this.authServer.getUser(externalUserId, this.tx);
    if (user === null) return null;
    await new LinkedIdentityMirror(this.tx, this.time).mirror(
      accountId,
      user.identities
    );
    if (user.identities.length === 0) {
      await new AccountDeviceMembership(this.tx, this.time).endAll(accountId);
    }
    return accountId;
  }
}
