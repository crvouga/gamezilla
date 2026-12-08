import { createContext, useContext } from 'solid-js';
import type { SwipeDismissHandle } from '../use-swipe-dismiss';

export type ModalDismissSwipe = Pick<
  SwipeDismissHandle,
  'surfaceRef' | 'style' | 'attrs'
>;

export const ModalDismissContext = createContext<ModalDismissSwipe | null>(
  null
);

export function useModalDismissSwipe(): ModalDismissSwipe | null {
  return useContext(ModalDismissContext);
}
