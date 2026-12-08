import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createComponent,
  createContext,
  createEffect,
  createMemo,
  useContext,
} from 'solid-js';
import {
  createPendingNavigation,
  type PendingNavigation,
  type PendingOperation,
} from './pending-navigation-state';

export const PendingNavigationContext = createContext<PendingNavigation | null>(
  null
);

type OperationScope = Pick<
  PendingNavigation,
  'blocked' | 'register' | 'pendingOperations'
>;
export const PendingOperationScopeContext =
  createContext<OperationScope | null>(null);

export function createPendingOperationScope(): OperationScope {
  const parent = useContext(PendingOperationScopeContext);
  const local = createPendingNavigation();
  return {
    blocked: local.blocked,
    pendingOperations: local.pendingOperations,
    register(operation: PendingOperation) {
      const unregister = local.register(operation);
      const unregisterParent = parent?.register(operation);
      return () => {
        unregister();
        unregisterParent?.();
      };
    },
  };
}

export function usePendingNavigation(): PendingNavigation | undefined {
  return useContext(PendingNavigationContext) ?? undefined;
}

export function usePendingOperation(
  pending: Accessor<boolean>,
  cancel: () => void
): void {
  const navigation = usePendingNavigation();
  const scope = useContext(PendingOperationScopeContext);
  createEffect(createMemo(pending), (isPending) => {
    if (!isPending) return undefined;
    const leaveNavigation = navigation?.register({ pending, cancel });
    const leaveScope = scope?.register({ pending, cancel });
    return () => {
      leaveNavigation?.();
      leaveScope?.();
    };
  });
}

export function useConfirmNavigation(): PendingNavigation['request'] {
  const navigation = usePendingNavigation();
  return (proceed, affected) => {
    if (navigation) navigation.request(proceed, affected);
    else proceed();
  };
}

export function PendingNavigationProvider(props: {
  children: JSX.Element;
}): JSX.Element {
  const navigation = createPendingNavigation();
  createEffect(
    () => navigation.blocked(),
    (blocked) => {
      if (!blocked) return undefined;
      const beforeUnload = (event: BeforeUnloadEvent): void => {
        if (navigation.pendingOperations().length > 0) event.preventDefault();
      };
      window.addEventListener('beforeunload', beforeUnload);
      return () => window.removeEventListener('beforeunload', beforeUnload);
    }
  );
  return createComponent(PendingNavigationContext, {
    value: navigation,
    get children() {
      return props.children;
    },
  });
}
