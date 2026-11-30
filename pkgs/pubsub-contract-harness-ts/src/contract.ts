import { afterAll, beforeAll, describe } from 'bun:test';
import { registerCoreContractTests } from './contract-core';
import { bindContractIo } from './contract-helpers';
import {
  registerPublishOnlyContractTests,
  registerStatusContractTests,
} from './contract-status';
import type {
  PubSubContractEnv,
  PubSubContractFactory,
  PubSubContractOptions,
} from './contract-types';

export function runPubSubContractTests(
  name: string,
  factory: PubSubContractFactory,
  options: PubSubContractOptions
): void {
  describe(`PubSub contract: ${name}`, () => {
    let env: PubSubContractEnv | undefined;

    beforeAll(async () => {
      env = await factory();
      bindContractIo(env.clock, env.timers);
    });

    afterAll(async () => {
      await env?.teardown();
      env = undefined;
    });

    const getEnv = (): PubSubContractEnv => {
      if (!env) throw new Error('contract env not initialized');
      return env;
    };

    registerCoreContractTests(getEnv);
    registerStatusContractTests(getEnv, options);
    registerPublishOnlyContractTests(getEnv);
  });
}
