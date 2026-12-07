import { isBuiltin } from 'node:module';
import type { Category } from './package-names';
import type { SourceImport } from './source-imports';

const CLIENT_ONLY =
  /^(solid-js|@solidjs\/|prosemirror-|web-vitals|workbox-window|happy-dom|@happy-dom\/|@testing-library\/)/;
const SERVER_ONLY =
  /^(node:|bun$|bun:sqlite|pg$|better-sqlite3|hono(?:$|\/(?!client$))|@hono\/|stripe$|@aws-sdk\/|embedded-postgres|ffmpeg-static|sharp$|onnxruntime-node|cloudflare:)/;
const CLIENT_TEST_PRELOAD_PACKAGES: ReadonlySet<string> = new Set([
  '@pkgs/bun-test-solid-client-ts',
]);

function isNodeBuiltinSpecifier(spec: string): boolean {
  return !spec.includes(':') && isBuiltin(spec);
}

function isClientPreload(packageName: string, path: string): boolean {
  return (
    CLIENT_TEST_PRELOAD_PACKAGES.has(packageName) ||
    /-preload\.[cm]?[jt]sx?$/.test(path)
  );
}

function isomorphicLoadViolation(
  path: string,
  spec: string
): string | undefined {
  const loadsPlatform =
    isNodeBuiltinSpecifier(spec) ||
    CLIENT_ONLY.test(spec) ||
    SERVER_ONLY.test(spec);
  return loadsPlatform
    ? `${path} loads ${spec}, which does not run everywhere`
    : undefined;
}

function clientLoadViolation(
  packageName: string,
  path: string,
  spec: string
): string | undefined {
  if (isClientPreload(packageName, path)) return undefined;
  return isNodeBuiltinSpecifier(spec) || SERVER_ONLY.test(spec)
    ? `${path}: client source loads server-only ${spec}`
    : undefined;
}

const CAPACITOR_IMPORT = /^(?:@capacitor\/|capacitor-secure-storage-plugin$)/;
const CAPACITOR_WALL_FILE = /^src\/wall-capacitor(?:-[a-z0-9-]+)?\.ts$/;

function isAllowedCapacitorImport(
  reference: SourceImport,
  context: { readonly packageName: string; readonly path: string }
): boolean {
  if (
    context.packageName === '@pkgs/device-capacitor-client-ts' &&
    CAPACITOR_WALL_FILE.test(context.path)
  )
    return true;
  return (
    reference.typeOnly &&
    reference.specifier === '@capacitor/cli' &&
    context.path === 'capacitor.config.ts' &&
    context.packageName === '@apps/product-client-ts'
  );
}

export function platformLoadViolation(
  reference: SourceImport,
  context: {
    readonly packageName: string;
    readonly path: string;
    readonly category: Category;
  }
): string | undefined {
  if (
    CAPACITOR_IMPORT.test(reference.specifier) &&
    !isAllowedCapacitorImport(reference, context)
  )
    return `${context.path}: inject a ClientEnv port instead of importing ${reference.specifier}`;
  if (reference.typeOnly) return undefined;
  const spec = reference.specifier;
  if (context.category === 'isomorphic')
    return isomorphicLoadViolation(context.path, spec);
  if (context.category === 'client')
    return clientLoadViolation(context.packageName, context.path, spec);
  if (context.category === 'server' && CLIENT_ONLY.test(spec))
    return `${context.path}: server source loads client-only ${spec}`;
  return undefined;
}
