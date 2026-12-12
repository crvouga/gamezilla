type Standing = 'live' | 'over';

export class SpaceVisit {
  game = '';
  screen = '';
  readonly screens: string[] = [];
  readonly standings = new Map<string, Standing>();
  readonly spent = new Map<string, number>();

  enter(game: string, screen: string): void {
    if (this.game === game && this.screen === screen) return;
    if (this.game !== game) this.screens.length = 0;
    this.game = game;
    this.screen = screen;
    for (const [id, standing] of this.standings)
      if (standing === 'over') this.standings.delete(id);
  }

  shows(id: string, over: boolean): boolean {
    if (!over) {
      this.standings.set(id, 'live');
      return true;
    }
    if (!this.standings.has(id)) return false;
    this.standings.set(id, 'over');
    return true;
  }
}
