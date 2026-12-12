import type { BoardRulesPort } from './board-rules';
import type { TryMoveOk } from './game';
import { indexFromSquare } from './geometry';
import type { PremoveController } from './premove-controller';
import { createPremoveController } from './premove-controller';
import type { Move, PieceColor, Square } from './types';

export type PendingPromotion = {
  readonly from: Square;
  readonly to: Square;
  readonly color: PieceColor;
};

export type BoardPremmove = {
  readonly from: Square;
  readonly to: Square;
  readonly promotion?: NonNullable<Move['promotion']>;
};

export type BoardInteractionSnapshot = {
  readonly interactive: boolean;
  readonly selected: Square | null;
  readonly dragFrom: Square | null;
  readonly pendingPromotion: PendingPromotion | null;
  readonly premove: BoardPremmove | null;
  readonly premves: readonly BoardPremmove[];
  readonly legalTargets: readonly Square[];
};

export type DropOutcome =
  | { readonly kind: 'promotion'; readonly pending: PendingPromotion }
  | { readonly kind: 'illegal' }
  | { readonly kind: 'applied'; readonly result: TryMoveOk }
  | { readonly kind: 'premove'; readonly premove: BoardPremmove };

export type BoardInteractionHooks = {
  readonly onApplied?: (result: TryMoveOk) => void;
  readonly onIllegal?: (from: Square, to: Square) => void;
  readonly onSelect?: (square: Square) => void;
  readonly onPromotionCancel?: () => void;
};

const EMPTY_TARGETS: readonly Square[] = Object.freeze([]);

export class BoardInteraction {
  private snapshot: BoardInteractionSnapshot;
  private readonly listeners = new Set<() => void>();
  private premovesEnabled = false;
  private autoPromoteQueen = false;
  private playerColor: PieceColor | null = null;
  private readonly premoveCtl: PremoveController;

  constructor(
    private readonly rules: BoardRulesPort,
    private readonly hooks: BoardInteractionHooks = {},
    interactive = true,
    premoveMax = 5
  ) {
    this.premoveCtl = createPremoveController(premoveMax);
    this.snapshot = {
      interactive,
      selected: null,
      dragFrom: null,
      pendingPromotion: null,
      premove: null,
      premves: [],
      legalTargets: EMPTY_TARGETS,
    };
  }

  getSnapshot = (): BoardInteractionSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  setPremovesEnabled(enabled: boolean): void {
    if (this.premovesEnabled === enabled) return;
    this.premovesEnabled = enabled;
    if (enabled) return;

    const { selected, premove } = this.snapshot;
    const clearSelection = selected !== null && !this.ownsPiece(selected);
    if (!clearSelection && premove === null) return;

    this.premoveCtl.clear();
    this.publish({
      selected: clearSelection ? null : selected,
      premove: null,
      premves: [],
    });
  }

  setPremoveMax(max: number): void {
    this.premoveCtl.queue.setMax(max);
    this.publishPremoves();
  }

  private publishPremoves(): void {
    this.publish({
      premove: this.premoveCtl.current(),
      premves: this.premoveCtl.all(),
    });
  }

  setPlayerColor(color: PieceColor | null): void {
    this.playerColor = color;
  }

  setAutoPromoteQueen(enabled: boolean): void {
    this.autoPromoteQueen = enabled;
  }

  private publish(patch: Partial<BoardInteractionSnapshot>): void {
    const next = { ...this.snapshot, ...patch };
    const origin = next.selected ?? next.dragFrom;
    next.legalTargets =
      origin === null ? EMPTY_TARGETS : this.targetsFrom(origin);
    this.snapshot = next;
    for (const listener of [...this.listeners]) listener();
  }

  private targetsFrom(origin: Square): readonly Square[] {
    if (this.ownsPiece(origin)) return this.rules.legalTargetsFrom(origin);
    if (this.isPremovable(origin)) {
      return this.rules.premoveTargetsFrom(origin);
    }
    return EMPTY_TARGETS;
  }

  private ownsPiece(square: Square): boolean {
    return this.rules.ownsMovable(square);
  }

  private isPremovable(square: Square): boolean {
    return this.rules.isPremovable(
      square,
      this.playerColor,
      this.premovesEnabled
    );
  }

  setInteractive(interactive: boolean): void {
    if (interactive === this.snapshot.interactive) return;
    if (interactive) {
      this.publish({ interactive });
      return;
    }
    this.premoveCtl.clear();
    this.publish({
      interactive,
      selected: null,
      dragFrom: null,
      pendingPromotion: null,
      premove: null,
      premves: [],
    });
  }

  clear(opts?: { readonly retainPremmove?: boolean }): void {
    if (opts?.retainPremmove !== true) this.premoveCtl.clear();
    this.publish({
      selected: null,
      dragFrom: null,
      pendingPromotion: null,
      premove: this.premoveCtl.current(),
      premves: this.premoveCtl.all(),
    });
  }

