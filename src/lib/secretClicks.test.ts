import { describe, expect, it } from 'vitest';
import { SECRET_CLICK_COUNT, SECRET_CLICK_WINDOW_MS, isSecretUnlocked, nextSecretClickState, type SecretClickState } from './secretClicks';

const START: SecretClickState = { count: 0, lastClickAt: -Infinity };

const clickAt = (times: number[]): SecretClickState =>
  times.reduce((state, now) => nextSecretClickState(state, now), START);

describe('secret click unlock', () => {
  it('unlocks on the twelfth click, not before', () => {
    const times = Array.from({ length: SECRET_CLICK_COUNT }, (_, i) => i * 500);
    expect(isSecretUnlocked(clickAt(times.slice(0, -1)))).toBe(false);
    expect(isSecretUnlocked(clickAt(times))).toBe(true);
  });

  it('starts again when the gap between clicks exceeds the window', () => {
    const times = [0, 500, 1000, 1000 + SECRET_CLICK_WINDOW_MS + 1];
    const state = clickAt(times);
    expect(state.count).toBe(1);
  });

  it('counts a click exactly at the window edge as part of the run', () => {
    const times = Array.from({ length: SECRET_CLICK_COUNT }, (_, i) => i * SECRET_CLICK_WINDOW_MS);
    expect(isSecretUnlocked(clickAt(times))).toBe(true);
  });

  it('needs twelve clicks in a row even if older clicks came earlier', () => {
    const slow = Array.from({ length: 6 }, (_, i) => i * 10_000);
    const fast = Array.from({ length: 6 }, (_, i) => 100_000 + i * 200);
    expect(isSecretUnlocked(clickAt([...slow, ...fast]))).toBe(false);
  });
});
