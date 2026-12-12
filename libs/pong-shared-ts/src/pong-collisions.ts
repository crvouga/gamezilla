import type { PongConfig } from './pong-config';
import type { PongBall, PongPaddle, PongSide } from './pong-state';

type Collision = {
  readonly after: number;
  readonly kind: 'wall' | 'paddle' | 'point';
  readonly side: PongSide;
};
export type PongMotion = {
  readonly curve: number;
  readonly ball: PongBall;
  readonly scorer: PongSide | null;
  readonly walls: number;
  readonly paddles: number;
};
type PaddleMotion = {
  readonly curve?: number | undefined;
  readonly before: Readonly<Record<PongSide, PongPaddle>>;
  readonly after: Readonly<Record<PongSide, PongPaddle>>;
};

type CollisionTiming = { elapsed: number; remaining: number; seconds: number };

function wallCollisions(ball: PongBall, config: PongConfig): Collision[] {
  if (ball.vy === 0) return [];
  const wall =
    ball.vy < 0 ? config.ballRadius : config.height - config.ballRadius;
  return [{ after: (wall - ball.y) / ball.vy, kind: 'wall', side: 'left' }];
}

function paddleContact(
  ball: PongBall,
  config: PongConfig,
  motion: PaddleMotion,
  timing: { elapsed: number; after: number; seconds: number; side: PongSide }
): boolean {
  const progress = Math.min(
    1,
    (timing.elapsed + timing.after) / timing.seconds
  );
  const paddle = motion.before[timing.side];
  const paddleY =
    paddle.y + (motion.after[timing.side].y - paddle.y) * progress;
  return (
    Math.abs(ball.y + ball.vy * timing.after - paddleY) <=
    config.paddleHeight / 2 + config.ballRadius
  );
}

function horizontalCollisions(
  ball: PongBall,
  config: PongConfig,
  motion: PaddleMotion,
  timing: CollisionTiming
): Collision[] {
  if (ball.vx === 0) return [];
  const side: PongSide = ball.vx < 0 ? 'left' : 'right';
  const sign = side === 'left' ? 1 : -1;
  const center =
    side === 'left' ? config.paddleInset : config.width - config.paddleInset;
  const face = center + sign * (config.paddleWidth / 2 + config.ballRadius);
  const after = (face - ball.x) / ball.vx;
  const collisions: Collision[] = [];
  if (
    paddleContact(ball, config, motion, {
      elapsed: timing.elapsed,
      after,
      seconds: timing.seconds,
      side,
    })
  )
    collisions.push({ after, kind: 'paddle', side });
  const goal =
    side === 'left' ? -config.ballRadius : config.width + config.ballRadius;
  collisions.push({
    after: (goal - ball.x) / ball.vx,
    kind: 'point',
    side: side === 'left' ? 'right' : 'left',
  });
  return collisions;
}

function upcomingCollision(
  ball: PongBall,
  config: PongConfig,
  motion: PaddleMotion,
  timing: CollisionTiming
): Collision | null {
  const candidates = [
    ...wallCollisions(ball, config),
    ...horizontalCollisions(ball, config, motion, timing),
  ];
  return (
    candidates
      .filter(
        (collision) =>
          collision.after >= 0 && collision.after <= timing.remaining
      )
      .sort((a, b) => a.after - b.after)[0] ?? null
  );
}

function bounceFromPaddle(
  ball: PongBall,
  collision: Collision,
  config: PongConfig,
  paddleY: number
): PongBall {
  const offset = Math.max(
    -1,
    Math.min(1, (ball.y - paddleY) / (config.paddleHeight / 2))
  );
  const slope = offset * config.maxBounceSlope;
  const speed = Math.min(
    config.maxBallSpeed,
    Math.hypot(ball.vx, ball.vy) + config.hitAcceleration
  );
  const horizontal = speed / Math.sqrt(1 + slope * slope);
  return {
    ...ball,
    vx: collision.side === 'left' ? horizontal : -horizontal,
    vy: horizontal * slope,
  };
}

export function movePongBall(
  ball: PongBall,
  config: PongConfig,
  motion: PaddleMotion,
  seconds: number
): PongMotion {
  let current = ball;
  let curve = motion.curve ?? 0;
  let remaining = seconds;
  let walls = 0;
  let paddles = 0;
  for (
    let count = 0;
    count < config.maxCollisionsPerTick && remaining > 0;
    count++
  ) {
    const collision = upcomingCollision(current, config, motion, {
      elapsed: seconds - remaining,
      remaining,
      seconds,
    });
    const travel = collision?.after ?? remaining;
    current = {
      ...current,
      x: current.x + current.vx * travel,
      y: current.y + current.vy * travel,
    };
    remaining -= travel;
    if (collision === null) break;
    if (collision.kind === 'point')
      return { ball: current, scorer: collision.side, walls, paddles, curve };
    if (collision.kind === 'wall') {
      current = {
        ...current,
        y:
          current.vy < 0
            ? config.ballRadius
            : config.height - config.ballRadius,
        vy: -current.vy,
      };
      walls++;
      curve = -curve;
    } else {
      const side = collision.side;
      const progress = (seconds - remaining) / seconds;
      const paddleY =
        motion.before[side].y +
        (motion.after[side].y - motion.before[side].y) * progress;
      current = bounceFromPaddle(current, collision, config, paddleY);
      curve = contactSpin(motion, side, seconds, config);
      paddles++;
    }
  }
  return { ball: current, scorer: null, walls, paddles, curve };
}

function contactSpin(
  motion: PaddleMotion,
  side: PongSide,
  seconds: number,
  config: PongConfig
): number {
  if (motion.curve === undefined) return 0;
  const displacement = motion.after[side].y - motion.before[side].y;
  return Math.max(
    -1,
    Math.min(1, displacement / (seconds * config.paddleSpeed))
  );
}
