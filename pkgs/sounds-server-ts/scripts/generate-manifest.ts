// @io-wall-ok filesystem process
import path from 'node:path';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  SONIC_LAYER_NAMES,
  type SonicLayer,
} from '@pkgs/sounds-shared-ts/sonic-identity';
import { assetPathFor, SYNTH_RECIPES } from './synth/catalog';
import { measureAsset } from './synth/measure';

const log = createLogger({
  name: 'sounds:generate-manifest',
  now: wallClock.now,
});

const ROOT = path.resolve(import.meta.dir, '../../sounds-shared-ts');
const ASSETS = path.join(ROOT, 'assets');
const MANIFEST_PATH = path.join(ROOT, 'src', 'manifest.json');
const URLS_PATH = path.join(ROOT, 'src', 'sound-urls.ts');
const VOLUMES_PATH = path.join(ROOT, 'src', 'sound-volumes.ts');
const LAYERS_PATH = path.join(ROOT, 'src', 'sound-layers.ts');
const SOUND_ID_PATH = path.join(ROOT, 'src', 'sound-id.ts');

type ManifestEntry = {
  id: string;
  category: string;
  filename: string;
  durationMs: number;
  tags: string[];
  volume: number;
  license: string;
  attribution: string;
  sourceUrl: string;
  sourceFile: string;
  intendedUsage: string;
  layer: SonicLayer;
  peakDecibels: number;
  loudnessDecibels: number;
  status: 'active';
};

function buildSoundsTree(
  sounds: readonly ManifestEntry[]
): Record<string, Record<string, string>> {
  const tree: Record<string, Record<string, string>> = {};
  for (const sound of sounds) {
    const [category, name] = sound.id.split('.');
    if (!category || !name) {
      throw new Error(`Invalid sound id: ${sound.id}`);
    }
    tree[category] ??= {};
    tree[category][name] = sound.id;
  }
  return tree;
}

function formatSoundsTree(
  tree: Record<string, Record<string, string>>
): string {
  const lines: string[] = ['export const Sounds = {'];
  for (const category of Object.keys(tree).sort()) {
    lines.push(`  ${category}: {`);
    const entries = tree[category];
    if (!entries) continue;
    for (const name of Object.keys(entries).sort()) {
      lines.push(`    ${name}: '${entries[name]}',`);
    }
    lines.push('  },');
  }
  lines.push('} as const;');
  return lines.join('\n');
}

function formatSoundUrls(sounds: readonly ManifestEntry[]): string {
  const lines: string[] = ['export const soundAssetUrls = {'];
  for (const sound of sounds) {
    const assetPath = `../assets/${sound.filename}`;
    lines.push(
      `  '${sound.id}': new URL('${assetPath}', import.meta.url).href,`
    );
  }
  lines.push('} as const;');
  lines.push('');
  lines.push('export type SoundAssetUrlId = keyof typeof soundAssetUrls;');
  return lines.join('\n');
}

function formatSoundVolumes(sounds: readonly ManifestEntry[]): string {
  const lines: string[] = [
    'const soundVolumes: Readonly<Record<string, number>> = {',
  ];
  for (const sound of sounds.filter((entry) => entry.volume !== 1)) {
    lines.push(`  '${sound.id}': ${String(sound.volume)},`);
  }
  lines.push('};');
  lines.push('');
  lines.push('export function getManifestVolume(id: string): number {');
  lines.push('  return soundVolumes[id] ?? 1;');
  lines.push('}');
  return lines.join('\n');
}

function formatSoundLayers(sounds: readonly ManifestEntry[]): string {
  const layerIndexes = sounds
    .map((sound) => String(SONIC_LAYER_NAMES.indexOf(sound.layer)))
    .join('');
  return [
    "import { SONIC_LAYER_NAMES, type SonicLayer } from './sonic-identity';",
    "import { soundAssetUrls } from './sound-urls';",
    '',
    'const soundIds = Object.keys(soundAssetUrls);',
    `const layerIndexes = '${layerIndexes}';`,
    '',
    'export function getSoundLayer(id: string): SonicLayer | undefined {',
    '  const at = soundIds.indexOf(id);',
    '  return at < 0 ? undefined : SONIC_LAYER_NAMES[Number(layerIndexes[at])];',
    '}',
  ].join('\n');
}

function formatSoundIdFile(treeSource: string): string {
  return `${treeSource}

type LeafValues<T> = T extends string
  ? T
  : T extends Record<string, infer U>
    ? LeafValues<U>
    : never;

export type SoundId = LeafValues<typeof Sounds>;

export function isSoundId(value: string): value is SoundId {
  return Object.values(Sounds).some((category) =>
    Object.values(category).includes(value as SoundId)
  );
}
`;
}

const SYNTHESIS_ATTRIBUTION =
  'Original synthesis from this repository, released under CC0 1.0';
const SYNTHESIS_LICENSE_URL =
  'https://creativecommons.org/publicdomain/zero/1.0/';

async function synthesizedEntries(): Promise<ManifestEntry[]> {
  const entries: ManifestEntry[] = [];
  for (const recipe of SYNTH_RECIPES) {
    const relativePath = assetPathFor(recipe.id);
    const assetPath = path.join(ASSETS, relativePath);
    if (!(await Bun.file(assetPath).exists())) {
      throw new Error(
        `Missing synthesized asset: ${assetPath}; run synthesize-sounds`
      );
    }
    const measured = await measureAsset(assetPath);
    entries.push({
      id: recipe.id,
      category: recipe.id.split('.')[0] ?? '',
      filename: relativePath,
      durationMs: measured.durationMs,
      tags: [...recipe.tags],
      volume: 1,
      license: 'CC0-1.0',
      attribution: SYNTHESIS_ATTRIBUTION,
      sourceUrl: SYNTHESIS_LICENSE_URL,
      sourceFile: `scripts/synth recipe ${recipe.id}`,
      intendedUsage: recipe.usage,
      layer: recipe.layer,
      peakDecibels: measured.peakDecibels,
      loudnessDecibels: measured.loudnessDecibels,
      status: 'active',
    });
  }
  return entries;
}

async function createManifest(): Promise<ManifestEntry[]> {
  const entries = await synthesizedEntries();
  return entries.sort((left, right) => (left.id < right.id ? -1 : 1));
}

async function main(): Promise<void> {
  const codeOnly = process.argv.includes('--code-only');
  const manifest: ManifestEntry[] = codeOnly
    ? await Bun.file(MANIFEST_PATH).json()
    : await createManifest();
  if (!codeOnly) {
    await Bun.write(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  await Bun.write(URLS_PATH, `${formatSoundUrls(manifest)}\n`);
  await Bun.write(VOLUMES_PATH, `${formatSoundVolumes(manifest)}\n`);
  await Bun.write(LAYERS_PATH, `${formatSoundLayers(manifest)}\n`);

  const tree = buildSoundsTree(manifest);
  await Bun.write(SOUND_ID_PATH, formatSoundIdFile(formatSoundsTree(tree)));

  log.info(`Generated code for ${manifest.length} sounds`);
  if (!codeOnly) log.info(`Wrote ${MANIFEST_PATH}`);
  log.info(`Wrote ${URLS_PATH}`);
  log.info(`Wrote ${VOLUMES_PATH}`);
  log.info(`Wrote ${LAYERS_PATH}`);
  log.info(`Wrote ${SOUND_ID_PATH}`);
}

await main();
