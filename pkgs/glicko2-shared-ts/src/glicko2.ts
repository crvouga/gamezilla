export const GLICKO2_DEFAULT_RATING = 1500;
export const GLICKO2_DEFAULT_RD = 350;
export const GLICKO2_DEFAULT_VOLATILITY = 0.06;
export const GLICKO2_DEFAULT_TAU = 0.5;
export const GLICKO2_DEFAULT_EPSILON = 0.000001;
export const GLICKO2_SCALE = 173.7178;

const MAX_BRACKET_STEPS = 100;
const MAX_ILLINOIS_STEPS = 100;

export type Glicko2Rating = {
  readonly rating: number;
  readonly rd: number;
  readonly volatility: number;
};

export type Glicko2Score = number;

export type Glicko2Result = {
  readonly opponentRating: number;
  readonly opponentRd: number;
  readonly score: Glicko2Score;
};

export type Glicko2Options = {
  readonly tau?: number;
  readonly epsilon?: number;
  readonly maxRd?: number;
  readonly minRd?: number;
};

export const GLICKO2_DEFAULT: Glicko2Rating = {
  rating: GLICKO2_DEFAULT_RATING,
  rd: GLICKO2_DEFAULT_RD,
  volatility: GLICKO2_DEFAULT_VOLATILITY,
};

type Scaled = { readonly mu: number; readonly phi: number };

function toScaled(rating: Glicko2Rating): Scaled {
  return {
    mu: (rating.rating - GLICKO2_DEFAULT_RATING) / GLICKO2_SCALE,
    phi: rating.rd / GLICKO2_SCALE,
  };
}

function gOf(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function expectedScore(mu: number, opponent: Scaled): number {
  return 1 / (1 + Math.exp(-gOf(opponent.phi) * (mu - opponent.mu)));
}

export function glicko2ExpectedScore(
  player: Glicko2Rating,
  opponent: Glicko2Rating
): number {
  return expectedScore(toScaled(player).mu, toScaled(opponent));
}

type Accumulated = {
  readonly v: number;
  readonly sum: number;
};

function accumulate(
  mu: number,
  results: readonly Glicko2Result[]
): Accumulated {
  let inverseV = 0;
  let sum = 0;
  for (const result of results) {
    const opponent: Scaled = {
      mu: (result.opponentRating - GLICKO2_DEFAULT_RATING) / GLICKO2_SCALE,
      phi: result.opponentRd / GLICKO2_SCALE,
    };
    const g = gOf(opponent.phi);
    const e = expectedScore(mu, opponent);
    inverseV += g * g * e * (1 - e);
    sum += g * (result.score - e);
  }
  return { v: 1 / inverseV, sum };
}

type VolatilityArgs = {
  readonly phi: number;
  readonly v: number;
  readonly delta: number;
  readonly volatility: number;
  readonly tau: number;
  readonly epsilon: number;
};

function volatilityF(args: VolatilityArgs, x: number): number {
  const { phi, v, delta, volatility, tau } = args;
  const ex = Math.exp(x);
  const phiSq = phi * phi;
  const deltaSq = delta * delta;
  const denominator = 2 * (phiSq + v + ex) * (phiSq + v + ex);
  const a = Math.log(volatility * volatility);
  return (
    (ex * (deltaSq - phiSq - v - ex)) / denominator - (x - a) / (tau * tau)
  );
}

function lowerBound(args: VolatilityArgs, a: number): number {
  for (let k = 1; k < MAX_BRACKET_STEPS; k += 1) {
    const bound = a - k * args.tau;
    if (volatilityF(args, bound) < 0) continue;
    return bound;
  }
  return a - MAX_BRACKET_STEPS * args.tau;
}

function solveVolatility(args: VolatilityArgs): number {
  const a = Math.log(args.volatility * args.volatility);
  const deltaSq = args.delta * args.delta;
  const phiSq = args.phi * args.phi;
  let lo = a;
  let hi =
    deltaSq > phiSq + args.v
      ? Math.log(deltaSq - phiSq - args.v)
      : lowerBound(args, a);
  let fLo = volatilityF(args, lo);
  let fHi = volatilityF(args, hi);
  for (let steps = 0; steps < MAX_ILLINOIS_STEPS; steps += 1) {
    if (Math.abs(hi - lo) <= args.epsilon) break;
    const mid = lo + ((lo - hi) * fLo) / (fHi - fLo);
    const fMid = volatilityF(args, mid);
    if (fMid * fHi <= 0) {
      lo = hi;
      fLo = fHi;
    } else {
      fLo /= 2;
    }
    hi = mid;
    fHi = fMid;
  }
  return Math.exp(hi / 2);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function glicko2Decay(
  player: Glicko2Rating,
  options?: Glicko2Options
): Glicko2Rating {
  const { phi } = toScaled(player);
  const phiStar = Math.sqrt(phi * phi + player.volatility * player.volatility);
  return {
    rating: player.rating,
    rd: clamp(
      phiStar * GLICKO2_SCALE,
      options?.minRd ?? 0,
      options?.maxRd ?? GLICKO2_DEFAULT_RD
    ),
    volatility: player.volatility,
  };
}

export function glicko2Update(
  player: Glicko2Rating,
  results: readonly Glicko2Result[],
  options?: Glicko2Options
): Glicko2Rating {
  if (results.length === 0) return glicko2Decay(player, options);
  const tau = options?.tau ?? GLICKO2_DEFAULT_TAU;
  const epsilon = options?.epsilon ?? GLICKO2_DEFAULT_EPSILON;
  const { mu, phi } = toScaled(player);
  const { v, sum } = accumulate(mu, results);
  const delta = v * sum;
  const volatility = solveVolatility({
    phi,
    v,
    delta,
    volatility: player.volatility,
    tau,
    epsilon,
  });
  const phiStar = Math.sqrt(phi * phi + volatility * volatility);
  const phiPrime = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muPrime = mu + phiPrime * phiPrime * sum;
  return {
    rating: muPrime * GLICKO2_SCALE + GLICKO2_DEFAULT_RATING,
    rd: clamp(
      phiPrime * GLICKO2_SCALE,
      options?.minRd ?? 0,
      options?.maxRd ?? GLICKO2_DEFAULT_RD
    ),
    volatility,
  };
}