  cancelAll(): void {
    const s = this.snapshot;
    const hadPromotion = s.pendingPromotion !== null;
    const idle =
      s.selected === null &&
      s.dragFrom === null &&
      !hadPromotion &&
      s.premves.length === 0;
    if (idle) return;
    this.premoveCtl.clear();
    this.publish({
      selected: null,
      dragFrom: null,
      pendingPromotion: null,
      premove: null,
      premves: [],
    });
    if (hadPromotion) this.hooks.onPromotionCancel?.();
  }

  private acceptsGestures(): boolean {
    return this.snapshot.interactive && this.snapshot.pendingPromotion === null;
  }

  tap(square: Square): void {
    if (!this.acceptsGestures()) return;
    const { selected, premove } = this.snapshot;
    if (selected === null) {
      this.tapWithoutSelection(square, premove);
      return;
    }
    this.tapWithSelection(selected, square);
  }

  private tapWithoutSelection(
    square: Square,
    premove: BoardPremmove | null
  ): void {
    const selectable = this.ownsPiece(square) || this.isPremovable(square);
    if (premove !== null && !selectable) {
      this.premoveCtl.clear();
      this.publishPremoves();
      return;
    }
    if (selectable) this.select(square);
  }

  private tapWithSelection(selected: Square, square: Square): void {
    if (square === selected) {
      this.publish({ selected: null });
      return;
    }
    if (this.reselects(square)) {
      this.select(square);
      return;
    }
    this.publish({ selected: null });
    this.drop(selected, square);
  }

  private select(square: Square): void {
    this.publish({ selected: square });
    this.hooks.onSelect?.(square);
  }

  private reselects(square: Square): boolean {
    if (this.snapshot.legalTargets.includes(square)) return false;
    return this.ownsPiece(square) || this.isPremovable(square);
  }

  canDrag(square: Square): boolean {
    if (!this.acceptsGestures()) return false;
    return this.ownsPiece(square) || this.isPremovable(square);
  }

  beginDrag(square: Square): boolean {
    if (!this.canDrag(square)) return false;
    this.publish({ dragFrom: square, selected: null });
    return true;
  }

  cancelDrag(): void {
    if (this.snapshot.dragFrom === null) return;
    this.publish({ dragFrom: null });
  }

  drop(from: Square, to: Square): DropOutcome {
    if (this.isPremovable(from) && !this.ownsPiece(from)) {
      const premove: BoardPremmove = { from, to };
      this.premoveCtl.enqueue(premove);
      this.publish({
        dragFrom: null,
        selected: null,
        premove: this.premoveCtl.current(),
        premves: this.premoveCtl.all(),
      });
      return { kind: 'premove', premove };
    }
    if (this.rules.moveRequiresPromotion(from, to)) {
      if (this.autoPromoteQueen) {
        return this.applyMove({ from, to, promotion: 'q' });
      }
      const position = this.rules.getPosition();
      const pending: PendingPromotion = {
        from,
        to,
        color: position[indexFromSquare(from)]?.color ?? this.rules.getTurn(),
      };
      this.publish({ dragFrom: null, pendingPromotion: pending });
      return { kind: 'promotion', pending };
    }
    return this.applyMove({ from, to });
  }

  private applyMove(move: Move): DropOutcome {
    const result = this.rules.tryMove(move);
    if (!result.ok) {
      this.publish({ dragFrom: null });
      this.hooks.onIllegal?.(move.from, move.to);
      return { kind: 'illegal' };
    }
    this.publish({
      dragFrom: null,
      pendingPromotion: null,
      premove: this.premoveCtl.current(),
      premves: this.premoveCtl.all(),
    });
    this.hooks.onApplied?.(result);
    return { kind: 'applied', result };
  }

  flushPremmove(): DropOutcome | null {
    if (this.premoveCtl.current() === null) return null;
    if (this.rules.getTurn() !== this.playerColor) return null;
    const queued = this.premoveCtl.shift();
    this.publishPremoves();
    if (queued === null) return null;
    if (!this.ownsPiece(queued.from)) return null;
    if (queued.promotion !== undefined) {
      return this.applyMove({
        from: queued.from,
        to: queued.to,
        promotion: queued.promotion,
      });
    }
    return this.drop(queued.from, queued.to);
  }

  pickPromotion(promotion: NonNullable<Move['promotion']>): boolean {
    const pending = this.snapshot.pendingPromotion;
    if (pending === null) return false;
    this.publish({ pendingPromotion: null });
    const result = this.rules.tryMove({
      from: pending.from,
      to: pending.to,
      promotion,
    });
    if (!result.ok) {
      this.hooks.onIllegal?.(pending.from, pending.to);
      return false;
    }
    this.hooks.onApplied?.(result);
    return true;
  }

  cancelPromotion(): void {
    if (this.snapshot.pendingPromotion === null) return;
    this.publish({ pendingPromotion: null });
    this.hooks.onPromotionCancel?.();
  }
}
