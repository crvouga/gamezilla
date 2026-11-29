import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  POPULATION_BUILD_COMMAND,
  POPULATION_BUN_VERSION,
  POPULATION_NODE_VERSION,
  POPULATION_START_ARGS,
  POPULATION_START_COMMAND,
  populationArchiveArgs,
  populationDockerfile,
  populationReleaseArgs,
  railwayCliEnvironment,
} from '@libs/infra-server-ts/population-release';

const VERSION = 'a'.repeat(40);
const DEPLOYMENT = {
  projectId: '11111111-1111-1111-1111-111111111111',
  environmentId: '22222222-2222-2222-2222-222222222222',
  serviceId: '33333333-3333-3333-3333-333333333333',
};

// regression: railway-worker-builds-from-dockerfile
test('the worker release carries a Dockerfile that builds and starts with Bun', () => {
  const dockerfile = populationDockerfile();
  expect(dockerfile).toContain(`RUN ${POPULATION_BUILD_COMMAND}`);
  expect(dockerfile).toContain(POPULATION_START_COMMAND);
  expect(dockerfile).toContain(`FROM oven/bun:${POPULATION_BUN_VERSION}`);
  expect(dockerfile).toContain(`node:${POPULATION_NODE_VERSION}`);
});

// regression: synthetic-population-worker-implicit-tsconfig
test('the worker starts with the root compiler config its tests run with', () => {
  expect(POPULATION_START_ARGS).toContain('--tsconfig-override=tsconfig.json');
  expect(POPULATION_START_COMMAND).toBe(
    'bun --tsconfig-override=tsconfig.json --conditions=browser --conditions=development apps/synthetic-population-worker-ts/src/main.ts'
  );
  // The flag is relative to where the image starts the worker: the root.
  expect(populationDockerfile()).toContain('WORKDIR /app\nCOPY . .');
  expect(existsSync(join(import.meta.dirname, '../../../tsconfig.json'))).toBe(
    true
  );
});

test('the image uses the Bun and Node versions the repository pins', () => {
  const mise = readFileSync(
    join(import.meta.dirname, '../../../mise.toml'),
    'utf8'
  );
  expect(mise).toContain(`bun = "${POPULATION_BUN_VERSION}"`);
  expect(mise).toContain(`node = "${POPULATION_NODE_VERSION}"`);
});

// regression: railway-worker-upload-too-large
test('the release archive leaves out visual-test baselines', () => {
  const args = populationArchiveArgs(VERSION, '/tmp/stage.tar');
  expect(args.slice(0, 5)).toEqual([
    'git',
    'archive',
    '--format=tar',
    '--output=/tmp/stage.tar',
    VERSION,
  ]);
  expect(args.slice(5)).toEqual(['--', '.', ':(exclude,glob)**/baselines/**']);
});

test('the release sets the commit version before uploading the archive', () => {
  const args = populationReleaseArgs(
    ['railway'],
    VERSION,
    DEPLOYMENT,
    '/tmp/stage'
  );
  expect(args.versionArgs).toEqual([
    'railway',
    'variable',
    'set',
    `DEPLOYMENT_VERSION=${VERSION}`,
    '--project',
    DEPLOYMENT.projectId,
    '--environment',
    DEPLOYMENT.environmentId,
    '--service',
    DEPLOYMENT.serviceId,
    '--skip-deploys',
  ]);
  expect(args.versionArgs).not.toContain('--ci');
  expect(args.upArgs).toContain('--ci');
  expect(args.upArgs).toContain('/tmp/stage');
  expect(args.upArgs).toContain(`Synthetic Population Worker ${VERSION}`);
  expect(args.upArgs.join(' ')).not.toContain('docker');
});

// regression: railway-workspace-token-read-as-project-token
test('the Railway CLI gets the workspace token under the name it reads', () => {
  const env = railwayCliEnvironment({
    RAILWAY_TOKEN: 'workspace',
    RAILWAY_API_TOKEN: 'older',
    PATH: '/bin',
    UNSET: undefined,
  });
  expect(env['RAILWAY_API_TOKEN']).toBe('workspace');
  expect(env['RAILWAY_TOKEN']).toBeUndefined();
  expect(env['PATH']).toBe('/bin');
  expect('UNSET' in env).toBe(false);
});
