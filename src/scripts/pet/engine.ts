import type {
  Bounds,
  EngineSnapshot,
  PetState,
  ProjectileState,
  SpriteSlot,
  Vec2,
} from './types';

const GRAVITY = 1150;
const RESTITUTION = 0.56;
const HORIZONTAL_DAMPING = 0.86;
const MAX_DT = 0.05;
const CATCH_RADIUS = 28;
const CHASE_TIME_CAP = 6.5;
const CELEBRATE_TIME = 1.8;
const SWIPE_OVERRIDE_TIME = 0.9;
const MAX_TILT_DEG = 14;

type Transition = readonly [PetState, number];

const TRANSITIONS: Record<PetState, readonly Transition[]> = {
  idle: [
    ['walk', 50],
    ['run', 18],
    ['jump', 12],
    ['sleep', 20],
  ],
  walk: [
    ['idle', 55],
    ['jump', 15],
    ['run', 15],
    ['sleep', 15],
  ],
  run: [
    ['idle', 50],
    ['walk', 25],
    ['jump', 15],
    ['sleep', 10],
  ],
  jump: [
    ['idle', 60],
    ['walk', 40],
  ],
  sleep: [
    ['idle', 70],
    ['walk', 30],
  ],
  chase: [
    ['idle', 65],
    ['walk', 35],
  ],
};

interface Projectile {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  landed: boolean;
  bounces: number;
  targetX: number;
  targetY: number;
}

export interface EngineOptions {
  bounds: Bounds;
  initialPosition?: Vec2 | null;
  onCatch?: (x: number, y: number) => void;
}

export function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

export function randomRange(min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.random() * (max - min);
}

function sanitizeBounds(bounds: Bounds): Bounds {
  let { minX, maxX, minY, maxY } = bounds;
  if (maxX < minX) {
    const mid = (minX + maxX) / 2;
    minX = mid;
    maxX = mid;
  }
  if (maxY < minY) {
    const mid = (minY + maxY) / 2;
    minY = mid;
    maxY = mid;
  }
  return { minX, maxX, minY, maxY };
}

function pickWeighted(transitions: readonly Transition[]): PetState {
  const total = transitions.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [state, weight] of transitions) {
    roll -= weight;
    if (roll <= 0) return state;
  }
  return transitions[transitions.length - 1]?.[0] ?? 'idle';
}

function emptyProjectile(): Projectile {
  return {
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rotation: 0,
    landed: false,
    bounces: 0,
    targetX: 0,
    targetY: 0,
  };
}

export class PixelPetEngine {
  private bounds: Bounds;
  private exclusions: Bounds[] = [];
  private parked = false;
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private facing: 1 | -1 = 1;
  private state: PetState = 'idle';
  private stateElapsed = 0;
  private stateDuration = 3;
  private speed = 0;
  private chaseSpeed = 300;
  private target: Vec2 = { x: 0, y: 0 };
  private afterCelebration = false;

  private jumpDuration = 0;
  private jumpHeight = 0;

  private settleRemaining = 0;
  private settleDuration = 0;
  private settleHeight = 0;

  private swipeRemaining = 0;
  private celebrateRemaining = 0;

  private dragging = false;
  private dragTiltDeg = 0;
  private dragLastX = 0;
  private dragLastTime = 0;
  private hasDragTime = false;

  private reducedMotion = false;
  private projectile: Projectile = emptyProjectile();
  private onCatch?: (x: number, y: number) => void;

