// @io-wall-ok process
import { appScreenPaths } from '@libs/runtime-harness-ts/app-screen-paths';

process.stdout.write(`${JSON.stringify(appScreenPaths())}\n`);
process.exit(0);
