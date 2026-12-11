import { describe, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  apiWorkerVars,
  envHostnames,
  envOrigins,
  isProductionEnv,
  oauthCallbackOrigin,
  sharedIdentities,
} from '@libs/infra-shared-ts/env-file';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import { GLOBAL } from '@libs/infra-shared-ts/global';
import { envResourceNames } from '@libs/infra-shared-ts/naming';
import { technicalName } from '@libs/product-identity-shared-ts/technical-names';

const ENVS_DIR = join(import.meta.dirname, '../../infra-shared-ts/tofu/envs');

describe('environment files', () => {
  test('every file in tofu/envs is registered and named after its env', () => {
    const files = readdirSync(ENVS_DIR)
      .filter((f) => f.endsWith('.tfvars.json'))
      .map((f) => f.replace('.tfvars.json', ''))
      .sort();
    expect(Object.keys(ENV_FILES).sort()).toEqual(files);
    for (const [name, env] of Object.entries(ENV_FILES)) {
      expect(env.env).toBe(name);
    }
  });

  test("the OAuth callback host is production's own, on its product Worker", () => {
    for (const env of Object.values(ENV_FILES)) {
      const auth = env.hosts.auth;
      if (auth === undefined) {
        expect(oauthCallbackOrigin(env)).toBe(envOrigins(env).api);
        continue;
      }
      expect(env.protection).toBe('production');
      expect(auth.endsWith(`.${env.cloudflare.zone_name}`)).toBe(true);
      expect(oauthCallbackOrigin(env)).toBe(`https://${auth}`);
      expect(apiWorkerVars(env)['OAUTH_CALLBACK_ORIGIN']).toBe(
        `https://${auth}`
      );
    }
  });

  test('a standard environment adopts nothing, so it can be torn down and rebuilt', () => {
    for (const env of Object.values(ENV_FILES)) {
      if (env.protection !== 'standard') continue;
      expect({ env: env.env, imports: env.imports }).toEqual({
        env: env.env,
        imports: undefined,
      });
    }
  });

  test('no two environments share a stateful identity or hostname', () => {
    expect(sharedIdentities(Object.values(ENV_FILES))).toEqual([]);
  });
});

describe('environment files: physical names', () => {
  test('no two environments share a physical resource name', () => {
    const seen = new Map<string, string>();
    for (const env of Object.values(ENV_FILES)) {
      for (const name of Object.values(envResourceNames(env))) {
        expect(seen.get(name) ?? env.env).toBe(env.env);
        seen.set(name, env.env);
      }
    }
  });

  test('every hostname sits one level under the zone (Universal SSL coverage)', () => {
    for (const env of Object.values(ENV_FILES)) {
      for (const host of envHostnames(env)) {
        const zone = env.cloudflare.zone_name;
        const label = host === zone ? '' : host.slice(0, -(zone.length + 1));
        expect({
          host,
          ok:
            host === zone ||
            (host.endsWith(`.${zone}`) && !label.includes('.')),
        }).toEqual({ host, ok: true });
      }
    }
  });

  test('prd preserves its data resources and adopts the existing room storage', () => {
    const prd = ENV_FILES['prd'];
    expect(prd).toBeDefined();
    if (prd === undefined) return;
    const names = envResourceNames(prd);
    expect(names.worker).toBe(technicalName(['production']));
    expect(prd.worker.transfer_rooms_from).toBe(technicalName(['prod']));
    expect(names.bucket).toBe(technicalName(['production']));
    expect(names.database).toBe(technicalName(['production']));
  });

  test('every production resource name ends in the environment suffix', () => {
    const pinned = new Set(['traces_management_policy']);
    for (const env of Object.values(ENV_FILES).filter(isProductionEnv)) {
      for (const [kind, name] of Object.entries(envResourceNames(env))) {
        if (pinned.has(kind)) continue;
        expect({ kind, name }).toEqual({
          kind,
          name: name.endsWith(`-${env.suffix}`) ? name : `…-${env.suffix}`,
        });
      }
    }
  });

  // regression: grafana-stack-in-foreign-org
  test('the shared Grafana stack is the one the token org owns, adopted not created', () => {
    expect(GLOBAL.grafana.stack_slug).toBe('shortawning2091');
    expect(GLOBAL.global_imports?.grafana_stack).toBe('shortawning2091');
  });
});
