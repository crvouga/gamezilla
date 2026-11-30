export function polyfillDisposal(): void {
  for (const name of ['dispose', 'asyncDispose'] as const) {
    if (typeof Symbol[name] === 'symbol') continue;
    Object.defineProperty(Symbol, name, {
      value: Symbol.for(`Symbol.${name}`),
      configurable: true,
      enumerable: false,
      writable: false,
    });
  }
}
