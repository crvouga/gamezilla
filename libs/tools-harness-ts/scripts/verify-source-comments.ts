// @io-wall-ok filesystem process
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { KNOWN_BUGS_DIR } from '../goal/known-bugs';
import { configCommentViolations } from './config-comments';
import { isSourceModule, sourceCommentViolations } from './source-comments';
import {
  isStylesheetOrConfig,
  stylesheetConfigViolations,
} from './stylesheet-config-comments';

function registeredTest(id: string): string | undefined {
  const entry = resolve(
    import.meta.dirname,
    '../../..',
    KNOWN_BUGS_DIR,
    `${id}.json`
  );
  if (!existsSync(entry)) return;
  const bug = JSON.parse(readFileSync(entry, 'utf8'));
  if (
    typeof bug === 'object' &&
    bug !== null &&
    'regressionTest' in bug &&
    typeof bug.regressionTest === 'string'
  )
    return bug.regressionTest;
  return undefined;
}

const paths =
  process.argv[2] === '--stdin'
    ? readFileSync(0, 'utf8').split('\0').filter(Boolean)
    : process.argv.slice(2);

for (const path of paths) {
  if (!isSourceModule(path) && !isStylesheetOrConfig(path)) continue;
  if (!lstatSync(path).isFile()) continue;
  const text = readFileSync(path, 'utf8');
  const violations = isSourceModule(path)
    ? sourceCommentViolations(path, text, registeredTest)
    : stylesheetConfigViolations(path, text);
  for (const violation of violations) console.error(violation);
  if (violations.length) process.exitCode = 1;
}

for (const { path, line } of configCommentViolations(paths, process.cwd())) {
  console.error(
    `${path}:${line}: Remove the comment and express its intent in the code.`
  );
  process.exitCode = 1;
}
