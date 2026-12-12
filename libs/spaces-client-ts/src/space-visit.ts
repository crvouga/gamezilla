import { createSignal } from 'solid-js';

type Standing = 'live' | 'over';

export class SpaceVisit {
  game = '';
  screen = '';
  readonly standings = new Map<string, Standing>();
  readonly spent = new Map<string, number>();
  private readonly changes = createSignal(0);

  private changed(): void {
    this.changes[1]((count) => count + 1);
  }

  enter(game: string, screen: string): void {
    if (this.game === game && this.screen === screen) return;
    this.game = game;
    this.screen = screen;
    for (const [id, standing] of this.standings)
      if (standing === 'over') this.standings.delete(id);
    this.changed();
  }

  shows(id: string, over: boolean): boolean {
    this.changes[0]();
    if (!over) {
      this.standings.set(id, 'live');
      return true;
    }
    if (!this.standings.has(id)) return false;
    this.standings.set(id, 'over');
    return true;
  }

  dismiss(id: string): void {
    if (this.standings.delete(id)) this.changed();
  }
}
