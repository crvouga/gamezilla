// @io-wall-ok

import { afterAll } from 'bun:test';
import { registerRealStackBooter } from '@libs/harness-ts/real-stack';

import {
  ensureMaxFidelityStack,
  stopMaxFidelityStack,
} from './real-mode-stack';

registerRealStackBooter(ensureMaxFidelityStack);
afterAll(stopMaxFidelityStack);