  constructor(options: EngineOptions) {
    this.bounds = sanitizeBounds(options.bounds);
    this.onCatch = options.onCatch;

    const { minX, maxX, minY, maxY } = this.bounds;
    const initial = options.initialPosition;
    const startX = initial && Number.isFinite(initial.x) ? initial.x : maxX;
    const startY =
      initial && Number.isFinite(initial.y)
        ? initial.y
        : minY + (maxY - minY) * 0.67;
    this.x = clamp(startX, minX, maxX);
    this.y = clamp(startY, minY, maxY);
    this.target = { x: this.x, y: this.y };
    this.stateDuration = randomRange(2.2, 4.8);
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  /** Anchor-space rectangles the pet may never overlap (prose, TOC, star card). */
  setExclusions(rects: Bounds[]): void {
    this.exclusions = rects.map((r) => ({ ...r }));
    const pos = this.resolveExclusions(this.x, this.y);
    this.x = pos.x;
    this.y = pos.y;
    const { minX, maxX, minY, maxY } = this.bounds;
    this.target.x = clamp(this.target.x, minX, maxX);
    this.target.y = clamp(this.target.y, minY, maxY);
    if (this.isBlocked(this.target.x, this.target.y)) this.target = { x: this.x, y: this.y };
    if (this.projectile.active) {
      const t = this.resolveExclusions(this.projectile.targetX, this.projectile.targetY);
      this.projectile.targetX = t.x;
      this.projectile.targetY = t.y;
    }
  }

  /** Quietly tuck the pet into a corner and sleep there until unpark() or throwStar(). */
  parkAt(x: number, y: number): void {
    const pos = this.resolveExclusions(x, y);
    this.x = pos.x;
    this.y = pos.y;
    this.vx = 0;
    this.vy = 0;
    this.target = { x: this.x, y: this.y };
    this.state = 'sleep';
    this.stateElapsed = 0;
    this.stateDuration = Number.POSITIVE_INFINITY;
    this.parked = true;
    this.dragging = false;
    this.dragTiltDeg = 0;
    this.projectile.active = false;
    this.settleRemaining = 0;
    this.celebrateRemaining = 0;
    this.afterCelebration = false;
    this.swipeRemaining = 0;
  }

  unpark(): void {
    if (!this.parked) return;
    this.parked = false;
    this.state = 'idle';
    this.stateElapsed = 0;
    this.stateDuration = randomRange(2.2, 4.8);
    this.target = { x: this.x, y: this.y };
  }

  isBlocked(x: number, y: number): boolean {
    return this.exclusions.some((e) => x > e.minX && x < e.maxX && y > e.minY && y < e.maxY);
  }

  private resolveExclusions(x: number, y: number): Vec2 {
    const { minX, maxX, minY, maxY } = this.bounds;
    let px = x;
    let py = y;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const e of this.exclusions) {
        if (px > e.minX && px < e.maxX && py > e.minY && py < e.maxY) {
          // Try every edge, keeping only candidates that stay inside bounds AND clear this exclusion.
          const candidates: { x: number; y: number; d: number }[] = [];
          const push = (cx: number, cy: number) => {
            const bx = clamp(cx, minX, maxX);
            const by = clamp(cy, minY, maxY);
            const stillInside = bx > e.minX && bx < e.maxX && by > e.minY && by < e.maxY;
            if (stillInside) return;
            candidates.push({ x: bx, y: by, d: Math.hypot(bx - px, by - py) });
          };
          push(e.minX, py);
          push(e.maxX, py);
          push(px, e.minY);
          push(px, e.maxY);
          if (candidates.length === 0) continue;
          candidates.sort((a, b) => a.d - b.d);
          px = candidates[0].x;
          py = candidates[0].y;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return { x: clamp(px, minX, maxX), y: clamp(py, minY, maxY) };
  }

  clampToBounds(bounds: Bounds): void {
    this.bounds = sanitizeBounds(bounds);
    const { minX, maxX, minY, maxY } = this.bounds;
    this.x = clamp(this.x, minX, maxX);
    this.y = clamp(this.y, minY, maxY);
    const resolved = this.resolveExclusions(this.x, this.y);
    this.x = resolved.x;
    this.y = resolved.y;
    this.target.x = clamp(this.target.x, minX, maxX);
    this.target.y = clamp(this.target.y, minY, maxY);
    if (this.isBlocked(this.target.x, this.target.y)) this.target = { x: this.x, y: this.y };

    const p = this.projectile;
    if (p.active) {
      p.targetX = clamp(p.targetX, minX, maxX);
      p.targetY = clamp(p.targetY, minY, maxY);
      const rt = this.resolveExclusions(p.targetX, p.targetY);
      p.targetX = rt.x;
      p.targetY = rt.y;
      p.x = clamp(p.x, minX, maxX);
      p.y = clamp(p.y, minY, Math.max(minY, p.targetY));
      if (p.landed) {
        p.y = p.targetY;
        p.vx = 0;
        p.vy = 0;
      }
    }
  }

  getActiveSpriteSlot(): SpriteSlot {
    if (this.reducedMotion || this.dragging) return 'idle';
    if (this.swipeRemaining > 0) return 'swipe';
    if (this.celebrateRemaining > 0) return 'withBall';

    switch (this.state) {
      case 'walk':
        return 'walk';
      case 'run':
        return 'run';
      case 'chase':
        return 'chase';
      case 'sleep':
        return 'sleep';
      case 'jump':
        return Math.hypot(this.vx, this.vy) > 6 ? 'run' : 'idle';
      case 'idle':
      default:
        return 'idle';
    }
  }

  getSnapshot(): EngineSnapshot {
    const p = this.projectile;
    const projectile: ProjectileState = {
      active: p.active,
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      rotation: p.rotation,
      landed: p.landed,
      bounces: p.bounces,
    };

    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      facing: this.facing,
      state: this.state,
      spriteSlot: this.getActiveSpriteSlot(),
      jumpOffsetY: this.getJumpOffsetY(),
      dragTiltDeg: this.dragTiltDeg,
      dragging: this.dragging,
      zzz: this.state === 'sleep',
      celebrating: this.celebrateRemaining > 0,
      projectile,
    };
  }

  throwStar(targetX?: number, targetY?: number): void {
    const { minX, maxX, minY, maxY } = this.bounds;
    let tx = clamp(
      targetX !== undefined && Number.isFinite(targetX)
        ? targetX
        : randomRange(minX + 16, maxX - 16),
      minX,
      maxX,
    );
    let ty = clamp(
      targetY !== undefined && Number.isFinite(targetY)
        ? targetY
        : randomRange(minY + 16, maxY - 16),
      minY,
      maxY,
    );
    const resolvedTarget = this.resolveExclusions(tx, ty);
    tx = resolvedTarget.x;
    ty = resolvedTarget.y;

    const midX = (minX + maxX) / 2;
    const startX = tx > midX ? Math.min(maxX, minX + 14) : Math.max(minX, maxX - 14);
    let startY = Math.max(84, minY - 44);
    if (startY > ty - 16) startY = Math.max(78, ty - 16);
    const dy = Math.max(24, ty - startY);
    startY = ty - dy;

    const t1 = clamp(Math.sqrt((2 * dy) / GRAVITY) * 1.15, 0.32, 0.9);
    const vy0 = (dy - 0.5 * GRAVITY * t1 * t1) / t1;
    const firstImpact = vy0 + GRAVITY * t1;

    // Match the bounce sequence in updateProjectile() so the star settles at tx.
    let horizontalFactor = t1;
    let impact = firstImpact;
    let bounces = 0;
    let hScale = 1;
    while (bounces < 3 && impact > 70) {
      bounces += 1;
      impact *= RESTITUTION;
      hScale *= HORIZONTAL_DAMPING;
      horizontalFactor += hScale * ((2 * impact) / GRAVITY);
    }

    const vx0 =
      horizontalFactor > 0.0001 ? (tx - startX) / horizontalFactor : 0;

    this.projectile = {
      active: true,
      x: startX,
      y: startY,
      vx: vx0,
      vy: vy0,
      rotation: 0,
      landed: false,
      bounces: 0,
      targetX: tx,
      targetY: ty,
    };

    this.parked = false;
    this.dragging = false;
    this.swipeRemaining = 0;
    this.celebrateRemaining = 0;
    this.settleRemaining = 0;
    this.afterCelebration = false;
    this.enterState('chase');
  }

  triggerHappyHop(): void {
    this.swipeRemaining = SWIPE_OVERRIDE_TIME;
    this.afterCelebration = false;
    this.settleRemaining = 0;
    this.enterState('jump');
  }

  beginDrag(): void {
    this.parked = false;
    this.dragging = true;
    this.dragTiltDeg = 0;
    this.dragLastX = this.x;
    this.dragLastTime = 0;
    this.hasDragTime = false;
    this.vx = 0;
    this.vy = 0;
    this.swipeRemaining = 0;
    this.celebrateRemaining = 0;
    this.afterCelebration = false;
    this.settleRemaining = 0;
    this.projectile.active = false;
    this.state = 'idle';
    this.stateElapsed = 0;
    this.stateDuration = randomRange(2.2, 4.8);
    this.target = { x: this.x, y: this.y };
  }

  moveDrag(x: number, y: number, timeMs?: number): void {
    const { minX, maxX, minY, maxY } = this.bounds;
    const rawDx = x - this.dragLastX;
    let dvx: number;
    if (timeMs !== undefined && Number.isFinite(timeMs)) {
      if (this.hasDragTime) {
        const dt = Math.max(0.008, (timeMs - this.dragLastTime) / 1000);
        dvx = rawDx / dt;
      } else {
        dvx = rawDx / 0.016;
      }
      this.dragLastTime = timeMs;
      this.hasDragTime = true;
    } else {
      dvx = rawDx / 0.016;
    }
    this.dragLastX = x;
    this.dragTiltDeg = clamp(dvx * 0.04, -MAX_TILT_DEG, MAX_TILT_DEG);

    const nx = clamp(x, minX, maxX);
    const ny = clamp(y, minY, maxY);
    const resolved = this.resolveExclusions(nx, ny);
    const dx = resolved.x - this.x;
    this.x = resolved.x;
    this.y = resolved.y;
    this.target.x = resolved.x;
    this.target.y = resolved.y;
    if (Math.abs(dx) > 0.75) this.facing = dx >= 0 ? 1 : -1;
  }

  endDrag(): void {
    if (!this.dragging) return;
    this.dragging = false;
    this.dragTiltDeg = 0;

    const { minX, maxX, minY, maxY } = this.bounds;
    this.x = clamp(this.x, minX, maxX);
    this.y = clamp(this.y, minY, maxY);
    const resolved = this.resolveExclusions(this.x, this.y);
    this.x = resolved.x;
    this.y = resolved.y;
    this.target = { x: this.x, y: this.y };
    this.vx = 0;
    this.vy = 0;

    this.settleDuration = 0.26;
    this.settleRemaining = this.settleDuration;
    this.settleHeight = 12;

    this.state = 'idle';
    this.stateElapsed = 0;
    this.stateDuration = randomRange(2.2, 4.8);
    this.afterCelebration = false;
  }

  update(dt: number): EngineSnapshot {
    if (this.dragging || this.parked) return this.getSnapshot();
    if (!Number.isFinite(dt) || dt <= 0) return this.getSnapshot();
    const step = Math.min(dt, MAX_DT);

    this.swipeRemaining = Math.max(0, this.swipeRemaining - step);
    if (this.celebrateRemaining > 0) {
      this.celebrateRemaining = Math.max(0, this.celebrateRemaining - step);
    }
    this.updateSettle(step);
    this.updateProjectile(step);
    this.updateState(step);
    if (Math.abs(this.vx) > 6) this.facing = this.vx > 0 ? 1 : -1;

    return this.getSnapshot();
  }

  private getJumpOffsetY(): number {
    let jump = 0;
    if (this.state === 'jump' && this.jumpDuration > 0) {
      const t = clamp(this.stateElapsed / this.jumpDuration, 0, 1);
      jump = -4 * this.jumpHeight * t * (1 - t);
    }
    let settle = 0;
    if (this.settleRemaining > 0 && this.settleDuration > 0) {
      const t = 1 - clamp(this.settleRemaining / this.settleDuration, 0, 1);
      settle = -4 * this.settleHeight * t * (1 - t);
    }
    return jump + settle;
  }

  private updateSettle(step: number): void {
    if (this.settleRemaining > 0) {
      this.settleRemaining = Math.max(0, this.settleRemaining - step);
    }
  }

  private updateProjectile(step: number): void {
    const p = this.projectile;
    if (!p.active || p.landed) return;

    const { minX, maxX } = this.bounds;
    const floorY = Math.max(this.bounds.minY, p.targetY);
    let remaining = step;
    let guard = 0;

    while (remaining > 1e-6 && !p.landed && guard < 8) {
      guard += 1;
      let dt = remaining;
      if (p.y <= floorY) {
        const disc = p.vy * p.vy + 2 * GRAVITY * (floorY - p.y);
        if (disc >= 0) {
          const tHit = (-p.vy + Math.sqrt(disc)) / GRAVITY;
          if (tHit > 0 && tHit < dt) dt = tHit;
        }
      } else {
        dt = 0;
      }
      if (dt <= 0) break;

      const nextX = p.x + p.vx * dt;
      if ((nextX < minX && p.vx < 0) || (nextX > maxX && p.vx > 0)) {
        const wallX = nextX < minX ? minX : maxX;
        const tWall = p.vx !== 0 ? (wallX - p.x) / p.vx : 0;
        if (tWall > 0 && tWall < dt) {
          p.rotation = (p.rotation + tWall * 520 * (p.vx >= 0 ? 1 : -1)) % 360;
          p.y += p.vy * tWall + 0.5 * GRAVITY * tWall * tWall;
          p.vy += GRAVITY * tWall;
          p.x = wallX;
          p.vx = -p.vx;
          remaining -= tWall;
          continue;
        }
      }

      p.rotation = (p.rotation + dt * 520 * (p.vx >= 0 ? 1 : -1)) % 360;
      p.x = nextX;
      p.y += p.vy * dt + 0.5 * GRAVITY * dt * dt;
      p.vy += GRAVITY * dt;
      remaining -= dt;

      if (p.x < minX) {
        p.x = minX;
        p.vx = Math.abs(p.vx);
      } else if (p.x > maxX) {
        p.x = maxX;
        p.vx = -Math.abs(p.vx);
      }

      if (p.y >= floorY - 1e-4 && p.vy > 0) {
        p.y = floorY;
        const impact = p.vy;
        if (p.bounces < 3 && impact > 70) {
          p.bounces += 1;
          p.vy = -impact * RESTITUTION;
          p.vx *= HORIZONTAL_DAMPING;
        } else {
          p.vx = 0;
          p.vy = 0;
          p.landed = true;
        }
      }
    }
  }

  private updateState(step: number): void {
    this.stateElapsed += step;

    switch (this.state) {
      case 'idle': {
        const decay = Math.exp(-10 * step);
        this.vx *= decay;
        this.vy *= decay;
        if (Math.abs(this.vx) < 0.5) this.vx = 0;
        if (Math.abs(this.vy) < 0.5) this.vy = 0;
        if (this.stateElapsed >= this.stateDuration) {
          if (this.afterCelebration) {
            this.afterCelebration = false;
            this.enterState(pickWeighted(TRANSITIONS.chase));
          } else {
            this.enterState(pickWeighted(TRANSITIONS.idle));
          }
        }
        break;
      }
      case 'walk':
      case 'run': {
        const arrived = this.moveTowardTarget(step);
        if (arrived || this.stateElapsed >= this.stateDuration) {
          this.enterState(pickWeighted(TRANSITIONS[this.state]));
        }
        break;
      }
      case 'jump': {
        this.integratePosition(step, 'reflect');
        if (this.stateElapsed >= this.stateDuration) {
          if (this.projectile.active) {
            this.enterState('chase');
          } else {
            this.enterState(pickWeighted(TRANSITIONS.jump));
          }
        }
        break;
      }
      case 'sleep': {
        this.vx = 0;
        this.vy = 0;
        if (this.stateElapsed >= this.stateDuration) {
          this.enterState(pickWeighted(TRANSITIONS.sleep));
        }
        break;
      }
      case 'chase': {
        this.updateChase(step);
        break;
      }
    }
  }

  private updateChase(step: number): void {
    const p = this.projectile;
    if (!p.active) {
      this.enterState(pickWeighted(TRANSITIONS.chase));
      return;
    }

    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.5) {
      const desiredVx = (dx / dist) * this.chaseSpeed;
      const desiredVy = (dy / dist) * this.chaseSpeed;
      const k = 1 - Math.exp(-9 * step);
      this.vx += (desiredVx - this.vx) * k;
      this.vy += (desiredVy - this.vy) * k;
    }

    this.integratePosition(step, 'clamp');

    const catchable = p.landed || p.bounces >= 1;
    if ((catchable && dist <= CATCH_RADIUS) || this.stateElapsed >= CHASE_TIME_CAP) {
      this.catchProjectile();
    }
  }

