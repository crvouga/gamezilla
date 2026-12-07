// @io-wall-ok filesystem environment
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { renderBrandImage } from './brand-image-artifacts';

const client = resolve(import.meta.dirname, '../../../apps/product-client-ts');
const bundle = resolve(client, 'dist-mobile');
for (const path of ['pwa', 'sw.js', 'unregister.html', '.vite']) {
  await removeTree(resolve(bundle, path));
}
const html = await readFile(resolve(bundle, 'index.html'), 'utf8');
if (!html.includes('Content-Security-Policy'))
  throw new Error('Expected mobile document policy');
for (const path of [
  'sql-workers/sqlite-worker.js',
  'sql-workers/sqlite3.wasm',
]) {
  if (!(await readFile(resolve(bundle, path))).length)
    throw new Error('Empty ' + path);
}

async function icon(
  path: string,
  size: number,
  splash = false,
  transparent = false
) {
  const dest = resolve(client, path);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(
    dest,
    await renderBrandImage(
      { path, width: size, height: size, splash, transparent },
      PRODUCT
    )
  );
}

const catalog = 'ios/App/App/Assets.xcassets';
await icon(catalog + '/AppIcon.appiconset/AppIcon-512@2x.png', 1024);
await icon(catalog + '/Splash.imageset/splash.png', 1024, true);
for (const [density, size] of Object.entries({
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
})) {
  const dir = 'android/app/src/main/res/mipmap-' + density;
  await icon(dir + '/ic_launcher.png', size);
  await icon(dir + '/ic_launcher_round.png', size);
  await icon(dir + '/ic_launcher_foreground.png', size * 2.25, false, true);
}

const pkg: unknown = JSON.parse(
  await readFile(resolve(client, 'package.json'), 'utf8')
);
if (
  typeof pkg !== 'object' ||
  pkg === null ||
  !('version' in pkg) ||
  typeof pkg.version !== 'string'
) {
  throw new Error('Invalid product-client package.json version');
}
const build = process.env['MOBILE_BUILD_NUMBER'] ?? '1';
if (!/^[1-9]\d*$/.test(build) || Number(build) > 2100000000)
  throw new Error('Invalid mobile build number');
const settings = {
  MOBILE_DISPLAY_NAME: PRODUCT.brand.name,
  MOBILE_WEB_HOST: 'www.' + PRODUCT.brand.domain,
  PRODUCT_BUNDLE_IDENTIFIER: PRODUCT.external.appleBundleId,
  MARKETING_VERSION: pkg.version,
  CURRENT_PROJECT_VERSION: build,
};
for (const value of Object.values(settings)) {
  if (!/^[\p{L}\p{N} ._-]+$/u.test(value))
    throw new Error('Invalid xcconfig value');
}
await writeFile(
  resolve(client, 'ios/App/Mobile.xcconfig'),
  Object.entries(settings)
    .map(([key, value]) => key + ' = ' + value + '\n')
    .join('')
);
