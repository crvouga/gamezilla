import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  ARTIFACT_ORIGIN,
  artifactProtection,
} from '@pkgs/vite-workspace-resolver-server-ts/artifact-protection';
import { build } from 'vite';

type Provenance = {
  readonly origin: string;
  readonly files: readonly { readonly path: string; readonly sha256: string }[];
};

function isStringField(value: object, key: string): boolean {
  return key in value && typeof Reflect.get(value, key) === 'string';
}

function isFileEntry(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    isStringField(value, 'path') &&
    isStringField(value, 'sha256')
  );
}

function isProvenance(value: unknown): value is Provenance {
  return (
    typeof value === 'object' &&
    value !== null &&
    isStringField(value, 'origin') &&
    'files' in value &&
    Array.isArray(value.files) &&
    value.files.every(isFileEntry)
  );
}

function parseProvenance(text: string): Provenance {
  const parsed: unknown = JSON.parse(text);
  if (!isProvenance(parsed)) throw new Error('Malformed provenance');
  return parsed;
}

// regression: artifact-marker-stripped-by-minification
test('minified builds retain origin, suppress indexing and describe emitted bytes', async () => {
  const result = await build({
    root: fileURLToPath(new URL('./fixtures/protected-build', import.meta.url)),
    configFile: false,
    logLevel: 'silent',
    plugins: [artifactProtection()],
    build: { write: false, minify: true, sourcemap: true },
  });
  if (Array.isArray(result) || !('output' in result))
    throw new Error('Expected one build output');
  const output = result.output;
  const manifest = output.find(
    (file) => file.fileName === 'artifact-provenance.json'
  );
  if (manifest?.type !== 'asset') throw new Error('Missing provenance');
  const provenance = parseProvenance(String(manifest.source));
  expect(provenance.origin).toBe(ARTIFACT_ORIGIN);
  expect(provenance.files.map((file) => file.path)).toEqual(
    output
      .filter((file) => file !== manifest)
      .map((file) => file.fileName)
      .sort()
  );
  for (const entry of provenance.files) {
    const file = output.find((candidate) => candidate.fileName === entry.path);
    if (!file) throw new Error(`Missing artifact: ${entry.path}`);
    const bytes = file.type === 'chunk' ? file.code : file.source;
    expect(entry.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
  }
  const chunks = output.filter((file) => file.type === 'chunk');
  expect(chunks.length).toBeGreaterThan(0);
  for (const chunk of chunks) {
    expect(chunk.code).toContain(ARTIFACT_ORIGIN);
    expect(chunk.code).toContain('First-party code: all rights reserved');
    expect(chunk.code).not.toContain('sourceMappingURL');
  }
  expect(output.some((file) => file.fileName.endsWith('.map'))).toBe(false);
  const html = output.find((file) => file.fileName === 'index.html');
  if (html?.type !== 'asset') throw new Error('Missing HTML');
  expect(String(html.source)).not.toContain('noindex');
  expect(String(html.source)).toContain(ARTIFACT_ORIGIN);
});
