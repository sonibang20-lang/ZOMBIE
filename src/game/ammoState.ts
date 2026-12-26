/**
 * Pure ammo & reload state transitions for magazine-fed weapons.
 * Decoupled from Three.js and React so state rules stay deterministic and unit-tested.
 */

export type ReloadKind = 'fast' | 'full';

export interface AmmoState {
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadKind: ReloadKind | null;
}

export function createAmmoState(maxAmmo = 30): AmmoState {
  const safeMax = Math.max(1, Math.floor(maxAmmo));
  return {
    ammo: safeMax,
    maxAmmo: safeMax,
    reloading: false,
    reloadKind: null,
  };
}

export function canFire(state: AmmoState): boolean {
  return !state.reloading && state.ammo > 0;
}

export function consumeRound(state: AmmoState): {
  state: AmmoState;
  fired: boolean;
  empty: boolean;
} {
  if (state.reloading) {
    return { state, fired: false, empty: false };
  }
  if (state.ammo <= 0) {
    return { state, fired: false, empty: true };
  }
  return {
    state: {
      ...state,
      ammo: state.ammo - 1,
    },
    fired: true,
    empty: false,
  };
}

export function startReload(state: AmmoState): {
  state: AmmoState;
  started: boolean;
  kind: ReloadKind | null;
} {
  if (state.reloading || state.ammo >= state.maxAmmo) {
    return { state, started: false, kind: null };
  }
  const kind: ReloadKind = state.ammo > 0 ? 'fast' : 'full';
  return {
    state: {
      ...state,
      reloading: true,
      reloadKind: kind,
    },
    started: true,
    kind,
  };
}

export function finishReload(state: AmmoState): AmmoState {
  return {
    ...state,
    ammo: state.maxAmmo,
    reloading: false,
    reloadKind: null,
  };
}

export function cancelReload(state: AmmoState): AmmoState {
  if (!state.reloading) return state;
  return {
    ...state,
    reloading: false,
    reloadKind: null,
  };
}
