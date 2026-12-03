export type StubInput = {
  readonly packageName: string;
  readonly featurePath: string;
  readonly featureUri: string;
  readonly stepsEntry: string;
  readonly bridge: string;
  readonly skip?: readonly string[] | undefined;
  readonly slice?: StubSlice | undefined;
  readonly reportDir?: string | undefined;
  readonly layer?: 'system' | 'release' | undefined;
};

export type StubSlice = { readonly index: number; readonly count: number };

export function sliceSuffix(slice: StubSlice | undefined): string {
  return slice === undefined
    ? ''
    : `-s${String(slice.index)}of${String(slice.count)}`;
}

export function stubFileName(featureUri: string, slice?: StubSlice): string {
  return `${featureUri
    .replace(/^specs\//, '')
    .replace(/\.feature$/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')}${sliceSuffix(slice)}.feature.test.ts`;
}

function sliceOption(slice: StubSlice | undefined): string {
  return slice === undefined ? '' : `, slice: ${JSON.stringify(slice)}`;
}

function evidenceOptions(input: StubInput): string {
  const q = JSON.stringify;
  return [
    input.reportDir === undefined ? '' : `, reportDir: ${q(input.reportDir)}`,
    input.layer === undefined ? '' : `, layer: ${q(input.layer)}`,
  ].join('');
}

function skipOption(skip: readonly string[] | undefined): string {
  return skip === undefined || skip.length === 0
    ? ''
    : `, skip: ${JSON.stringify(skip)}`;
}

export function stubSource(input: StubInput): string {
  const q = JSON.stringify;
  return [
    `import ${q(input.stepsEntry)};`,
    `import { runFeature } from ${q(input.bridge)};`,
    '',
    `const source = await Bun.file(${q(input.featurePath)}).text();`,
    `runFeature(source, { packageName: ${q(input.packageName)}, featureUri: ${q(input.featureUri)}${skipOption(input.skip)}${sliceOption(input.slice)}${evidenceOptions(input)} });`,
    '',
  ].join('\n');
}
