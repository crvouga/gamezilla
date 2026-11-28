import { expect, test } from 'bun:test';
import { clientConfig } from '@libs/app-config-shared-ts/client-config-query';
import { CLIENT_CONFIG_TOPIC_MAP } from '@libs/app-config-shared-ts/topic-map';

test('policy sync and shared change notifications keep current and past admin rosters private', async () => {
  const roles = {
    admin: {
      when: { accountId: ['current-reader', 'another-account'] },
      permissions: ['admin:access'],
    },
  };
  const row = {
    id: 'permission_policy',
    value: JSON.stringify({ roles, history: [{ roles }] }),
    deleted_at: null,
  };
  const ctx = {
    db: { query: async () => [row] },
    env: {
      actorId: 'current-reader',
      accountId: 'current-reader',
      isAnon: false,
      deviceId: 'device',
      now: () => new Date(0),
    },
  };
  const own = JSON.stringify(await clientConfig.run(ctx, {}));
  const guest = JSON.stringify(
    await clientConfig.run({ ...ctx, env: { ...ctx.env, accountId: null } }, {})
  );
  expect(own).toContain('current-reader');
  expect(own).not.toContain('another-account');
  expect(guest).not.toContain('current-reader');
  expect(guest).not.toContain('another-account');
  expect(CLIENT_CONFIG_TOPIC_MAP.client_config.rowImage.publish(row)).toBe(
    false
  );
});
