const BUNDLE_BASENAMES: Readonly<Record<string, string>> = {
  'Contents.json': '.xcassets/',
};
const EXEMPT_PREFIXES: readonly string[] = [];

export const NAMING_EXEMPT = {
  basenames: new Set([
    'Dockerfile',
    'Caddyfile',
    'Makefile',
    'LICENSE',
    'LICENSE.txt',
    'mcpServers',
    'components.json',
    '__snapshots__',
    '__mocks__',
    'Package.swift',
    'Package.resolved',
    'Info.plist',
  ]),
  bundleDirExtensions: new Set([
    'xcodeproj',
    'xcworkspace',
    'xcassets',
    'appiconset',
    'colorset',
    'imageset',
    'lproj',
  ]),
  bundleBasenames: BUNDLE_BASENAMES,
  prefixes: EXEMPT_PREFIXES,
} as const;

export type SegmentKind = 'dir' | 'file';

export interface NamingViolation {
  readonly path: string;
  readonly kind: SegmentKind;
  readonly suggested: string;
}

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SCREAMING = /^[A-Z0-9]+(?:_[A-Z0-9]+)*$/;
const EXT_PART = /^[a-zA-Z0-9]+$/;
const LOWER_EXT_PART = /^[a-z0-9]+$/;
const DENSITY_SUFFIX = /@\d+x$/;

export function splitWords(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_.\-]+/)
    .filter((w) => w.length > 0)
    .map((w) => w.toLowerCase());
}

export function toKebab(name: string): string {
  return splitWords(name).join('-');
}

export function toScreaming(name: string): string {
  return splitWords(name).join('_').toUpperCase();
}

interface FileParts {
  readonly dot: string;
  readonly stem: string;
  readonly density: string;
  readonly exts: readonly string[];
}

function extensionStart(parts: readonly string[]): number {
  let cut = parts.length;
  for (
    let back = 1;
    back < parts.length && EXT_PART.test(parts[parts.length - back] ?? '');
    back += 1
  ) {
    cut -= 1;
  }
  return cut;
}

function splitFile(name: string): FileParts {
  const dot = name.startsWith('.') ? '.' : '';
  const parts = name.slice(dot.length).split('.');
  const cut = extensionStart(parts);
  const rawStem = parts.slice(0, cut).join('.');
  const density = DENSITY_SUFFIX.exec(rawStem)?.[0] ?? '';
  return {
    dot,
    stem: rawStem.slice(0, rawStem.length - density.length),
    density,
    exts: parts.slice(cut),
  };
}

function isMarkdown(parts: FileParts): boolean {
  return parts.exts.at(-1)?.toLowerCase() === 'md';
}

function isBundleBasename(name: string, path: string): boolean {
  const bundle = NAMING_EXEMPT.bundleBasenames[name];
  return bundle !== undefined && path.includes(bundle);
}

function convertDirSegment(name: string): string {
  const dot = name.startsWith('.') ? '.' : '';
  const body = name.slice(dot.length);
  const extension = body.split('.').at(-1) ?? '';
  if (body.includes('.') && NAMING_EXEMPT.bundleDirExtensions.has(extension)) {
    const stem = body.slice(0, -(extension.length + 1));
    return KEBAB.test(stem) ? name : `${dot}${toKebab(stem)}.${extension}`;
  }
  return KEBAB.test(body) ? name : `${dot}${toKebab(body)}`;
}

function convertFileSegment(name: string): string {
  const parts = splitFile(name);
  const screaming = isMarkdown(parts);
  const stemOk = screaming
    ? SCREAMING.test(parts.stem)
    : KEBAB.test(parts.stem);
  const extsOk = parts.exts.every((e) => LOWER_EXT_PART.test(e));
  if (stemOk && extsOk) return name;
  const stem = screaming ? toScreaming(parts.stem) : toKebab(parts.stem);
  const exts = parts.exts.map((e) => `.${e.toLowerCase()}`).join('');
  return `${parts.dot}${stem}${parts.density}${exts}`;
}

const CAPACITOR_IOS_SEGMENTS = new Set([
  'App',
  'App/App',
  'App/App.xcodeproj',
  'App/CapApp-SPM',
  'App/CapApp-SPM/Sources',
  'App/CapApp-SPM/Sources/CapApp-SPM',
  'App/CapApp-SPM/Sources/CapApp-SPM/CapApp-SPM.swift',
  ...[
    'App.entitlements',
    'App.swift',
    'AppDelegate.swift',
    'SceneDelegate.swift',
    'CapacitorView.swift',
    'PrivacyInfo.xcprivacy',
    'Assets.xcassets',
    'Assets.xcassets/AppIcon.appiconset',
    'Assets.xcassets/Splash.imageset',
    'Base.lproj',
    'Base.lproj/LaunchScreen.storyboard',
  ].map((segment) => 'App/App/' + segment),
]);

function isNativeHostSegment(path: string): boolean {
  const host = 'apps/product-client-ts/';
  if (path.startsWith(host + 'ios/'))
    return CAPACITOR_IOS_SEGMENTS.has(path.slice(host.length + 4));
  const android = host + 'android/app/src/main/';
  if (!path.startsWith(android)) return false;
  const segment = path.slice(android.length);
  return (
    segment === 'AndroidManifest.xml' ||
    /^java\/(?:[a-z]+\/)+[A-Z][A-Za-z0-9]*\.java$/.test(segment) ||
    /^res\/[a-z0-9-]+\/[a-z][a-z0-9_]*\.xml$/.test(segment)
  );
}

export function convertSegment(
  name: string,
  kind: SegmentKind,
  path: string
): string {
  if (
    isNativeHostSegment(path) ||
    NAMING_EXEMPT.basenames.has(name) ||
    isBundleBasename(name, path)
  ) {
    return name;
  }
  return kind === 'dir' ? convertDirSegment(name) : convertFileSegment(name);
}

export function isExemptPath(path: string): boolean {
  return NAMING_EXEMPT.prefixes.some((p) => path.startsWith(p));
}

interface Segment {
  readonly name: string;
  readonly kind: SegmentKind;
  readonly path: string;
}

function segmentsOf(path: string): Segment[] {
  const names = path.split('/');
  const out: Segment[] = [];
  let prefix = '';
  for (let i = 0; i < names.length; i += 1) {
    const name = names[i] ?? '';
    prefix = prefix === '' ? name : `${prefix}/${name}`;
    out.push({
      name,
      kind: i === names.length - 1 ? 'file' : 'dir',
      path: prefix,
    });
  }
  return out;
}

function isRepeatedDir(seg: Segment, seenDirs: Set<string>): boolean {
  if (seg.kind !== 'dir') return false;
  if (seenDirs.has(seg.path)) return true;
  seenDirs.add(seg.path);
  return false;
}

export function findNamingViolations(
  paths: Iterable<string>
): NamingViolation[] {
  const out: NamingViolation[] = [];
  const seenDirs = new Set<string>();
  for (const path of paths) {
    if (path.length === 0 || isExemptPath(path)) continue;
    for (const seg of segmentsOf(path)) {
      if (isRepeatedDir(seg, seenDirs)) continue;
      const suggested = convertSegment(seg.name, seg.kind, seg.path);
      if (suggested !== seg.name) {
        out.push({ path: seg.path, kind: seg.kind, suggested });
      }
    }
  }
  return out;
}

export function convertPath(path: string): string {
  if (isExemptPath(path)) return path;
  return segmentsOf(path)
    .map((seg) => convertSegment(seg.name, seg.kind, seg.path))
    .join('/');
}