  private catchProjectile(): void {
    const p = this.projectile;
    p.active = false;
    p.vx = 0;
    p.vy = 0;
    p.landed = true;

    this.celebrateRemaining = CELEBRATE_TIME;
    this.state = 'idle';
    this.stateElapsed = 0;
    this.stateDuration = CELEBRATE_TIME;
    this.afterCelebration = true;
    this.vx = 0;
    this.vy = 0;
    this.target = { x: this.x, y: this.y };
    this.onCatch?.(this.x, this.y - 24);
  }

  private enterState(next: PetState): void {
    this.state = next;
    this.stateElapsed = 0;

    switch (next) {
      case 'idle':
        this.afterCelebration = false;
        this.stateDuration = randomRange(2.2, 4.8);
        this.target = { x: this.x, y: this.y };
        break;
      case 'walk':
        this.speed = randomRange(72, 98);
        this.stateDuration = randomRange(3.0, 6.5);
        this.target = this.chooseWaypoint(1);
        break;
      case 'run':
        this.speed = randomRange(185, 235);
        this.stateDuration = randomRange(1.4, 2.8);
        this.target = this.chooseWaypoint(1.5);
        break;
      case 'jump': {
        this.stateDuration = randomRange(0.55, 0.85);
        this.jumpDuration = this.stateDuration;
        this.jumpHeight = randomRange(26, 38);
        if (Math.hypot(this.vx, this.vy) > 18) {
          this.vx *= 0.45;
          this.vy *= 0.45;
        } else {
          this.vx = 0;
          this.vy = 0;
        }
        break;
      }
      case 'sleep':
        this.stateDuration = randomRange(5.5, 10.0);
        this.vx = 0;
        this.vy = 0;
        this.target = { x: this.x, y: this.y };
        break;
      case 'chase':
        this.stateDuration = CHASE_TIME_CAP;
        this.chaseSpeed = randomRange(275, 330);
        break;
    }
  }

