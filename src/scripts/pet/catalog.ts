import type { PetCatalogEntry, PetId } from './types';

export const PET_ORDER: readonly PetId[] = ['fox', 'akita', 'crab', 'rubber-duck'];

const base = import.meta.env.BASE_URL.replace(/\/+$/, '');

function asset(path: string): string {
  return `${base}/assets/pets/${path}`;
}

export const PET_CATALOG: Record<PetId, PetCatalogEntry> = {
  fox: {
    label: 'Fox',
    icon: asset('fox/icon.png'),
    hasNativeSleep: true,
    sprites: {
      idle: asset('fox/red_idle_8fps.gif'),
      walk: asset('fox/red_walk_8fps.gif'),
      run: asset('fox/red_walk_fast_8fps.gif'),
      chase: asset('fox/red_walk_fast_8fps.gif'),
      sleep: asset('fox/red_lie_8fps.gif'),
      swipe: asset('fox/red_swipe_8fps.gif'),
      withBall: asset('fox/red_with_ball_8fps.gif'),
    },
  },
  akita: {
    label: 'Akita',
    icon: asset('akita/icon.png'),
    hasNativeSleep: true,
    sprites: {
      idle: asset('akita/akita_idle_8fps.gif'),
      walk: asset('akita/akita_walk_8fps.gif'),
      run: asset('akita/akita_walk_fast_8fps.gif'),
      chase: asset('akita/akita_run_8fps.gif'),
      sleep: asset('akita/akita_lie_8fps.gif'),
      swipe: asset('akita/akita_swipe_8fps.gif'),
      withBall: asset('akita/akita_with_ball_8fps.gif'),
    },
  },
  crab: {
    label: 'Crab',
    icon: asset('crab/icon.png'),
    hasNativeSleep: false,
    sprites: {
      idle: asset('crab/red_idle_8fps.gif'),
      walk: asset('crab/red_walk_8fps.gif'),
      run: asset('crab/red_walk_fast_8fps.gif'),
      chase: asset('crab/red_walk_fast_8fps.gif'),
      sleep: asset('crab/red_idle_8fps.gif'),
      swipe: asset('crab/red_swipe_8fps.gif'),
      withBall: asset('crab/red_with_ball_8fps.gif'),
    },
  },
  'rubber-duck': {
    label: 'Rubber Duck',
    icon: asset('rubber-duck/icon.png'),
    hasNativeSleep: false,
    sprites: {
      idle: asset('rubber-duck/yellow_idle_8fps.gif'),
      walk: asset('rubber-duck/yellow_walk_8fps.gif'),
      run: asset('rubber-duck/yellow_walk_fast_8fps.gif'),
      chase: asset('rubber-duck/yellow_walk_fast_8fps.gif'),
      sleep: asset('rubber-duck/yellow_idle_8fps.gif'),
      swipe: asset('rubber-duck/yellow_swipe_8fps.gif'),
      withBall: asset('rubber-duck/yellow_with_ball_8fps.gif'),
    },
  },
};

export function isPetId(value: unknown): value is PetId {
  return typeof value === 'string' && (PET_ORDER as readonly string[]).includes(value);
}

export function nextPetId(id: PetId): PetId {
  const index = PET_ORDER.indexOf(id);
  return PET_ORDER[(index + 1) % PET_ORDER.length] ?? 'fox';
}
