import { BrowserCrashHandler } from '@pkgs/assert-crash-browser-client-ts/crash-handler-browser';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { wallTimers } from '@pkgs/clock-shared-ts/wall';
import { polyfillDisposal } from '@pkgs/polyfill-shared-ts/disposal';

polyfillDisposal();
assert.registerCrashHandler(new BrowserCrashHandler(wallTimers));
