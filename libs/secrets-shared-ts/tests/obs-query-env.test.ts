import { describe, expect, test } from 'bun:test';
import {
  fillUnsetEnv,
  OBS_QUERY_KEYS,
  productionQueryRequested,
  takeEnvFlag,
} from '@libs/secrets-shared-ts/obs-query-env';

describe('production query credentials', () => {
  test('a production trace source or platform query asks for query credentials', () => {
    expect(productionQueryRequested(['person', '--source', 'prod'])).toBe(true);
    expect(productionQueryRequested(['platform', '--service', 'example'])).toBe(
      true
    );
    expect(productionQueryRequested(['last', '--source=prod'])).toBe(true);
    expect(productionQueryRequested(['last'])).toBe(false);
    expect(
      productionQueryRequested(['last', '--source', '.observability'])
    ).toBe(false);
  });

  test('fills a missing query key and leaves an owner url alone', () => {
    const env: Record<string, string | undefined> = {
      DATABASE_URL: 'postgresql://owner:secret@db/neondb',
    };
    fillUnsetEnv(
      env,
      new Map([
        ['OBS_READONLY_DATABASE_URL', 'postgresql://obs_read:secret@db/neondb'],
        ['DATABASE_URL', 'postgresql://owner:other@db/neondb'],
      ]),
      OBS_QUERY_KEYS
    );
    expect(env['OBS_READONLY_DATABASE_URL']).toContain('obs_read');
    expect(env['DATABASE_URL']).toContain('owner:secret');
  });

  test('leaves a key already set alone', () => {
    const env: Record<string, string | undefined> = {
      OBS_READONLY_DATABASE_URL: 'postgresql://obs_read:mine@db/neondb',
    };
    fillUnsetEnv(
      env,
      new Map([
        ['OBS_READONLY_DATABASE_URL', 'postgresql://obs_read:other@db/neondb'],
      ]),
      OBS_QUERY_KEYS
    );
    expect(env['OBS_READONLY_DATABASE_URL']).toContain('obs_read:mine');
  });
});

describe('the environment a query reads', () => {
  test('--env names it and is taken out of what the CLI sees', () => {
    expect(
      takeEnvFlag([
        'errors',
        '--since',
        '1d',
        '--source',
        'prod',
        '--env',
        'dev',
      ])
    ).toEqual({
      env: 'dev',
      argv: ['errors', '--since', '1d', '--source', 'prod'],
    });
    expect(takeEnvFlag(['errors', '--env=prd', '--json'])).toEqual({
      env: 'prd',
      argv: ['errors', '--json'],
    });
  });

  test('without --env the arguments pass through and production is read', () => {
    expect(takeEnvFlag(['last', '--source', 'prod'])).toEqual({
      env: undefined,
      argv: ['last', '--source', 'prod'],
    });
    expect(takeEnvFlag(['last', '--env', '--json'])).toEqual({
      env: undefined,
      argv: ['last', '--json'],
    });
  });
});
