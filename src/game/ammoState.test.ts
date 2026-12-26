import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelReload,
  canFire,
  consumeRound,
  createAmmoState,
  finishReload,
  startReload,
} from './ammoState';

test('createAmmoState initializes a full magazine', () => {
  const s = createAmmoState(30);
  assert.equal(s.ammo, 30);
  assert.equal(s.maxAmmo, 30);
  assert.equal(s.reloading, false);
  assert.equal(s.reloadKind, null);
  assert.equal(canFire(s), true);
});

test('consumeRound decrements ammo and reports empty at zero', () => {
  const s0 = createAmmoState(2);
  const r1 = consumeRound(s0);
  assert.equal(r1.fired, true);
  assert.equal(r1.empty, false);
  assert.equal(r1.state.ammo, 1);

  const r2 = consumeRound(r1.state);
  assert.equal(r2.fired, true);
  assert.equal(r2.state.ammo, 0);

  const r3 = consumeRound(r2.state);
  assert.equal(r3.fired, false);
  assert.equal(r3.empty, true);
  assert.equal(r3.state.ammo, 0);
});

test('startReload selects fast reload when rounds remain and full reload when empty', () => {
  const full = createAmmoState(30);
  assert.equal(startReload(full).started, false);

  const partial = consumeRound(full).state;
  const fast = startReload(partial);
  assert.equal(fast.started, true);
  assert.equal(fast.kind, 'fast');
  assert.equal(fast.state.reloading, true);
  assert.equal(canFire(fast.state), false);
  assert.equal(startReload(fast.state).started, false);

  const done = finishReload(fast.state);
  assert.equal(done.ammo, 30);
  assert.equal(done.reloading, false);
  assert.equal(done.reloadKind, null);

  const empty: typeof full = { ammo: 0, maxAmmo: 30, reloading: false, reloadKind: null };
  const fullReload = startReload(empty);
  assert.equal(fullReload.started, true);
  assert.equal(fullReload.kind, 'full');

  const cancelled = cancelReload(fullReload.state);
  assert.equal(cancelled.reloading, false);
  assert.equal(cancelled.ammo, 0);
});
