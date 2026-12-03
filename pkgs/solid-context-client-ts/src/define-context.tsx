import type { JSX } from '@solidjs/web';
import { createContext, type ParentProps, untrack, useContext } from 'solid-js';

export type DefinedContext<T> = {
  readonly Provider: (props: ParentProps<{ readonly value: T }>) => JSX.Element;
  readonly use: () => T;
  readonly useOptional: () => T | undefined;
};

export function defineContext<T>(name: string): DefinedContext<T> {
  const Ctx = createContext<T | null>(null);
  const use = (): T => {
    const value = useContext(Ctx);
    if (value === null) {
      throw new Error(
        `${name}: provider missing — wrap the tree with ${name}Provider`
      );
    }
    return value;
  };
  const useOptional = (): T | undefined => useContext(Ctx) ?? undefined;
  const Provider = (props: ParentProps<{ readonly value: T }>): JSX.Element => {
    const value = untrack(() => props.value);
    return <Ctx value={value}>{props.children}</Ctx>;
  };
  return { Provider, use, useOptional };
}
