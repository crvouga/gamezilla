// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const ILLUSTRATION_SUFFIX =
  '/pkgs/ui-root-client-ts/src/illustration/index.tsx';
const FACTORY_QUERY = '?illustration-factory';
const ITEM_QUERY_PREFIX = '?illustration-item=';

const IMAGE_IMPORT_RE =
  /^import\s+(\w+)\s+from\s+['"]([^'"]+\.webp\?inline)['"];$/gm;
const CONST_EXPORT_RE =
  /export\s+const\s+(\w+)\s*=\s*\/\*\s*@__PURE__\s*\*\/\s*illustration\(\s*(\w+)\s*\);/g;

export type SplitIllustrationModule = {
  readonly factoryCode: string;
  readonly items: ReadonlyMap<string, string>;
  readonly barrelCode: string;
};

function extractImageImports(source: string): ReadonlyMap<string, string> {
  const imports = new Map<string, string>();
  for (const match of source.matchAll(IMAGE_IMPORT_RE)) {
    const name = match[1];
    const specifier = match[2];
    if (name !== undefined && specifier !== undefined) {
      imports.set(name, specifier);
    }
  }
  return imports;
}

function extractFactoryBlock(source: string): string {
  const start = source.indexOf('function illustration(');
  const end = source.indexOf('\nexport ', start);
  if (start < 0 || end < 0) {
    throw new Error(
      'splitIllustrations: could not locate illustration factory'
    );
  }
  return [
    "import { componentDataAttrs } from '@pkgs/ui-root-shared-ts/component-id';",
    "import type { JSX } from '@solidjs/web';",
    "import { type IconProps, iconEdge } from '../create-icon/index';",
    '',
    `export ${source.slice(start, end).trim()}`,
    '',
  ].join('\n');
}

function buildItemModule(
  exportName: string,
  imageVar: string,
  specifier: string,
  basePath: string
): string {
  return [
    `import ${imageVar} from '${specifier}';`,
    `import { illustration } from '${basePath}${FACTORY_QUERY}';`,
    `export const ${exportName} = /* @__PURE__ */ illustration(${imageVar});`,
    '',
  ].join('\n');
}

function buildFriendsArtModule(specifier: string, basePath: string): string {
  return [
    "import type { JSX } from '@solidjs/web';",
    `import handshakeImage from '${specifier}';`,
    "import type { IconProps } from '../create-icon/index';",
    `import { illustration } from '${basePath}${FACTORY_QUERY}';`,
    'const Handshake = /* @__PURE__ */ illustration(handshakeImage);',
    'export function FriendsArt(',
    "  props: Pick<IconProps, 'size' | 'dataSet'>",
    '): JSX.Element {',
    '  return <Handshake {...props} />;',
    '}',
    '',
  ].join('\n');
}

export function splitIllustrationSource(
  source: string,
  basePath: string
): SplitIllustrationModule {
  const images = extractImageImports(source);
  const factoryCode = extractFactoryBlock(source);
  const items = new Map<string, string>();
  for (const match of source.matchAll(CONST_EXPORT_RE)) {
    const exportName = match[1];
    const imageVar = match[2];
    const specifier = imageVar !== undefined ? images.get(imageVar) : undefined;
    if (
      exportName !== undefined &&
      imageVar !== undefined &&
      specifier !== undefined
    ) {
      items.set(
        exportName,
        buildItemModule(exportName, imageVar, specifier, basePath)
      );
    }
  }
  const handshakeSpecifier = images.get('handshakeImage');
  if (
    source.includes('export function FriendsArt(') &&
    handshakeSpecifier !== undefined
  ) {
    items.set(
      'FriendsArt',
      buildFriendsArtModule(handshakeSpecifier, basePath)
    );
  }
  const barrelCode = [...items.keys()]
    .map(
      (name) =>
        `export { ${name} } from '${basePath}${ITEM_QUERY_PREFIX}${name}';`
    )
    .join('\n');
  return { factoryCode, items, barrelCode: `${barrelCode}\n` };
}

export function splitIllustrations(): Plugin {
  let cached: {
    readonly path: string;
    readonly split: SplitIllustrationModule;
  } | null = null;
  const loadSplit = (basePath: string): SplitIllustrationModule => {
    if (cached === null || cached.path !== basePath) {
      cached = {
        path: basePath,
        split: splitIllustrationSource(
          readFileSync(basePath, 'utf8'),
          basePath
        ),
      };
    }
    return cached.split;
  };
  return {
    name: 'split-illustrations',
    enforce: 'pre',
    resolveId(source) {
      const normalized = source.replaceAll('\\', '/');
      if (
        normalized.includes(`${ILLUSTRATION_SUFFIX}${FACTORY_QUERY}`) ||
        normalized.includes(`${ILLUSTRATION_SUFFIX}${ITEM_QUERY_PREFIX}`)
      ) {
        return source;
      }
      return null;
    },
    load(id) {
      const normalized = id.replaceAll('\\', '/');
      if (normalized.endsWith(ILLUSTRATION_SUFFIX)) {
        return { code: loadSplit(id).barrelCode, moduleSideEffects: false };
      }
      const factoryIdx = normalized.indexOf(
        `${ILLUSTRATION_SUFFIX}${FACTORY_QUERY}`
      );
      if (factoryIdx >= 0) {
        const basePath = id.slice(0, factoryIdx + ILLUSTRATION_SUFFIX.length);
        return {
          code: loadSplit(basePath).factoryCode,
          moduleSideEffects: false,
        };
      }
      const itemIdx = normalized.indexOf(
        `${ILLUSTRATION_SUFFIX}${ITEM_QUERY_PREFIX}`
      );
      if (itemIdx >= 0) {
        const basePath = id.slice(0, itemIdx + ILLUSTRATION_SUFFIX.length);
        const name = id.slice(
          itemIdx + ILLUSTRATION_SUFFIX.length + ITEM_QUERY_PREFIX.length
        );
        const code = loadSplit(basePath).items.get(name);
        return code !== undefined ? { code, moduleSideEffects: false } : null;
      }
      return null;
    },
  };
}
