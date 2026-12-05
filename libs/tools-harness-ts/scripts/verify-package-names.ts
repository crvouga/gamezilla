#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { asRecord } from './json-checks';
import {
  LICENSE_FILE,
  type LicensedPackage,
  packageLicenseViolations,
} from './package-licensing';
import { type NamedPackage, packageNameViolations } from './package-names';

const ROOT = join(import.meta.dirname, '../../..');

function workspacePackages(): readonly (NamedPackage & LicensedPackage)[] {
  const out: (NamedPackage & LicensedPackage)[] = [];
  for (const tier of ['apps', 'libs', 'pkgs'])
    for (const entry of readdirSync(join(ROOT, tier)).sort()) {
      const file = join(ROOT, tier, entry, 'package.json');
      if (!existsSync(file)) continue;
      out.push({
        ...asRecord(JSON.parse(readFileSync(file, 'utf8')), file),
        dir: `${tier}/${entry}`,
      });
    }
  return out;
}

const packages = workspacePackages();
const violations = packageNameViolations(packages);
if (violations.length > 0) {
  console.error(
    `package names (libs/tools-harness-ts/scripts/package-names.ts):\n  ${violations.join('\n  ')}`
  );
  process.exit(1);
}
process.stdout.write(
  `package names: ${packages.length} packages follow the convention\n`
);

const licenseFiles = packages.flatMap((pkg) =>
  readdirSync(join(ROOT, pkg.dir))
    .filter((file) => LICENSE_FILE.test(file))
    .map((file) => `${pkg.dir}/${file}`)
);
const licensing = packageLicenseViolations(packages, licenseFiles);
if (licensing.length > 0) {
  console.error(
    `package licensing (LICENSE: proprietary, all rights reserved):\n  ${licensing.join('\n  ')}`
  );
  process.exit(1);
}
process.stdout.write(
  `package licensing: ${packages.length} packages are private and unlicensed\n`
);
