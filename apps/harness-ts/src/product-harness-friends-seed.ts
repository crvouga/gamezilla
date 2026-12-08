import { createAppBearerTokenStore } from '@libs/app-root-shared-ts/auth-client-storage';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { refreshAuth } from '@libs/auth-shared-ts/refresh-auth-fetch';
import { SessionCapabilityStore } from '@libs/auth-shared-ts/session-capability';
import type { Harness } from '@libs/harness-ts/create-harness';
import { harnessIdpEmail } from '@libs/harness-ts/idp';
import { HARNESS_SERVER_URL } from '@libs/sub-shared-ts/harness-constants';
import { buildOauthLaunchUrl } from '@pkgs/auth-inhouse-client-ts/auth-client-http';
import { createNamespacedAuthClientStorage } from '@pkgs/auth-inhouse-client-ts/bearer-token-storage-web';
import { createInProcessOpenAuthSession } from '@pkgs/auth-inhouse-client-ts/in-process-open-auth-session';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import {
  type MutationBatchRequest,
  SYNC_PROTOCOL_HEADER,
  SYNC_PROTOCOL_VERSION,
} from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';
import {
  type Breathe,
  breathingFetch,
} from './product-harness-breathing-fetch';

export const SEEDED_FRIENDS = ['alice', 'bob'] as const;

const CALLBACK_URL = `${HARNESS_SERVER_URL}/sso-callback`;

const sessionAnswerSchema = z.object({
  token: z.string(),
  expiresAt: z.unknown().optional(),
  user: z.object({ id: z.string() }),
});

const mutationAnswerSchema = z.object({
  verdicts: z
    .array(
      z.object({
        status: z.string().optional(),
        code: z.string().optional(),
        message: z.string().optional(),
      })
    )
    .optional(),
});

type SignedIn = {
  readonly id: string;
  readonly accountId: string;
  mutate(name: string, args: unknown): Promise<void>;
};

async function answered(what: string, response: Response): Promise<unknown> {
  const text = await response.text();
  if (!response.ok)
    throw new Error(
      `${what}: HTTP ${String(response.status)} ${text.slice(0, 200)}`
    );
  return JSON.parse(text) as unknown;
}

async function providerSession(
  harness: Harness,
  id: string,
  server: HttpFetch
): Promise<{
  readonly token: string;
  readonly expiresAt: string | null;
  readonly externalUserId: string;
}> {
  const open = createInProcessOpenAuthSession({
    fetch: harness.browser(id).fetch,
    account: { email: harnessIdpEmail(id) },
  });
  const result = await open(
    buildOauthLaunchUrl({
      baseURL: HARNESS_SERVER_URL,
      provider: 'google',
      callbackUrl: CALLBACK_URL,
    }),
    CALLBACK_URL
  );
  const code =
    result.type === 'success' && typeof result.url === 'string'
      ? new URL(result.url).searchParams.get('code')
      : null;
  if (code === null) throw new Error(`${id}: the provider sign-in did not end`);
  const answer = sessionAnswerSchema.safeParse(
    await answered(
      `${id}: session`,
      await server(`${HARNESS_SERVER_URL}/api/auth/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      })
    )
  );
  if (!answer.success) throw new Error(`${id}: the server answered no session`);
  const session = answer.data;
  return {
    token: session.token,
    expiresAt: typeof session.expiresAt === 'string' ? session.expiresAt : null,
    externalUserId: session.user.id,
  };
}

function mutator(args: {
  readonly harness: Harness;
  readonly id: string;
  readonly server: HttpFetch;
  readonly token: string;
  readonly deviceId: string;
}): SignedIn['mutate'] {
  let seq = 0;
  return async (name, mutationArgs) => {
    seq += 1;
    const batch: MutationBatchRequest = {
      mutations: [
        {
          id: args.harness.server.createId(),
          name,
          args: JSON.stringify(mutationArgs),
          clientId: `seed:${args.id}`,
          seq,
          createdAt: new Date(args.harness.clock.now()).toISOString(),
          originTraceparent: null,
        },
      ],
    };
    const answer = mutationAnswerSchema.safeParse(
      await answered(
        `${args.id}: ${name}`,
        await args.server(`${HARNESS_SERVER_URL}/api/mutations`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [SYNC_PROTOCOL_HEADER]: String(SYNC_PROTOCOL_VERSION),
            authorization: `Bearer ${args.token}`,
            'x-anon-id': args.deviceId,
          },
          body: JSON.stringify(batch),
        })
      )
    );
    const verdict = answer.success ? answer.data.verdicts?.[0] : undefined;
    if (verdict?.status !== 'applied')
      throw new Error(
        `${args.id}: ${name} was not applied (${verdict?.code ?? 'no verdict'} ${verdict?.message ?? ''})`
      );
  };
}

async function signIn(
  harness: Harness,
  id: string,
  breathe: Breathe
): Promise<SignedIn> {
  const env = await harness.client(id);
  const server = breathingFetch(harness.loadBalancer.fetchFrom(id), breathe);
  const session = await providerSession(harness, id, server);
  const deviceId = harness.server.createId();
  const { accountId } = await refreshAuth({
    apiUrl: HARNESS_SERVER_URL,
    bearerToken: session.token,
    deviceId,
    fetchFn: server,
    deviceSnapshot: {},
  });
  await env.secureStorage.write(DEVICE_ID_KEY, deviceId);
  await env.secureStorage.write(LAST_LOCAL_ACCOUNT_ID_KEY, accountId);
  await new SessionCapabilityStore(env.secureStorage).write(session);
  await createAppBearerTokenStore(
    createNamespacedAuthClientStorage(harness.clientNamespace(id))
  ).write(session.token);
  const mutate = mutator({
    harness,
    id,
    server,
    token: session.token,
    deviceId,
  });
  await mutate('ensureProfile', { username: id });
  return { id, accountId, mutate };
}

export async function seedFriends(
  harness: Harness,
  breathe: Breathe
): Promise<readonly string[]> {
  const [alice, bob] = [
    await signIn(harness, SEEDED_FRIENDS[0], breathe),
    await signIn(harness, SEEDED_FRIENDS[1], breathe),
  ];
  const requestId = harness.server.createId();
  await alice.mutate('sendFriendRequest', {
    requestId,
    toUserId: bob.accountId,
  });
  await bob.mutate('acceptFriendRequest', { requestId });
  return SEEDED_FRIENDS;
}
