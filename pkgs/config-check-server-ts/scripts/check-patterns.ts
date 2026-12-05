#!/usr/bin/env bun
// @io-wall-ok process
import { readCheckedPackage, readPackageFile } from '../src/package-files';
import { isPatternSource, patternViolations } from '../src/patterns';

const pkg = readCheckedPackage(process.cwd());
const violations = patternViolations(
  pkg.kind,
  pkg.files
    .filter(isPatternSource)
    .map((path) => ({ path, text: readPackageFile(pkg, path) }))
);

if (process.argv.includes('--json')) {
  process.stdout.write(
    `${JSON.stringify({ package: pkg.dir, kind: pkg.kind, violations })}\n`
  );
} else {
  for (const v of violations)
    console.error(
      `${pkg.dir}/${v.path}:${v.line}:${v.column}: ${v.rule}: ${v.message}`
    );
  if (violations.length > 0)
    console.error(
      `${pkg.dir}: ${violations.length} forbidden pattern${violations.length === 1 ? '' : 's'} (${pkg.kind} package). Fix the code; nothing here can be suppressed.`
    );
}
process.exit(violations.length === 0 ? 0 : 1);
