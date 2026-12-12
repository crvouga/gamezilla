export function browsePly(
  ply: number,
  last: number,
  seek: (ply: number) => void
) {
  const targets = {
    start: 0,
    back: Math.max(0, ply - 1),
    forward: Math.min(last, ply + 1),
    end: last,
  };
  return (direction: keyof typeof targets) => {
    const target = targets[direction];
    if (target !== ply) seek(target);
  };
}
