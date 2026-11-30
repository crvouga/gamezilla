import {
  alloyStubFileName,
  alloyStubSource,
} from '@pkgs/alloy-shared-ts/stubs';
import { dmnStubFileName, dmnStubSource } from '@pkgs/dmn-shared-ts/stubs';
import { sloStubFileName, sloStubSource } from '@pkgs/openslo-shared-ts/stubs';

export type VerifyStubInput = {
  readonly packageName: string;
  readonly specPath: string;
  readonly specUri: string;
  readonly entry: string;
  readonly bridge: string;
  readonly reportDir: string;
};

export type VerifyKind = {
  readonly suffix: string;
  readonly dir: string;
  readonly bridge: string;
  readonly what: string;
  readonly fileName: (specUri: string) => string;
  readonly source: (input: VerifyStubInput) => string;
};

function entryHint(dir: string, spec: string): string {
  return `an entry importing one tests/${dir}/<stem>.binding.ts per ${spec} (each with spec: '<stem>')`;
}

export const VERIFY_KINDS: readonly VerifyKind[] = [
  {
    suffix: '.dmn',
    dir: 'dmn',
    bridge: '@pkgs/dmn-server-ts/bun-test',
    what: `DMN decision tables needs ${entryHint('dmn', 'table')}`,
    fileName: dmnStubFileName,
    source: dmnStubSource,
  },
  {
    suffix: '.als',
    dir: 'alloy',
    bridge: '@pkgs/alloy-server-ts/bun-test',
    what: `Alloy structures needs ${entryHint('alloy', 'structure')}`,
    fileName: alloyStubFileName,
    source: alloyStubSource,
  },
  {
    suffix: '.openslo.yaml',
    dir: 'openslo',
    bridge: '@pkgs/openslo-server-ts/bun-test',
    what: `OpenSLO objectives needs ${entryHint('openslo', 'objective file')}`,
    fileName: sloStubFileName,
    source: sloStubSource,
  },
];

export function verifyKindOf(path: string): VerifyKind | undefined {
  return VERIFY_KINDS.find((kind) => path.endsWith(kind.suffix));
}

export function isSpecPath(path: string): boolean {
  return (
    path.endsWith('.feature') ||
    path.endsWith('.qnt') ||
    verifyKindOf(path) !== undefined
  );
}

export const SPEC_GLOBS: readonly string[] = [
  '*.{feature,qnt}',
  ...VERIFY_KINDS.map((kind) => `*${kind.suffix}`),
];
