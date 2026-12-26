/** Clicks on the landing page's "Learning flow" label that unlock the hidden diagram visualiser. */
export const SECRET_CLICK_COUNT = 12;

/** Each click must follow the previous one within this many milliseconds, so stray clicks never add up. */
export const SECRET_CLICK_WINDOW_MS = 2000;

/** localStorage key set once the visualiser has been unlocked on this device. */
export const VISUALISER_UNLOCK_KEY = 'aidemic-visualiser-unlocked';

export interface SecretClickState {
  count: number;
  lastClickAt: number;
}

export const nextSecretClickState = (state: SecretClickState, now: number): SecretClickState => ({
  count: now - state.lastClickAt <= SECRET_CLICK_WINDOW_MS ? state.count + 1 : 1,
  lastClickAt: now,
});

export const isSecretUnlocked = (state: SecretClickState): boolean => state.count >= SECRET_CLICK_COUNT;
