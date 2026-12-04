import type { Arbitrary } from 'fast-check';
import fc from 'fast-check';
import type { Gen } from './gen';
import type { Rng } from './rng';
import { createRng } from './rng';

type RandomGenOver = {
  clone(): RandomGenOver;
  next(): [number, RandomGenOver];
  unsafeNext(): number;
  getState(): readonly number[];
  unsafeJump(): void;
  jump(): RandomGenOver;
};

export function randomGeneratorOver(rng: Rng): RandomGenOver {
  const self: RandomGenOver = {
    clone() {
      return self;
    },
    next(): [number, RandomGenOver] {
      return [self.unsafeNext(), self];
    },
    unsafeNext(): number {
      return (rng.next() * 0x100000000) | 0;
    },
    getState(): readonly number[] {
      return [];
    },
    unsafeJump() {},
    jump() {
      return self;
    },
  };
  return self;
}

export function gen<T>(arbitrary: Arbitrary<T>): Gen<T> {
  return (rng) => {
    const random = new fc.Random(randomGeneratorOver(rng));
    return arbitrary.generate(random, undefined).value;
  };
}

export function arbitrary<T>(g: Gen<T>): Arbitrary<T> {
  return fc.noShrink(fc.maxSafeInteger().map((seed) => g(createRng(seed))));
}
