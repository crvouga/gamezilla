export type AlloyStubInput = {
  readonly packageName: string;
  readonly specPath: string;
  readonly specUri: string;
  readonly entry: string;
  readonly bridge: string;
  readonly reportDir: string;
};

export function alloyStubFileName(specUri: string): string {
  return `${specUri
    .replace(/^specs\//, '')
    .replace(/\.als$/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')}.als.test.ts`;
}

export function alloyStubSource(input: AlloyStubInput): string {
  const q = JSON.stringify;
  return [
    `import ${q(input.entry)};`,
    `import { runStructureSpec } from ${q(input.bridge)};`,
    '',
    `runStructureSpec({ packageName: ${q(input.packageName)}, specPath: ${q(input.specPath)}, specUri: ${q(input.specUri)}, reportDir: ${q(input.reportDir)} });`,
    '',
  ].join('\n');
}
