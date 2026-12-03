let saved: typeof Event | undefined;

export function rememberNativeEvent(
  ctor: typeof Event | undefined
): typeof Event | undefined {
  const previous = saved;
  saved = ctor;
  return previous;
}

export function eventConstructor(
  view: Window | { readonly Event: typeof Event }
): typeof Event {
  return saved ?? (view as { readonly Event: typeof Event }).Event;
}
