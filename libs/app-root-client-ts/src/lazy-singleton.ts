/** Builds the value on first call and returns that same value on every later call. */
export function lazySingleton<Value>(create: () => Value): () => Value {
  let built: { readonly value: Value } | null = null;
  return () => {
    if (built === null) built = { value: create() };
    return built.value;
  };
}
