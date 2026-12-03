export function lazySingleton<Value>(create: () => Value): () => Value {
  let built: { readonly value: Value } | null = null;
  return () => {
    if (built === null) built = { value: create() };
    return built.value;
  };
}
