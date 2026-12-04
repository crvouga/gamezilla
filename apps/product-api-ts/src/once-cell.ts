export type OnceCell<Value> = {
  readonly get: (make: () => Value) => Value;
};

export function createOnceCell<Value>(): OnceCell<Value> {
  let filled: { readonly value: Value } | undefined;
  return {
    get(make) {
      if (filled === undefined) filled = { value: make() };
      return filled.value;
    },
  };
}
