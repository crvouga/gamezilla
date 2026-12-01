export type BenchCase = {
  readonly id: string;
  readonly responsibility: string;
  readonly cwd: string;
  readonly command: readonly string[];
  readonly coldPaths?: readonly string[];
  readonly warmup?: boolean;
};

const TC = [
  'node_modules/.bin/tsc',
  '--noEmit',
  '--incremental',
  '--tsBuildInfoFile',
  '.cache/tc.tsbuildinfo',
  '-p',
  './tsconfig.tc.json',
] as const;

export const BENCH_CASES: readonly BenchCase[] = [
  {
    id: 'install:frozen',
    responsibility: 'dependency resolution and linking',
    cwd: '.',
    command: ['bun', 'install', '--frozen-lockfile', '--ignore-scripts'],
  },
  {
    id: 'tc:small:cold',
    responsibility: 'type checking',
    cwd: 'pkgs/clock-shared-ts',
    command: TC,
    coldPaths: ['.cache/tc.tsbuildinfo'],
  },
  {
    id: 'tc:tools:cold',
    responsibility: 'type checking',
    cwd: 'libs/tools-harness-ts',
    command: TC,
    coldPaths: ['.cache/tc.tsbuildinfo'],
  },
  {
    id: 'tc:tools:warm',
    responsibility: 'type checking, incremental',
    cwd: 'libs/tools-harness-ts',
    command: TC,
    warmup: true,
  },
  {
    id: 'tc:product:cold',
    responsibility: 'type checking',
    cwd: 'apps/product-ts',
    command: [
      'node_modules/.bin/tsc',
      '--noEmit',
      '--incremental',
      '--tsBuildInfoFile',
      '.cache/tc.tsbuildinfo',
      '-p',
      'tsconfig.json',
    ],
    coldPaths: ['.cache/tc.tsbuildinfo'],
  },
  {
    id: 'lint:package:small',
    responsibility: 'package lint',
    cwd: 'pkgs/clock-shared-ts',
    command: ['bun', 'run', 'lint'],
  },
  {
    id: 'lint:package:tools',
    responsibility: 'package lint',
    cwd: 'libs/tools-harness-ts',
    command: ['bun', 'run', 'lint'],
  },
  {
    id: 'lint:root',
    responsibility: 'root lint and toolchain policy',
    cwd: 'libs/tools-harness-ts',
    command: ['bun', 'run', 'scripts/lint-package.ts', '--root'],
  },
  {
    id: 'test:unit:small',
    responsibility: 'unit tests',
    cwd: 'pkgs/clock-shared-ts',
    command: ['bun', 'test', 'tests'],
  },
  {
    id: 'format:repo',
    responsibility: 'formatting',
    cwd: '.',
    command: ['node_modules/.bin/biome', 'format', '.'],
  },
  {
    id: 'deps:syncpack',
    responsibility: 'dependency consistency',
    cwd: '.',
    command: [
      'node_modules/.bin/syncpack',
      'lint',
      '--dependency-types',
      'prod,dev',
    ],
  },
  {
    id: 'deps:sort-package-json',
    responsibility: 'manifest formatting',
    cwd: '.',
    command: [
      'node_modules/.bin/sort-package-json',
      '--check',
      '**/package.json',
      '-i',
      '**/node_modules/**',
    ],
  },
  {
    id: 'deps:knip',
    responsibility: 'dead code and unused dependencies',
    cwd: '.',
    command: [
      'node_modules/.bin/knip',
      '--include-entry-exports',
      '--include',
      'exports,types,files,cycles',
      '--reporter',
      'json',
      '--no-exit-code',
      '--no-config-hints',
    ],
  },
  {
    id: 'deps:duplicates',
    responsibility: 'duplicate code',
    cwd: '.',
    command: [
      'node_modules/.bin/jscpd',
      '--workers',
      '2',
      '--fail-on-empty',
      '--config',
      'libs/tools-harness-ts/jscpd.json',
      '.',
    ],
  },
];