  private moveTowardTarget(step: number): boolean {
    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= 8) return true;

    const desiredVx = (dx / dist) * this.speed;
    const desiredVy = (dy / dist) * this.speed;
    const easing = this.state === 'run' ? 7.5 : 6;
    const k = 1 - Math.exp(-easing * step);
    this.vx += (desiredVx - this.vx) * k;
    this.vy += (desiredVy - this.vy) * k;

    this.integratePosition(step, 'waypoint');
    return false;
  }

  private integratePosition(step: number, edgeMode: 'waypoint' | 'reflect' | 'clamp'): void {
    const { minX, maxX, minY, maxY } = this.bounds;
    let nx = this.x + this.vx * step;
    let ny = this.y + this.vy * step;
    let hitEdge = false;

    if (nx < minX) {
      nx = minX;
      if (edgeMode !== 'clamp') this.vx = Math.abs(this.vx);
      hitEdge = true;
    } else if (nx > maxX) {
      nx = maxX;
      if (edgeMode !== 'clamp') this.vx = -Math.abs(this.vx);
      hitEdge = true;
    }

    if (ny < minY) {
      ny = minY;
      if (edgeMode !== 'clamp') this.vy = Math.abs(this.vy);
      hitEdge = true;
    } else if (ny > maxY) {
      ny = maxY;
      if (edgeMode !== 'clamp') this.vy = -Math.abs(this.vy);
      hitEdge = true;
    }

    this.x = nx;
    this.y = ny;

    const resolved = this.resolveExclusions(this.x, this.y);
    if (resolved.x !== this.x || resolved.y !== this.y) {
      this.x = resolved.x;
      this.y = resolved.y;
      if (edgeMode === 'waypoint') this.target = this.chooseWaypoint(1);
      return;
    }

    if (hitEdge && edgeMode === 'waypoint') {
      this.target = this.chooseWaypoint(1);
    }
  }

  pickAwayTarget(): Vec2 {
    return this.chooseWaypoint(1.15);
  }

  private chooseWaypoint(scale: number): Vec2 {
    const { minX, maxX, minY, maxY } = this.bounds;
    const width = maxX - minX;
    const height = maxY - minY;
    const minDist = Math.min(160 * scale, Math.max(width, 240) * 0.28 * scale);
    const padX = Math.min(width * 0.08, 24);
    const padY = Math.min(height * 0.08, 24);

    let best: Vec2 = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    let bestDist = -1;

    for (let i = 0; i < 24; i += 1) {
      const candidate = {
        x: randomRange(minX + padX, maxX - padX),
        y: randomRange(minY + padY, maxY - padY),
      };
      if (this.isBlocked(candidate.x, candidate.y)) continue;
      const dist = Math.hypot(candidate.x - this.x, candidate.y - this.y);
      if (dist >= minDist) return candidate;
      if (dist > bestDist) {
        best = candidate;
        bestDist = dist;
      }
    }

    const corners: Vec2[] = [
      { x: minX + padX, y: minY + padY },
      { x: maxX - padX, y: minY + padY },
      { x: minX + padX, y: maxY - padY },
      { x: maxX - padX, y: maxY - padY },
    ].filter((c) => !this.isBlocked(c.x, c.y));
    let farthest = best;
    let farthestDist = bestDist;
    for (const corner of corners) {
      const dist = Math.hypot(corner.x - this.x, corner.y - this.y);
      if (dist > farthestDist) {
        farthest = corner;
        farthestDist = dist;
      }
    }
    return farthest;
  }
}
