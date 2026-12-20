export type PetId = 'fox' | 'akita' | 'crab' | 'rubber-duck';

export type PetState = 'idle' | 'walk' | 'run' | 'jump' | 'sleep' | 'chase';

export type SpriteSlot = 'idle' | 'walk' | 'run' | 'chase' | 'sleep' | 'swipe' | 'withBall';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface PetPrefs {
  enabled: boolean;
  petId: PetId;
  x?: number;
  y?: number;
}

export interface PetCatalogEntry {
  label: string;
  icon: string;
  hasNativeSleep: boolean;
  sprites: Record<SpriteSlot, string>;
}

export interface ProjectileState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  landed: boolean;
  bounces: number;
}

export interface EngineSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  state: PetState;
  spriteSlot: SpriteSlot;
  jumpOffsetY: number;
  dragTiltDeg: number;
  dragging: boolean;
  zzz: boolean;
  celebrating: boolean;
  projectile: ProjectileState;
}
