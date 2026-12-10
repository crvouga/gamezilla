import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { assertUuid } from '@pkgs/uuid-shared-ts/uuid';

import { AnonUserService } from './anon-user-service';
import { ExternalAccountRepository } from './external-account-repository';
import { accountProvisionedEvent } from './telemetry';

export class AccountProvisioningService {
  constructor(
    private readonly tx: SqlTx,
    private readonly time: {
      readonly clock: Clock;
      readonly createId: CreateId;
    },
    private readonly authServer: AuthServerPort
  ) {}

  async ensureInternalAccountIdForExternalUser(args: {
    readonly synthetic?: boolean;
    externalUserId: string;
    upgradeUserId?: string | null;
    now?: () => number;
    createId?: CreateId;
  }): Promise<string> {
    const { externalUserId, upgradeUserId } = args;
    const now = args.now ?? this.time.clock.now;
    const createId = args.createId ?? this.time.createId;
    const provider = this.authServer.provider;

    const externalAccounts = new ExternalAccountRepository(this.tx);
    const anonUsers = new AnonUserService(this.tx, this.time);

    const existingUserId =
      await externalAccounts.findUserIdByPrimaryAuthExternalId(
        provider,
        externalUserId
      );
    if (existingUserId !== null) {
      assertUuid(existingUserId, 'userId must be UUID');
      return existingUserId;
    }

    const candidateUserId = await this.resolveCandidateUserId(
      anonUsers,
      upgradeUserId,
      createId
    );
    const nowIso = new Date(now()).toISOString();
    await this.materializeCandidateUser({
      anonUsers,
      externalAccounts,
      candidateUserId,
      upgradeUserId,
      now,
      createId,
      nowIso,
    });

    const ownerId = await externalAccounts.insertExternalAccountOrGet({
      userId: candidateUserId,
      provider,
      externalId: externalUserId,
      metadata: {},
      now,
      createId,
    });
    assertUuid(ownerId, 'userId must be UUID');

    if (ownerId === candidateUserId) {
      if (args.synthetic === true)
        await anonUsers.markUserSynthetic(ownerId, now);
      await this.recordProvisioned({
        ownerId,
        nowIso,
        now,
        createId,
        synthetic: args.synthetic,
      });
    }
    return ownerId;
  }

  private async materializeCandidateUser(args: {
    readonly anonUsers: AnonUserService;
    readonly externalAccounts: ExternalAccountRepository;
    readonly candidateUserId: string;
    readonly upgradeUserId: string | null | undefined;
    readonly now: () => number;
    readonly createId: CreateId;
    readonly nowIso: string;
  }): Promise<void> {
    const { anonUsers, externalAccounts, candidateUserId, now, createId } =
      args;
    if (candidateUserId === args.upgradeUserId && args.upgradeUserId !== null) {
      await anonUsers.clearUserAnonFlag(candidateUserId, now);
      return;
    }
    await externalAccounts.insertUser({
      userId: candidateUserId,
      now,
      createId,
      createdAt: args.nowIso,
      isAnon: false,
    });
  }

  private async recordProvisioned(args: {
    readonly ownerId: string;
    readonly nowIso: string;
    readonly now: () => number;
    readonly createId: CreateId;
    readonly synthetic: boolean | undefined;
  }): Promise<void> {
    const { ownerId, nowIso, now, createId } = args;
    await accountProvisionedEvent.record(
      {
        tx: this.tx,
        env: {
          now: () => new Date(nowIso),
          serverNow: () => new Date(now()),
          createId,
          ...(args.synthetic === undefined
            ? {}
            : { synthetic: args.synthetic }),
        },
      },
      { id: ownerId, attributes: { 'subject.id': ownerId } }
    );
  }

  private async resolveCandidateUserId(
    anonUsers: AnonUserService,
    upgradeUserId: string | null | undefined,
    createId: CreateId
  ): Promise<string> {
    if (typeof upgradeUserId === 'string' && upgradeUserId.length > 0) {
      assertUuid(upgradeUserId, 'upgradeUserId must be UUID');
      const state = await anonUsers.readUserAnonState(upgradeUserId);
      if (state.exists && state.isAnon) {
        return upgradeUserId;
      }
    }
    return createId();
  }
}
