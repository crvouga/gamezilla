// @io-wall-ok filesystem process
import path from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import { parseCssColor } from '@pkgs/ui-root-shared-ts/css-color';
import {
  renderThemeCss,
  renderTokensCss,
} from '@pkgs/ui-root-shared-ts/css-vars';
import { kebab } from '@pkgs/ui-root-shared-ts/document-palette';
import { renderTokenNamesTs } from '@pkgs/ui-root-shared-ts/render-token-names';
import { renderTokensJson } from '@pkgs/ui-root-shared-ts/render-tokens-json';

const REPO = path.join(import.meta.dir, '..', '..', '..');
const PKG = path.join(import.meta.dir, '..');
const GENERATE =
  'bunx turbo run tokens:generate --filter=@pkgs/ui-root-client-ts';

const check = process.argv.includes('--check');

async function read(file: string): Promise<string> {
  const handle = Bun.file(file);
  return (await handle.exists()) ? await handle.text() : '';
}

function appleSrgb(color: string, role: string) {
  const value = parseCssColor(color);
  if (!value) throw new Error(`Invalid color for ${role}`);
  return {
    'color-space': 'srgb',
    components: {
      red: String(value.r),
      green: String(value.g),
      blue: String(value.b),
      alpha: String(value.a),
    },
  };
}

function appleColorSet(
  role: 'background' | 'surface' | 'surfaceElevated' | 'text'
) {
  const colors = [
    {
      idiom: 'universal',
      color: appleSrgb(COLOR_PALETTES.light[role], role),
    },
    {
      appearances: [{ appearance: 'luminosity', value: 'dark' }],
      idiom: 'universal',
      color: appleSrgb(COLOR_PALETTES.dark[role], role),
    },
  ];
  return {
    file: path.join(
      REPO,
      'apps/product-client-swift/src/assets.xcassets',
      `table-${kebab(role)}.colorset`,
      'Contents.json'
    ),
    text: `${JSON.stringify({ info: { author: 'xcode', version: 1 }, colors }, null, 2)}\n`,
  };
}

const OUTPUTS: readonly { readonly file: string; readonly text: string }[] = [
  appleColorSet('background'),
  appleColorSet('surface'),
  appleColorSet('surfaceElevated'),
  appleColorSet('text'),
  { file: path.join(PKG, 'src', 'tokens.css'), text: renderTokensCss() },
  { file: path.join(PKG, 'src', 'theme.css'), text: renderThemeCss() },
  { file: path.join(PKG, 'src', 'tokens.json'), text: renderTokensJson() },
  {
    file: path.join(PKG, '..', 'ui-root-shared-ts', 'src', 'token-names.ts'),
    text: renderTokenNamesTs(),
  },
];

async function writeOutputs(): Promise<boolean> {
  const staleNames: string[] = [];
  for (const output of OUTPUTS) {
    const name = slashPath(path.relative(REPO, output.file));
    if (!check) {
      await Bun.write(output.file, output.text);
      process.stdout.write(`wrote ${name}\n`);
      continue;
    }
    if ((await read(output.file)) === output.text) {
      process.stdout.write(`${name} up to date\n`);
      continue;
    }
    staleNames.push(name);
    console.error(`${name} is stale — run \`${GENERATE}\``);
  }
  return staleNames.length > 0;
}

if (await writeOutputs()) process.exit(1);
