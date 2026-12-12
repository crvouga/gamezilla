const IRREGULAR_THEME_LABELS: Readonly<Record<string, string>> = {
  mate: 'Checkmate',
  attackingF2F7: 'Attacking f2 or f7',
  xRayAttack: 'X-ray attack',
  superGM: 'Super GM',
  underPromotion: 'Underpromotion',
  anastasiaMate: "Anastasia's mate",
  bodenMate: "Boden's mate",
  morphysMate: "Morphy's mate",
  pillsburysMate: "Pillsbury's mate",
  swallowstailMate: "Swallow's tail mate",
};

export function formatChessPuzzleThemeLabel(themeId: string): string {
  const irregular = IRREGULAR_THEME_LABELS[themeId];
  if (irregular !== undefined) return irregular;
  const spaced = themeId
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
